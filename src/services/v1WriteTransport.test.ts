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
  const { transport: okTransport } = await createAuthenticatedTransport({
    role: 'editor',
    onRequest: (url, _init, body) => {
      if (url.includes('/rpc/ops_task_update_v1')) {
        capturedBody = body as Record<string, unknown>;
        return jsonResponse({
          task_id: TASK_ID,
          task_code: 'OAK-101',
          updated_at: newUpdatedAt,
          changed_fields: ['task_title', 'notes'],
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
            intake_details: { next_action: task.nextAction },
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
        return jsonResponse({ task_id: TASK_ID, updated_at: newUpdatedAt });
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
            intake_details: { next_action: task.nextAction },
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
          task_code: 'OAK-101',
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
            proposals: exp.proposals.map((p) => ({
              proposal_ref: p.proposal_ref,
              result: saveCalls > 1 ? 'already_imported' : 'created',
              task_id: p.task_id ?? TASK_ID,
            })),
            activities: exp.activities.map((a) => ({
              activity_ref: a.activity_ref,
              result: 'recorded',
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
              ? { activity: { completed_by: 'Leslie', work_date: '2026-12-12' } }
              : undefined,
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
        plan: { planId: PLAN_ID },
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
            proposal_id: PROPOSAL_ID,
            status: 'pending_review',
            expires_at: expiresAt,
            content_hash: contentHash,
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
