import type { OperatingMode, OpsTask, UndoSnapshot } from '../types/ops';
import { sameVersion } from './v1Contracts';

/**
 * Live Operations is strictly hard-disabled in Phase 1B until staging parity is
 * verified and production cutover is explicitly approved.
 */
export const LIVE_OPERATIONS_ENABLED = false;

export const SOD_RECURRING_CONSTANTS = [
  {
    id: 'tenant-communications',
    text: 'Tenant Communications: Monitor and respond promptly to incoming calls, texts, and emails.',
  },
  {
    id: 'inbox-and-followup',
    text: 'Inbox & Follow-Up Tracking: Review daily updates, log follow-ups, and keep priority items current.',
  },
  {
    id: 'leasing-and-ops-support',
    text: 'Leasing & Operations Support: Assist with inquiries, applications, and active property coordination.',
  },
] as const;

export interface SodConstantItem {
  id: string;
  text: string;
}

export interface SodPriorityLine {
  id: string;
  subject: string;
  action: string;
}

/**
 * Validates a YYYY-MM-DD calendar date strictly (rejects impossible dates like 2026-02-30).
 * Matches V1 eod-model.js and sod-model.js validation rules.
 */
export function isValidIsoDate(dateStr: string | null | undefined): dateStr is string {
  if (!dateStr || typeof dateStr !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Converts a UTC ISO instant to an America/New_York YYYY-MM-DD local business date,
 * preserving exact DST transitions (spring forward / fall back).
 */
export function toEasternLocalDate(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) {
    throw new Error('Invalid timestamp for Eastern business date conversion');
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(dt)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Ported from Oaktown-ops V1 sod-model.js:
 * - Filters out completed, cancelled, and archived tasks from morning candidates.
 * - Composes established SOD wording with specific priorities above recurring responsibilities.
 * - Never leaks private task IDs or task codes into outgoing email drafts.
 * - Rejects invalid dates, empty actions, duplicate subjects, and unknown recurring overrides.
 */
export function getSelectableSodCandidates<
  T extends { id: string; status?: string | null; archived?: boolean; archived_at?: string | null; priority?: string | null; priorityLevel?: number },
>(tasks: T[]): T[] {
  const rank = (t: T): number => {
    if (typeof t.priorityLevel === 'number') return t.priorityLevel;
    const p = (t.priority ?? '').toLowerCase();
    if (p === 'urgent') return 1;
    if (p === 'high') return 2;
    if (p === 'normal') return 3;
    return 4;
  };
  return tasks
    .filter((t) => {
      if (t.archived || t.archived_at) return false;
      const st = (t.status ?? '').toLowerCase();
      return !['completed', 'cancelled', 'canceled', 'closed', 'done', 'declined'].includes(st);
    })
    .sort((a, b) => rank(a) - rank(b));
}

export function sodLineFromTask(task: {
  id: string;
  task_title?: string;
  title?: string;
  status?: string | null;
  archived?: boolean;
  archived_at?: string | null;
  nextAction?: string;
  intake_details?: { next_action?: string | null } | null;
}): SodPriorityLine {
  const st = (task.status ?? '').toLowerCase();
  if (task.archived || task.archived_at || ['completed', 'cancelled', 'canceled', 'closed', 'done'].includes(st)) {
    throw new Error('Completed, cancelled, or archived tasks cannot be added to SOD draft');
  }
  const subject = (task.title ?? task.task_title ?? '').trim();
  const action = (task.nextAction ?? task.intake_details?.next_action ?? '').trim();
  if (!subject || !action) {
    throw new Error('Task must include both a title and next action for SOD draft');
  }
  return { id: task.id, subject, action };
}

export function composeSodEmailDraft(options: {
  workDate: string;
  greeting: 'normal' | 'weekend';
  selected?: SodPriorityLine[];
  extras?: string;
  constants?: readonly SodConstantItem[];
}): {
  text: string;
  specificCount: number;
  recurringCount: number;
  weekday: string;
} {
  if (!isValidIsoDate(options.workDate)) {
    throw new Error('A valid Louisville work date (YYYY-MM-DD) is required');
  }

  const allowedConstantIds = new Set<string>(SOD_RECURRING_CONSTANTS.map((c) => c.id));
  const constants = options.constants ?? SOD_RECURRING_CONSTANTS;
  for (const item of constants) {
    if (!allowedConstantIds.has(item.id)) {
      throw new Error(`Unsupported recurring SOD item: ${item.id}`);
    }
  }

  const seenSubjects = new Set<string>(
    constants.map((c) => c.text.split(':')[0]?.trim().toLowerCase() ?? ''),
  );

  const specificLines: string[] = [];
  for (const item of options.selected ?? []) {
    const subj = item.subject.trim();
    const act = item.action.trim();
    if (!subj || !act) {
      throw new Error('Every selected SOD priority must have both subject and action');
    }
    const key = subj.toLowerCase();
    if (seenSubjects.has(key)) {
      throw new Error(`Duplicate SOD priority subject: ${subj}`);
    }
    seenSubjects.add(key);
    specificLines.push(`- ${subj}: ${act}`);
  }

  if (options.extras && options.extras.trim().length > 0) {
    const rawLines = options.extras
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const raw of rawLines) {
      const idx = raw.indexOf(':');
      if (idx <= 0) {
        throw new Error('Manual SOD lines must use "Subject: Action" format');
      }
      const subj = raw.slice(0, idx).trim();
      const act = raw.slice(idx + 1).trim();
      if (!subj || !act) {
        throw new Error('Manual SOD lines require both a subject and an action');
      }
      const key = subj.toLowerCase();
      if (seenSubjects.has(key)) {
        throw new Error(`Duplicate SOD entry: ${subj}`);
      }
      seenSubjects.add(key);
      specificLines.push(`- ${subj}: ${act}`);
    }
  }

  const weekday = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${options.workDate}T12:00:00Z`));

  const greetingLine =
    options.greeting === 'weekend'
      ? 'Hope you had a good weekend!'
      : "Hope you're doing well!";

  const lines: string[] = [
    'Good Morning Leslie,',
    '',
    greetingLine,
    '',
    "I'm getting started for the day. My priorities today are:",
    '',
    ...specificLines,
    ...constants.map((c) => `- ${c.text}`),
    '',
    "Please let me know if there's anything else you'd like me to prioritize today.",
    '',
    `Thank you, and wishing you a wonderful ${weekday}!`,
  ];

  return {
    text: lines.join('\n'),
    specificCount: specificLines.length,
    recurringCount: constants.length,
    weekday,
  };
}

/**
 * Ported from Oaktown-ops V1 focus-actions-model.js:
 * Validates complete / defer transitions, microsecond updated_at concurrency checks,
 * 120-second Undo window enforcement, and oaktown.task-receipt.v1 readback verification.
 */
export interface FocusActionPlan {
  taskId: string;
  kind: 'complete' | 'defer';
  version: string;
  changes: {
    status?: 'completed';
    completion_summary?: string;
    follow_up?: { date: string; timezone: 'America/New_York' };
  };
  clears: string[];
  after: OpsTask;
  reverse: {
    changes: Record<string, unknown>;
    clears: string[];
  } | null;
}

export interface TaskReceiptV1 {
  schema_version: 'oaktown.task-receipt.v1';
  session_id: string;
  batch_ref: string;
  tasks: Array<{
    id: string;
    updated_at: string;
    status: string;
    due_at?: string | null;
    notes?: string | null;
  }>;
  proposals: Array<{
    task_id: string;
    proposal_ref: string;
    result: string;
  }>;
}

export function planFocusAction(
  task: OpsTask,
  kind: 'complete' | 'defer',
  input: { summary?: string; date?: string },
  easternDay: string,
): FocusActionPlan {
  if (!task || !task.id) throw new Error('Accessible task record is required');
  if (task.archived || task.status === 'completed') {
    throw new Error('Completed or archived tasks cannot be modified from Focus actions');
  }
  if (!task.updatedAt || typeof task.updatedAt !== 'string') {
    throw new Error('Task version (updated_at) is required for optimistic concurrency');
  }

  if (kind === 'complete') {
    const summary = (input.summary ?? '').trim();
    if (!summary) {
      throw new Error('Describe what was completed before marking the task done');
    }
    const clears: string[] = [];
    const reverseChanges: Record<string, unknown> = { status: task.status };
    if (task.waitingOn) {
      clears.push('waiting_on');
      reverseChanges.waiting_on = task.waitingOn;
    }
    if (task.blockedReason) {
      clears.push('blocked_reason');
      reverseChanges.blocked_reason = task.blockedReason;
    }
    const after: OpsTask = {
      ...task,
      status: 'completed',
      waitingOn: null,
      blockedReason: null,
    };
    return {
      taskId: task.id,
      kind,
      version: task.updatedAt,
      changes: { status: 'completed', completion_summary: summary },
      clears,
      after,
      reverse: {
        changes: reverseChanges,
        clears: ['completion_summary'],
      },
    };
  }

  // Defer action: changes only follow-up date, preserves dueDate and status, rejects waiting tasks
  if (task.status === 'waiting' || task.status === 'blocked') {
    throw new Error('Waiting or blocked tasks need review before deferring follow-up');
  }
  const targetDate = input.date ?? '';
  if (!isValidIsoDate(targetDate) || targetDate <= easternDay) {
    throw new Error('Choose a valid Eastern follow-up date later than today');
  }
  if (task.followUpDate && targetDate <= task.followUpDate) {
    throw new Error('Choose a follow-up date later than the existing saved follow-up date');
  }

  const after: OpsTask = {
    ...task,
    followUpDate: targetDate,
  };

  return {
    taskId: task.id,
    kind,
    version: task.updatedAt,
    changes: { follow_up: { date: targetDate, timezone: 'America/New_York' } },
    clears: [],
    after,
    reverse: {
      changes: task.followUpDate ? { follow_up: { date: task.followUpDate, timezone: 'America/New_York' } } : {},
      clears: task.followUpDate ? [] : ['follow_up'],
    },
  };
}

export function validateUndoConcurrency(
  currentTask: OpsTask | null,
  snapshot: UndoSnapshot | null,
  nowMs: number,
): { ok: true } | { ok: false; reason: string } {
  if (!snapshot) return { ok: false, reason: 'Undo snapshot is unavailable' };
  if (nowMs >= snapshot.expiresAtMs) {
    return { ok: false, reason: '120-second Undo window has expired' };
  }
  if (!currentTask) {
    return { ok: false, reason: 'Task record is no longer accessible' };
  }
  if (!sameVersion(currentTask.updatedAt, snapshot.expectedUpdatedAt)) {
    return {
      ok: false,
      reason: 'Task changed elsewhere (microsecond updated_at mismatch); refresh before reverting',
    };
  }
  return { ok: true };
}

export function verifyTaskReceiptV1(
  plan: FocusActionPlan,
  receipt: TaskReceiptV1,
  readbackRow: { id: string; updated_at: string; status: string; due_at?: string | null; notes?: string | null },
  sessionId: string,
  batchRef: string,
): boolean {
  if (receipt.schema_version !== 'oaktown.task-receipt.v1') return false;
  if (receipt.session_id !== sessionId || receipt.batch_ref !== batchRef) return false;
  const matchedTask = receipt.tasks.find((t) => t.id === plan.taskId);
  if (!matchedTask) return false;
  if (!sameVersion(matchedTask.updated_at, readbackRow.updated_at)) return false;
  if (matchedTask.status !== readbackRow.status) return false;
  if ((matchedTask.due_at ?? null) !== (readbackRow.due_at ?? null)) return false;
  if ((matchedTask.notes ?? null) !== (readbackRow.notes ?? null)) return false;
  const matchedProposal = receipt.proposals.find(
    (p) => p.task_id === plan.taskId && p.result === 'imported',
  );
  return Boolean(matchedProposal);
}

/**
 * Enforces the 4-mode security & anti-fallback boundary:
 * - synthetic_demo: always permitted
 * - staging_readonly: permitted; never falls back to demo data if unconfigured or failing
 * - staging_write_test: OFF by default; requires explicit writeTestEnabled opt-in; never silently promoted
 * - live_operations: hard-blocked while LIVE_OPERATIONS_ENABLED is false
 */
export function validateOperatingModeTransition(
  requested: OperatingMode,
  options?: { writeTestEnabled?: boolean },
): {
  allowed: boolean;
  effectiveMode: OperatingMode;
  reason?: string;
} {
  if (requested === 'live_operations' && !LIVE_OPERATIONS_ENABLED) {
    return {
      allowed: false,
      effectiveMode: 'synthetic_demo',
      reason:
        'Live Operations is disabled until Staging parity is verified and production cutover is explicitly approved.',
    };
  }
  if (requested === 'staging_write_test' && options?.writeTestEnabled !== true) {
    return {
      allowed: false,
      effectiveMode: 'staging_readonly',
      reason:
        'Staging Write-Test mode is OFF by default. Enable VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED=true only during authorized Phase 1C-B Staging verification.',
    };
  }
  return { allowed: true, effectiveMode: requested };
}
