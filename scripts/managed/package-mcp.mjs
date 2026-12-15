// Assemble a reviewable Edge Function from the exact V1 checkout, outside the web build.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function assemble(base, out) {
  const hashes = {
    'server.mjs': 'e05e52eb64d2c3cd6cb6a4ff2ead718c5cd76955162b7174f949f49574286918',
    'auth.mjs': '40b666f8f1a32e667043371eeb3f6528033130be11b3ce5d9e6c8d6b5b649350',
    'index.ts': '14eb5f638679596df1fecfdada5e4e6f9af70caf78bdc874d56fb15ea21d0388',
    'deno.json': '578d5dbc57524f83f776a4846c9a32ee2d61325a2699971d587cf1e6d59f8495',
    'deno.lock': 'e20df0776a5c889ab93fdd12ee1e5707bf08f0c3a71be8e067c54bf287ca3b0a',
  };
  const files = {};
  for (const [name, digest] of Object.entries(hashes)) {
    const bytes = readFileSync(join(base, name));
    if (createHash('sha256').update(bytes).digest('hex') !== digest)
      throw Error('Unreviewed V1 file ' + name);
    files[name] = bytes;
  }
  const source = files['server.mjs'].toString();
  // Keep the four original read tools, verified transport and issuer unchanged.
  // Omit V1 apply, preview and plan submission from this proposal-only inventory.
  files['server.mjs'] =
    source
      .slice(0, source.indexOf("  register('preview_task_change'"))
      .replace(
        "import {registerPlanTools} from './plan-tools.mjs';",
        "import {registerProposal} from './proposal-tool.mjs';",
      )
      .replace("const VERSION='1.2.0'", "const VERSION='1.2.0-pending.1'") +
    '  registerProposal(register,rpc);\n' +
    source.slice(source.indexOf('  const transport=new WebStandard'));
  files['proposal-tool.mjs'] = readFileSync(new URL('./proposal-tool.mjs', import.meta.url));
  mkdirSync(out);
  for (const [name, value] of Object.entries(files)) writeFileSync(join(out, name), value, { flag: 'wx' });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , base, out] = process.argv;
  if (!base || !out)
    throw Error('Provide the pinned V1 function directory and a new private output directory.');
  assemble(resolve(base), resolve(out));
}
