// Run on the operator's private workstation after approval. No hosted preview.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { ALLOWED_STAGING_ORIGIN, ALLOWED_STAGING_PROJECT_REF, getStagingEnvConfig } from '../src/services/supabaseClient.ts';

const check = process.argv[2] === '--offline-check';
const writes = process.argv[2] === '--approved-editor-test';
if (process.argv.length > 3 || (process.argv[2] && !check && !writes))
  throw Error('Use the read-only default or the separately approved Editor test mode.');
if (!check && process.env.CI) throw Error('Private workstation only.');
const key = check ? 'sb_publishable_fictional_offline_test_only' : process.env.OAKTOWN_STAGING_PUBLIC_KEY || '';
let publicKey = /^sb_publishable_[a-zA-Z0-9_-]{16,}$/.test(key);
if (/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) {
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url'));
    publicKey = payload.role === 'anon' && payload.ref === ALLOWED_STAGING_PROJECT_REF;
  } catch { publicKey = false; }
}
if (!publicKey) throw Error('Supply only the dedicated staging publishable or project-bound anon key.');
// No .env files, inherited VITE_* values, or shared dist directory.
for (const name of Object.keys(process.env)) if (name.startsWith('VITE_')) delete process.env[name];
delete process.env.OAKTOWN_STAGING_PUBLIC_KEY;
Object.assign(process.env, {
  VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
  VITE_SUPABASE_STAGING_ANON_KEY: key,
  VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED: String(writes),
  VITE_SUPABASE_LIVE_ENABLED: 'false',
  OAKTOWN_BRAIN_SYNC_ACTIVE: 'false',
});
const config = getStagingEnvConfig(process.env);
if (!config.hostVerified || config.liveEnabled || config.writeTestEnabled !== writes)
  throw Error('Private preview configuration refused.');
const outDir = mkdtempSync(join(tmpdir(), 'ops-private-'));
const options = {
  mode: 'private-staging', envFile: false, build: { outDir, emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 4196, strictPort: true, open: false, cors: false,
    headers: { 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': "connect-src 'self' " + ALLOWED_STAGING_ORIGIN + "; frame-ancestors 'self'" } },
};
let server;
try {
  const result = await build(options);
  const code = [result].flat().flatMap(r => r.output).map(chunk => chunk?.code).join('');
  if (!code.includes(key) || !code.includes('ops_directory_snapshot') || !code.includes(ALLOWED_STAGING_ORIGIN))
    throw Error('Private bundle missing the reviewed configuration.');
  if (check) console.log('Fictional private build verified. No listener or remote request.');
  else {
    server = await preview(options);
    console.log('Local staging rehearsal only at http://127.0.0.1:4196 · ' +
      (writes ? 'approved write-test build' : 'read-only build'));
    await new Promise(resolve => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  }
} finally {
  if (server) await server.close();
  rmSync(outDir, { recursive: true, force: true });
}
