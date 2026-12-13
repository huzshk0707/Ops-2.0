import assert from 'node:assert/strict';
import test from 'node:test';
import type { OpsTask } from '../types/ops';
import {
  assertToolActionPreservesActiveTask,
  buildFocusToolReturnContext,
  createReviewedWriteMachine,
  normalizeVersion,
  partitionMorningSnapshot,
  planArchiveOrRestoreTask,
  planTaskEdit,
  sameVersion,
  validatePlanReviewV1,
  validateTaskIntakeProposal,
  verifyPlanApprovalReceiptV1,
  type PlanReviewV1,
} from './v1Contracts';

function sampleTask(overrides: Partial<OpsTask> = {}): OpsTask {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'OAK-412',
    title: 'Prepare 7-day delinquency notice — 2410 Maple Ave #2B',
    nextAction: 'Verify recorded REI Hub CSV balance and build notice draft',
    priorityLevel: 1,
    status: 'in_progress',
    workflowModule: 'notices',
    propertyId: '22222222-2222-4222-8222-222222222222',
    propertyLabel: '2410 Maple Ave',
    unitId: '33333333-3333-4333-8333-333333333333',
    unitLabel: 'Unit 2B',
    recipientLabel: 'Morgan Ellis (Demo)',
    recordedAmountCents: 145000,
    dueDate: '2026-12-12',
    followUpDate: null,
    waitingOn: null,
    waitingSinceHours: null,
    blockedReason: null,
    updatedAt: '2026-12-12T15:20:33.123456+00:00',
    elapsedSeconds: 420,
    externalLinks: [],
    sourceNote: 'Synthetic Demo',
    sopId: 'sop-notices-delinquency',
    archived: false,
    ...overrides,
  };
}

test('normalizeVersion and sameVersion preserve PostgreSQL microsecond precision without truncation', () => {
  assert.equal(normalizeVersion('2026-12-12T15:20:33.123456+00:00'), '2026-12-12T15:20:33.123456Z');
  assert.equal(normalizeVersion('2026-12-12T15:20:33.123000+00:00'), '2026-12-12T15:20:33.123Z');
  assert.equal(normalizeVersion('2026-12-12T15:20:33.000000Z'), '2026-12-12T15:20:33Z');
  assert.equal(
    sameVersion('2026-12-12T15:20:33.123456+00:00', '2026-12-12T15:20:33.123456Z'),
    true,
  );
  assert.equal(
    sameVersion('2026-12-12T15:20:33.123456Z', '2026-12-12T15:20:33.123000Z'),
    false,
  );
  assert.equal(sameVersion('not-a-timestamp', 'not-a-timestamp'), false);
});

test('createReviewedWriteMachine enforces reviewed transitions, blocks duplicates, and allows safe unknown replay', () => {
  const machine = createReviewedWriteMachine<{ taskId: string; status: string }>();
  const payload = { taskId: 'task-1', status: 'completed' };

  assert.throws(() => machine.beginSubmit('req-001', payload), /Invalid reviewed-write transition/);

  machine.prepareReview('req-001', payload);
  assert.equal(machine.getSnapshot().state, 'reviewed');

  machine.beginSubmit('req-001', payload);
  assert.equal(machine.getSnapshot().attempts, 1);

  // Duplicate in-flight submit blocked
  assert.throws(() => machine.beginSubmit('req-001', payload), /already in flight/);

  // Timeout -> unknown -> replay with identical payload succeeds, mutated payload fails
  machine.markUnknown('Timed out waiting for receipt');
  assert.throws(
    () => machine.beginSubmit('req-001', { taskId: 'task-1', status: 'waiting' }),
    /does not match/,
  );
  machine.beginSubmit('req-001', payload);
  assert.equal(machine.getSnapshot().attempts, 2);

  machine.markConfirmed();
  assert.throws(() => machine.beginSubmit('req-001', payload), /already confirmed/);
});

test('validateTaskIntakeProposal never fabricates urgency/dates and catches duplicates and invalid schedules', () => {
  const existing = [sampleTask()];
  const validated = validateTaskIntakeProposal(
    {
      requestRef: 'intake-20261212-01',
      title: 'Follow up with vendor on porch rail quote',
      sourceLabel: 'Forwarded Email',
      sourceNote: 'Leslie forwarded email asking to check quote status',
      followUpSchedule: {
        date: '2026-12-15',
        time: null,
        timezone: 'America/New_York',
        original_text: 'Check Tuesday Dec 15',
      },
    },
    existing,
  );

  assert.equal(validated.priorityLevel, null);
  assert.equal(validated.dueSchedule, null);
  assert.equal(validated.followUpSchedule?.time, null);
  assert.deepEqual(validated.duplicateOfTaskIds, []);
  assert.ok(validated.missingExplicitFields.includes('priority_not_specified'));
  assert.ok(validated.missingExplicitFields.includes('property_unlinked'));

  // Duplicate detection on active task title
  const dup = validateTaskIntakeProposal(
    {
      requestRef: 'intake-20261212-02',
      title: 'Prepare 7-day delinquency notice — 2410 Maple Ave #2B',
      sourceLabel: 'Call Transcript',
      sourceNote: 'Mentioned during morning call',
    },
    existing,
  );
  assert.deepEqual(dup.duplicateOfTaskIds, [existing[0].id]);

  // Rejects dependency without explicit blockedReason
  assert.throws(
    () =>
      validateTaskIntakeProposal({
        requestRef: 'intake-20261212-03',
        title: 'Confirm deposit',
        sourceLabel: 'Text',
        sourceNote: 'Short text',
        waitingOn: 'Leslie',
      }),
    /blockedReason/,
  );
});

test('planTaskEdit and planArchiveOrRestoreTask preserve relational IDs, microsecond versions, 200-char cap, and V1 PR #92 restore-status preservation', () => {
  const task = sampleTask();
  const edit = planTaskEdit(task, {
    nextAction: 'Confirmed statement balance; ready for draft review',
    followUpDate: '2026-12-14',
  });
  assert.equal(edit.taskId, task.id);
  assert.equal(edit.propertyId, task.propertyId);
  assert.equal(edit.unitId, task.unitId);
  assert.equal(edit.expectedUpdatedAt, '2026-12-12T15:20:33.123456+00:00');
  assert.deepEqual(edit.changedFields, ['nextAction', 'followUpDate']);

  // V1 ops_task_update_v1 enforces max 200 chars on title
  assert.throws(() => planTaskEdit(task, { title: 'A'.repeat(201) }), /200/);
  assert.throws(() => planTaskEdit(task, { status: 'waiting', waitingOn: null }), /waitingOn/);

  const archivedPlan = planArchiveOrRestoreTask(task, 'archive', 'Duplicate created during rehearsal');
  assert.equal(archivedPlan.resultingArchived, true);
  assert.equal(archivedPlan.expectedUpdatedAt, task.updatedAt);

  // V1 task_cleanup_v1.sql & today-history.js (PR #92): restore clears archived_at and preserves saved task.status
  const archivedPendingTask = sampleTask({ archived: true, status: 'pending' });
  const restorePlan = planArchiveOrRestoreTask(archivedPendingTask, 'restore', 'Reopened for follow-up');
  assert.equal(restorePlan.resultingArchived, false);
  assert.equal(restorePlan.resultingStatus, 'pending');

  const archivedWaitingTask = sampleTask({ archived: true, status: 'waiting', waitingOn: 'Leslie' });
  const restoreWaiting = planArchiveOrRestoreTask(archivedWaitingTask, 'restore', 'Restored waiting task');
  assert.equal(restoreWaiting.resultingStatus, 'waiting');
});

test('partitionMorningSnapshot enforces PR #96 dependency-first partition, earliest due/follow-up date, hero deduplication, and undated-never-late', () => {
  const today = '2026-12-12';
  const overdue = sampleTask({
    id: 't-overdue',
    code: 'OAK-1',
    priorityLevel: 3,
    dueDate: '2026-12-10',
  });
  const followUpDueToday = sampleTask({
    id: 't-followup-today',
    code: 'OAK-1B',
    priorityLevel: 3,
    dueDate: '2026-12-20',
    followUpDate: '2026-12-12',
  });
  const highUndated = sampleTask({
    id: 't-high-undated',
    code: 'OAK-2',
    priorityLevel: 2,
    dueDate: null,
    followUpDate: null,
  });
  const normalUndated = sampleTask({
    id: 't-normal-undated',
    code: 'OAK-3',
    priorityLevel: 3,
    dueDate: null,
    followUpDate: null,
  });
  const urgentWaiting = sampleTask({
    id: 't-waiting-urgent',
    code: 'OAK-4',
    priorityLevel: 1,
    dueDate: '2026-12-11',
    status: 'waiting',
    waitingOn: 'Leslie',
    blockedReason: 'Waiting on owner rent approval',
  });
  const cancelledRaw = sampleTask({
    id: 't-cancelled-raw',
    code: 'OAK-5',
    priorityLevel: 1,
    status: 'deferred',
    rawStatus: 'cancelled',
    dueDate: '2026-12-09',
  });

  const snap = partitionMorningSnapshot(
    [normalUndated, urgentWaiting, highUndated, overdue, followUpDueToday, cancelledRaw],
    today,
  );
  assert.equal(snap.attentionCount, 2); // overdue + followUpDueToday (earliest of due/followUp); urgentWaiting partitioned to Waiting; cancelledRaw excluded
  assert.equal(snap.highActionableCount, 1); // highUndated is high actionable, NOT late
  assert.equal(snap.waitingCount, 1);
  assert.equal(snap.waitingTasks[0].priorityLevel, 1);
  assert.equal(snap.heroTask?.id, 't-overdue');
  assert.equal(snap.heroMode, 'first_eligible');
  assert.equal(
    snap.visibleListWithoutHero.some((t) => t.id === 't-overdue'),
    false,
  );
  assert.equal(
    snap.attentionTasks.some((t) => t.id === 't-cancelled-raw') ||
      snap.highActionableTasks.some((t) => t.id === 't-cancelled-raw') ||
      snap.visibleListWithoutHero.some((t) => t.id === 't-cancelled-raw'),
    false,
  );

  // Explicit choice ignored if waiting; falls back to first eligible
  const waitingChoice = partitionMorningSnapshot(
    [normalUndated, urgentWaiting, highUndated, overdue],
    today,
    't-waiting-urgent',
  );
  assert.equal(waitingChoice.heroTask?.id, 't-overdue');
  assert.equal(waitingChoice.heroMode, 'first_eligible');
});

test('validatePlanReviewV1 and verifyPlanApprovalReceiptV1 enforce V1 plan-review-api.js proof contract', () => {
  const proposalId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const eventId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const planId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const reviewerId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const contentHash = 'a'.repeat(64);

  const review: PlanReviewV1 = {
    schema_version: 'oaktown.plan-review.v1',
    proposal_id: proposalId,
    review_token: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    confirmation: `APPROVE ${proposalId}`,
    content_hash: contentHash,
    expires_at: '2026-12-12T16:00:00Z',
    event: {
      id: eventId,
      entity_type: 'morning_plan',
      entity_id: planId,
      event_type: 'morning_plan_approved_v1',
      event_metadata: {
        approval_contract: 'oaktown.sod-review.v1',
        review_request_id: proposalId,
        plan: { planId },
      },
    },
  };

  assert.equal(validatePlanReviewV1(review), true);
  assert.equal(
    verifyPlanApprovalReceiptV1(
      review,
      {
        event: {
          id: eventId,
          actor_id: reviewerId,
          review_proof: { request_id: proposalId, content_hash: contentHash },
        },
        receipt: {
          schema_version: 'oaktown.plan-approval-receipt.v1',
          proposal_id: proposalId,
          event_id: eventId,
          reviewer_id: reviewerId,
          content_hash: contentHash,
        },
      },
      reviewerId,
    ),
    true,
  );

  // Mismatched hash rejected
  assert.equal(
    verifyPlanApprovalReceiptV1(
      review,
      {
        event: {
          id: eventId,
          actor_id: reviewerId,
          review_proof: { request_id: proposalId, content_hash: 'b'.repeat(64) },
        },
        receipt: {
          schema_version: 'oaktown.plan-approval-receipt.v1',
          proposal_id: proposalId,
          event_id: eventId,
          reviewer_id: reviewerId,
          content_hash: contentHash,
        },
      },
      reviewerId,
    ),
    false,
  );
});

test('Focus-to-tool context preserves relational IDs and rejects automatic task completion on tool return', () => {
  const task = sampleTask();
  const ctx = buildFocusToolReturnContext(task, 'notices', 485);

  assert.deepEqual(assertToolActionPreservesActiveTask(ctx, task), { ok: true });

  const autoCompleted = sampleTask({ status: 'completed' });
  const bad = assertToolActionPreservesActiveTask(ctx, autoCompleted);
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.reason, /never automatically mark the task complete/);
});
