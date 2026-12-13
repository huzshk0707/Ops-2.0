import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapSupabaseEvents,
  mapSupabaseMorningPlanHead,
  mapSupabaseProperty,
  mapSupabaseRenewal,
  mapSupabaseTask,
  mapSupabaseUnit,
  normalizeStaffSpelling,
} from './supabaseMappers';
import {
  getStagingEnvConfig,
  OaktownStagingReadOnlyClient,
  StagingBackendError,
  validateSupabaseEndpointUrl,
} from './supabaseClient';

test('Supabase mappers preserve exact V1 UUIDs, microsecond updated_at, Garry spelling, and blank unknown fields', () => {
  const prop = mapSupabaseProperty({
    id: 'prop-uuid-1',
    street_address: '412 Maple Crest Ave',
    city: 'Louisville',
    state: 'KY',
    postal_code: '40204',
  });
  const unit = mapSupabaseUnit({
    id: 'unit-uuid-1',
    property_id: 'prop-uuid-1',
    unit_code: '3B',
    unit_label: 'Unit 3B',
    managed_by: 'Gary',
  });
  assert.equal(unit.managedBy, 'Garry');
  assert.equal(normalizeStaffSpelling('Waiting on Gary for photos'), 'Waiting on Garry for photos');

  const task = mapSupabaseTask(
    {
      id: '00000000-0000-4000-8000-000000000099',
      task_code: 'OPS-9001',
      property_id: prop.id,
      unit_id: unit.id,
      renewal_case_id: 'ren-uuid-1',
      workflow_key: 'renewal_preparation',
      task_title: 'Verify lease renewal offer',
      status: 'waiting',
      priority: 'urgent',
      assigned_label: 'Huzy',
      due_at: '2026-12-07T18:00:00Z',
      updated_at: '2026-12-07T12:34:56.789123Z',
      intake_details: {
        next_action: 'Confirm Leslie sign-off',
        waiting_on: 'Gary',
        receipt_id: 'rcpt-v1-001',
      },
    },
    new Map([[prop.id, prop]]),
    new Map([[unit.id, unit]]),
    new Map([['00000000-0000-4000-8000-000000000099', 4]]),
  );

  assert.equal(task.id, '00000000-0000-4000-8000-000000000099');
  assert.equal(task.code, 'OPS-9001');
  assert.equal(task.updatedAt, '2026-12-07T12:34:56.789123Z');
  assert.equal(task.waitingOn, 'Garry');
  assert.equal(task.recipientLabel, null); // Never guessed
  assert.equal(task.recordedAmountCents, null); // Never guessed
  assert.equal(task.taskReceiptId, 'rcpt-v1-001');
  assert.equal(task.auditEventCount, 4);
  assert.equal(task.dataSource, 'staging_supabase');

  const renewal = mapSupabaseRenewal(
    {
      id: 'ren-uuid-1',
      property_id: prop.id,
      unit_id: unit.id,
      action_owner_label: 'Leslie',
      recorded_end: '2026-12-31',
      is_applicable: true,
    },
    new Map([[prop.id, prop]]),
    new Map([[unit.id, unit]]),
    [task],
    '2026-12-07',
  );
  assert.ok(renewal);
  assert.equal(renewal.daysRemaining, 24);
  assert.equal(renewal.status, 'Owner review (Leslie)');
  assert.equal(renewal.linkedTaskId, task.id);

  const sod = mapSupabaseMorningPlanHead({
    schema_version: 'oaktown.daily-plan-head.v1',
    work_date: '2026-12-07',
    approval_id: 'apr-uuid-77',
    event: {
      event_id: 'apr-uuid-77',
      work_date: '2026-12-07',
      approved_at: '2026-12-07T14:00:00Z',
      reviewer_label: 'Huzy',
      content_hash: 'abcdef123456',
      task_ids: [task.id],
    },
  });
  assert.ok(sod);
  assert.equal(sod.schemaVersion, 'oaktown.sod-review.v1');
  assert.equal(sod.contentHash, 'abcdef123456');

  const mappedEvents = mapSupabaseEvents(
    [
      {
        id: 'ev-1',
        entity_type: 'ops_task',
        entity_id: task.id,
        event_type: 'reviewed_activity',
        occurred_at: '2026-12-07T19:00:00Z',
        event_metadata: {
          work_date: '2026-12-07',
          activity: {
            summary: 'Verified ledger dates',
            minutes: 15,
            duration_basis: 'reported',
            completed_by: 'Huzy',
          },
        },
      },
      {
        id: 'ev-2',
        entity_type: 'ops_task',
        entity_id: task.id,
        event_type: 'reviewed_activity',
        occurred_at: '2026-12-07T19:30:00Z',
        event_metadata: {
          work_date: '2026-12-07',
          activity: {
            summary: 'Walked property',
            minutes: 25,
            duration_basis: 'reported',
            completed_by: 'Gary',
          },
        },
      },
    ],
    new Map([[task.id, task]]),
  );
  assert.equal(mappedEvents.auditEvents.length, 2);
  assert.equal(mappedEvents.activities.length, 2);
  assert.equal(mappedEvents.activities[1].performer, 'Garry');
});

test('Staging URL validation rejects non-HTTPS, embedded credentials, and malformed URLs', () => {
  assert.equal(validateSupabaseEndpointUrl('https://staging-demo.supabase.co').valid, true);
  assert.equal(validateSupabaseEndpointUrl('http://insecure.example.com').valid, false);
  assert.equal(validateSupabaseEndpointUrl('https://user:pass@staging.supabase.co').valid, false);
  assert.equal(validateSupabaseEndpointUrl('javascript:alert(1)').valid, false);

  const unconfigured = getStagingEnvConfig({});
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.liveEnabled, false);
});

test('Staging Read-Only Client verifies staff_memberships, blocks inactive staff, enforces read-only guard, and loads snapshot cleanly', async () => {
  const env = {
    VITE_SUPABASE_STAGING_URL: 'https://staging-oaktown.supabase.co',
    VITE_SUPABASE_STAGING_ANON_KEY: 'sb_publishable_test_key',
  };

  // 1. Inactive staff member must fail closed (never grant access or fall back to demo)
  const inactiveClient = new OaktownStagingReadOnlyClient({
    env,
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.includes('/auth/v1/token')) {
        return new Response(JSON.stringify({ access_token: 'tok-1', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-99', email: 'inactive@example.com' }), { status: 200 });
      }
      if (url.includes('/rest/v1/staff_memberships')) {
        return new Response(JSON.stringify([{ role: 'editor', is_active: false }]), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    },
  });

  await assert.rejects(
    () => inactiveClient.signInStaff('inactive@example.com', 'secret'),
    (err: unknown) => err instanceof StagingBackendError && err.code === 'inactive_staff',
  );
  assert.equal(inactiveClient.getSession(), null);

  // 2. Active staff member authenticates and reads Staging snapshot strictly read-only
  const methodsSeen: string[] = [];
  const activeClient = new OaktownStagingReadOnlyClient({
    env,
    fetchImpl: async (input, init) => {
      const url = String(input);
      methodsSeen.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`);
      if (url.includes('/auth/v1/token')) {
        return new Response(JSON.stringify({ access_token: 'tok-active', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-1', email: 'huzy@example.com' }), { status: 200 });
      }
      if (url.includes('/rest/v1/staff_memberships')) {
        return new Response(JSON.stringify([{ role: 'admin', is_active: true }]), { status: 200 });
      }
      if (url.includes('/rest/v1/ops_tasks')) {
        return new Response(
          JSON.stringify([
            {
              id: 'task-staging-1',
              task_code: 'STG-101',
              property_id: 'prop-1',
              unit_id: 'unit-1',
              task_title: 'Staging ledger check',
              status: 'pending',
              priority: 'urgent',
              updated_at: '2026-12-07T10:00:00.000001Z',
              intake_details: { next_action: 'Check REI Hub' },
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('/rest/v1/properties')) {
        return new Response(JSON.stringify([{ id: 'prop-1', street_address: '100 Staging Way' }]), { status: 200 });
      }
      if (url.includes('/rest/v1/units')) {
        return new Response(JSON.stringify([{ id: 'unit-1', property_id: 'prop-1', unit_label: 'Apt 2' }]), { status: 200 });
      }
      if (url.includes('/rest/v1/renewal_cases')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/rest/v1/ops_events')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/rest/v1/rpc/ops_morning_plan')) {
        return new Response(
          JSON.stringify({
            schema_version: 'oaktown.daily-plan-head.v1',
            work_date: '2026-12-07',
            approval_id: 'apr-1',
            event: {
              event_id: 'apr-1',
              work_date: '2026-12-07',
              approved_at: '2026-12-07T13:00:00Z',
              reviewer_label: 'Huzy',
              content_hash: 'hash-123',
            },
          }),
          { status: 200 },
        );
      }
      return new Response('[]', { status: 200 });
    },
  });

  const session = await activeClient.signInStaff('huzy@example.com', 'password123');
  assert.equal(session.staffRole, 'admin');
  assert.equal(session.mode, 'staging_readonly');

  const snapshot = await activeClient.fetchReadOnlySnapshot('2026-12-07');
  assert.equal(snapshot.tasks.length, 1);
  assert.equal(snapshot.tasks[0].id, 'task-staging-1');
  assert.equal(snapshot.tasks[0].propertyLabel, '100 Staging Way');
  assert.equal(snapshot.properties.length, 1);
  assert.equal(snapshot.units.length, 1);
  assert.equal(snapshot.sodApproval?.contentHash, 'hash-123');

  // Verify read-only write guard always blocks writes
  assert.throws(
    () => activeClient.assertReadOnlyWriteBlocked('ops_task_update_v1'),
    (err: unknown) => err instanceof StagingBackendError && err.code === 'write_blocked_readonly',
  );

  // Verify RLS denial fails closed without synthetic fallback
  const rlsClient = new OaktownStagingReadOnlyClient({
    env,
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.includes('/auth/v1/token')) {
        return new Response(JSON.stringify({ access_token: 'tok-2', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-2', email: 'viewer@example.com' }), { status: 200 });
      }
      if (url.includes('/rest/v1/staff_memberships')) {
        return new Response(JSON.stringify([{ role: 'viewer', is_active: true }]), { status: 200 });
      }
      return new Response(JSON.stringify({ message: 'permission denied for table ops_tasks' }), { status: 403 });
    },
  });
  await rlsClient.signInStaff('viewer@example.com', 'password123');
  await assert.rejects(
    () => rlsClient.fetchReadOnlySnapshot('2026-12-07'),
    (err: unknown) => err instanceof StagingBackendError && err.code === 'rls_denied',
  );
});
