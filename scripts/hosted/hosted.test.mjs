import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './worker.mjs';
import { project } from '../managed/native.mjs';

const origin = 'https://ops.example.invalid';
const credentials = { email: 'staff@example.invalid', password: 'fixture' };
function fixture(approved = false) {
  const staff = {
    actor: crypto.randomUUID(),
    session: crypto.randomUUID(),
    role: 'admin',
    until: Math.floor(Date.now() / 1000) + 3600,
  };
  const claims = {
    iss: 'https://' + project + '.supabase.co/auth/v1',
    aud: 'authenticated',
    role: 'authenticated',
    sub: staff.actor,
    session_id: staff.session,
    is_anonymous: false,
    exp: staff.until,
  };
  const token = 'fixture.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.offline';
  const state = {
    tasks: true,
    opened: true,
    opening: false,
    operations: false,
    sources: false,
    context: false,
    performer: null,
    activities: [],
    permissions: 'fixture',
    inbox: [],
  };
  const task = {
    id: crypto.randomUUID(),
    task_title: 'Fictional check',
    status: 'pending',
    priority: 'normal',
    updated_at: new Date().toISOString(),
  };
  const snapshot = {
    actor: staff.actor,
    session: staff.session,
    staff,
    stamp: 'a'.repeat(64),
    tasks: [task],
    properties: [],
    units: [],
    propertyAliases: [],
    unitAliases: [],
    people: [],
    tenancies: [],
    parties: [],
    leases: [],
    bookings: [],
    cases: [],
    history: [],
    references: [],
    addressees: [],
    rents: [],
    events: [],
    bills: { rules: [], occurrences: [] },
  };
  const calls = [];
  async function send(url, options) {
    assert.equal(options.redirect, 'manual');
    const op = new URL(url).pathname.split('/').pop();
    calls.push(op);
    if (op === 'token') return Response.json({ access_token: token });
    assert.equal(options.headers.authorization, 'Bearer ' + token);
    switch (op) {
      case 'user':
        return Response.json({ id: staff.actor, email: credentials.email });
      case 'logout':
        return new Response(null, { status: 204 });
      case 'ops_managed_status':
        return Response.json(staff);
      case 'ops_managed_snapshot':
        return Response.json(snapshot);
      case 'ops_managed_stamp':
        return Response.json(snapshot.stamp);
      case 'ops_personal_debrief': {
        const { p_day, p_revision, p_content } = JSON.parse(options.body);
        return Response.json({ day: p_day, revision: p_revision + 1, content: p_content });
      }
      case 'ops_workday': {
        const { action } = JSON.parse(options.body);
        calls.push(action);
        if (action === 'state') return Response.json(state);
        if (action === 'receipt') return Response.json({ task_id: task.id, updated_at: task.updated_at });
      }
      default:
        throw Error('Unexpected call');
    }
  }
  const env = {
    OPS_ORIGIN: origin,
    OPS_SESSION_SECRET: 'd4'.repeat(32),
    OAKTOWN_NATIVE_PUBLIC_KEY: 'sb_publishable_fictional_offline_test_only',
    OAKTOWN_WORKDAY: approved ? 'approved' : undefined,
    ASSETS: {
      fetch(request) {
        return Response.json([new URL(request.url).pathname, request.headers.get('Cookie')]);
      },
    },
  };
  const browser = {};
  async function post(path, body = {}, extra = {}) {
    const request = new Request(origin + '/native-api/' + path, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...browser, ...extra },
      body: JSON.stringify(body),
    });
    const r = await handle(request, env, send);
    if (r.headers.has('set-cookie')) browser.cookie = r.headers.get('set-cookie').split(';')[0];
    return r;
  }
  async function login() {
    const r = await post('login', credentials);
    assert.equal(r.status, 200);
    const result = await r.json();
    assert.deepEqual(Object.keys(result), ['key']);
    assert.match(r.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/);
    assert.ok(!browser.cookie.includes(token));
    browser['x-ops-session'] = result.key;
  }
  return { post, login, calls, browser, env, state, snapshot, staff };
}

test('paused landing never accepts credentials or serves app assets', async () => {
  const f = fixture();
  delete f.env.OPS_SESSION_SECRET;
  const page = await handle(new Request(origin), f.env);
  assert.match(await page.text(), /Sign-in is paused/);
  assert.equal((await handle(new Request(origin + '/index.html'), f.env)).status, 404);
  assert.equal((await f.post('login', credentials)).status, 405);
  assert.deepEqual(f.calls, []);
});

test('exact origin, same-origin API, isolated assets and bounded request size', async () => {
  const f = fixture();
  const page = await handle(new Request(origin, { headers: { Cookie: 'fixture' } }), f.env);
  assert.deepEqual(await page.json(), ['/index.html', null]);
  assert.equal(page.headers.get('Cache-Control'), 'no-store');
  assert.equal((await f.post('login', credentials, { origin: 'https://other.invalid' })).status, 403);
  assert.equal((await f.post('login', { email: 'a'.repeat(65536) })).status, 403);
  assert.deepEqual(f.calls, []);
});

test('read-only staff can see V1 tasks, no work or finance writes, logout clears session', async () => {
  const f = fixture();
  await f.login();
  const result = await (await f.post('snapshot')).json();
  assert.equal(result.snapshot.tasks[0].id, f.snapshot.tasks[0].id);
  assert.equal(result.work, undefined);
  assert.equal(result.schedule, null);
  assert.deepEqual(await (await f.post('check')).json(), { stale: false });
  assert.equal((await f.post('work', { action: 'prepare' })).status, 403);
  assert.equal((await f.post('confirm')).status, 403);
  assert.ok(!f.calls.includes('ops_workday'));
  assert.equal((await f.post('logout')).status, 200);
  assert.equal((await f.post('snapshot')).status, 401);
});

test('mixed sessions, invalid cookies and revoked staff role fail closed', async () => {
  const f = fixture();
  await f.login();
  const old = f.browser.cookie;
  await f.login();
  assert.equal((await f.post('snapshot', {}, { cookie: old })).status, 401);
  assert.equal((await f.post('snapshot', {}, { cookie: f.browser.cookie.slice(0, -4) })).status, 401);
  f.staff.role = 'viewer';
  assert.equal((await f.post('snapshot')).status, 401);
});

test('inbox changes stay pending, stale reviews cannot save, grant changes require sign-in', async () => {
  const f = fixture(true);
  await f.login();
  assert.equal((await f.post('snapshot')).status, 200);
  f.state.inbox.push({ id: crypto.randomUUID(), item: { title: 'Fictional proposal' } });
  assert.deepEqual(await (await f.post('check')).json(), { stale: false, inbox: f.state.inbox });
  f.snapshot.stamp = 'b'.repeat(64);
  assert.equal((await f.post('work', { action: 'confirm', p: { ticket: crypto.randomUUID() } })).status, 403);
  const verified = await (
    await f.post('work', { action: 'recover', p: { ticket: crypto.randomUUID() } })
  ).json();
  assert.equal(verified.next.snapshot.tasks.length, 1);
  assert.deepEqual(verified.next.work.inbox, f.state.inbox);
  assert.ok(!f.calls.includes('confirm'));
  assert.equal((await (await f.post('check')).json()).stale, false);
  f.state.permissions = 'changed';
  assert.equal((await f.post('check')).status, 401);
});

test('hosted drafts require a verified performer and stay separate from task writes', async () => {
  const f = fixture(true);
  const change = { revision: 3, content: { comments: {}, notes: 'Example', plans: [] } };
  const day = '2026-12-20';
  await f.login();
  await f.post('snapshot');
  assert.equal((await f.post('debrief', { day, change })).status, 403);
  assert.ok(!f.calls.includes('ops_personal_debrief'));
  f.state.performer = 'Example';
  await f.post('snapshot');
  assert.deepEqual(await (await f.post('debrief', { day, change })).json(), {
    day,
    revision: 4,
    content: change.content,
  });
  assert.ok(!f.calls.includes('confirm'));
});

test('Hosted optional sources stay disconnected without explicit configuration', async () => {
  const f = fixture(true);
  await f.login();
  const snapshot = await (await f.post('snapshot')).json();
  assert.equal(snapshot.financeState, 'disconnected');
  assert.equal(snapshot.vaultConnected, false);
  assert.equal((await f.post('vault-index', { field: 'property', lookup: crypto.randomUUID() })).status, 403);
  assert.equal((await f.post('download')).status, 403);
});

test('Private Vault index is search-only, checks location and returns status without protected values', async () => {
  const { vaultIndex } = await import('./reads.mjs');
  const id = crypto.randomUUID(),
    unitId = crypto.randomUUID();
  const directory = { properties: [{ id }], units: [{ id: unitId, propertyId: id }] };
  const input = { field: 'property', lookup: id };
  let requests = 0;
  const row = { kind: 'lockbox', status: 'verified', propertyId: id, unitId, value: 'private fixture' };
  const binding = {
    async fetch(request) {
      requests++;
      assert.equal(request.headers.get('authorization'), 'Bearer synthetic');
      const cmd = await request.json();
      assert.equal(cmd.action, 'search');
      assert.equal(cmd.purpose, 'record_review');
      assert.equal(cmd.lookup, id);
      return Response.json(
        { allowed: true, receipt: crypto.randomUUID(), matches: [row] },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    },
  };
  const search = (body) => vaultIndex(binding, 'synthetic', body, directory);
  await assert.rejects(search({ ...input, action: 'reveal' }));
  await assert.rejects(search({ ...input, lookup: crypto.randomUUID() }));
  assert.equal(requests, 0);
  assert.deepEqual(await search(input), [{ kind: 'lockbox', status: 'verified', unitId }]);
  row.propertyId = crypto.randomUUID();
  await assert.rejects(search(input));
});
