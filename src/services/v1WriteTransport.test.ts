import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPersonalEodReport } from '../domain/opsEngine';
import type {
  PlanApprovalReceiptResponseV1,
  PlanReviewV1,
} from '../domain/v1Contracts';
import { validateOperatingModeTransition } from '../domain/v1Parity';
import {
  guardStagingRequest,
  OaktownStagingReadOnlyClient,
  STAGING_WRITE_TEST_DEFAULT_ENABLED,
  StagingBackendError,
} from './supabaseClient';
import {
  buildFocusActionIntakePayload,
  buildMorningPlanDraftV1,
  buildTaskIntakeCreatePayload,
  buildTaskUpdateV1Changes,
  buildWorkActivityIntakePayload,
  OaktownReviewedWriteTransport,
} from './v1WriteTransport';
import type { OpsTask, WorkActivityEvent } from '../types/ops';

const STAGING_URL = 'https://plfzlbuoqqxfckslfrev.supabase.co';
const ANON_KEY = 'sb_publishable_fictional_staging_test_key_0000000001';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const TASK_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const PROPOSAL_ID = '44444444-4444-4444-8444-444444444444';
const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const PLAN_ID = '66666666-6666-4666-8666-666666666666';

function jsonResponse(body: unknown, status = 200, extra?: Partial<Response>): Response {
  const res = new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      Object.defineProperty(res, k, { value: v, configurable: true });
    }
  }
  return res;
}

function makeSampleTask(overrides: Partial<OpsTask> = {}): OpsTask {
  return {
    id: TASK_ID,
    code: 'OAK-101',
    taskCode: 'OAK-101',
    title: 'Verify Maple Court Unit 2B deposit report',
    nextAction: 'Confirm cleared funds in REI Hub before drafting notice',
    priorityLevel: 2,
    rawPriority: 'high',
    status: 'in_progress',
    rawStatus: 'in_progress',
    workflowModule: 'notices',
    propertyLabel: 'Maple Court',
    unitLabel: 'Unit 2B',
    recipientLabel: null,
    recordedAmountCents: null,
    dueDate: '2026-12-15',
    followUpDate: null,
    assignedLabel: 'Huzy',
    notes: 'Fictional test record',
    waitingOn: null,
    waitingSinceHours: null,
    blockedReason: null,
    updatedAt: '2026-12-12T18:00:00.123456Z',
    elapsedSeconds: 0,
    externalLinks: [],
    sourceNote: 'Synthetic test fixture',
    sopId: 'sop-notices-delinquency',
    archived: false,
    archivedAt: null,
    ...overrides,
  };
}

async function createAuthenticatedTransport(options: {
  role?: 'admin' | 'editor' | 'viewer';
  isActive?: boolean;
  writeTestEnabled?: boolean;
  signInMode?: 'staging_readonly' | 'staging_write_test';
  onRequest: (url: string, init: RequestInit | undefined, parsedBody: unknown) => Promise<Response> | Response;
}): Promise<{
  client: OaktownStagingReadOnlyClient;
  transport: OaktownReviewedWriteTransport;
}> {
  const role = options.role ?? 'editor';
  const isActive = options.isActive ?? true;
  const writeTestEnabled = options.writeTestEnabled ?? true;
  const signInMode = options.signInMode ?? 'staging_write_test';

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/auth/v1/token')) {
      return jsonResponse({
        access_token: 'mock-access-token',
        expires_in: 3600,
        user: { id: USER_ID, email: `${role}.test@oaktown-fictional.example` },
      });
    }
    if (url.includes('/auth/v1/user')) {
      return jsonResponse({
        id: USER_ID,
        email: `${role}.test@oaktown-fictional.example`,
      });
    }
    if (url.includes('/rest/v1/staff_memberships')) {
      return jsonResponse([
        {
          user_id: USER_ID,
          role,
          is_active: isActive,
          display_name: `Test ${role}`,
        },
      ]);
    }
    if (url.includes('/auth/v1/logout')) {
      return new Response(null, { status: 204 });
    }
    const parsedBody =
      typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : undefined;
    return options.onRequest(url, init, parsedBody);
  };

  const client = new OaktownStagingReadOnlyClient({
    env: {
      VITE_SUPABASE_STAGING_URL: STAGING_URL,
      VITE_SUPABASE_STAGING_ANON_KEY: ANON_KEY,
      VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED: writeTestEnabled ? 'true' : 'false',
    },
    fetchImpl: mockFetch,
  });
  await client.signInStaffForMode(`${role}.test@oaktown-fictional.example`, 'fictional-pass', signInMode);
  const transport = new OaktownReviewedWriteTransport(client);
  return { client, transport };
}

test('1. Default-off Staging Write-Test gate and hard-disabled Live Operations', () => {
  assert.equal(STAGING_WRITE_TEST_DEFAULT_ENABLED, false);
  assert.equal(validateOperatingModeTransition('staging_write_test').allowed, false);
  assert.equal(
    validateOperatingModeTransition('staging_write_test', { writeTestEnabled: false }).allowed,
    false,
  );
  assert.equal(
    validateOperatingModeTransition('staging_write_test', { writeTestEnabled: true }).allowed,
    true,
  );
  assert.equal(
    validateOperatingModeTransition('live_operations', { writeTestEnabled: true }).allowed,
    false,
  );
});

test('2. Read-only session is never silently promoted and Viewer role is denied client-side & server-side (42501)', async () => {
  // 2a. Read-only session cannot execute write transport
  const { transport: roTransport } = await createAuthenticatedTransport({
    role: 'editor',
    writeTestEnabled: true,
    signInMode: 'staging_readonly',
    onRequest: () => {
      throw new Error('Network should NOT be called for a read-only session');
    },
  });
  const roResult = await roTransport.executeTaskSetArchived(makeSampleTask(), true);
  assert.equal(roResult.status, 'failed');
  assert.equal(roResult.errorCode, 'write_blocked_readonly');
  assert.equal(roResult.readbackVerified, false);

  // 2b. Viewer role denied client-side
  const { transport: viewerTransport } = await createAuthenticatedTransport({
    role: 'viewer',
    writeTestEnabled: true,
    signInMode: 'staging_write_test',
    onRequest: () => {
      throw new Error('Client role check should stop Viewer before RPC call');
    },
  });
  const viewerClientResult = await viewerTransport.executeTaskSetArchived(makeSampleTask(), true);
  assert.equal(viewerClientResult.status, 'failed');
  assert.equal(viewerClientResult.errorCode, 'editor_role_required');

  // 2c. Viewer role denied server-side with PostgreSQL 42501 -> rls_denied
  const { transport: viewerServerProbe } = await createAuthenticatedTransport({
    role: 'viewer',
    writeTestEnabled: true,
    signInMode: 'staging_write_test',
    onRequest: () =>
      jsonResponse({ code: '42501', message: 'Editor or Admin role required' }, 403),
  });
  const viewerServerResult = await viewerServerProbe.executeTaskSetArchived(makeSampleTask(), true, {
    allowServerRoleProbe: true,
  });
  assert.equal(viewerServerResult.status, 'failed');
  assert.equal(viewerServerResult.errorCode, 'rls_denied');
});

test('3. Network boundary: blocks production host, direct table writes, OAuth/MCP agent actions, and HTTP redirects', async () => {
  // Production host blocked
  const prodGuard = guardStagingRequest({
    origin: 'https://wjdzaexhhjsjtdgxivyw.supabase.co',
    path: '/rest/v1/rpc/ops_task_update_v1',
    method: 'POST',
    hasAccessToken: true,
    mode: 'staging_write_test',
  });
  assert.equal(prodGuard.allowed, false);
  if (!prodGuard.allowed) assert.equal(prodGuard.code, 'production_blocked');

  // Direct table write blocked even in staging_write_test
  const directGuard = guardStagingRequest({
    origin: STAGING_URL,
    path: `/rest/v1/ops_tasks?id=eq.${TASK_ID}`,
    method: 'PATCH',
    hasAccessToken: true,
    mode: 'staging_write_test',
  });
  assert.equal(directGuard.allowed, false);
  if (!directGuard.allowed) assert.equal(directGuard.code, 'write_blocked_readonly');

  // Agent / OAuth ops_morning_plan actions blocked
  for (const forbidden of ['submit', 'configure', 'capabilities', 'consent']) {
    const agentGuard = guardStagingRequest({
      origin: STAGING_URL,
      path: '/rest/v1/rpc/ops_morning_plan',
      method: 'POST',
      body: { action: forbidden, payload: {} },
      hasAccessToken: true,
      mode: 'staging_write_test',
    });
    assert.equal(agentGuard.allowed, false);
    if (!agentGuard.allowed) assert.equal(agentGuard.code, 'write_blocked_readonly');
  }

  // Redirect fail-closed check (HTTP 302 / response.redirected)
  const { transport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: () =>
      jsonResponse({ ok: true }, 302, {
        redirected: true,
        url: 'https://evil.example.com/steal',
      }),
  });
  const redirectResult = await transport.executeTaskSetArchived(makeSampleTask(), true);
  assert.equal(redirectResult.status, 'failed');
  assert.equal(redirectResult.errorCode, 'redirect_blocked');
  assert.equal(redirectResult.readbackVerified, false);
});

test('4. Partial / truncated snapshot blocks reviewed writes fail-closed', async () => {
  const { transport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: () => {
      throw new Error('Should not execute write when snapshotPartial is true');
    },
  });
  const res = await transport.executeTaskUpdateV1(
    makeSampleTask(),
    { title: 'Updated title' },
    { snapshotPartial: true },
  );
  assert.equal(res.status, 'failed');
  assert.equal(res.errorCode, 'partial_snapshot_blocked');
  assert.equal(res.readbackVerified, false);
});

test('5. ops_task_update_v1: exact 12-key payload, readback verification, 40001 conflict, mismatch, and timeout reconciliation', async () => {
  const task = makeSampleTask();
  const changes = buildTaskUpdateV1Changes(task, {
    title: 'Updated Maple Court Unit 2B check',
    notes: 'Verified deposit slip',
  });
  assert.equal(Object.keys(changes).length, 12);

  // Archived task cannot be edited
  assert.throws(
    () => buildTaskUpdateV1Changes(makeSampleTask({ archived: true }), { title: 'Nope' }),
    (err: unknown) => err instanceof StagingBackendError && err.code === 'validation_failed',
  );

  // 5a. Verified save + independent readback
  const newUpdatedAt = '2026-12-12T18:05:00.654321Z';
  let capturedBody: Record<string, unknown> | null = null;
  let reviewedVersion = task.updatedAt;
  const { transport: okTransport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url, _init, body) => {
      if (url.includes('/rpc/ops_task_update_v1')) {
        capturedBody = body as Record<string, unknown>;
        return jsonResponse({
          task_id: TASK_ID,
          updated_at: newUpdatedAt,
          status: 'in_progress',
          property_id: null,
          unit_id: null,
          lease_id: null,
          renewal_case_id: null,
        });
      }
      if (url.includes('/rest/v1/ops_tasks')) {
        return jsonResponse([
          {
            id: TASK_ID,
            task_code: 'OAK-101',
            task_title: 'Updated Maple Court Unit 2B check',
            status: 'in_progress',
            priority: 'high',
            due_at: '2026-12-15T12:00:00Z',
            assigned_label: 'Huzy',
            property_id: null,
            unit_id: null,
            lease_id: null,
            renewal_case_id: null,
            notes: 'Verified deposit slip',
            intake_details: {
              next_action: task.nextAction,
              due: { date: '2026-12-15', time: null, timezone: 'America/New_York' },
            },
            updated_at: newUpdatedAt,
            archived_at: null,
          },
        ]);
      }
      if (url.includes('/rest/v1/ops_events')) {
        return jsonResponse([
          {
            id: EVENT_ID,
            entity_type: 'task',
            entity_id: TASK_ID,
            event_type: 'task_updated_from_today',
            actor_id: USER_ID,
            occurred_at: newUpdatedAt,
            summary: 'Updated 2 fields',
            event_metadata: { reviewed_version: reviewedVersion },
          },
        ]);
      }
      return jsonResponse({}, 404);
    },
  });

  const okRes = await okTransport.executeTaskUpdateV1(task, {
    title: 'Updated Maple Court Unit 2B check',
    notes: 'Verified deposit slip',
  });
  assert.equal(okRes.status, 'verified');
  assert.equal(okRes.readbackVerified, true);
  assert.equal(okRes.serverIdempotent, false);
  assert.equal(okRes.auditEventId, EVENT_ID);
  assert.ok(capturedBody);
  assert.equal(
    Object.keys((capturedBody as unknown as { p_changes: Record<string, unknown> }).p_changes).length,
    12,
  );

  // Same task, event kind and actor, but a different reviewed microsecond.
  reviewedVersion = '2026-12-12T18:00:00.123455Z';
  const priorEvent = await okTransport.executeTaskUpdateV1(task, {
    title: 'Updated Maple Court Unit 2B check',
    notes: 'Verified deposit slip',
  });
  assert.equal(priorEvent.status, 'readback_mismatch');
  assert.equal(priorEvent.readbackVerified, false);

  // 5b. Stale microsecond version 40001 -> conflict_stale_version
  const { transport: conflictTransport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: () =>
      jsonResponse({ code: '40001', message: 'Task changed on server since last load' }, 409),
  });
  const conflictRes = await conflictTransport.executeTaskUpdateV1(task, { notes: 'Conflict edit' });
  assert.equal(conflictRes.status, 'failed');
  assert.equal(conflictRes.errorCode, 'conflict_stale_version');

  // 5c. Readback mismatch (missing audit event) NEVER claims Saved
  const { transport: mismatchTransport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url) => {
      if (url.includes('/rpc/ops_task_update_v1')) {
        return jsonResponse({
          task_id: TASK_ID,
          updated_at: newUpdatedAt,
          status: 'in_progress',
          property_id: null,
          unit_id: null,
          lease_id: null,
          renewal_case_id: null,
        });
      }
      if (url.includes('/rest/v1/ops_tasks')) {
        return jsonResponse([
          {
            id: TASK_ID,
            task_title: 'Updated Maple Court Unit 2B check',
            status: 'in_progress',
            priority: 'high',
            assigned_label: 'Huzy',
            notes: 'Verified deposit slip',
            intake_details: {
              next_action: task.nextAction,
              due: { date: '2026-12-15', time: null, timezone: 'America/New_York' },
            },
            updated_at: newUpdatedAt,
            archived_at: null,
          },
        ]);
      }
      return jsonResponse([]); // Missing task_updated_from_today audit event!
    },
  });
  const mismatchRes = await mismatchTransport.executeTaskUpdateV1(task, {
    title: 'Updated Maple Court Unit 2B check',
    notes: 'Verified deposit slip',
  });
  assert.equal(mismatchRes.status, 'readback_mismatch');
  assert.equal(mismatchRes.readbackVerified, false);

  // 5d. Network timeout returns unknown_reconcile_required (serverIdempotent: false) and reconcile checks server
  let failOnce = true;
  const { transport: timeoutTransport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url) => {
      if (url.includes('/rpc/ops_task_update_v1') && failOnce) {
        failOnce = false;
        throw new TypeError('Simulated network timeout');
      }
      if (url.includes('/rest/v1/ops_tasks')) {
        return jsonResponse([
          {
            id: TASK_ID,
            task_code: 'OAK-101',
            task_title: task.title,
            status: 'in_progress',
            priority: 'high',
            updated_at: newUpdatedAt,
            archived_at: null,
          },
        ]);
      }
      return jsonResponse([]);
    },
  });
  const timeoutRes = await timeoutTransport.executeTaskUpdateV1(task, { notes: 'Timeout test' });
  assert.equal(timeoutRes.status, 'unknown_reconcile_required');
  assert.equal(timeoutRes.serverIdempotent, false);
  assert.equal(timeoutRes.readbackVerified, false);

  const reconciled = await timeoutTransport.reconcileTaskByReadback(TASK_ID, task.updatedAt);
  assert.equal(reconciled.changedOnServer, true);
  assert.equal(reconciled.task?.updatedAt, newUpdatedAt);
});

test('6. ops_task_set_archived preserves saved status & audit history on archive and restore', async () => {
  const task = makeSampleTask({ status: 'in_progress', rawStatus: 'in_progress' });
  const archivedAt = '2026-12-12T18:10:00.111111Z';
  const restoredAt = '2026-12-12T18:12:00.222222Z';
  let currentlyArchived = false;

  const { transport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url, _init, body) => {
      if (url.includes('/rpc/ops_task_set_archived')) {
        const req = body as { p_archived: boolean };
        currentlyArchived = req.p_archived;
        return jsonResponse({
          task_id: TASK_ID,
          archived_at: currentlyArchived ? archivedAt : null,
          updated_at: currentlyArchived ? archivedAt : restoredAt,
        });
      }
      if (url.includes('/rest/v1/ops_tasks')) {
        return jsonResponse([
          {
            id: TASK_ID,
            task_code: 'OAK-101',
            task_title: task.title,
            status: 'in_progress', // Status strictly preserved!
            priority: 'high',
            updated_at: currentlyArchived ? archivedAt : restoredAt,
            archived_at: currentlyArchived ? archivedAt : null,
          },
        ]);
      }
      if (url.includes('/rest/v1/ops_events')) {
        return jsonResponse([
          {
            id: EVENT_ID,
            entity_type: 'task',
            entity_id: TASK_ID,
            event_type: currentlyArchived ? 'task_archived' : 'task_restored',
            actor_id: USER_ID,
            occurred_at: currentlyArchived ? archivedAt : restoredAt,
            event_metadata: {
              archive_state: currentlyArchived,
              reviewed_task_version: currentlyArchived ? task.updatedAt : archivedAt,
            },
            summary: currentlyArchived ? 'Archived task' : 'Restored task',
          },
        ]);
      }
      return jsonResponse({}, 404);
    },
  });

  const archiveRes = await transport.executeTaskSetArchived(task, true);
  assert.equal(archiveRes.status, 'verified');
  assert.equal(archiveRes.readbackVerified, true);
  assert.equal(archiveRes.verifiedTask?.archived, true);
  assert.equal(archiveRes.verifiedTask?.status, 'in_progress');

  const restoreRes = await transport.executeTaskSetArchived(archiveRes.verifiedTask!, false);
  assert.equal(restoreRes.status, 'verified');
  assert.equal(restoreRes.readbackVerified, true);
  assert.equal(restoreRes.verifiedTask?.archived, false);
  assert.equal(restoreRes.verifiedTask?.status, 'in_progress');
});

test('7. ops_task_intake(save): create, defer, work attribution, idempotent replay, and mutated batch_ref rejection', async () => {
  const task = makeSampleTask();
  let saveCalls = 0;
  const savedAt = '2026-12-12T18:20:00.999999Z';

  const { transport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url, _init, body) => {
      if (url.includes('/rpc/ops_task_intake')) {
        const req = body as { p_action: string; p_session: string | null; p_payload: Record<string, unknown> };
        if (req.p_action === 'new') {
          return jsonResponse({ session_id: SESSION_ID });
        }
        if (req.p_action === 'save') {
          saveCalls += 1;
          const exp = req.p_payload.export as {
            batch_ref: string;
            proposals: Array<{ proposal_ref: string; task_id: string | null }>;
            activities: Array<{ activity_ref: string; task_id: string; completed_by: string; work_date: string }>;
          };
          return jsonResponse({
            schema_version: 'oaktown.task-receipt.v1',
            session_id: SESSION_ID,
            batch_ref: exp.batch_ref,
            saved_at: savedAt,
            proposals: exp.proposals.map((p) => ({
              proposal_ref: p.proposal_ref,
              result: saveCalls > 1 ? 'already_imported' : 'imported',
              task_id: p.task_id ?? TASK_ID,
            })),
            activities: exp.activities.map((a) => ({
              activity_ref: a.activity_ref,
              result: 'imported',
              task_id: a.task_id,
            })),
            tasks: [{ id: TASK_ID, updated_at: savedAt }],
          });
        }
      }
      if (url.includes('/rest/v1/ops_tasks')) {
        return jsonResponse([
          {
            id: TASK_ID,
            task_code: 'OAK-101',
            task_title: 'Captured intake task',
            status: 'pending',
            priority: 'high',
            updated_at: savedAt,
            archived_at: null,
          },
        ]);
      }
      if (url.includes('/rest/v1/ops_events')) {
        const isWork = url.includes('task_work_recorded');
        return jsonResponse([
          {
            id: EVENT_ID,
            entity_type: 'task',
            entity_id: TASK_ID,
            event_type: isWork ? 'task_work_recorded' : 'task_intake_reviewed',
            actor_id: USER_ID,
            occurred_at: savedAt,
            summary: isWork ? 'Recorded work' : 'Reviewed intake',
            event_metadata: isWork
              ? { session_id: SESSION_ID, activity: {
                  activity_ref: 'A_work_leslie_001', summary: 'Reviewed lease renewal terms with owner',
                  completed_by: 'Leslie', work_date: '2026-12-12',
                } }
              : { session_id: SESSION_ID, proposal: { proposal_ref: 'P_batch_create_001' } },
          },
        ]);
      }
      return jsonResponse({}, 404);
    },
  });

  // 7a. First reviewed create save
  const createFirst = await transport.executeTaskIntakeSave(
    (sessionId, batchRef) =>
      buildTaskIntakeCreatePayload({
        sessionId,
        batchRef,
        workDate: '2026-12-12',
        title: 'Captured intake task',
        nextAction: 'Prepare and send ledger copy to tenant',
        priorityLevel: 2,
        sourceKind: 'text',
        sourceLabel: 'Staff note',
        evidenceExcerpt: 'Tenant requested copy of ledger',
      }),
    { requestRef: 'batch_create_001' },
  );
  assert.equal(createFirst.status, 'verified');
  assert.equal(createFirst.readbackVerified, true);
  assert.equal(createFirst.serverIdempotent, true);
  assert.equal(createFirst.replayed, false);

  // 7b. Identical batch_ref replay succeeds as idempotent replay
  const createReplay = await transport.executeTaskIntakeSave(
    (sessionId, batchRef) =>
      buildTaskIntakeCreatePayload({
        sessionId,
        batchRef,
        workDate: '2026-12-12',
        title: 'Captured intake task',
        nextAction: 'Prepare and send ledger copy to tenant',
        priorityLevel: 2,
        sourceKind: 'text',
        sourceLabel: 'Staff note',
        evidenceExcerpt: 'Tenant requested copy of ledger',
      }),
    { requestRef: 'batch_create_001' },
  );
  assert.equal(createReplay.status, 'verified');
  assert.equal(createReplay.replayed, true);

  // 7c. Reusing batch_ref with changed payload fails closed
  const mutatedBatch = await transport.executeTaskIntakeSave(
    (sessionId, batchRef) =>
      buildTaskIntakeCreatePayload({
        sessionId,
        batchRef,
        workDate: '2026-12-12',
        title: 'DIFFERENT MUTATED TITLE',
        nextAction: 'Prepare and send ledger copy to tenant',
        priorityLevel: 2,
        sourceKind: 'text',
        sourceLabel: 'Staff note',
        evidenceExcerpt: 'Tenant requested copy of ledger',
      }),
    { requestRef: 'batch_create_001' },
  );
  assert.equal(mutatedBatch.status, 'failed');
  assert.equal(mutatedBatch.errorCode, 'validation_failed');

  // 7d. Focus defer payload preserves due_date and status (only sets follow_up)
  const deferPayload = buildFocusActionIntakePayload({
    sessionId: SESSION_ID,
    batchRef: 'defer_001',
    workDate: '2026-12-12',
    task,
    actionKind: 'defer',
    deferDate: '2026-12-16',
  });
  const deferChanges = deferPayload.export.proposals[0].changes;
  assert.equal(deferChanges.status, undefined);
  assert.equal(deferChanges.due, undefined);
  assert.deepEqual(deferChanges.follow_up, {
    date: '2026-12-16',
    time: null,
    timezone: 'America/New_York',
    original_text: 'Deferred to 2026-12-16',
  });

  // 7e. Work activity recording verifies explicit performer (Leslie) & Eastern work_date
  const workRes = await transport.executeTaskIntakeSave(
    (sessionId, batchRef) =>
      buildWorkActivityIntakePayload({
        sessionId,
        batchRef,
        workDate: '2026-12-12',
        task,
        performer: 'Leslie',
        summary: 'Reviewed lease renewal terms with owner',
        minutes: 20,
        durationBasis: 'reported',
        evidenceExcerpt: 'Leslie confirmed terms at 2:15 PM ET',
      }),
    { requestRef: 'work_leslie_001' },
  );
  assert.equal(workRes.status, 'verified');
  assert.equal(workRes.readbackVerified, true);
});

test('8. ops_morning_plan native prepare -> review -> approve -> head readback + negative guards', async () => {
  const task = makeSampleTask();
  const draft = buildMorningPlanDraftV1({
    workDate: '2026-12-12',
    revision: 1,
    text: 'Good morning!\nHere is my plan for today:\n1. Verify Maple Court Unit 2B deposit report',
    selectedTasks: [task],
    greeting: 'normal',
    planId: PLAN_ID,
  });

  const contentHash = 'a'.repeat(64);
  const reviewToken = '77777777-7777-4777-8777-777777777777';
  const expiresAt = new Date(Date.now() + 600_000).toISOString();
  const reviewObj: PlanReviewV1 = {
    schema_version: 'oaktown.plan-review.v1',
    proposal_id: PROPOSAL_ID,
    content_hash: contentHash,
    review_token: reviewToken,
    confirmation: `APPROVE ${PROPOSAL_ID}`,
    expires_at: expiresAt,
    event: {
      id: EVENT_ID,
      event_type: 'morning_plan_approved_v1',
      entity_type: 'morning_plan',
      entity_id: PLAN_ID,
      event_metadata: {
        approval_contract: 'oaktown.sod-review.v1',
        review_request_id: PROPOSAL_ID,
        plan: draft,
      },
    },
  };
  const approveReceipt: PlanApprovalReceiptResponseV1 = {
    event: {
      id: EVENT_ID,
      actor_id: USER_ID,
      review_proof: {
        request_id: PROPOSAL_ID,
        content_hash: contentHash,
      },
    },
    receipt: {
      schema_version: 'oaktown.plan-approval-receipt.v1',
      event_id: EVENT_ID,
      proposal_id: PROPOSAL_ID,
      reviewer_id: USER_ID,
      content_hash: contentHash,
    },
  };

  let tamperHead = false;
  const { transport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url, _init, body) => {
      if (url.includes('/rpc/ops_morning_plan')) {
        const req = body as { action: string };
        if (req.action === 'prepare') {
          return jsonResponse({
            schema_version: 'oaktown.plan-submission.v1',
            proposal_id: PROPOSAL_ID,
            expires_at: expiresAt,
            state: 'pending_staff_review',
            work_date: '2026-12-12',
            text: draft.text,
            expected_approval_id: null,
            event_id: EVENT_ID,
            content_hash: contentHash,
            approval_required: true,
            receipt: null,
          });
        }
        if (req.action === 'review') {
          return jsonResponse(reviewObj);
        }
        if (req.action === 'approve') {
          return jsonResponse(approveReceipt);
        }
        if (req.action === 'head') {
          return jsonResponse({
            work_date: '2026-12-12',
            approval_id: EVENT_ID,
            event: {
              id: EVENT_ID,
              entity_id: PLAN_ID,
              actor_id: USER_ID,
              occurred_at: '2026-12-12T13:00:05.000000Z',
              review_proof: {
                schema_version: 'oaktown.sod-review.v1',
                request_id: PROPOSAL_ID,
                content_hash: tamperHead ? 'f'.repeat(64) : contentHash,
                reviewer_id: USER_ID,
                reviewed_at: '2026-12-12T13:00:05.000000Z',
              },
              event_metadata: {
                work_date: '2026-12-12',
                revision: 1,
                plan_id: PLAN_ID,
                review_request_id: PROPOSAL_ID,
                plan: {
                  planId: PLAN_ID,
                  workDate: '2026-12-12',
                  revision: 1,
                  text: draft.text,
                  rows: [{ id: TASK_ID, type: 'task' }],
                },
              },
            },
          });
        }
      }
      return jsonResponse({}, 404);
    },
  });

  // 8a. Prepare + Review
  const prep = await transport.prepareAndReviewMorningPlan({
    draft,
    expectedApprovalId: null,
    options: { requestRef: 'sod_prep_001' },
  });
  assert.equal(prep.status, 'verified');
  assert.equal(prep.receipt?.confirmation, `APPROVE ${PROPOSAL_ID}`);

  // 8b. Wrong confirmation string rejected
  const wrongConf = await transport.approveMorningPlan({
    review: prep.receipt!,
    workDate: '2026-12-12',
    confirmationInput: 'YES APPROVE',
    options: { requestRef: 'sod_wrong_conf' },
  });
  assert.equal(wrongConf.status, 'failed');
  assert.equal(wrongConf.errorCode, 'validation_failed');

  // 8c. Expired proposal rejected
  const expiredReview: PlanReviewV1 = {
    ...prep.receipt!,
    expires_at: new Date(Date.now() - 10_000).toISOString(),
  };
  const expiredRes = await transport.approveMorningPlan({
    review: expiredReview,
    workDate: '2026-12-12',
    confirmationInput: expiredReview.confirmation,
    options: { requestRef: 'sod_expired' },
  });
  assert.equal(expiredRes.status, 'failed');
  assert.equal(expiredRes.errorCode, 'validation_failed');

  // 8d. Valid approval + independent head readback verified
  const approved = await transport.approveMorningPlan({
    review: prep.receipt!,
    workDate: '2026-12-12',
    confirmationInput: prep.receipt!.confirmation,
    options: { requestRef: 'sod_approve_ok' },
  });
  assert.equal(approved.status, 'verified');
  assert.equal(approved.readbackVerified, true);
  assert.equal(approved.verifiedSod?.contentHash, contentHash);

  // 8e. Tampered head readback fails closed as readback_mismatch
  tamperHead = true;
  const tampered = await transport.approveMorningPlan({
    review: prep.receipt!,
    workDate: '2026-12-12',
    confirmationInput: prep.receipt!.confirmation,
    options: { requestRef: 'sod_approve_tampered' },
  });
  assert.equal(tampered.status, 'readback_mismatch');
  assert.equal(tampered.readbackVerified, false);
});

test('9. Logout / mode-switch mid-flight sessionEpoch race discards stale write & readback', async () => {
  const task = makeSampleTask();
  let clientRef!: OaktownStagingReadOnlyClient;
  const { client, transport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: async (url) => {
      if (url.includes('/rpc/ops_task_set_archived')) {
        // Simulate operator signing out / switching mode while write is in flight!
        clientRef.invalidateInFlight();
        return jsonResponse({
          task_id: TASK_ID,
          archived_at: '2026-12-12T18:30:00.000000Z',
          updated_at: '2026-12-12T18:30:00.000000Z',
        });
      }
      return jsonResponse([]);
    },
  });
  clientRef = client;

  const raceRes = await transport.executeTaskSetArchived(task, true);
  assert.equal(raceRes.status, 'superseded');
  assert.equal(raceRes.readbackVerified, false);
  assert.equal(raceRes.errorCode, 'session_superseded');
});

test('10. Personal EOD attribution strictly includes Huzy and excludes Leslie and Garry', () => {
  const tasks: OpsTask[] = [
    makeSampleTask({
      id: 't-huzy',
      status: 'completed',
      eodCompletion: {
        completedBy: 'Huzy',
        workDate: '2026-12-12',
        summary: 'Completed Maple Court Unit 2B notice check',
        completedAt: '2026-12-12T20:00:00.000000Z',
      },
    }),
    makeSampleTask({
      id: 't-leslie',
      code: 'OAK-202',
      status: 'completed',
      eodCompletion: {
        completedBy: 'Leslie',
        workDate: '2026-12-12',
        summary: 'Leslie closed vendor invoice',
        completedAt: '2026-12-12T19:00:00.000000Z',
      },
    }),
  ];
  const activities: WorkActivityEvent[] = [
    {
      id: 'a-huzy',
      taskId: 't-huzy',
      taskCode: 'OAK-101',
      performer: 'Huzy',
      workDate: '2026-12-12',
      label: 'OAK-101 · Deposit check',
      summary: 'Verified REI Hub ledger balance',
      minutes: 15,
      durationBasis: 'reported',
      occurredAt: '2026-12-12T20:00:00.000000Z',
    },
    {
      id: 'a-garry',
      taskId: 't-huzy',
      taskCode: 'OAK-101',
      performer: 'Garry',
      workDate: '2026-12-12',
      label: 'OAK-101 · Maintenance follow-up',
      summary: 'Garry inspected hallway sensor',
      minutes: 30,
      durationBasis: 'reported',
      occurredAt: '2026-12-12T18:00:00.000000Z',
    },
    {
      id: 'a-leslie',
      taskId: 't-leslie',
      taskCode: 'OAK-202',
      performer: 'Leslie',
      workDate: '2026-12-12',
      label: 'OAK-202 · Owner call',
      summary: 'Leslie spoke with owner',
      minutes: 25,
      durationBasis: 'reported',
      occurredAt: '2026-12-12T17:00:00.000000Z',
    },
  ];

  const report = buildPersonalEodReport({
    workDate: '2026-12-12',
    tasks,
    events: activities,
    performer: 'Huzy',
  });

  assert.equal(report.actionCount, 2); // Huzy's completion + Huzy's activity
  assert.ok(report.excludedOtherStaffCount >= 3); // Leslie completion + Garry & Leslie activities
  assert.ok(report.text.includes('Completed Maple Court Unit 2B notice check'));
  assert.ok(report.text.includes('Verified REI Hub ledger balance'));
  assert.equal(report.text.includes('Leslie closed vendor invoice'), false);
  assert.equal(report.text.includes('Garry inspected hallway sensor'), false);
});

test('11. Commit-before-readback-failure returns unknown_reconcile_required (preserving receipt) on all 4 write RPCs', async () => {
  const task = makeSampleTask();
  const newUpdatedAt = '2026-12-12T18:40:00.123456Z';

  // 11a. ops_task_update_v1 commits, then readback fails with network error
  const { transport: editFailReadback } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url) => {
      if (url.includes('/rpc/ops_task_update_v1')) {
        return jsonResponse({
          task_id: TASK_ID,
          updated_at: newUpdatedAt,
          status: 'in_progress',
          property_id: null,
          unit_id: null,
          lease_id: null,
          renewal_case_id: null,
        });
      }
      throw new TypeError('Readback network timeout after commit');
    },
  });
  const editRes = await editFailReadback.executeTaskUpdateV1(task, { notes: 'Readback failure check' });
  assert.equal(editRes.status, 'unknown_reconcile_required');
  assert.equal(editRes.readbackVerified, false);
  assert.equal(editRes.errorCode, 'unknown_write_outcome');
  assert.equal(editRes.receipt?.updated_at, newUpdatedAt);

  // 11b. ops_task_set_archived commits, then readback fails with 503
  const { transport: archiveFailReadback } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url) => {
      if (url.includes('/rpc/ops_task_set_archived')) {
        return jsonResponse({
          task_id: TASK_ID,
          archived_at: newUpdatedAt,
          updated_at: newUpdatedAt,
        });
      }
      return jsonResponse({ message: 'Transient upstream error' }, 503);
    },
  });
  const archiveRes = await archiveFailReadback.executeTaskSetArchived(task, true);
  assert.equal(archiveRes.status, 'unknown_reconcile_required');
  assert.equal(archiveRes.readbackVerified, false);
  assert.equal(archiveRes.errorCode, 'unknown_write_outcome');
  assert.equal(archiveRes.receipt?.archived_at, newUpdatedAt);

  // 11c. ops_task_intake(save) commits, then readback fails
  const { transport: intakeFailReadback } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url, _init, body) => {
      if (url.includes('/rpc/ops_task_intake')) {
        const req = body as { p_action: string; p_payload: { export?: { batch_ref: string; proposals: Array<{ proposal_ref: string }> } } };
        if (req.p_action === 'new') return jsonResponse({ session_id: SESSION_ID });
        const exp = req.p_payload.export!;
        return jsonResponse({
          schema_version: 'oaktown.task-receipt.v1',
          session_id: SESSION_ID,
          batch_ref: exp.batch_ref,
          saved_at: newUpdatedAt,
          proposals: [{ proposal_ref: exp.proposals[0].proposal_ref, task_id: TASK_ID, result: 'imported' }],
          activities: [],
          tasks: [{ id: TASK_ID, updated_at: newUpdatedAt }],
        });
      }
      throw new TypeError('Readback drop after intake commit');
    },
  });
  const intakeRes = await intakeFailReadback.executeTaskIntakeSave(
    (sessionId, batchRef) =>
      buildTaskIntakeCreatePayload({
        sessionId,
        batchRef,
        workDate: '2026-12-12',
        title: 'Commit then readback failure',
        nextAction: 'Verify reconciliation',
        priorityLevel: 2,
        sourceKind: 'text',
        sourceLabel: 'Staff note',
        evidenceExcerpt: 'Synthetic evidence',
      }),
    { requestRef: 'intake_rb_fail_01' },
  );
  assert.equal(intakeRes.status, 'unknown_reconcile_required');
  assert.equal(intakeRes.readbackVerified, false);
  assert.equal(intakeRes.errorCode, 'unknown_write_outcome');
  assert.equal(intakeRes.receipt?.batch_ref, 'intake_rb_fail_01');

  // 11d. ops_morning_plan(approve) commits, then head readback fails
  const contentHash = 'b'.repeat(64);
  const reviewObj: PlanReviewV1 = {
    schema_version: 'oaktown.plan-review.v1',
    proposal_id: PROPOSAL_ID,
    content_hash: contentHash,
    review_token: '77777777-7777-4777-8777-777777777777',
    confirmation: `APPROVE ${PROPOSAL_ID}`,
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    event: {
      id: EVENT_ID,
      event_type: 'morning_plan_approved_v1',
      entity_type: 'morning_plan',
      entity_id: PLAN_ID,
      event_metadata: {
        approval_contract: 'oaktown.sod-review.v1',
        review_request_id: PROPOSAL_ID,
        plan: { planId: PLAN_ID },
      },
    },
  };
  const { transport: sodFailHead } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (_url, _init, body) => {
      const req = body as { action: string };
      if (req.action === 'approve') {
        return jsonResponse({
          event: {
            id: EVENT_ID,
            actor_id: USER_ID,
            review_proof: { request_id: PROPOSAL_ID, content_hash: contentHash },
          },
          receipt: {
            schema_version: 'oaktown.plan-approval-receipt.v1',
            event_id: EVENT_ID,
            proposal_id: PROPOSAL_ID,
            reviewer_id: USER_ID,
            content_hash: contentHash,
          },
        });
      }
      throw new TypeError('Head readback timed out after approve commit');
    },
  });
  const sodRes = await sodFailHead.approveMorningPlan({
    review: reviewObj,
    workDate: '2026-12-12',
    confirmationInput: reviewObj.confirmation,
    options: { requestRef: 'sod_rb_fail_01' },
  });
  assert.equal(sodRes.status, 'unknown_reconcile_required');
  assert.equal(sodRes.readbackVerified, false);
  assert.equal(sodRes.errorCode, 'unknown_write_outcome');
  assert.equal(sodRes.receipt?.receipt.event_id, EVENT_ID);
});

test('12. Exact V1 intake payload parity: resolutions/workflow_key, batch-scoped refs, no changes.eod or activity.label', async () => {
  const task = makeSampleTask({ waitingOn: 'Tenant', blockedReason: 'Awaiting slip' });
  const propId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const unitId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  // 12a. General create includes resolutions[proposalRef] + workflow_key='general' + scoped refs
  const generalCreate = buildTaskIntakeCreatePayload({
    sessionId: SESSION_ID,
    batchRef: 'batch_gen_01',
    workDate: '2026-12-12',
    title: 'General ops follow-up',
    nextAction: 'Audit checklist',
    priorityLevel: 3,
    sourceKind: 'text',
    sourceLabel: 'Staff note',
    evidenceExcerpt: 'Fictional general task',
  });
  const genProp = generalCreate.export.proposals[0];
  assert.equal(genProp.proposal_ref, 'P_batch_gen_01');
  assert.equal(generalCreate.export.sources[0].source_ref, 'S_batch_gen_01');
  assert.equal(genProp.context.workflow_key, 'general');
  assert.deepEqual(generalCreate.resolutions['P_batch_gen_01'], {
    property_id: null,
    unit_id: null,
  });

  // 12b. Property-linked create resolves property/unit & rejects general+property mismatch
  const propCreate = buildTaskIntakeCreatePayload({
    sessionId: SESSION_ID,
    batchRef: 'batch_prop_01',
    workDate: '2026-12-12',
    title: 'Maple Court inspection',
    nextAction: 'Walk hallway',
    priorityLevel: 2,
    propertyId: propId,
    unitId,
    workflowKey: 'maintenance',
    sourceKind: 'text',
    sourceLabel: 'Staff note',
    evidenceExcerpt: 'Fictional property task',
  });
  assert.equal(propCreate.export.proposals[0].context.workflow_key, 'maintenance');
  assert.deepEqual(propCreate.resolutions['P_batch_prop_01'], {
    property_id: propId,
    unit_id: unitId,
  });
  assert.throws(
    () =>
      buildTaskIntakeCreatePayload({
        sessionId: SESSION_ID,
        batchRef: 'batch_bad_01',
        workDate: '2026-12-12',
        title: 'Bad general',
        nextAction: null,
        priorityLevel: 2,
        propertyId: propId,
        workflowKey: 'general',
        sourceKind: 'text',
        sourceLabel: 'Note',
        evidenceExcerpt: 'Mismatch',
      }),
    (err: unknown) => err instanceof StagingBackendError && err.code === 'validation_failed',
  );

  // 12c. Focus complete emits NO forbidden changes.eod, emits V1 activity with completed_by, & passes dual readback
  const completePayload = buildFocusActionIntakePayload({
    sessionId: SESSION_ID,
    batchRef: 'focus_done_01',
    workDate: '2026-12-12',
    task,
    actionKind: 'complete',
    performer: 'Huzy',
    completionSummary: 'Verified REI Hub deposit and sent receipt',
  });
  assert.equal('eod' in completePayload.export.proposals[0].changes, false);
  assert.equal(completePayload.export.proposals[0].changes.status, 'completed');
  assert.deepEqual(completePayload.accept_clears, ['P_focus_done_01']);
  assert.equal(completePayload.export.activities.length, 1);
  assert.equal(completePayload.export.activities[0].activity_ref, 'A_focus_done_01');
  assert.equal(completePayload.export.activities[0].completed_by, 'Huzy');
  assert.equal('label' in completePayload.export.activities[0], false);

  // 12d. Work activity payload omits forbidden `label` key and uses batch-scoped refs
  const workPayload = buildWorkActivityIntakePayload({
    sessionId: SESSION_ID,
    batchRef: 'work_ref_02',
    workDate: '2026-12-12',
    task,
    performer: 'Garry',
    summary: 'Checked furnace filter',
    minutes: 15,
    durationBasis: 'reported',
    evidenceExcerpt: 'Garry log',
  });
  assert.equal(workPayload.export.activities[0].activity_ref, 'A_work_ref_02');
  assert.equal('label' in workPayload.export.activities[0], false);

  // 12e. Dual proposal + activity save verifies BOTH task_intake_reviewed AND task_work_recorded events
  const savedAt = '2026-12-12T18:50:00.000001Z';
  let mismatch = '';
  const { transport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url, _init, body) => {
      if (url.includes('/rpc/ops_task_intake')) {
        const req = body as { p_action: string };
        if (req.p_action === 'new') return jsonResponse({ session_id: SESSION_ID });
        return jsonResponse({
          schema_version: 'oaktown.task-receipt.v1',
          session_id: SESSION_ID,
          batch_ref: 'focus_done_01',
          saved_at: savedAt,
          proposals: [{ proposal_ref: 'P_focus_done_01', task_id: TASK_ID, result: 'imported' }],
          activities: [{ activity_ref: 'A_focus_done_01', task_id: TASK_ID, result: 'imported' }],
          tasks: mismatch === 'receipt' ? [] : [{ id: TASK_ID, updated_at: savedAt }],
        });
      }
      if (url.includes('/rest/v1/ops_tasks')) {
        return jsonResponse([
          {
            id: TASK_ID,
            task_code: 'OAK-101',
            task_title: task.title,
            status: 'completed',
            priority: 'high',
            updated_at: savedAt,
            archived_at: null,
          },
        ]);
      }
      if (url.includes('/rest/v1/ops_events')) {
        return jsonResponse([
          {
            id: EVENT_ID,
            entity_type: 'task',
            entity_id: TASK_ID,
            event_type: 'task_intake_reviewed',
            actor_id: USER_ID,
            occurred_at: savedAt,
            summary: 'Focus Board complete',
            event_metadata: {
              session_id: mismatch === 'session' ? TASK_ID : SESSION_ID,
              proposal: { proposal_ref: 'P_focus_done_01' },
            },
          },
          {
            id: '99999999-9999-4999-8999-999999999999',
            entity_type: 'task',
            entity_id: TASK_ID,
            event_type: 'task_work_recorded',
            actor_id: USER_ID,
            occurred_at: savedAt,
            summary: 'Verified REI Hub deposit and sent receipt',
            event_metadata: { session_id: SESSION_ID, activity: {
              activity_ref: mismatch === 'activity' ? 'A_other' : 'A_focus_done_01',
              summary: 'Verified REI Hub deposit and sent receipt',
              completed_by: 'Huzy', work_date: '2026-12-12',
            } },
          },
        ]);
      }
      return jsonResponse({}, 404);
    },
  });
  const saveDual = () => transport.executeTaskIntakeSave(
    (sessionId, batchRef) =>
      buildFocusActionIntakePayload({
        sessionId,
        batchRef,
        workDate: '2026-12-12',
        task,
        actionKind: 'complete',
        performer: 'Huzy',
        completionSummary: 'Verified REI Hub deposit and sent receipt',
      }),
    { requestRef: 'focus_done_01' },
  );
  const dualRes = await saveDual();
  assert.equal(dualRes.status, 'verified');
  assert.equal(dualRes.readbackVerified, true);
  for (mismatch of ['receipt', 'session', 'activity']) {
    const rejected = await saveDual();
    assert.equal(rejected.status, 'readback_mismatch', mismatch);
    assert.equal(rejected.readbackVerified, false);
  }
});

test('13. Competing SOD approval (40001) and mid-readback logout/mode-switch fail closed', async () => {
  const contentHash = 'c'.repeat(64);
  const reviewObj: PlanReviewV1 = {
    schema_version: 'oaktown.plan-review.v1',
    proposal_id: PROPOSAL_ID,
    content_hash: contentHash,
    review_token: '77777777-7777-4777-8777-777777777777',
    confirmation: `APPROVE ${PROPOSAL_ID}`,
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    event: {
      id: EVENT_ID,
      event_type: 'morning_plan_approved_v1',
      entity_type: 'morning_plan',
      entity_id: PLAN_ID,
      event_metadata: {
        approval_contract: 'oaktown.sod-review.v1',
        review_request_id: PROPOSAL_ID,
        plan: { planId: PLAN_ID },
      },
    },
  };

  // 13a. Competing SOD approval returns 40001 -> conflict_stale_version
  const { transport: sodConflict } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: () =>
      jsonResponse({ code: '40001', message: 'A newer morning plan approval already exists for this date.' }, 409),
  });
  const conflictRes = await sodConflict.approveMorningPlan({
    review: reviewObj,
    workDate: '2026-12-12',
    confirmationInput: reviewObj.confirmation,
    options: { requestRef: 'sod_compete_40001' },
  });
  assert.equal(conflictRes.status, 'failed');
  assert.equal(conflictRes.errorCode, 'conflict_stale_version');
  assert.equal(conflictRes.readbackVerified, false);

  // 13b. Logout / mode-switch occurring AFTER commit during readback returns superseded
  let clientRef!: OaktownStagingReadOnlyClient;
  const { client, transport: midReadbackLogout } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (_url, _init, body) => {
      const req = body as { action: string };
      if (req.action === 'approve') {
        return jsonResponse({
          event: {
            id: EVENT_ID,
            actor_id: USER_ID,
            review_proof: { request_id: PROPOSAL_ID, content_hash: contentHash },
          },
          receipt: {
            schema_version: 'oaktown.plan-approval-receipt.v1',
            event_id: EVENT_ID,
            proposal_id: PROPOSAL_ID,
            reviewer_id: USER_ID,
            content_hash: contentHash,
          },
        });
      }
      if (req.action === 'head') {
        clientRef.invalidateInFlight();
        return jsonResponse({ work_date: '2026-12-12', approval_id: EVENT_ID, event: null });
      }
      return jsonResponse({}, 404);
    },
  });
  clientRef = client;
  const supersededRes = await midReadbackLogout.approveMorningPlan({
    review: reviewObj,
    workDate: '2026-12-12',
    confirmationInput: reviewObj.confirmation,
    options: { requestRef: 'sod_mid_readback_logout' },
  });
  assert.equal(supersededRes.status, 'superseded');
  assert.equal(supersededRes.errorCode, 'session_superseded');
  assert.equal(supersededRes.readbackVerified, false);
});

test('A linked tenancy survives ordinary edits and blocks implicit reassignment', () => {
  const task = makeSampleTask({
    propertyId: 'property', unitId: 'unit', tenancyId: 'tenancy', leaseId: 'lease', renewalCaseId: 'renewal',
  });
  const changes = buildTaskUpdateV1Changes(task, { title: 'Reviewed revision', unitId: task.unitId });
  assert.deepEqual(
    [changes.property_id, changes.unit_id, changes.lease_id, changes.renewal_case_id],
    ['property', 'unit', 'lease', 'renewal'],
  );
  assert.equal(Object.keys(changes).length, 12);
  assert.equal('tenancy_id' in changes, false);
  for (const key of ['propertyId', 'unitId', 'leaseId', 'renewalCaseId']) {
    for (const value of [null, 'different']) {
      assert.throws(() => buildTaskUpdateV1Changes(task, { [key]: value }), /linked tenancy/);
    }
  }
});

test('Independent edit and archive verification reject tenancy loss despite matching receipts', async () => {
  const task = makeSampleTask({ tenancyId: 'tenancy' });
  const stamp = '2026-12-12T18:05:00.654321Z';
  for (const archive of [false, true]) {
    let preserved = false;
    const { transport } = await createAuthenticatedTransport({
      onRequest: (url) => {
        if (url.includes('/rpc/ops_task_')) {
          return jsonResponse({
            task_id: TASK_ID, updated_at: stamp,
            ...(archive ? { archived_at: stamp } : {
              status: 'in_progress', property_id: null, unit_id: null, lease_id: null, renewal_case_id: null,
            }),
          });
        }
        if (url.includes('/rest/v1/ops_tasks')) {
          assert.match(url, /tenancy_id/);
          return jsonResponse([{
            id: TASK_ID, task_title: 'Synthetic revision', priority: 'high', status: 'in_progress',
            updated_at: stamp, archived_at: archive ? stamp : null, assigned_label: task.assignedLabel,
            tenancy_id: preserved ? task.tenancyId : null, notes: task.notes,
            intake_details: { next_action: task.nextAction, due: { date: task.dueDate } },
          }]);
        }
        if (url.includes('/rest/v1/ops_events')) return jsonResponse([{
          id: EVENT_ID, entity_type: 'task', entity_id: TASK_ID, actor_id: USER_ID, occurred_at: stamp,
          event_type: archive ? 'task_archived' : 'task_updated_from_today',
          event_metadata: archive ? { archive_state: true, reviewed_task_version: task.updatedAt }
            : { reviewed_version: task.updatedAt },
        }]);
        return jsonResponse({}, 404);
      },
    });
    const save = () => archive
      ? transport.executeTaskSetArchived(task, true)
      : transport.executeTaskUpdateV1(task, { title: 'Synthetic revision' });
    assert.equal((await save()).status, 'readback_mismatch');
    preserved = true;
    const accepted = await save();
    assert.equal(accepted.status, 'verified');
    assert.equal(accepted.verifiedTask?.tenancyId, task.tenancyId);
  }
});
