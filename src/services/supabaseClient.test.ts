import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_STAGING_ORIGIN,
  BLOCKED_PRODUCTION_HOST,
  getStagingEnvConfig,
  guardStagingRequest,
  OaktownStagingReadOnlyClient,
  StagingBackendError,
  validatePublishableAnonKey,
  validateSupabaseEndpointUrl,
} from './supabaseClient';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.fakesig`;
}

test('Host allowlist and publishable key validation strictly pin plfzlbuoqqxfckslfrev and block production or service_role keys', () => {
  // Exact staging origin allowed
  const okUrl = validateSupabaseEndpointUrl(ALLOWED_STAGING_ORIGIN);
  assert.equal(okUrl.valid, true);

  // Production host blocked with explicit production_blocked code
  const prodUrl = validateSupabaseEndpointUrl(`https://${BLOCKED_PRODUCTION_HOST}`);
  assert.equal(prodUrl.valid, false);
  if (!prodUrl.valid) assert.equal(prodUrl.code, 'production_blocked');

  // Extra path or query rejected
  assert.equal(validateSupabaseEndpointUrl(`${ALLOWED_STAGING_ORIGIN}/rest/v1`).valid, false);
  assert.equal(validateSupabaseEndpointUrl(`${ALLOWED_STAGING_ORIGIN}?foo=1`).valid, false);

  // Service-role JWT rejected
  const serviceJwt = makeFakeJwt({ role: 'service_role', ref: 'plfzlbuoqqxfckslfrev' });
  const serviceCheck = validatePublishableAnonKey(serviceJwt);
  assert.equal(serviceCheck.valid, false);
  if (!serviceCheck.valid) assert.equal(serviceCheck.code, 'invalid_key');

  // Production anon JWT rejected with production_blocked
  const prodAnonJwt = makeFakeJwt({ role: 'anon', ref: 'wjdzaexhhjsjtdgxivyw' });
  const prodKeyCheck = validatePublishableAnonKey(prodAnonJwt);
  assert.equal(prodKeyCheck.valid, false);
  if (!prodKeyCheck.valid) assert.equal(prodKeyCheck.code, 'production_blocked');

  // sb_secret_ key rejected
  assert.equal(validatePublishableAnonKey('sb_secret_not_allowed').valid, false);

  // Valid staging anon JWT accepted
  const stagingAnonJwt = makeFakeJwt({ role: 'anon', ref: 'plfzlbuoqqxfckslfrev' });
  assert.equal(validatePublishableAnonKey(stagingAnonJwt).valid, true);

  // Env config rejects production URL + key cleanly
  const badEnv = getStagingEnvConfig({
    VITE_SUPABASE_STAGING_URL: `https://${BLOCKED_PRODUCTION_HOST}`,
    VITE_SUPABASE_STAGING_ANON_KEY: stagingAnonJwt,
  });
  assert.equal(badEnv.configured, false);
  assert.equal(badEnv.hostVerified, false);
  assert.equal(badEnv.validationErrorCode, 'production_blocked');
});

test('guardStagingRequest enforces exact POST body/action allowlist, blocks anonymous operational reads, and denies all write RPCs/methods', () => {
  // Valid ops_morning_plan head RPC allowed with auth token
  assert.equal(
    guardStagingRequest({
      origin: ALLOWED_STAGING_ORIGIN,
      method: 'POST',
      path: '/rest/v1/rpc/ops_morning_plan',
      hasAccessToken: true,
      body: { action: 'head', payload: { work_date: '2026-12-12' } },
    }).allowed,
    true,
  );

  // Unsafe ops_morning_plan actions blocked before fetch
  for (const unsafeAction of ['prepare', 'approve', 'consent', 'configure', 'list', 'get', '']) {
    const res = guardStagingRequest({
      origin: ALLOWED_STAGING_ORIGIN,
      method: 'POST',
      path: '/rest/v1/rpc/ops_morning_plan',
      hasAccessToken: true,
      body: { action: unsafeAction, payload: { work_date: '2026-12-12' } },
    });
    assert.equal(res.allowed, false, `Expected action "${unsafeAction}" to be blocked`);
  }

  // Extra top-level or nested keys or invalid date rejected on ops_morning_plan
  assert.equal(
    guardStagingRequest({
      origin: ALLOWED_STAGING_ORIGIN,
      method: 'POST',
      path: '/rest/v1/rpc/ops_morning_plan',
      hasAccessToken: true,
      body: { action: 'head', payload: { work_date: '2026-02-30' } },
    }).allowed,
    false,
  );
  assert.equal(
    guardStagingRequest({
      origin: ALLOWED_STAGING_ORIGIN,
      method: 'POST',
      path: '/rest/v1/rpc/ops_morning_plan',
      hasAccessToken: true,
      body: { action: 'head', payload: { work_date: '2026-12-12', force: true } },
    }).allowed,
    false,
  );
  assert.equal(
    guardStagingRequest({
      origin: ALLOWED_STAGING_ORIGIN,
      method: 'POST',
      path: '/rest/v1/rpc/ops_morning_plan',
      hasAccessToken: true,
      body: { action: 'head', payload: { work_date: '2026-12-12' }, extra: 1 },
    }).allowed,
    false,
  );

  // Write RPCs and table POST/PATCH/DELETE blocked
  for (const blockedPath of [
    '/rest/v1/rpc/ops_task_update_v1',
    '/rest/v1/rpc/ops_task_intake',
    '/rest/v1/rpc/ops_task_set_archived',
    '/rest/v1/rpc/save_property',
    '/rest/v1/ops_tasks',
  ]) {
    assert.equal(
      guardStagingRequest({
        origin: ALLOWED_STAGING_ORIGIN,
        method: 'POST',
        path: blockedPath,
        hasAccessToken: true,
        body: {},
      }).allowed,
      false,
    );
  }

  for (const method of ['PATCH', 'PUT', 'DELETE']) {
    assert.equal(
      guardStagingRequest({
        origin: ALLOWED_STAGING_ORIGIN,
        method,
        path: '/rest/v1/ops_tasks?id=eq.1',
        hasAccessToken: true,
      }).allowed,
      false,
    );
  }

  // Anonymous GET on operational table blocked
  const anonGet = guardStagingRequest({
    origin: ALLOWED_STAGING_ORIGIN,
    method: 'GET',
    path: '/rest/v1/ops_tasks?select=id',
    hasAccessToken: false,
  });
  assert.equal(anonGet.allowed, false);
  if (!anonGet.allowed) assert.equal(anonGet.code, 'invalid_credentials');

  // Production origin blocked even for valid GET
  const prodGet = guardStagingRequest({
    origin: `https://${BLOCKED_PRODUCTION_HOST}`,
    method: 'GET',
    path: '/rest/v1/ops_tasks?select=id',
    hasAccessToken: true,
  });
  assert.equal(prodGet.allowed, false);
  if (!prodGet.allowed) assert.equal(prodGet.code, 'production_blocked');
});

test('Bounded keyset pagination distinguishes complete, partial/truncated, empty, permission_denied, and unavailable collections plus V1 400/404 legacy fallback', async () => {
  const env = {
    VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
    VITE_SUPABASE_STAGING_ANON_KEY: makeFakeJwt({ role: 'anon', ref: 'plfzlbuoqqxfckslfrev' }),
  };

  let taskCallCount = 0;
  let propCallCount = 0;
  let sawTaskCodeSelect = false;
  let sawLegacyFallbackSelect = false;

  const client = new OaktownStagingReadOnlyClient({
    env,
    pageSize: 2,
    maxPages: 2, // 2 pages * 2 rows = 4 rows max; if page 2 is full, mark partial/truncated
    eventsPageSize: 2,
    eventsMaxPages: 2,
    fetchImpl: async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/auth/v1/token') {
        return new Response(JSON.stringify({ access_token: 'tok-pg', expires_in: 3600 }), { status: 200 });
      }
      if (url.pathname === '/auth/v1/user') {
        return new Response(JSON.stringify({ id: 'u-1', email: 'huzy@example.com' }), { status: 200 });
      }
      if (url.pathname === '/rest/v1/staff_memberships') {
        return new Response(JSON.stringify([{ role: 'admin', is_active: true }]), { status: 200 });
      }
      if (url.pathname === '/rest/v1/ops_tasks') {
        const select = url.searchParams.get('select') ?? '';
        // Simulate legacy schema missing task_code/parent_task_id/assigned_user_id on first attempt
        if (select.includes('task_code')) {
          sawTaskCodeSelect = true;
          return new Response(JSON.stringify({ message: 'column ops_tasks.task_code does not exist' }), {
            status: 400,
          });
        }
        sawLegacyFallbackSelect = true;
        taskCallCount += 1;
        if (taskCallCount === 1) {
          return new Response(
            JSON.stringify([
              { id: '00000000-0000-4000-8000-000000000001', task_title: 'T1', status: 'pending', priority: 'high', updated_at: '2026-12-07T10:00:00Z' },
              { id: '00000000-0000-4000-8000-000000000002', task_title: 'T2', status: 'pending', priority: 'normal', updated_at: '2026-12-07T10:01:00Z' },
            ]),
            { status: 200 },
          );
        }
        // Page 2 is ALSO full (2 rows) -> hits maxPages=2 -> MUST be marked partial/truncated!
        return new Response(
          JSON.stringify([
            { id: '00000000-0000-4000-8000-000000000003', task_title: 'T3', status: 'pending', priority: 'normal', updated_at: '2026-12-07T10:02:00Z' },
            { id: '00000000-0000-4000-8000-000000000004', task_title: 'T4', status: 'pending', priority: 'normal', updated_at: '2026-12-07T10:03:00Z' },
          ]),
          { status: 200 },
        );
      }
      if (url.pathname === '/rest/v1/properties') {
        propCallCount += 1;
        if (propCallCount === 1) {
          return new Response(
            JSON.stringify([
              { id: 'p-1', street_address: '101 First St' },
              { id: 'p-2', street_address: '102 Second St' },
            ]),
            { status: 200 },
          );
        }
        // Page 2 returns 1 row (< pageSize) -> complete!
        return new Response(JSON.stringify([{ id: 'p-3', street_address: '103 Third St' }]), { status: 200 });
      }
      if (url.pathname === '/rest/v1/units') {
        // Legitimate empty collection
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.pathname === '/rest/v1/renewal_cases') {
        // RLS permission denied on auxiliary collection
        return new Response(JSON.stringify({ message: 'permission denied for table renewal_cases' }), { status: 403 });
      }
      if (url.pathname === '/rest/v1/ops_events') {
        // Server unavailable (503) on auxiliary collection
        return new Response(JSON.stringify({ message: 'service unavailable' }), { status: 503 });
      }
      if (url.pathname === '/rest/v1/rpc/ops_morning_plan') {
        // Failed RPC must be marked `unavailable`, NEVER silently collapsed to `empty`
        return new Response(JSON.stringify({ message: 'function ops_morning_plan unavailable' }), { status: 500 });
      }
      return new Response('[]', { status: 200 });
    },
  });

  await client.signInStaff('huzy@example.com', 'password');
  const snap = await client.fetchReadOnlySnapshot('2026-12-07');

  assert.equal(sawTaskCodeSelect, true);
  assert.equal(sawLegacyFallbackSelect, true);
  assert.equal(snap.diagnostics.ops_tasks.legacyFallbackUsed, true);
  assert.equal(snap.diagnostics.ops_tasks.status, 'partial');
  assert.equal(snap.diagnostics.ops_tasks.truncated, true);
  assert.equal(snap.diagnostics.ops_tasks.pagesFetched, 2);
  assert.equal(snap.tasks.length, 4);

  assert.equal(snap.diagnostics.properties.status, 'complete');
  assert.equal(snap.diagnostics.properties.truncated, false);
  assert.equal(snap.properties.length, 3);

  assert.equal(snap.diagnostics.units.status, 'empty');
  assert.equal(snap.units.length, 0);

  assert.equal(snap.diagnostics.renewal_cases.status, 'permission_denied');
  assert.equal(snap.diagnostics.ops_events.status, 'unavailable');

  // Failed SOD RPC must be `unavailable` (distinct from `empty`)
  assert.equal(snap.sodApproval, null);
  assert.equal(snap.sodHeadStatus, 'unavailable');
  assert.ok(snap.sodReadNote?.includes('unavailable'));
});

test('Session epoch guard discards stale in-flight staging responses after logout or mode switch', async () => {
  const env = {
    VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
    VITE_SUPABASE_STAGING_ANON_KEY: makeFakeJwt({ role: 'anon', ref: 'plfzlbuoqqxfckslfrev' }),
  };

  let releaseSlowTasks: () => void = () => {};
  const slowTasksGate = new Promise<void>((resolve) => {
    releaseSlowTasks = resolve;
  });

  const client = new OaktownStagingReadOnlyClient({
    env,
    fetchImpl: async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/auth/v1/token') {
        return new Response(JSON.stringify({ access_token: 'tok-race', expires_in: 3600 }), { status: 200 });
      }
      if (url.pathname === '/auth/v1/user') {
        return new Response(JSON.stringify({ id: 'u-race', email: 'huzy@example.com' }), { status: 200 });
      }
      if (url.pathname === '/rest/v1/staff_memberships') {
        return new Response(JSON.stringify([{ role: 'admin', is_active: true }]), { status: 200 });
      }
      if (url.pathname === '/auth/v1/logout') {
        return new Response('', { status: 204 });
      }
      if (url.pathname === '/rest/v1/ops_tasks') {
        await slowTasksGate;
        return new Response(
          JSON.stringify([{ id: 'stale-task-1', task_title: 'Should be discarded', status: 'pending', priority: 'high', updated_at: '2026-12-07T10:00:00Z' }]),
          { status: 200 },
        );
      }
      return new Response('[]', { status: 200 });
    },
  });

  await client.signInStaff('huzy@example.com', 'password');
  const epochBefore = client.getSessionEpoch();

  // Start snapshot fetch, then sign out before slowTasks resolves
  const inFlightPromise = client.fetchReadOnlySnapshot('2026-12-07');
  await client.signOutStaff();
  assert.ok(client.getSessionEpoch() > epochBefore);
  assert.equal(client.getSession(), null);

  // Release the delayed response; it MUST reject with session_superseded
  releaseSlowTasks();
  await assert.rejects(
    () => inFlightPromise,
    (err: unknown) => err instanceof StagingBackendError && err.code === 'session_superseded',
  );
});

test('Task keyset pagination rejects duplicate or non-monotonic IDs mid-pagination', async () => {
  const env = {
    VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
    VITE_SUPABASE_STAGING_ANON_KEY: makeFakeJwt({ role: 'anon', ref: 'plfzlbuoqqxfckslfrev' }),
  };

  let callNum = 0;
  const client = new OaktownStagingReadOnlyClient({
    env,
    pageSize: 2,
    maxPages: 3,
    fetchImpl: async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/auth/v1/token') {
        return new Response(JSON.stringify({ access_token: 'tok-dup', expires_in: 3600 }), { status: 200 });
      }
      if (url.pathname === '/auth/v1/user') {
        return new Response(JSON.stringify({ id: 'u-dup', email: 'huzy@example.com' }), { status: 200 });
      }
      if (url.pathname === '/rest/v1/staff_memberships') {
        return new Response(JSON.stringify([{ role: 'admin', is_active: true }]), { status: 200 });
      }
      if (url.pathname === '/rest/v1/ops_tasks') {
        callNum += 1;
        if (callNum === 1) {
          return new Response(
            JSON.stringify([
              { id: '00000000-0000-4000-8000-000000000001', task_title: 'T1', status: 'pending', priority: 'normal', updated_at: '2026-12-07T10:00:00Z' },
              { id: '00000000-0000-4000-8000-000000000002', task_title: 'T2', status: 'pending', priority: 'normal', updated_at: '2026-12-07T10:01:00Z' },
            ]),
            { status: 200 },
          );
        }
        // Duplicate ID returned on page 2 -> must throw schema_error
        return new Response(
          JSON.stringify([
            { id: '00000000-0000-4000-8000-000000000002', task_title: 'T2 dup', status: 'pending', priority: 'normal', updated_at: '2026-12-07T10:01:00Z' },
          ]),
          { status: 200 },
        );
      }
      return new Response('[]', { status: 200 });
    },
  });

  await client.signInStaff('huzy@example.com', 'pw');
  await assert.rejects(
    () => client.fetchReadOnlySnapshot('2026-12-07'),
    (err: unknown) => err instanceof StagingBackendError && err.code === 'schema_error',
  );
});

test('SOD head distinguishes legitimate empty vs permission_denied (RLS 403)', async () => {
  const env = {
    VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
    VITE_SUPABASE_STAGING_ANON_KEY: makeFakeJwt({ role: 'anon', ref: 'plfzlbuoqqxfckslfrev' }),
  };

  const makeClient = (sodStatus: number, sodBody: unknown) =>
    new OaktownStagingReadOnlyClient({
      env,
      fetchImpl: async (input) => {
        const url = new URL(String(input));
        if (url.pathname === '/auth/v1/token') {
          return new Response(JSON.stringify({ access_token: 'tok-sod', expires_in: 3600 }), { status: 200 });
        }
        if (url.pathname === '/auth/v1/user') {
          return new Response(JSON.stringify({ id: 'u-sod', email: 'viewer@example.com' }), { status: 200 });
        }
        if (url.pathname === '/rest/v1/staff_memberships') {
          return new Response(JSON.stringify([{ role: 'viewer', is_active: true }]), { status: 200 });
        }
        if (url.pathname === '/rest/v1/rpc/ops_morning_plan') {
          return new Response(JSON.stringify(sodBody), { status: sodStatus });
        }
        return new Response('[]', { status: 200 });
      },
    });

  const emptyClient = makeClient(200, {
    schema_version: 'oaktown.daily-plan-head.v1',
    work_date: '2026-12-07',
    approval_id: null,
    event: null,
  });
  await emptyClient.signInStaff('viewer@example.com', 'pw');
  const emptySnap = await emptyClient.fetchReadOnlySnapshot('2026-12-07');
  assert.equal(emptySnap.sodHeadStatus, 'empty');
  assert.equal(emptySnap.sodApproval, null);

  const deniedClient = makeClient(403, { message: 'permission denied for function ops_morning_plan' });
  await deniedClient.signInStaff('viewer@example.com', 'pw');
  const deniedSnap = await deniedClient.fetchReadOnlySnapshot('2026-12-07');
  assert.equal(deniedSnap.sodHeadStatus, 'permission_denied');
  assert.equal(deniedSnap.sodApproval, null);
});
