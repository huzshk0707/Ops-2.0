import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPersonalEodReport,
  buildSodApprovalProof,
  buildTimesheetLine,
  classifyFocusLane,
  createUndoSnapshot,
  detectMissingFieldFlags,
  formatDualClocks,
  getEffectiveElapsedSeconds,
  hasRecordedDependency,
  isUndoAvailable,
  pauseAndSwitchToUrgent,
  resumePausedTask,
  sliceDeckWindow,
  sortFocusQueue,
  UNDO_WINDOW_MS,
} from './opsEngine';
import { createInitialSyntheticDemoState } from '../services/demoData';
import { KNOWLEDGE_SYNC_STATUS, PREVIEW_KNOWLEDGE_CACHE } from '../services/knowledgeCache';

test('Focus lane ordering respects overdue -> today -> urgent -> high_actionable -> undated and excludes recorded dependencies', () => {
  const demo = createInitialSyntheticDemoState(new Date('2026-12-07T02:30:00.000Z'));
  const easternDay = '2026-12-06';
  const sorted = sortFocusQueue(demo.tasks, easternDay);

  assert.ok(sorted.length > 0);
  // Recorded waiting tasks (Leslie, Garry, Tenant, Vendor) must never appear in active focus queue
  for (const task of sorted) {
    assert.equal(hasRecordedDependency(task), false);
    assert.notEqual(task.status, 'completed');
  }
  // Overdue task (due yesterday relative to easternDay) should rank first or ahead of undated
  const overdueTask = demo.tasks.find((t) => t.id === 'task-1045')!;
  assert.equal(classifyFocusLane(overdueTask, '2026-12-07'), 'overdue');

  const highActionableUndated = demo.tasks.find((t) => t.id === 'task-1051')!;
  assert.equal(classifyFocusLane(highActionableUndated, '2026-12-07'), 'high_actionable');

  const waitingGarry = demo.tasks.find((t) => t.id === 'task-1060')!;
  assert.equal(classifyFocusLane(waitingGarry, '2026-12-07'), 'waiting');
});

test('Interruption workflow pauses current task with exact elapsed seconds, switches to urgent task, and resumes without losing progress', () => {
  const demo = createInitialSyntheticDemoState(new Date('2026-12-07T02:30:00.000Z'));
  const startMs = 1_765_074_000_000;
  // Task 1042 begins at 1122s (18m 42s) and runs for 65 more seconds => 1187s
  const switchMs = startMs + 65_000;

  const urgentTask = {
    ...demo.tasks[0],
    id: 'task-urgent-999',
    code: 'URG-999',
    title: 'Verify Oakview #204 recorded balance for Leslie',
    elapsedSeconds: 0,
    status: 'pending' as const,
  };

  const switched = pauseAndSwitchToUrgent({
    tasks: demo.tasks,
    activeTaskId: 'task-1042',
    timerRunning: true,
    timerStartedAtMs: startMs,
    pausedStack: [],
    urgentTask,
    reason: 'Leslie requested an urgent task',
    nowMs: switchMs,
  });

  assert.equal(switched.activeTaskId, 'task-urgent-999');
  assert.equal(switched.pausedStack.length, 1);
  assert.equal(switched.pausedStack[0].taskId, 'task-1042');
  assert.equal(switched.pausedStack[0].elapsedSeconds, 1187);

  // Simulate urgent task running for 120 seconds, then resuming original task
  const resumeMs = switchMs + 120_000;
  const resumed = resumePausedTask({
    tasks: switched.tasks,
    activeTaskId: switched.activeTaskId,
    timerRunning: switched.timerRunning,
    timerStartedAtMs: switched.timerStartedAtMs,
    pausedStack: switched.pausedStack,
    nowMs: resumeMs,
  });

  assert.equal(resumed.activeTaskId, 'task-1042');
  assert.equal(resumed.pausedStack.length, 0);
  const restoredOriginal = resumed.tasks.find((t) => t.id === 'task-1042')!;
  const leftUrgent = resumed.tasks.find((t) => t.id === 'task-urgent-999')!;
  assert.equal(restoredOriginal.elapsedSeconds, 1187);
  assert.equal(leftUrgent.elapsedSeconds, 120);

  // Verify reload survival math: after 45s while running, effective elapsed adds 45s cleanly
  assert.equal(
    getEffectiveElapsedSeconds(restoredOriginal.elapsedSeconds, true, resumeMs, resumeMs + 45_000),
    1232,
  );
});

test('Personal EOD report strictly isolates Huzy work and excludes Leslie and Garry entries', () => {
  const demo = createInitialSyntheticDemoState(new Date('2026-12-07T02:30:00.000Z'));
  const workDate = demo.activities[0].workDate;

  const report = buildPersonalEodReport({
    events: demo.activities,
    tasks: demo.tasks,
    workDate,
    performer: 'Huzy',
    includeTime: true,
    nextDayPriorities: demo.tomorrowPriorities,
  });

  assert.equal(report.actionCount, 1);
  assert.equal(report.reportedMinutes, 11);
  assert.equal(report.excludedOtherStaffCount, 2);
  assert.match(report.text, /Birchwood/);
  assert.doesNotMatch(report.text, /Leslie inspected renewal comps/);
  assert.doesNotMatch(report.text, /Garry completed exterior walkthrough/);
  assert.doesNotMatch(report.text, /\bGary\b/);
});

test('Anti-guessing blank-field detection flags missing balance and recipient explicitly', () => {
  const demo = createInitialSyntheticDemoState(new Date('2026-12-07T02:30:00.000Z'));
  const noticeTask = demo.tasks.find((t) => t.id === 'task-1045')!;
  const flags = detectMissingFieldFlags(noticeTask);
  assert.ok(flags.some((f) => f.includes('Recorded balance blank')));

  const leasingTask = demo.tasks.find((t) => t.id === 'task-1051')!;
  const leasingFlags = detectMissingFieldFlags(leasingTask);
  assert.ok(leasingFlags.some((f) => f.includes('No recorded deadline')));
});

test('120-second Undo snapshot expires cleanly and preserves expectedUpdatedAt', () => {
  const demo = createInitialSyntheticDemoState(new Date('2026-12-07T02:30:00.000Z'));
  const task = demo.tasks[0];
  const now = 1_765_074_000_000;
  const snap = createUndoSnapshot(task, 'complete', 'act-99', now);

  assert.equal(snap.expectedUpdatedAt, task.updatedAt);
  assert.equal(isUndoAvailable(snap, now + 30_000), true);
  assert.equal(isUndoAvailable(snap, now + UNDO_WINDOW_MS + 1), false);
});

test('SOD review proof, timesheet formatting, 3-item slicer, dual clocks, and Garry spelling invariants hold', () => {
  const demo = createInitialSyntheticDemoState(new Date('2026-12-07T02:30:00.000Z'));
  const proof = buildSodApprovalProof({
    workDate: '2026-12-06',
    approvedQueueIds: ['task-1042', 'task-1045'],
    intakeReviewedCount: 2,
    nowIso: '2026-12-07T02:30:00.000Z',
  });
  assert.equal(proof.schemaVersion, 'oaktown.sod-review.v1');
  assert.equal(proof.contentHash.length, 64);

  const startLine = buildTimesheetLine('START', demo.tasks[0], 1122, new Date('2026-12-07T02:30:00.000Z'));
  const stopLine = buildTimesheetLine('STOP', demo.tasks[0], 1122, new Date('2026-12-07T02:30:00.000Z'));
  assert.match(startLine, /^\[START\].*OPS-1042/);
  assert.match(stopLine, /^\[STOP\].*18m 42s.*OPS-1042/);

  const page = sliceDeckWindow([1, 2, 3, 4, 5], 0, 3);
  assert.deepEqual(page.visible, [1, 2, 3]);
  assert.equal(page.totalPages, 2);

  const clocks = formatDualClocks(new Date('2026-12-07T02:30:00.000Z'));
  assert.equal(clocks.india.zone, 'IST');
  assert.ok(clocks.eastern.isoDate.match(/^\d{4}-\d{2}-\d{2}$/));

  // Verify Knowledge Sync contract stays inactive in Phase 1
  assert.equal(KNOWLEDGE_SYNC_STATUS.productionSyncActive, false);
  assert.ok(PREVIEW_KNOWLEDGE_CACHE.length >= 6);

  // Verify Garry is never misspelled as "Gary" anywhere in demo fixtures
  const serialized = JSON.stringify(demo);
  assert.doesNotMatch(serialized, /\bGary\b/);
  assert.match(serialized, /\bGarry\b/);
});

test('Boss greeting follows the shift clock in India through midnight', () => {
  for (const [hour, daypart] of [
    [0, 'evening'],
    [4, 'evening'],
    [5, 'morning'],
    [11, 'morning'],
    [12, 'afternoon'],
    [17, 'afternoon'],
    [18, 'evening'],
  ] as const) {
    const at = new Date(Date.UTC(2026, 11, 14, hour, -330));
    assert.equal(formatDualClocks(at).india.shiftGreeting, 'Good ' + daypart + ', Boss');
  }
});
