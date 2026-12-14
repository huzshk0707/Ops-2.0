import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { seal, open } from '../../server/secure/envelope.mjs';
import { secureService } from '../../server/secure/service.mjs';
import { browserExercise } from './browser.mjs';
import { fictionalProvider, identity, scope, id, uuid, operation, search, future } from './fictional.mjs';

const host = process.env.OPS_VAULT_SOCKET;
const container = process.env.OPS_VAULT_CONTAINER;
assert.match(host, /^\/tmp\/ops-vault-[A-Za-z0-9]{8}\/socket$/);
assert.equal(container, host.split('/')[2]);
const config = { host, port: 5432, database: 'oaktown_disposable_ci', user: 'postgres' };
const db = new pg.Client(config);
const pool = new pg.Pool({ ...config, user: 'ops_secure_gateway' });
const provider = await fictionalProvider();
const credentials = new Map();
const token = (principal) => {
  const value = 'Bearer ' + randomUUID();
  credentials.set(value, principal);
  return value;
};
const authenticate = async (value) => credentials.get(value);
const service = secureService({ pool, provider, authenticate });
const call = (n, cmd, overrides = {}) => service(token({ ...identity(n), ...overrides }), cmd);
const reject = async (result) => assert.deepEqual(await result, { allowed: false });
const candidate = readFileSync('docs/sql/phase6a/20261214013945_secure_records.sql', 'utf8');
const query = async (sql, params) => (await db.query(sql, params)).rows;
const successful = async (promise) => {
  const response = await promise;
  assert.ok(response.allowed && response.receipt);
  return response;
};
const grant = async (capability, recipient = 3) =>
  successful(
    call(
      2,
      operation('grant', 0, {
        capability,
        recipient: uuid(1, recipient),
        until: future(),
      }),
    ),
  );

before(async () => {
  await db.connect();
  await db.query(
    readFileSync('docs/sql/phase1c-candidate/99_disposable_ci_baseline_readonly_foundation.sql', 'utf8'),
  );
  await db.query('create role service_role nologin bypassrls; create role oaktown_task_agent nologin');
  await db.query(candidate.replace(/commit;\s*$/, 'rollback;'));
  assert.equal((await query("select to_regnamespace('oaktown_secure') n"))[0].n, null);
  await db.query(candidate);
  // Only the fresh local socket permits this disposable role to log in.
  await db.query(`alter role ops_secure_gateway login;
    insert into auth.users values ('${uuid(1, 6)}','fictional-reviewer@example.invalid');
    insert into auth.sessions(id,user_id,not_after) values ('${uuid(2, 6)}','${uuid(1, 6)}',now()+interval '2 hours');
    insert into public.staff_memberships(user_id,role) values ('${uuid(1, 6)}','editor');
    update public.staff_memberships set role='admin' where user_id='${uuid(1, 2)}';
    insert into oaktown_secure.devices values('${scope.deviceId}','${scope.propertyId}','${scope.unitId}','lockbox');
    insert into oaktown_secure.accounts(id,account_type) values('${uuid(8, 1)}','vendor');
    insert into oaktown_secure.records(id,device_id,kind) values('${id}','${scope.deviceId}','lockbox');
    insert into oaktown_secure.record_grants(record_id,staff_id,capability,granted_by,expires_at)
      select '${id}','${uuid(1, 2)}',c,'${uuid(1, 3)}',now()+interval '2 hours'
      from unnest(array['metadata','delegate','edit','reveal']) c`);
});
after(async () => {
  await pool.end();
  await db.end();
});

test('two fictional operators create and independently verify in isolated browser contexts', async () => {
  for (const capability of ['metadata', 'edit', 'reveal']) await grant(capability);
  await browserExercise(service, token(identity(3)), token(identity(2)));
  // Return to the pristine fixture for denial, replay and quota tests.
  await db.query(`truncate oaktown_secure.audit,oaktown_secure.versions;
    update oaktown_secure.records set version=0;
    delete from oaktown_secure.record_grants where staff_id='${uuid(1, 3)}'`);
});

test('all six tables deny API roles, gateway has only private functions, scope and kind FKs reject mismatches', async () => {
  for (const role of ['anon', 'authenticated', 'service_role', 'oaktown_task_agent', 'ops_secure_gateway']) {
    const tables = await query(
      `select relrowsecurity,has_table_privilege($1,oid,'SELECT,INSERT,DELETE,UPDATE') can_access
      from pg_class where relnamespace='oaktown_secure'::regnamespace and relkind='r'`,
      [role],
    );
    assert.equal(tables.length, 6);
    assert.ok(tables.every((r) => r.relrowsecurity && !r.can_access));
    const [{ allowed }] = await query(
      "select has_function_privilege($1,'oaktown_secure.dispatch(jsonb,jsonb,jsonb)','EXECUTE') allowed",
      [role],
    );
    assert.equal(allowed, role === 'ops_secure_gateway');
  }
  await assert.rejects(
    query("insert into oaktown_secure.devices values(gen_random_uuid(),$1,$2,'door')", [
      scope.propertyId,
      uuid(4, 2),
    ]),
    { code: '23503' },
  );
  await assert.rejects(
    query("insert into oaktown_secure.records(id,device_id,kind) values(gen_random_uuid(),$1,'gate')", [
      scope.deviceId,
    ]),
    { code: '23503' },
  );
  await assert.rejects(
    query(
      "insert into oaktown_secure.records(id,account_id,kind) values(gen_random_uuid(),$1,'utility_verifier')",
      [uuid(8, 1)],
    ),
    { code: '23503' },
  );
});

test('authenticated encryption rejects tampering, wrong scope, record, type, version and key', async () => {
  const binding = { id, version: 1, scope };
  const bytes = randomBytes(12);
  const box = await seal(provider, binding, bytes);
  assert.ok(bytes.equals(await open(provider, binding, box)));
  for (const change of [
    { id: randomUUID() },
    { version: 2 },
    { scope: { ...scope, unitId: null } },
    { scope: { ...scope, kind: 'gate' } },
  ])
    await assert.rejects(open(provider, { ...binding, ...change }, box));
  const altered = Buffer.from(box.ciphertext, 'base64');
  altered[0] ^= 1;
  await assert.rejects(open(provider, binding, { ...box, ciphertext: altered.toString('base64') }));
  const wrong = await fictionalProvider();
  await assert.rejects(open(wrong, binding, box));
  const wrongBox = await seal(wrong, binding, bytes);
  await assert.rejects(open(wrong, binding, { ...box, keyId: wrongBox.keyId, wrapped: wrongBox.wrapped }));
});

test('default deny, role alone, inactive staff, OAuth clients, session mismatch and recent strong reauthentication', async () => {
  assert.deepEqual((await successful(call(3, search()))).matches, []);
  await reject(call(3, operation('create', 0)));
  await reject(call(4, search()));
  await reject(call(2, search(), { session: uuid(2, 1) }));
  await reject(call(2, search(), { client: 'task-agent' }));
  await query('update auth.sessions set oauth_client_id=gen_random_uuid() where id=$1', [uuid(2, 5)]);
  await reject(call(3, search(), { session: uuid(2, 5) }));
  await reject(call(2, operation('grant', 0), { aal: 'aal1' }));
  await reject(call(2, operation('create', 0), { strongAt: new Date(Date.now() - 301000).toISOString() }));
  await reject(call(2, operation('create', 0), { expiresAt: new Date(0).toISOString() }));
  await reject(call(2, operation('create', 0, { value: 'unexpected' })));
  await reject(secureService({ pool, authenticate })(token(identity(2)), search()));
  assert.equal((await query('select count(*) n from oaktown_secure.versions'))[0].n, '0');
});

test('record grants, masked search, independent verification and replay control', async () => {
  for (const capability of ['metadata', 'edit', 'reveal', 'document']) await grant(capability);
  await grant('metadata', 6);
  await grant('reveal', 6);
  await grant('metadata', 1);
  await grant('edit', 1);
  await reject(call(1, operation('create', 0)));
  const create = operation('create', 0);
  await successful(call(3, create));
  await reject(call(3, create));
  await reject(call(3, operation('verify', 1)));
  await reject(call(3, operation('reveal', 1)));
  await successful(call(2, operation('verify', 1)));
  const result = await successful(call(3, search()));
  assert.equal(result.matches[0].status, 'verified');
  assert.ok(!/ciphertext|wrapped|value|nonce/i.test(JSON.stringify(result)));
  await reject(call(3, operation('reveal', 1, { scope: { ...scope, unitId: uuid(4, 2) } })));
  await reject(call(3, operation('reveal', 1, { purpose: 'utility_service' })));
  const request = operation('reveal', 1);
  const reveal = await successful(call(3, request));
  assert.ok(reveal.value.startsWith('FICT-'));
  await reject(call(3, request));
  const audit = await query('select * from oaktown_secure.audit');
  assert.ok(audit.some((row) => row.receipt === reveal.receipt && row.outcome === 'allowed'));
  assert.ok(!JSON.stringify(audit).includes(reveal.value));
  assert.ok(!JSON.stringify(await query('select * from oaktown_secure.versions')).includes(reveal.value));
});

test('no disclosure on audit failure or corrupt ciphertext, grant withdrawal and expiry', async () => {
  await db.query(
    "alter table oaktown_secure.audit add constraint simulate_failure check(operation<>'reveal') not valid",
  );
  await reject(call(2, operation('reveal', 1)));
  await db.query('alter table oaktown_secure.audit drop constraint simulate_failure');
  const [{ ciphertext }] = await query('select ciphertext from oaktown_secure.versions');
  await query(
    'update oaktown_secure.versions set ciphertext=set_byte(ciphertext,0,get_byte(ciphertext,0)#1)',
  );
  await reject(call(2, operation('reveal', 1)));
  assert.ok(
    (await query("select from oaktown_secure.audit where operation='reveal' and outcome='failed'")).length,
  );
  await query('update oaktown_secure.versions set ciphertext=$1', [ciphertext]);
  await successful(call(2, operation('withdraw', 1, { capability: 'edit', recipient: uuid(1, 1) })));
  await query(
    "update oaktown_secure.record_grants set granted_at=now()-interval '1 day',expires_at=now()-interval '1 hour' where staff_id=$1",
    [uuid(1, 1)],
  );
  assert.deepEqual((await successful(call(1, search()))).matches, []);
});

test('database backup restored to isolated sibling with independent key custody', async () => {
  const docker = (...args) =>
    execFileSync('docker', ['--host=unix:///var/run/docker.sock', 'exec', container, ...args], {
      stdio: 'pipe',
    });
  docker('createdb', '-U', 'postgres', 'vault_recovery');
  docker('pg_dump', '-U', 'postgres', '-Fc', '-f', '/tmp/recovery.dump', config.database);
  docker('pg_restore', '-U', 'postgres', '--exit-on-error', '-d', 'vault_recovery', '/tmp/recovery.dump');
  const recoveryPool = new pg.Pool({ ...config, user: 'ops_secure_gateway', database: 'vault_recovery' });
  try {
    const recovered = secureService({
      pool: recoveryPool,
      authenticate,
      provider: await fictionalProvider(provider.recoveryHandle()),
    });
    const restored = await successful(recovered(token(identity(2)), operation('reveal', 1)));
    const original = await successful(call(2, operation('reveal', 1)));
    assert.ok(restored.value === original.value);
  } finally {
    await recoveryPool.end();
  }
});

test('concurrent rotation has one winner, requires fresh verification and blocks stale reads', async () => {
  await provider.rotate();
  const results = await Promise.all([1, 2].map(() => call(3, operation('rotate', 1))));
  assert.equal(results.filter((r) => r.allowed).length, 1);
  await reject(call(2, operation('reveal', 1)));
  await reject(call(2, operation('reveal', 2)));
  await successful(call(2, operation('verify', 2)));
  const rows = await query('select distinct nonce,key_id from oaktown_secure.versions');
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].key_id, rows[1].key_id);
});

test('fictional browser and protected endpoint', async () => {
  await browserExercise(service, token(identity(6)));
});

test('utility verification requires explicit owner authority, current expiry, purpose and strong auth', async () => {
  const accountId = uuid(8, 2);
  const record = uuid(6, 2);
  const details = {
    id: record,
    scope: { kind: 'utility_verifier', accountId, unitId: null, deviceId: null, propertyId: null },
  };
  await query("insert into oaktown_secure.accounts(id,account_type) values($1,'utility')", [accountId]);
  await query("insert into oaktown_secure.records(id,account_id,kind) values($1,$2,'utility_verifier')", [
    record,
    accountId,
  ]);
  await query(
    `insert into oaktown_secure.record_grants(record_id,staff_id,capability,granted_by,expires_at)
    select $1,staff,cap,'${uuid(1, 2)}',now()+interval '1 hour'
    from unnest(array['${uuid(1, 3)}'::uuid,'${uuid(1, 6)}'::uuid]) staff
    cross join unnest(array['metadata','edit','reveal']) cap`,
    [record],
  );
  await reject(call(3, operation('create', 0, details)));
  await query(
    "update oaktown_secure.accounts set owner_authority=gen_random_uuid(),authority_until=now()+interval '1 hour' where id=$1",
    [accountId],
  );
  await successful(call(3, operation('create', 0, details)));
  await successful(call(6, operation('verify', 1, details)));
  await reject(call(6, operation('reveal', 1, details)));
  const utility = { ...details, purpose: 'utility_service' };
  await reject(call(6, operation('reveal', 1, utility), { aal: 'aal1' }));
  await query(
    "update oaktown_secure.versions set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where record_id=$1",
    [record],
  );
  await reject(call(6, operation('reveal', 1, utility)));
  const lookup = await successful(call(6, { ...search(), field: 'account', lookup: accountId }));
  assert.equal(lookup.matches[0].status, 'expired');
});

test('durable throttling, revocation and privilege-only containment preserve history', async () => {
  for (let i = 0; i < 31; i++) await call(1, search());
  await reject(call(1, search()));
  await successful(call(3, operation('revoke', 2)));
  await reject(call(3, operation('reveal', 2)));
  assert.equal((await successful(call(3, search()))).matches.length, 0);
  await db.query(readFileSync('docs/sql/phase6a/disable.sql', 'utf8'));
  await reject(call(2, search()));
  assert.equal((await query('select * from oaktown_secure.versions where record_id=$1', [id])).length, 2);
  assert.ok((await query('select * from oaktown_secure.audit')).length > 30);
});
