import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDualClocks } from './opsEngine';
import {
  composeSodEmailDraft,
  getSelectableSodCandidates,
  isValidIsoDate,
  LIVE_OPERATIONS_ENABLED,
  planFocusAction,
  SOD_RECURRING_CONSTANTS,
  sodLineFromTask,
  toEasternLocalDate,
  validateOperatingModeTransition,
  validateUndoConcurrency,
  verifyTaskReceiptV1,
  type TaskReceiptV1,
} from './v1Parity';
import type { OpsTask, UndoSnapshot } from '../types/ops';

const DAY = '2026-11-15';
const TASK_ID = '00000000-0000-4000-8000-000000000001';
const SESSION_ID = '10000000-0000-4000-8000-000000000001';

function makeFocusTask(overrides: Partial<OpsTask> = {}): OpsTask {
  return {
    id: TASK_ID,
    code: 'DEMO-101',
    title: 'Fictional inspection',
    nextAction: 'Verify checklist',
    priorityLevel: 2,
    status: 'pending',
    workflowModule: 'portfolio',
    propertyLabel: 'Oakview Terrace',
    unitLabel: '#101',
    recipientLabel: null,
    recordedAmountCents: null,
    dueDate: '2026-11-13',
    dueAt: '2026-11-13T14:15:00Z',
    followUpDate: null,
    waitingOn: null,
    waitingSinceHours: null,
    blockedReason: null,
    updatedAt: '2026-11-15T12:00:00.123456Z',
    elapsedSeconds: 0,
    externalLinks: [],
    sourceNote: 'Synthetic test',
    sopId: 'sop-portfolio-ops',
    ...overrides,
  };
}

// --- Ported from V1 workspace-clocks.test.cjs ---

test('V1 parity: Eastern and India clocks show the same instant across date boundary', () => {
  const reading = formatDualClocks(new Date('2026-11-01T20:00:00Z'));
  assert.equal(reading.eastern.time, '03:00:00 PM');
  assert.equal(reading.eastern.date, 'Sun, Nov 1');
  assert.equal(reading.eastern.zone, 'EST');
  assert.equal(reading.india.time, '01:30:00 AM');
  assert.equal(reading.india.date, 'Mon, Nov 2');
  assert.equal(reading.india.zone, 'IST');
});

test('V1 parity: Eastern falls back from EDT to EST while India continues forward', () => {
  const before = formatDualClocks(new Date('2026-11-01T05:59:59Z'));
  const after = formatDualClocks(new Date('2026-11-01T06:00:00Z'));
  assert.equal(before.eastern.time, '01:59:59 AM');
  assert.equal(before.eastern.zone, 'EDT');
  assert.equal(after.eastern.time, '01:00:00 AM');
  assert.equal(after.eastern.zone, 'EST');
  assert.equal(before.india.time, '11:29:59 AM');
  assert.equal(after.india.time, '11:30:00 AM');
});

test('V1 parity: Eastern spring forward skips the missing hour', () => {
  const before = formatDualClocks(new Date('2026-03-08T06:59:59Z'));
  const after = formatDualClocks(new Date('2026-03-08T07:00:00Z'));
  assert.equal(before.eastern.time, '01:59:59 AM');
  assert.equal(before.eastern.zone, 'EST');
  assert.equal(after.eastern.time, '03:00:00 AM');
  assert.equal(after.eastern.zone, 'EDT');
  assert.equal(after.india.time, '12:30:00 PM');
});

test('V1 parity: Eastern local date handles midnight & DST boundary accurately', () => {
  assert.equal(toEasternLocalDate('2026-11-01T03:59:00Z'), '2026-10-31');
  assert.equal(toEasternLocalDate('2026-11-01T05:30:00Z'), '2026-11-01');
  assert.equal(toEasternLocalDate('2026-11-02T05:00:00Z'), '2026-11-02');
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-11-09'), true);
});

// --- Ported from V1 sod-model.test.cjs ---

test('V1 parity: SOD composition places specific priorities above 3 recurring responsibilities and handles weekend greeting', () => {
  const draft = composeSodEmailDraft({
    workDate: '2026-11-09',
    greeting: 'normal',
    selected: [
      {
        id: 'fictional-1',
        subject: 'Example Court – Document Filing',
        action: 'Verify the source document and file it in the correct property record.',
      },
    ],
    extras: 'Fictional Account – Balance Review: Check the ledger before preparing any notices.',
    constants: SOD_RECURRING_CONSTANTS,
  });

  assert.equal(draft.specificCount, 2);
  assert.equal(draft.recurringCount, 3);
  assert.match(draft.text, /Good Morning Leslie,/);
  assert.match(draft.text, /Hope you're doing well!/);
  assert.ok(draft.text.endsWith('Thank you, and wishing you a wonderful Monday!'));

  const weekendDraft = composeSodEmailDraft({
    workDate: '2026-11-09',
    greeting: 'weekend',
    constants: [SOD_RECURRING_CONSTANTS[0]],
  });
  assert.match(weekendDraft.text, /Hope you had a good weekend!/);
  assert.doesNotMatch(weekendDraft.text, /Hope you're doing well/);
});

test('V1 parity: SOD strips private task IDs, excludes completed/archived tasks, and rejects malformed lines & invalid dates', () => {
  const saved = {
    id: 'private-123',
    task_code: 'M12',
    task_title: 'Fictional lease follow-up',
    status: 'pending',
    priority: 'high',
    intake_details: { next_action: 'Confirm signature status.' },
  };
  const before = JSON.stringify(saved);
  const line = sodLineFromTask(saved);
  const draft = composeSodEmailDraft({
    workDate: '2026-11-09',
    greeting: 'normal',
    selected: [line],
    constants: [],
  });
  assert.match(draft.text, /Fictional lease follow-up: Confirm signature status/);
  assert.doesNotMatch(draft.text, /private-123|M12/);
  assert.equal(JSON.stringify(saved), before);

  const candidates = getSelectableSodCandidates([
    { id: 'a', status: 'completed' },
    { id: 'b', status: 'cancelled' },
    { id: 'c', status: 'pending', archived_at: '2026-11-09' },
    { id: 'd', status: 'waiting', priority: 'low' },
    { id: 'e', status: 'pending', priority: 'urgent' },
  ]);
  assert.deepEqual(
    candidates.map((x) => x.id),
    ['e', 'd'],
  );

  for (const badDate of ['', 'Friday', '2026-02-30', '2026-11-09T00:00:00Z']) {
    assert.throws(
      () => composeSodEmailDraft({ workDate: badDate, greeting: 'normal' }),
      /valid Louisville work date/,
    );
  }
  for (const badExtra of ['Task without colon', 'Subject only:', ': Action only']) {
    assert.throws(
      () => composeSodEmailDraft({ workDate: '2026-11-09', greeting: 'normal', extras: badExtra }),
      /Manual SOD lines/,
    );
  }
  for (const item of SOD_RECURRING_CONSTANTS) {
    assert.doesNotMatch(item.text, /\bGary\b/);
  }
});

// --- Ported from V1 focus-actions-model.test.cjs ---

test('V1 parity: completion requires summary, preserves due_at, and clears waiting blockers reversibly', () => {
  const waitingTask = makeFocusTask({ status: 'waiting', waitingOn: 'Leslie' });
  assert.throws(() => planFocusAction(waitingTask, 'complete', {}, DAY), /Describe/);

  const plan = planFocusAction(
    waitingTask,
    'complete',
    { summary: 'Inspection finished and report filed.' },
    DAY,
  );
  assert.deepEqual(plan.changes, {
    status: 'completed',
    completion_summary: 'Inspection finished and report filed.',
  });
  assert.deepEqual(plan.clears, ['waiting_on']);
  assert.equal(waitingTask.status, 'waiting'); // immutable input
  assert.equal(plan.after.dueAt, waitingTask.dueAt);
  assert.deepEqual(plan.reverse, {
    changes: { status: 'waiting', waiting_on: 'Leslie' },
    clears: ['completion_summary'],
  });
});

test('V1 parity: deferral validates later Eastern dates, preserves due date, and blocks waiting tasks', () => {
  const t = makeFocusTask();
  const plan = planFocusAction(t, 'defer', { date: '2026-11-18' }, DAY);
  assert.deepEqual(Object.keys(plan.changes), ['follow_up']);
  assert.equal(plan.after.status, t.status);
  assert.equal(plan.after.dueDate, t.dueDate);

  for (const badDate of ['2026-02-30', '2026-11-15', '2026-11-14', 'bad']) {
    assert.throws(() => planFocusAction(t, 'defer', { date: badDate }, DAY), /Choose/);
  }
  assert.throws(
    () => planFocusAction(makeFocusTask({ status: 'waiting' }), 'defer', { date: '2026-11-18' }, DAY),
    /need review/,
  );
});

test('V1 parity: Undo enforces microsecond updated_at concurrency and 120s window; task receipt readback verifies fields', () => {
  const t = makeFocusTask();
  const plan = planFocusAction(t, 'defer', { date: '2026-11-18' }, DAY);
  const updatedRow = {
    id: TASK_ID,
    updated_at: '2026-11-15T13:00:00.123456Z',
    status: 'pending',
    due_at: t.dueAt,
    notes: null,
  };
  const receipt: TaskReceiptV1 = {
    schema_version: 'oaktown.task-receipt.v1',
    session_id: SESSION_ID,
    batch_ref: 'focus-1',
    tasks: [updatedRow],
    proposals: [{ task_id: TASK_ID, proposal_ref: 'P1', result: 'imported' }],
  };

  assert.equal(verifyTaskReceiptV1(plan, receipt, updatedRow, SESSION_ID, 'focus-1'), true);
  assert.equal(
    verifyTaskReceiptV1(
      plan,
      receipt,
      { ...updatedRow, updated_at: '2026-11-15T13:00:00.123457Z' },
      SESSION_ID,
      'focus-1',
    ),
    false,
  );
  assert.equal(verifyTaskReceiptV1(plan, receipt, updatedRow, 'other-session', 'focus-1'), false);

  const snap: UndoSnapshot = {
    id: 'undo-1',
    taskId: TASK_ID,
    taskCode: t.code,
    taskTitle: t.title,
    actionKind: 'complete',
    expectedUpdatedAt: '2026-11-15T13:00:00.123456Z',
    previousTask: t,
    addedActivityId: null,
    expiresAtMs: 121_000,
  };

  assert.equal(
    validateUndoConcurrency(makeFocusTask({ updatedAt: '2026-11-15T13:00:00.123456Z' }), snap, 1001).ok,
    true,
  );
  assert.equal(
    validateUndoConcurrency(makeFocusTask({ updatedAt: '2026-11-15T13:00:00.123457Z' }), snap, 1001).ok,
    false,
  );
  assert.equal(
    validateUndoConcurrency(makeFocusTask({ updatedAt: '2026-11-15T13:00:00.123456Z' }), snap, 121_000).ok,
    false,
  );
});

test('Phase 1.5 Operating Mode guard hard-disables Live Operations while permitting Demo and Staging Read-Only', () => {
  assert.equal(LIVE_OPERATIONS_ENABLED, false);
  assert.equal(validateOperatingModeTransition('synthetic_demo').allowed, true);
  assert.equal(validateOperatingModeTransition('staging_readonly').allowed, true);

  const liveAttempt = validateOperatingModeTransition('live_operations');
  assert.equal(liveAttempt.allowed, false);
  assert.match(liveAttempt.reason ?? '', /disabled/i);
});
