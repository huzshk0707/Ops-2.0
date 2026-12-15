import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const files = readdirSync('dist', { recursive: true });
for (const name of files) {
  assert.doesNotMatch(name, /\.(?:xls[xmb]?|sql|env|bak)$/i);
  if (/\.(?:js|html|json)$/.test(name)) {
    const body = readFileSync('dist/' + name, 'utf8');
    assert.ok(
      !/native-api|ops_proposal_delivery|submit_task_proposal|ops_workday|ops_managed_snapshot|OAKTOWN_REGISTER_PASSWORD|https:\/\/wjdzaexhhjsjtdgxivyw|ops_finance\.|sb_secret_[a-z0-9_-]+|\/private\/finance|postgres(?:ql)?:\/\//i.test(body),
      'Server-only code in ' + name,
    );
    for (const match of body.matchAll(/eyJ[\w-]+\.([\w-]+)\.[\w-]+/g))
      assert.ok(
        !Buffer.from(match[1], 'base64url').toString().includes('service_role'),
        'Privileged key in ' + name,
      );
  }
}
console.log('[6C] No workbook, database transport or privileged key pattern in release assets');
