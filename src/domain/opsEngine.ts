import type {
  OpsTask,
  PausedTaskEntry,
  SodApprovalProof,
  UndoSnapshot,
  WorkActivityEvent,
} from '../types/ops';

export const EASTERN_ZONE = 'America/New_York';
export const INDIA_ZONE = 'Asia/Kolkata';
export const DEFAULT_PERFORMER = 'Huzy';
export const UNDO_WINDOW_MS = 120_000;

export interface DualClockReading {
  eastern: { zone: string; time: string; date: string; isoDate: string };
  india: { zone: string; time: string; date: string; shiftGreeting: string };
}

export function formatEasternIsoDate(at: Date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: EASTERN_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatDualClocks(at: Date = new Date()): DualClockReading {
  const timeOpts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  };
  const dateOpts: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  };

  const easternZonePart =
    new Intl.DateTimeFormat('en-US', {
      ...timeOpts,
      timeZone: EASTERN_ZONE,
      timeZoneName: 'short',
    })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value ?? 'ET';

  const istHour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: INDIA_ZONE,
      hour: '2-digit',
      hour12: false,
    }).format(at),
  );

  const shiftGreeting =
    istHour >= 18 || istHour < 5
      ? 'Good evening — Night Shift'
      : istHour < 12
        ? 'Good morning — Shift Wrap'
        : 'Good afternoon — Pre-Shift';

  return {
    eastern: {
      zone: easternZonePart,
      time: new Intl.DateTimeFormat('en-US', { ...timeOpts, timeZone: EASTERN_ZONE }).format(at),
      date: new Intl.DateTimeFormat('en-US', { ...dateOpts, timeZone: EASTERN_ZONE }).format(at),
      isoDate: formatEasternIsoDate(at),
    },
    india: {
      zone: 'IST',
      time: new Intl.DateTimeFormat('en-US', { ...timeOpts, timeZone: INDIA_ZONE }).format(at),
      date: new Intl.DateTimeFormat('en-US', { ...dateOpts, timeZone: INDIA_ZONE }).format(at),
      shiftGreeting,
    },
  };
}

/**
 * Reuses PR #89 Oaktown-ops dependency semantics:
 * Only explicit waiting/blocked status, non-empty waitingOn, or non-empty blockedReason
 * qualifies as a recorded dependency. Never invent a waiting party.
 */
export function hasRecordedDependency(task: OpsTask): boolean {
  return (
    task.status === 'waiting' ||
    task.status === 'blocked' ||
    Boolean(task.waitingOn) ||
    Boolean(task.blockedReason && task.blockedReason.trim())
  );
}

const TERMINAL_RAW_STATUSES = new Set([
  'completed',
  'done',
  'closed',
  'cancelled',
  'canceled',
  'declined',
]);

export function isTaskActive(task: OpsTask): boolean {
  if (task.archived) return false;
  if (task.status === 'completed' || task.status === 'deferred') return false;
  const raw = (task.rawStatus ?? '').trim().toLowerCase();
  if (raw && TERMINAL_RAW_STATUSES.has(raw)) return false;
  return true;
}

/**
 * Matches V1 `today-model.js` `scheduled(task)` and `morning_priority_snapshot.sql`:
 * Picks the earliest valid Eastern date across `dueDate` and `followUpDate`.
 * Undated tasks return `null` and are NEVER treated as late.
 */
export function getEarliestScheduleDate(task: Pick<OpsTask, 'dueDate' | 'followUpDate'>): string | null {
  const candidates: string[] = [];
  if (task.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) {
    candidates.push(task.dueDate);
  }
  if (task.followUpDate && /^\d{4}-\d{2}-\d{2}$/.test(task.followUpDate)) {
    candidates.push(task.followUpDate);
  }
  if (candidates.length === 0) return null;
  candidates.sort();
  return candidates[0];
}

export type FocusLane =
  | 'overdue'
  | 'today'
  | 'urgent'
  | 'high_actionable'
  | 'waiting'
  | 'upcoming'
  | 'undated';

export function classifyFocusLane(task: OpsTask, easternDay: string): FocusLane {
  if (hasRecordedDependency(task)) return 'waiting';
  const scheduleDate = getEarliestScheduleDate(task);
  if (scheduleDate && scheduleDate < easternDay) return 'overdue';
  if (scheduleDate && scheduleDate === easternDay) return 'today';
  if (task.priorityLevel === 1) return 'urgent';
  if (task.priorityLevel === 2 && task.nextAction.trim().length > 0 && !scheduleDate) {
    return 'high_actionable';
  }
  if (scheduleDate && scheduleDate > easternDay) return 'upcoming';
  return 'undated';
}

const LANE_RANK: Record<FocusLane, number> = {
  overdue: 0,
  today: 1,
  urgent: 2,
  high_actionable: 3,
  upcoming: 4,
  undated: 5,
  waiting: 6,
};

/**
 * Preserves Oaktown-ops Focus Board ordering + earliest schedule tie-breaker +
 * oldest valid updatedAt tie-breaker for equally ranked undated tasks.
 */
export function sortFocusQueue(tasks: OpsTask[], easternDay: string): OpsTask[] {
  return [...tasks]
    .filter((t) => isTaskActive(t) && !hasRecordedDependency(t))
    .sort((a, b) => {
      const laneDiff = LANE_RANK[classifyFocusLane(a, easternDay)] - LANE_RANK[classifyFocusLane(b, easternDay)];
      if (laneDiff !== 0) return laneDiff;
      const aSched = getEarliestScheduleDate(a);
      const bSched = getEarliestScheduleDate(b);
      if (aSched && bSched && aSched !== bSched) {
        return aSched.localeCompare(bSched);
      }
      if (a.priorityLevel !== b.priorityLevel) return a.priorityLevel - b.priorityLevel;
      const aTime = Date.parse(a.updatedAt);
      const bTime = Date.parse(b.updatedAt);
      if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
        return aTime - bTime;
      }
      return a.code.localeCompare(b.code);
    });
}

/**
 * Hard rule: Never guess missing property/unit, recipient, amount, or due date.
 * Return explicit human-readable verification flags for every unknown field.
 */
export function detectMissingFieldFlags(task: Pick<OpsTask, 'propertyLabel' | 'unitLabel' | 'recipientLabel' | 'recordedAmountCents' | 'dueDate' | 'workflowModule'>): string[] {
  const flags: string[] = [];
  if (!task.propertyLabel) flags.push('Property unconfirmed — left blank');
  if (!task.unitLabel) flags.push('Unit unconfirmed — left blank');
  if (!task.recipientLabel && (task.workflowModule === 'notices' || task.workflowModule === 'renewals' || task.workflowModule === 'new-lease')) {
    flags.push('Recipient blank — verify tenancy record before use');
  }
  if (task.workflowModule === 'notices' && task.recordedAmountCents === null) {
    flags.push('Recorded balance blank — verify REI Hub ledger (never calculate late fees)');
  }
  if (!task.dueDate) flags.push('No recorded deadline');
  return flags;
}

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationWords(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function getEffectiveElapsedSeconds(
  baseElapsedSeconds: number,
  timerRunning: boolean,
  timerStartedAtMs: number | null,
  nowMs: number = Date.now(),
): number {
  if (!timerRunning || timerStartedAtMs === null) {
    return Math.max(0, Math.floor(baseElapsedSeconds));
  }
  const delta = Math.max(0, Math.floor((nowMs - timerStartedAtMs) / 1000));
  return Math.max(0, Math.floor(baseElapsedSeconds) + delta);
}

/**
 * Interruption-safe pause & switch:
 * Freezes the current task's exact elapsed seconds, pushes it onto the pausedStack,
 * and activates the urgent task without losing a second of progress.
 */
export function pauseAndSwitchToUrgent(params: {
  tasks: OpsTask[];
  activeTaskId: string | null;
  timerRunning: boolean;
  timerStartedAtMs: number | null;
  pausedStack: PausedTaskEntry[];
  urgentTask: OpsTask;
  reason: string;
  nowMs: number;
}): {
  tasks: OpsTask[];
  activeTaskId: string;
  timerRunning: boolean;
  timerStartedAtMs: number;
  pausedStack: PausedTaskEntry[];
} {
  const { tasks, activeTaskId, timerRunning, timerStartedAtMs, pausedStack, urgentTask, reason, nowMs } = params;
  let nextPausedStack = [...pausedStack];
  const updatedTasks = tasks.map((task) => {
    if (task.id !== activeTaskId) return task;
    const frozenElapsed = getEffectiveElapsedSeconds(
      task.elapsedSeconds,
      timerRunning,
      timerStartedAtMs,
      nowMs,
    );
    nextPausedStack = [
      {
        taskId: task.id,
        elapsedSeconds: frozenElapsed,
        pausedAt: new Date(nowMs).toISOString(),
        reason,
      },
      ...nextPausedStack.filter((entry) => entry.taskId !== task.id),
    ];
    return {
      ...task,
      elapsedSeconds: frozenElapsed,
      status: task.status === 'pending' ? ('in_progress' as const) : task.status,
    };
  });

  const exists = updatedTasks.some((t) => t.id === urgentTask.id);
  const mergedTasks = exists
    ? updatedTasks.map((t) => (t.id === urgentTask.id ? { ...t, status: 'in_progress' as const } : t))
    : [{ ...urgentTask, status: 'in_progress' as const }, ...updatedTasks];

  return {
    tasks: mergedTasks,
    activeTaskId: urgentTask.id,
    timerRunning: true,
    timerStartedAtMs: nowMs,
    pausedStack: nextPausedStack,
  };
}

/**
 * Resumes the most recently paused task (or a specific paused taskId),
 * preserving elapsed seconds on the task we are leaving as well.
 */
export function resumePausedTask(params: {
  tasks: OpsTask[];
  activeTaskId: string | null;
  timerRunning: boolean;
  timerStartedAtMs: number | null;
  pausedStack: PausedTaskEntry[];
  targetTaskId?: string;
  nowMs: number;
}): {
  tasks: OpsTask[];
  activeTaskId: string | null;
  timerRunning: boolean;
  timerStartedAtMs: number | null;
  pausedStack: PausedTaskEntry[];
} {
  const { tasks, activeTaskId, timerRunning, timerStartedAtMs, pausedStack, targetTaskId, nowMs } = params;
  const entry = targetTaskId
    ? pausedStack.find((item) => item.taskId === targetTaskId)
    : pausedStack[0];
  if (!entry) {
    return { tasks, activeTaskId, timerRunning, timerStartedAtMs, pausedStack };
  }

  const remainingStack = pausedStack.filter((item) => item.taskId !== entry.taskId);
  const nextTasks = tasks.map((task) => {
    if (task.id === activeTaskId && activeTaskId !== entry.taskId) {
      return {
        ...task,
        elapsedSeconds: getEffectiveElapsedSeconds(
          task.elapsedSeconds,
          timerRunning,
          timerStartedAtMs,
          nowMs,
        ),
      };
    }
    if (task.id === entry.taskId) {
      return {
        ...task,
        elapsedSeconds: entry.elapsedSeconds,
        status: task.status === 'completed' ? task.status : ('in_progress' as const),
      };
    }
    return task;
  });

  return {
    tasks: nextTasks,
    activeTaskId: entry.taskId,
    timerRunning: true,
    timerStartedAtMs: nowMs,
    pausedStack: remainingStack,
  };
}

export function buildTimesheetLine(
  mode: 'START' | 'STOP',
  task: OpsTask,
  elapsedSeconds: number,
  at: Date = new Date(),
): string {
  const hhmm = new Intl.DateTimeFormat('en-US', {
    timeZone: INDIA_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at);
  const location = [task.propertyLabel, task.unitLabel].filter(Boolean).join(' ') || 'Unassigned Property';
  if (mode === 'START') {
    return `[START] ${hhmm} IST | ${location} | ${task.title} (${task.code})`;
  }
  return `[STOP] ${hhmm} IST | ${formatDurationWords(elapsedSeconds)} | ${location} | ${task.title} (${task.code})`;
}

/**
 * Deterministic lightweight hash for Phase 1 preview SOD review proof (mirrors oaktown.sod-review.v1).
 */
export function computeDeterministicProofHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const partA = (h1 >>> 0).toString(16).padStart(8, '0');
  const partB = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${partA}${partB}${partA}${partB}${partB}${partA}${partA}${partB}`;
}

export function buildSodApprovalProof(params: {
  workDate: string;
  approvedQueueIds: string[];
  intakeReviewedCount: number;
  reviewer?: string;
  nowIso?: string;
}): SodApprovalProof {
  const reviewer = params.reviewer ?? DEFAULT_PERFORMER;
  const approvedAt = params.nowIso ?? new Date().toISOString();
  const canonical = JSON.stringify({
    workDate: params.workDate,
    reviewer,
    approvedQueueIds: params.approvedQueueIds,
    intakeReviewedCount: params.intakeReviewedCount,
  });
  return {
    schemaVersion: 'oaktown.sod-review.v1',
    channel: 'native_staff_review',
    workDate: params.workDate,
    reviewer,
    approvedAt,
    contentHash: computeDeterministicProofHash(canonical),
    approvedQueueIds: [...params.approvedQueueIds],
    intakeReviewedCount: params.intakeReviewedCount,
  };
}

export function createUndoSnapshot(
  previousTask: OpsTask,
  actionKind: UndoSnapshot['actionKind'],
  addedActivityId: string | null,
  nowMs: number = Date.now(),
): UndoSnapshot {
  return {
    id: `undo-${previousTask.id}-${nowMs}`,
    taskId: previousTask.id,
    taskCode: previousTask.code,
    taskTitle: previousTask.title,
    actionKind,
    expectedUpdatedAt: previousTask.updatedAt,
    previousTask: { ...previousTask },
    addedActivityId,
    expiresAtMs: nowMs + UNDO_WINDOW_MS,
  };
}

export function isUndoAvailable(snapshot: UndoSnapshot | null, nowMs: number = Date.now()): boolean {
  return Boolean(snapshot && nowMs < snapshot.expiresAtMs);
}

/**
 * Ported directly from Oaktown-ops eod-model.js:
 * Strictly attributes only explicit performer work on the target Eastern business date.
 * Never attributes Leslie's or Garry's actions to Huzy. Never auto-sends.
 */
export interface EodReportResult {
  subject: string;
  text: string;
  actionCount: number;
  reportedMinutes: number;
  estimatedMinutes: number;
  unprovidedCount: number;
  excludedOtherStaffCount: number;
}

export function buildPersonalEodReport(params: {
  events: WorkActivityEvent[];
  tasks: OpsTask[];
  workDate: string;
  performer?: string;
  includeTime?: boolean;
  nextDayPriorities?: string[];
  pendingItems?: string[];
  updates?: string[];
}): EodReportResult {
  const performer = params.performer ?? DEFAULT_PERFORMER;
  const { events, tasks, workDate, includeTime = true } = params;

  const personalEvents: WorkActivityEvent[] = [];
  let excludedOtherStaffCount = 0;
  let reportedMinutes = 0;
  let estimatedMinutes = 0;
  let unprovidedCount = 0;

  for (const ev of events) {
    if (ev.workDate !== workDate) continue;
    if (ev.performer !== performer) {
      excludedOtherStaffCount++;
      continue;
    }
    personalEvents.push(ev);
    if (ev.minutes === null || ev.durationBasis === 'not_provided') {
      unprovidedCount++;
    } else if (ev.durationBasis === 'user_estimate') {
      estimatedMinutes += ev.minutes;
    } else {
      reportedMinutes += ev.minutes;
    }
  }

  const rows: Array<{ label: string; summary: string; event?: WorkActivityEvent }> = personalEvents.map((ev) => ({
    label: ev.label,
    summary: ev.summary,
    event: ev,
  }));

  for (const task of tasks) {
    if (task.archived || task.status !== 'completed' || !task.eodCompletion) continue;
    if (task.eodCompletion.workDate !== workDate) continue;
    if (task.eodCompletion.completedBy !== performer) {
      excludedOtherStaffCount++;
      continue;
    }
    const alreadyInEvents = personalEvents.some(
      (ev) => ev.taskId === task.id && ev.summary.trim() === task.eodCompletion!.summary.trim(),
    );
    if (!alreadyInEvents) {
      rows.push({
        label: `${task.code} · ${task.title}`,
        summary: task.eodCompletion.summary,
      });
    }
  }

  const dateLabel = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${workDate}T12:00:00Z`));

  const subject = `Daily Task Status / Update – ${dateLabel}`;
  const lines: string[] = [
    `Subject: ${subject}`,
    '',
    'Hey Leslie,',
    '',
    'Please find my end-of-day update based on today’s tasks completed, and follow-ups.',
    '',
    'Today’s Focus & Completed Work',
    '',
  ];

  if (rows.length === 0) {
    lines.push('- No personal completed work recorded for this date.');
  } else {
    for (const item of rows) {
      const timeSuffix =
        includeTime && item.event
          ? ` — ${
              item.event.minutes === null
                ? 'duration not provided'
                : `${item.event.minutes} minutes (${item.event.durationBasis === 'user_estimate' ? 'estimated by you' : 'reported'})`
            }`
          : '';
      lines.push(`- ${item.label}: ${item.summary}${timeSuffix}`);
    }
  }

  const priorities = (params.nextDayPriorities ?? []).filter((s) => s.trim());
  const pending = (params.pendingItems ?? []).filter((s) => s.trim());
  const updates = (params.updates ?? []).filter((s) => s.trim());

  lines.push('', 'Next Day Priorities', '');
  if (priorities.length) {
    priorities.forEach((p) => lines.push(`- ${p}`));
  } else {
    lines.push('- N/A');
  }

  lines.push('', `Pending - ${pending.length ? '' : 'N/A'}`);
  pending.forEach((p) => lines.push(`- ${p}`));

  lines.push('', `Updates - ${updates.length ? '' : 'N/A'}`);
  updates.forEach((u) => lines.push(`- ${u}`));

  if (includeTime) {
    lines.push(
      '',
      'Recorded Time',
      `Known recorded time: ${reportedMinutes + estimatedMinutes} minutes`,
      `Reported: ${reportedMinutes} minutes · Estimated: ${estimatedMinutes} minutes · Duration not provided: ${unprovidedCount} entries`,
      'Time comes only from saved personal work entries; other staff actions are excluded.',
    );
  }

  const isFriday = new Date(`${workDate}T12:00:00Z`).getUTCDay() === 5;
  lines.push(
    '',
    'I would be happy to clarify or share more details if needed.',
    '',
    `Thank you for your support and guidance and have a wonderful ${isFriday ? 'weekend!' : 'day ahead!'}`,
  );

  return {
    subject,
    text: lines.join('\n'),
    actionCount: rows.length,
    reportedMinutes,
    estimatedMinutes,
    unprovidedCount,
    excludedOtherStaffCount,
  };
}

export function sliceDeckWindow<T>(items: T[], pageIndex: number, windowSize = 3): {
  visible: T[];
  page: number;
  totalPages: number;
  startNum: number;
  endNum: number;
} {
  const totalPages = Math.max(1, Math.ceil(items.length / windowSize));
  const safePage = Math.max(0, Math.min(pageIndex, totalPages - 1));
  const start = safePage * windowSize;
  const visible = items.slice(start, start + windowSize);
  return {
    visible,
    page: safePage,
    totalPages,
    startNum: items.length === 0 ? 0 : start + 1,
    endNum: start + visible.length,
  };
}
