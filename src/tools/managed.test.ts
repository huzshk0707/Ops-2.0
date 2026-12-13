import test from 'node:test';
import assert from 'node:assert/strict';
import { toolSession, MANAGED_TOOLS_AVAILABLE, complete } from './managed';
import {
  OaktownStagingReadOnlyClient,
  ALLOWED_STAGING_ORIGIN,
  type StagingReadOnlySnapshot,
  guardStagingRequest,
} from '../services/supabaseClient';

const actor = crypto.randomUUID(),
  id = crypto.randomUUID(),
  version = '2026-01-01T01:01:01.000001+00:00';
const form = {
  street_address: 'Test',
  city: 'Example',
  state: 'KY',
  unit: '',
  landlord_entity: '',
  postal_code: '40001',
  tenant: '',
};
const snap = {
  properties: [{ id }],
  units: [],
  cases: [{ id }],
  diagnostics: Object.fromEntries(
    ['ops_tasks', 'properties', 'units', 'renewal_cases', 'ops_events'].map((k) => [
      k,
      { status: 'complete' },
    ]),
  ),
} as unknown as StagingReadOnlySnapshot;
async function fixture(
  role = 'editor',
  mode: 'staging_readonly' | 'staging_write_test' = 'staging_write_test',
  fault = '',
) {
  const state = { writes: 0, denied: false, proof: null as any, changed: false };
  const client = new OaktownStagingReadOnlyClient({
    env: {
      VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
      VITE_SUPABASE_STAGING_ANON_KEY:
        'e30.' +
        Buffer.from(JSON.stringify({ role: 'anon', ref: 'plfzlbuoqqxfckslfrev' })).toString('base64url') +
        '.mock',
      VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED: 'true',
    },
    fetchImpl: async (url, o) => {
      assert.ok(String(url).startsWith(ALLOWED_STAGING_ORIGIN + '/'));
      assert.equal(o?.redirect, 'error');
      const name = new URL(String(url)).pathname.split('/').pop(),
        body = JSON.parse(String(o?.body ?? '{}'));
      const json = Response.json;
      switch (name) {
        case 'token':
          return json({ access_token: 'fixture', expires_in: fault === 'expiry' ? 0 : 3600 });
        case 'user':
          return json({ id: actor });
        case 'staff_memberships':
          return json([{ role, is_active: true }]);
        case 'ops_directory_snapshot':
          if (fault === 'read-lost' && state.writes) throw TypeError('offline');
          return json({
            properties: [{ id, ...form, updated_at: version.replace('000001', '000002') }],
            units: [],
            addressees: [],
            people: [],
            parties: [],
            leases: [],
            tenancies: [],
            bookings: [],
            propertyAliases: [],
            unitAliases: [],
          });
        case 'ops_lease_references':
          return json({ code: 'PGRST202' }, { status: 404 });
        case 'ops_tool_review': {
          if (body.p_action === 'receipt')
            return json(fault === 'forged' ? { ...state.proof, actor_id: 'other' } : state.proof);
          if (body.p_action === 'preview') return json({ preview_token: 'test' });
          state.writes++;
          if (fault === '42501' || fault === '40001') return json({ code: fault }, { status: 400 });
          if (body.p_action === 'property') assert.equal(body.p_input.p_expected_updated_at, version);
          state.proof = {
            schema_version: 'oaktown.tool-receipt.v1',
            actor_id: actor,
            operation: body.p_action,
            request_ref: body.p_request_ref,
            result: { id, updated_at: version.replace('000001', '000002') },
          };
          if (fault === 'lost') throw TypeError('offline');
          return json(state.proof);
        }
        case 'ops_renewal_history':
          return json([
            { id, entity_type: 'renewal_case', entity_id: id, event_type: 'renewal_progress_updated' },
          ]);
        case 'ops_bill_reminders':
          return json({ rules: [], occurrences: [], can_edit: true });
        case 'ops_tasks':
          return json([{ task_code: 'W09', task_title: 'Test', priority: 'normal' }]);
        default:
          throw Error(String(name));
      }
    },
  });
  await client.signInStaffForMode('fixture@example.invalid', 'example', mode);
  const tools = toolSession(client, snap, {
    directoryChanged() {
      state.changed = true;
    },
    denied() {
      state.denied = true;
    },
    imported() {},
    priority: () => false,
  });
  return { tools, state, client, save: () => tools.saveProperty(id, version, form, form) };
}
test('4A gates are closed, including direct read-only POST, partial and legacy data', () => {
  assert.equal(MANAGED_TOOLS_AVAILABLE, false);
  assert.equal(
    guardStagingRequest({
      origin: ALLOWED_STAGING_ORIGIN,
      path: '/rest/v1/rpc/ops_tool_review',
      hasAccessToken: true,
      method: 'POST',
      body: { p_action: 'property', p_request_ref: id, p_input: {}, p_reviewed: true },
    }).allowed,
    false,
  );
  for (const bad of [
    { status: 'partial' },
    { status: 'complete', legacyFallbackUsed: true },
    { status: 'complete', truncated: true },
  ]) {
    const x = structuredClone(snap);
    Object.assign(x.diagnostics.ops_tasks, bad);
    assert.equal(complete(x), false);
  }
});
test('4A lost committed response reconciles once by actor, exact version, UUID and independent directory', async () => {
  const f = await fixture('editor', 'staging_write_test', 'lost');
  assert.equal((await f.tools.connect()).references, undefined);
  await f.save();
  assert.equal(f.state.writes, 1);
  assert.ok(f.state.changed);
  f.client.invalidateInFlight();
  await assert.rejects(f.save(), /expired/);
});
test('4A readonly Editor and write-mode Viewer cannot write or queue', async () => {
  for (const f of [await fixture('editor', 'staging_readonly'), await fixture('viewer')]) {
    await assert.rejects(f.save());
    assert.equal(f.state.writes, 0);
    assert.equal(f.tools.bridge.priority('Test'), false);
    assert.equal(((await f.tools.bridge.api('/rest/v1/rpc/ops_bill_reminders')) as any).can_edit, false);
  }
});
test('4A 42501, 40001, forged proof and expired session never claim success', async () => {
  for (const fault of ['42501', '40001', 'forged', 'expiry']) {
    const f = await fixture('editor', 'staging_write_test', fault);
    await assert.rejects(f.save());
    assert.equal(f.state.changed, false);
    assert.equal(f.state.denied, fault === '42501');
    if (fault === 'forged') {
      await assert.rejects(f.save());
      assert.equal(f.state.writes, 1);
    }
  }
});
test('4A iframe requests translate to scoped history, reminder, import and independent task reads', async () => {
  const { tools, state } = await fixture();
  const api = tools.bridge.api,
    post = (data: any) => ({ method: 'POST', body: JSON.stringify(data) });
  await api('/rest/v1/ops_events', post({ actor_id: actor, entity_id: id, event_metadata: {} }));
  assert.equal(((await api('/rest/v1/ops_events?id=eq.' + id)) as any)[0].id, id);
  await api('/rest/v1/rpc/ops_bill_reminder_record', post({ p_note: 'Test' }));
  const path = '/rest/v1/rpc/ops_master_backlog_import';
  await api(path, post({ p_mode: 'preview' }));
  await api(
    path,
    post({
      p_mode: 'save',
      p_reviewed: true,
      p_preview_token: 'test',
      p_manifest: { entries: [{ task_code: 'W09', task_title: 'Test', priority: 'normal' }] },
    }),
  );
  await api('/rest/v1/ops_tasks?');
  assert.equal(state.writes, 3);
  await assert.rejects(api('/rest/v1/rpc/unapproved', post({})));
});

test('5A confirmed receipt followed by lost directory read holds the session until reconciliation', async () => {
  const f = await fixture('editor', 'staging_write_test', 'read-lost');
  await f.tools.connect();
  await assert.rejects(f.save(), /Save unverified.*Request [0-9a-f-]{36}/);
  await assert.rejects(f.save(), /Refresh and review history/);
  assert.equal(f.state.writes, 1);
  assert.equal(f.state.changed, false);
});
