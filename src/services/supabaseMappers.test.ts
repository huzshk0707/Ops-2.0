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
  ALLOWED_STAGING_ORIGIN,
  getStagingEnvConfig,
  OaktownStagingReadOnlyClient,
  StagingBackendError,
  validateSupabaseEndpointUrl,
} from './supabaseClient';
import { getSopById } from './knowledgeCache';

test('Supabase mappers preserve exact V1 UUIDs, persisted task_code vs missing fallback, parent_task_id, assigned_user_id, microsecond updated_at, and synthetic SOP status', () => {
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
      task_code: 'M04',
      parent_task_id: '00000000-0000-4000-8000-000000000010',
      assigned_user_id: 'user-uuid-huzy',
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
  assert.equal(task.code, 'M04');
  assert.equal(task.taskCode, 'M04');
  assert.equal(task.hasPersistedTaskCode, true);
  assert.equal(task.parentTaskId, '00000000-0000-4000-8000-000000000010');
  assert.equal(task.assignedUserId, 'user-uuid-huzy');
  assert.equal(task.rawWorkflowKey, 'renewal_preparation');
  assert.equal(task.rawWaitingOn, 'Gary');
  assert.equal(task.updatedAt, '2026-12-07T12:34:56.789123Z');
  assert.equal(task.waitingOn, 'Garry');
  assert.equal(task.recipientLabel, null); // Never guessed
  assert.equal(task.recordedAmountCents, null); // Never guessed
  assert.equal(task.taskReceiptId, 'rcpt-v1-001');
  assert.equal(task.auditEventCount, 4);
  assert.equal(task.dataSource, 'staging_supabase');
  // Renewals maps to real preview SOP ID (not broken fallback) and marks unverified_suggestion
  assert.equal(task.sopId, 'sop-leases-renewals');
  assert.equal(task.sopSourceStatus, 'unverified_suggestion');
  assert.equal(getSopById(task.sopId).sourceStatus, 'synthetic_preview');

  // Task missing persisted task_code distinguishes non-authoritative fallback clearly
  const codeless = mapSupabaseTask(
    {
      id: 'abcdef12-0000-4000-8000-000000000001',
      task_code: null,
      task_title: 'Follow up with applicant',
      workflow_key: 'leasing_application',
      status: 'open',
      priority: 'normal',
      updated_at: '2026-12-07T12:00:00Z',
    },
    new Map(),
    new Map(),
    new Map(),
  );
  assert.equal(codeless.taskCode, null);
  assert.equal(codeless.hasPersistedTaskCode, false);
  assert.equal(codeless.code, 'REF-ABCDEF12');
  assert.equal(codeless.sopId, 'sop-leasing-pipeline');
  assert.equal(codeless.sopSourceStatus, 'unverified_suggestion');
});

test('Supabase task mapper preserves unknown status/priority/cancelled values and never fabricates EOD work_date', () => {
  const unknownRow = mapSupabaseTask(
    {
      id: '11111111-1111-4111-8111-111111111111',
      task_title: 'Custom status task',
      status: 'needs_legal_review',
      priority: 'critical_custom',
      updated_at: '2026-12-07T10:00:00Z',
      completed_at: '2026-12-07T16:00:00Z',
      intake_details: {
        waiting_on: 'County Clerk',
      },
    },
    new Map(),
    new Map(),
    new Map(),
  );
  assert.equal(unknownRow.rawStatus, 'needs_legal_review');
  assert.equal(unknownRow.statusUnrecognized, true);
  assert.equal(unknownRow.rawPriority, 'critical_custom');
  assert.equal(unknownRow.priorityUnrecognized, true);
  assert.equal(unknownRow.rawWaitingOn, 'County Clerk');
  assert.equal(unknownRow.waitingOn, null); // Unrecognized party not misclassified
  assert.equal(unknownRow.completedAt, '2026-12-07T16:00:00Z');
  assert.equal(unknownRow.eodCompletion, undefined); // Never fabricated from completed_at alone

  // Cancelled V1 row maps safely to non-active deferred and preserves rawStatus='cancelled'
  const cancelledRow = mapSupabaseTask(
    {
      id: '22222222-2222-4222-8222-222222222222',
      task_title: 'Cancelled task',
      status: 'cancelled',
      priority: 'low',
      updated_at: '2026-12-07T10:00:00Z',
    },
    new Map(),
    new Map(),
    new Map(),
  );
  assert.equal(cancelledRow.status, 'deferred');
  assert.equal(cancelledRow.rawStatus, 'cancelled');
  assert.equal(cancelledRow.statusUnrecognized, false);

  // Explicit valid EOD work_date IS preserved
  const validEodRow = mapSupabaseTask(
    {
      id: '33333333-3333-4333-8333-333333333333',
      task_title: 'Completed task with EOD metadata',
      status: 'completed',
      priority: 'high',
      updated_at: '2026-12-07T18:00:00Z',
      completed_at: '2026-12-07T18:00:00Z',
      intake_details: {
        eod: {
          work_date: '2026-12-07',
          completed_by: 'Gary',
          summary: 'Finished inspection photos',
        },
      },
    },
    new Map(),
    new Map(),
    new Map(),
  );
  assert.equal(validEodRow.eodCompletion?.workDate, '2026-12-07');
  assert.equal(validEodRow.eodCompletion?.completedBy, 'Garry');
});

test('mapSupabaseMorningPlanHead parses real V1 event + approval_id + review_proof + event_metadata.plan.rows structure', () => {
  const realV1Response = mapSupabaseMorningPlanHead({
    schema_version: 'oaktown.daily-plan-head.v1',
    work_date: '2026-12-07',
    approval_id: 'ev-plan-123',
    event: {
      id: 'ev-plan-123',
      entity_type: 'morning_plan',
      event_type: 'morning_plan_approved_v1',
      occurred_at: '2026-12-07T14:05:00.123456Z',
      review_proof: {
        schema_version: 'oaktown.sod-review.v1',
        channel: 'native_staff_review',
        event_id: 'ev-plan-123',
        request_id: 'req-sod-999',
        reviewer_id: 'reviewer-uuid-huzy',
        reviewed_at: '2026-12-07T14:05:00.123456Z',
        content_hash: 'a'.repeat(64),
      },
      event_metadata: {
        work_date: '2026-12-07',
        plan: {
          rows: [
            { id: 'task-1', type: 'task' },
            { id: 'task-2', type: 'task' },
            { id: 'plan-note-1', type: 'planning' },
          ],
        },
      },
    },
  });

  assert.ok(realV1Response);
  assert.equal(realV1Response.schemaVersion, 'oaktown.sod-review.v1');
  assert.equal(realV1Response.workDate, '2026-12-07');
  assert.equal(realV1Response.reviewer, 'reviewer-uuid-huzy');
  assert.equal(realV1Response.contentHash, 'a'.repeat(64));
  assert.equal(realV1Response.eventId, 'ev-plan-123');
  assert.equal(realV1Response.requestId, 'req-sod-999');
  assert.deepEqual(realV1Response.approvedQueueIds, ['task-1', 'task-2']);
  assert.equal(realV1Response.intakeReviewedCount, 1);

  // Legitimate empty head returns null
  assert.equal(
    mapSupabaseMorningPlanHead({
      schema_version: 'oaktown.daily-plan-head.v1',
      work_date: '2026-12-07',
      approval_id: null,
      event: null,
    }),
    null,
  );
});

test('mapSupabaseEvents reads activity.work_date, preserves label, enforces performer attribution, and validates minutes', () => {
  const mappedEvents = mapSupabaseEvents(
    [
      {
        id: 'ev-1',
        entity_type: 'ops_task',
        entity_id: 'task-1',
        event_type: 'task_work_recorded',
        occurred_at: '2026-12-07T19:00:00Z',
        event_metadata: {
          activity: {
            work_date: '2026-12-07',
            label: '412 Maple Crest #3B · Ledger check',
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
        entity_id: 'task-1',
        event_type: 'reviewed_activity',
        occurred_at: '2026-12-07T19:30:00Z',
        event_metadata: {
          work_date: '2026-12-07',
          activity: {
            summary: 'Walked property',
            minutes: 99999, // Invalid out-of-range minutes rejected to null
            duration_basis: 'reported',
            completed_by: 'Gary',
          },
        },
      },
    ],
    new Map(),
  );
  assert.equal(mappedEvents.auditEvents.length, 2);
  assert.equal(mappedEvents.activities.length, 2);
  assert.equal(mappedEvents.activities[0].workDate, '2026-12-07');
  assert.equal(mappedEvents.activities[0].label, '412 Maple Crest #3B · Ledger check');
  assert.equal(mappedEvents.activities[0].minutes, 15);
  assert.equal(mappedEvents.activities[1].performer, 'Garry');
  assert.equal(mappedEvents.activities[1].minutes, null);
});

test('Staging URL validation permits ONLY plfzlbuoqqxfckslfrev and rejects production, arbitrary hosts, HTTP, and credentials', () => {
  assert.equal(validateSupabaseEndpointUrl(ALLOWED_STAGING_ORIGIN).valid, true);
  const prod = validateSupabaseEndpointUrl('https://wjdzaexhhjsjtdgxivyw.supabase.co');
  assert.equal(prod.valid, false);
  if (!prod.valid) assert.equal(prod.code, 'production_blocked');

  assert.equal(validateSupabaseEndpointUrl('https://staging-demo.supabase.co').valid, false);
  assert.equal(validateSupabaseEndpointUrl('http://plfzlbuoqqxfckslfrev.supabase.co').valid, false);
  assert.equal(validateSupabaseEndpointUrl('https://user:pass@plfzlbuoqqxfckslfrev.supabase.co').valid, false);
  assert.equal(validateSupabaseEndpointUrl('javascript:alert(1)').valid, false);

  const unconfigured = getStagingEnvConfig({});
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.hostVerified, false);
  assert.equal(unconfigured.liveEnabled, false);
});

test('Staging Read-Only Client verifies staff_memberships, blocks inactive staff, enforces read-only guard, and loads snapshot cleanly', async () => {
  const env = {
    VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
    VITE_SUPABASE_STAGING_ANON_KEY: 'sb_publishable_test_key',
  };

  // 1. Inactive staff member must fail closed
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
  const activeClient = new OaktownStagingReadOnlyClient({
    env,
    fetchImpl: async (input) => {
      const url = String(input);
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
              parent_task_id: null,
              assigned_user_id: 'user-1',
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
              id: 'apr-1',
              occurred_at: '2026-12-07T13:00:00Z',
              review_proof: {
                schema_version: 'oaktown.sod-review.v1',
                reviewer_id: 'Huzy',
                reviewed_at: '2026-12-07T13:00:00Z',
                content_hash: 'hash-123',
              },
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
  assert.equal(snapshot.tasks[0].taskCode, 'STG-101');
  assert.equal(snapshot.tasks[0].hasPersistedTaskCode, true);
  assert.equal(snapshot.tasks[0].propertyLabel, '100 Staging Way');
  assert.equal(snapshot.diagnostics.ops_tasks.status, 'complete');
  assert.equal(snapshot.diagnostics.renewal_cases.status, 'empty');
  assert.equal(snapshot.sodHeadStatus, 'approved');
  assert.equal(snapshot.sodApproval?.contentHash, 'hash-123');

  // Verify read-only write guard always blocks writes
  assert.throws(
    () => activeClient.assertReadOnlyWriteBlocked('ops_task_update_v1'),
    (err: unknown) => err instanceof StagingBackendError && err.code === 'write_blocked_readonly',
  );
});
