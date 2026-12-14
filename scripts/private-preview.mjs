// Operator-only staging preview. Only the loopback response receives a public key.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { ALLOWED_STAGING_ORIGIN, getStagingEnvConfig } from '../src/services/supabaseClient.ts';

const check = process.argv[2] === '--offline-check';
const writes = process.argv[2] === '--approved-editor-test';
if (process.argv.length > 3 || (process.argv[2] && !check && !writes))
  throw Error('Use the read-only default or the separately approved Editor test mode.');
if (!check && process.env.CI) throw Error('Private workstation only.');
const key = check ? 'sb_publishable_fictional_offline_test_only' : process.env.OAKTOWN_STAGING_PUBLIC_KEY || '';
delete process.env.OAKTOWN_STAGING_PUBLIC_KEY;
if (!/^sb_publishable_[a-zA-Z0-9_-]{16,}$/.test(key))
  throw Error('Supply the dedicated staging publishable key.');

// The browser receives the key in memory. Never pass it to Vite or a file.
for (const name of Object.keys(process.env)) if (name.startsWith('VITE_')) delete process.env[name];
process.env.VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED = String(writes);
process.env.VITE_SUPABASE_LIVE_ENABLED = 'false';
process.env.OAKTOWN_BRAIN_SYNC_ACTIVE = 'false';
const config = getStagingEnvConfig({
  VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
  VITE_SUPABASE_STAGING_ANON_KEY: key,
  VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED: String(writes),
});
if (!config.hostVerified || config.liveEnabled || config.writeTestEnabled !== writes)
  throw Error('Private preview configuration refused.');

const host = '127.0.0.1';
const port = 4196;
const address = host + ':' + port;
const outDir = mkdtempSync(join(tmpdir(), 'ops-private-'));
const options = {
  mode: 'private-staging',
  envDir: false,
  define: { __OAKTOWN_PRIVATE_PREVIEW__: 'true' },
  build: { outDir, emptyOutDir: true, sourcemap: false },
  preview: {
    host, port, strictPort: true, open: false, cors: false,
  },
};

function localAccess(server) {
  const template = readFileSync(join(outDir, 'index.html'), 'utf8');
  const html = template.replace('<head>', '<head><meta name="oaktown-staging-key" content="' + key + '">');
  if (html === template) throw Error('Private preview entry point missing.');
  server.middlewares.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy',
      "connect-src 'self' " + ALLOWED_STAGING_ORIGIN + "; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
    const headers = req.headers;
    if (req.socket.remoteAddress !== host || headers.host !== address ||
        (headers.origin && headers.origin !== 'http://' + address) ||
        !['same-origin', 'none', undefined].includes(headers['sec-fetch-site']) ||
        Object.keys(headers).some(name => name === 'forwarded' || name.startsWith('x-forwarded-')) ||
        !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(403).end();
      return;
    }
    const path = req.url.split('?')[0];
    if (path === '/' || path === '/index.html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(html);
      return;
    }
    next();
  });
}

let server;
try {
  const result = await build(options);
  const code = [result].flat().flatMap(r => r.output).map(chunk => chunk?.code).join('');
  const files = readdirSync(outDir, { recursive: true, withFileTypes: true });
  for (const file of files) {
    if (file.isFile() && readFileSync(join(file.parentPath, file.name)).includes(key))
      throw Error('Private preview refused a key in the static output.');
  }
  if (code.includes('/private/records') || code.includes('ops_secure_gateway') || code.includes('FICT-'))
    throw Error('Disposable vault code in private preview.');
  if (!code.includes('oaktown-staging-key') ||
      !code.includes('ops_directory_snapshot') || !code.includes('ops_knowledge_read') ||
      !code.includes(ALLOWED_STAGING_ORIGIN))
    throw Error('Private bundle failed its staging configuration check.');
  if (check) console.log('Fictional private build verified. No listener or remote request.');
  else {
    server = await preview({
      ...options,
      plugins: [{ name: 'private-loopback', configurePreviewServer: localAccess }],
    });
    console.log('Private staging at http://' + address + ' · approved guidance · ' +
      (writes ? 'Editor test available after explicit sign-in' : 'read-only'));
    await new Promise(resolve => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  }
} finally {
  if (server) await server.close();
  rmSync(outDir, { recursive: true, force: true });
}
