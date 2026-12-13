/**
 * Oaktown Ops — Phase 1 Unified V1 Operational Contract Adapters
 *
 * Pure, deterministic TypeScript ports of verified V1 (`huzshk0707/Oaktown-ops` @ d1c01a3)
 * domain and safety contracts so V2's React/TypeScript Command Deck can execute against
 * existing Supabase RPCs without rebuilding business rules or weakening safety checks:
 *
 * - Exact PostgreSQL microsecond timestamp version normalization (`reviewed-write-model.js`)
 * - Reviewed-write state machine & immutable `request_ref` idempotency (`reviewed-write-model.js`)
 * - Deterministic task intake proposal validation (`task-intake-model.js`)
 * - Reviewed task editing & individual archive/restore (`task-edit-model.js`, PR #92)
 * - Dependency-first Morning Priority Snapshot partitioning (`morning-model.js`, PR #96)
 * - Morning Plan review & approval receipt proof validation (`plan-review-api.js`, PR #93)
 * - Focus-to-tool context preservation & non-completing invariant (Master Prompt Section 6)
 */

import type { OpsModuleId, OpsTask, PriorityLevel, TaskStatus, WaitingParty } from '../types/ops';
import { getEarliestScheduleDate, hasRecordedDependency, isTaskActive, sortFocusQueue } from './opsEngine';

const UUID_RE = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SHA256_HEX_RE = /^[\da-f]{64}$/;
const REQUEST_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;

function isValidIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

/**
 * Ported directly from V1 `reviewed-write-model.js`:
 * Normalizes UTC offset (`+00:00` -> `Z`) and strips insignificant trailing fractional zeroes
 * while preserving full PostgreSQL microsecond precision (never truncating via `Date.parse`).
 */
export function normalizeVersion(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || !Number.isFinite(Date.parse(trimmed))) return null;
  return trimmed
    .replace(/\+00:00$/, 'Z')
    .replace(/(\.\d*?[1-9])0+(?=Z$)/, '$1')
    .replace(/\.0+(?=Z$)/, '');
}

/**
 * Compares two PostgreSQL `updated_at` timestamps with full microsecond precision.
 */
export function sameVersion(a: string | null | undefined, b: string | null | undefined): boolean {
  const va = normalizeVersion(a);
  const vb = normalizeVersion(b);
  return va !== null && va === vb;
}

/**
 * Client-side UI lifecycle guard ported from V1 `reviewed-write-model.js`:
 * Guards the browser UI against duplicate click submissions, mutated retry payloads on the
 * same `request_ref`, and unreviewed submits. NOTE: Server-side idempotency, concurrency
 * locking, and authorization remain enforced separately by Supabase RPCs and RLS triggers.
 */
export type ReviewedWriteState = 'idle' | 'reviewed' | 'submitting' | 'confirmed' | 'failed' | 'unknown';

export interface ReviewedWriteEnvelope<TPayload> {
  state: ReviewedWriteState;
  requestRef: string | null;
  payloadCanonical: string | null;
  payload: TPayload | null;
  attempts: number;
  lastError: string | null;
}

const ALLOWED_WRITE_TRANSITIONS: Record<ReviewedWriteState, readonly ReviewedWriteState[]> = {
  idle: ['reviewed'],
  reviewed: ['idle', 'submitting'],
  submitting: ['confirmed', 'failed', 'unknown'],
  failed: ['reviewed', 'idle'],
  unknown: ['submitting', 'confirmed', 'idle'],
  confirmed: ['idle'],
};

export interface ReviewedWriteMachine<TPayload> {
  getSnapshot(): ReviewedWriteEnvelope<TPayload>;
  prepareReview(requestRef: string, payload: TPayload): ReviewedWriteEnvelope<TPayload>;
  beginSubmit(requestRef: string, payload: TPayload): ReviewedWriteEnvelope<TPayload>;
  markConfirmed(): ReviewedWriteEnvelope<TPayload>;
  markFailed(reason: string): ReviewedWriteEnvelope<TPayload>;
  markUnknown(reason: string): ReviewedWriteEnvelope<TPayload>;
  reset(): ReviewedWriteEnvelope<TPayload>;
}

export function createReviewedWriteMachine<TPayload>(): ReviewedWriteMachine<TPayload> {
  let envelope: ReviewedWriteEnvelope<TPayload> = {
    state: 'idle',
    requestRef: null,
    payloadCanonical: null,
    payload: null,
    attempts: 0,
    lastError: null,
  };

  function assertTransition(next: ReviewedWriteState) {
    if (!ALLOWED_WRITE_TRANSITIONS[envelope.state].includes(next)) {
      throw new Error(`Invalid reviewed-write transition: ${envelope.state} -> ${next}`);
    }
  }

  return {
    getSnapshot() {
      return { ...envelope };
    },
    prepareReview(requestRef: string, payload: TPayload) {
      if (!REQUEST_REF_RE.test(requestRef)) {
        throw new Error('A valid immutable request_ref is required before review');
      }
      assertTransition('reviewed');
      const nextCanonical = canonicalJson(payload);
      if (envelope.requestRef === requestRef && envelope.payloadCanonical !== nextCanonical) {
        throw new Error('Cannot reuse request_ref with a different payload; generate a new request_ref');
      }
      envelope = {
        state: 'reviewed',
        requestRef,
        payloadCanonical: nextCanonical,
        payload,
        attempts: envelope.requestRef === requestRef ? envelope.attempts : 0,
        lastError: null,
      };
      return { ...envelope };
    },
    beginSubmit(requestRef: string, payload: TPayload) {
      if (envelope.state === 'submitting') {
        throw new Error('Duplicate request prevented: submission is already in flight');
      }
      if (envelope.state === 'confirmed' && envelope.requestRef === requestRef) {
        throw new Error('Duplicate request prevented: this request_ref is already confirmed');
      }
      assertTransition('submitting');
      const nextCanonical = canonicalJson(payload);
      if (envelope.requestRef !== requestRef || envelope.payloadCanonical !== nextCanonical) {
        throw new Error('Submission payload or request_ref does not match the reviewed proposal');
      }
      envelope = {
        ...envelope,
        state: 'submitting',
        attempts: envelope.attempts + 1,
        lastError: null,
      };
      return { ...envelope };
    },
    markConfirmed() {
      assertTransition('confirmed');
      envelope = { ...envelope, state: 'confirmed', lastError: null };
      return { ...envelope };
    },
    markFailed(reason: string) {
      assertTransition('failed');
      envelope = { ...envelope, state: 'failed', lastError: reason };
      return { ...envelope };
    },
    markUnknown(reason: string) {
      assertTransition('unknown');
      envelope = { ...envelope, state: 'unknown', lastError: reason };
      return { ...envelope };
    },
    reset() {
      assertTransition('idle');
      envelope = {
        state: 'idle',
        requestRef: null,
        payloadCanonical: null,
        payload: null,
        attempts: 0,
        lastError: null,
      };
      return { ...envelope };
    },
  };
}

/**
 * Ported from V1 `task-intake-model.js`:
 * Deterministic validation for incoming emails, messages, call transcripts, and instructions.
 * Treats AI/pasted content as untrusted; never fabricates urgency, due dates, assignees, or dependencies.
 */
export interface EasternScheduleSpec {
  date: string;
  time: string | null;
  timezone: 'America/New_York';
  original_text: string;
}

export interface TaskIntakeProposalInput {
  requestRef: string;
  title: string;
  sourceLabel: string;
  sourceNote: string;
  nextAction?: string | null;
  priorityLevel?: PriorityLevel | null;
  dueSchedule?: EasternScheduleSpec | null;
  followUpSchedule?: EasternScheduleSpec | null;
  waitingOn?: WaitingParty | null;
  blockedReason?: string | null;
  propertyId?: string | null;
  unitId?: string | null;
}

export interface ValidatedTaskIntakeProposal {
  requestRef: string;
  title: string;
  sourceLabel: string;
  sourceNote: string;
  nextAction: string | null;
  priorityLevel: PriorityLevel | null;
  dueSchedule: EasternScheduleSpec | null;
  followUpSchedule: EasternScheduleSpec | null;
  waitingOn: WaitingParty | null;
  blockedReason: string | null;
  propertyId: string | null;
  unitId: string | null;
  duplicateOfTaskIds: string[];
  missingExplicitFields: string[];
}

function validateSchedule(
  label: string,
  sched: EasternScheduleSpec | null | undefined,
): EasternScheduleSpec | null {
  if (!sched) return null;
  if (!isValidIsoDate(sched.date)) {
    throw new Error(`${label} must use a valid YYYY-MM-DD Eastern date`);
  }
  if (sched.timezone !== 'America/New_York') {
    throw new Error(`${label} timezone must be America/New_York`);
  }
  if (sched.time !== null && !TIME_24H_RE.test(sched.time)) {
    throw new Error(`${label} time must be null (date-only) or HH:MM 24-hour format`);
  }
  const orig = sched.original_text.trim();
  if (!orig || orig.length > 2000) {
    throw new Error(`${label} must preserve the source original_text (1–2,000 chars)`);
  }
  return {
    date: sched.date,
    time: sched.time,
    timezone: 'America/New_York',
    original_text: orig,
  };
}

export function validateTaskIntakeProposal(
  input: TaskIntakeProposalInput,
  existingTasks: OpsTask[] = [],
): ValidatedTaskIntakeProposal {
  if (!REQUEST_REF_RE.test(input.requestRef)) {
    throw new Error('Task intake requires a valid immutable request_ref');
  }
  const title = input.title.trim();
  if (!title || title.length > 200) {
    throw new Error('Task title is required (1–200 characters)');
  }
  const sourceLabel = input.sourceLabel.trim();
  const sourceNote = input.sourceNote.trim();
  if (!sourceLabel || !sourceNote) {
    throw new Error('Source attribution (sourceLabel and sourceNote) is required for reviewed intake');
  }
  if (input.propertyId && !UUID_RE.test(input.propertyId)) {
    throw new Error('propertyId must be an exact saved UUID when provided');
  }
  if (input.unitId && !UUID_RE.test(input.unitId)) {
    throw new Error('unitId must be an exact saved UUID when provided');
  }
  if (input.unitId && !input.propertyId) {
    throw new Error('unitId cannot be linked without its parent propertyId');
  }

  const dueSchedule = validateSchedule('Due date', input.dueSchedule);
  const followUpSchedule = validateSchedule('Follow-up date', input.followUpSchedule);

  const waitingOn = input.waitingOn ?? null;
  const blockedReason = input.blockedReason?.trim() || null;
  if (waitingOn && !blockedReason) {
    throw new Error('Recorded dependency (waitingOn) requires an explicit blockedReason from the source');
  }

  const normalizedTitle = title.toLowerCase().replace(/\s+/g, ' ');
  const duplicateOfTaskIds = existingTasks
    .filter((t) => !t.archived && t.title.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedTitle)
    .map((t) => t.id);

  const missingExplicitFields: string[] = [];
  if (!input.priorityLevel) missingExplicitFields.push('priority_not_specified');
  if (!dueSchedule && !followUpSchedule) missingExplicitFields.push('date_not_specified');
  if (!input.propertyId) missingExplicitFields.push('property_unlinked');
  if (!input.nextAction?.trim()) missingExplicitFields.push('next_action_blank');

  return {
    requestRef: input.requestRef,
    title,
    sourceLabel,
    sourceNote,
    nextAction: input.nextAction?.trim() || null,
    priorityLevel: input.priorityLevel ?? null,
    dueSchedule,
    followUpSchedule,
    waitingOn,
    blockedReason,
    propertyId: input.propertyId ?? null,
    unitId: input.unitId ?? null,
    duplicateOfTaskIds,
    missingExplicitFields,
  };
}

/**
 * Ported from V1 `task-edit-model.js` & PR #92 (`today-history.js` / `ops_task_set_archived`):
 * Plans reviewed task edits and single-task archive/restore while preserving exact
 * `task.id`, `propertyId`, `unitId`, and microsecond `expected_updated_at`.
 */
export interface TaskEditPatch {
  title?: string;
  status?: TaskStatus;
  priorityLevel?: PriorityLevel;
  nextAction?: string;
  waitingOn?: WaitingParty | null;
  blockedReason?: string | null;
  dueDate?: string | null;
  followUpDate?: string | null;
}

export interface PlannedTaskEdit {
  taskId: string;
  propertyId: string | null;
  unitId: string | null;
  expectedUpdatedAt: string;
  changedFields: string[];
  before: Partial<OpsTask>;
  after: OpsTask;
}

export function planTaskEdit(task: OpsTask, patch: TaskEditPatch): PlannedTaskEdit {
  if (!task || !task.id) throw new Error('Saved task record is required');
  if (task.archived) throw new Error('Archived tasks must be restored before editing');
  const version = normalizeVersion(task.updatedAt);
  if (!version) {
    throw new Error('Exact updated_at version timestamp is required for reviewed task edits');
  }

  const next: OpsTask = { ...task };
  const before: Partial<OpsTask> = {};
  const changedFields: string[] = [];

  if (patch.title !== undefined) {
    const clean = patch.title.trim();
    if (!clean || clean.length > 200) throw new Error('Task title must be 1–200 characters');
    if (clean !== task.title) {
      before.title = task.title;
      next.title = clean;
      changedFields.push('title');
    }
  }
  if (patch.status !== undefined && patch.status !== task.status) {
    before.status = task.status;
    next.status = patch.status;
    changedFields.push('status');
  }
  if (patch.priorityLevel !== undefined && patch.priorityLevel !== task.priorityLevel) {
    before.priorityLevel = task.priorityLevel;
    next.priorityLevel = patch.priorityLevel;
    changedFields.push('priorityLevel');
  }
  if (patch.nextAction !== undefined) {
    const clean = patch.nextAction.trim();
    if (clean !== task.nextAction) {
      before.nextAction = task.nextAction;
      next.nextAction = clean;
      changedFields.push('nextAction');
    }
  }
  if (patch.waitingOn !== undefined && patch.waitingOn !== task.waitingOn) {
    before.waitingOn = task.waitingOn;
    next.waitingOn = patch.waitingOn;
    changedFields.push('waitingOn');
  }
  if (patch.blockedReason !== undefined) {
    const clean = patch.blockedReason?.trim() || null;
    if (clean !== task.blockedReason) {
      before.blockedReason = task.blockedReason;
      next.blockedReason = clean;
      changedFields.push('blockedReason');
    }
  }
  if (patch.dueDate !== undefined) {
    if (patch.dueDate !== null && !isValidIsoDate(patch.dueDate)) {
      throw new Error('dueDate must be a valid YYYY-MM-DD Eastern date or null');
    }
    if (patch.dueDate !== task.dueDate) {
      before.dueDate = task.dueDate;
      next.dueDate = patch.dueDate;
      changedFields.push('dueDate');
    }
  }
  if (patch.followUpDate !== undefined) {
    if (patch.followUpDate !== null && !isValidIsoDate(patch.followUpDate)) {
      throw new Error('followUpDate must be a valid YYYY-MM-DD Eastern date or null');
    }
    if (patch.followUpDate !== task.followUpDate) {
      before.followUpDate = task.followUpDate;
      next.followUpDate = patch.followUpDate;
      changedFields.push('followUpDate');
    }
  }

  if (next.status === 'waiting' && !next.waitingOn) {
    throw new Error('Waiting status requires an explicit waitingOn party');
  }
  if (next.status === 'blocked' && !next.blockedReason) {
    throw new Error('Blocked status requires an explicit blockedReason');
  }
  if (changedFields.length === 0) {
    throw new Error('No task fields changed; nothing to review or save');
  }

  return {
    taskId: task.id,
    propertyId: task.propertyId ?? null,
    unitId: task.unitId ?? null,
    expectedUpdatedAt: task.updatedAt,
    changedFields,
    before,
    after: next,
  };
}

export interface PlannedArchiveAction {
  taskId: string;
  action: 'archive' | 'restore';
  expectedUpdatedAt: string;
  reason: string;
  resultingStatus: TaskStatus;
  resultingArchived: boolean;
}

/**
 * Ported from V1 PR #92 (`today-history.js` / `supabase/schema/task_cleanup_v1.sql` `ops_task_set_archived`):
 * Single-task archive/restore with optimistic version check; restoring clears `archived_at`
 * while preserving the task's saved `status`, activity history, and exact relational IDs.
 */
export function planArchiveOrRestoreTask(
  task: OpsTask,
  action: 'archive' | 'restore',
  reason: string,
): PlannedArchiveAction {
  if (!task || !task.id) throw new Error('Saved task record is required');
  if (!normalizeVersion(task.updatedAt)) {
    throw new Error('Exact updated_at version timestamp is required for archive/restore');
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new Error('Provide an explicit review reason before archiving or restoring a task');
  }
  if (action === 'archive') {
    if (task.archived) throw new Error('Task is already archived');
    return {
      taskId: task.id,
      action: 'archive',
      expectedUpdatedAt: task.updatedAt,
      reason: cleanReason,
      resultingStatus: task.status,
      resultingArchived: true,
    };
  }
  if (!task.archived) throw new Error('Only archived tasks can be restored');
  return {
    taskId: task.id,
    action: 'restore',
    expectedUpdatedAt: task.updatedAt,
    reason: cleanReason,
    resultingStatus: task.status,
    resultingArchived: false,
  };
}

/**
 * Ported from V1 PR #96 (`morning-model.js` & `migrations/20261122070313_morning_priority_snapshot.sql`):
 * Dependency-first Morning Priority Snapshot partition:
 * - Partitions by recorded dependency FIRST.
 * - Counts distinct overdue / due-today / urgent actionable tasks as `attentionCount`.
 * - Counts remaining high-priority actionable tasks separately as `highActionableCount`.
 * - Counts waiting/blocked tasks separately as `waitingCount` (keeping urgency & missing contact visible).
 * - Undated alone NEVER implies late.
 * - Deduplicates visible list rows against the selected hero task by ID.
 */
export interface MorningPriorityPartition {
  easternDay: string;
  heroTask: OpsTask | null;
  heroMode: 'resume_choice' | 'first_eligible' | 'empty';
  attentionTasks: OpsTask[];
  highActionableTasks: OpsTask[];
  otherActionableTasks: OpsTask[];
  waitingTasks: OpsTask[];
  attentionCount: number;
  highActionableCount: number;
  waitingCount: number;
  visibleListWithoutHero: OpsTask[];
}

export function partitionMorningSnapshot(
  tasks: OpsTask[],
  easternDay: string,
  explicitChoiceTaskId: string | null = null,
): MorningPriorityPartition {
  const active = tasks.filter((t) => isTaskActive(t));
  const waitingTasks = active.filter((t) => hasRecordedDependency(t));
  const actionableOrdered = sortFocusQueue(active, easternDay);

  const isAttention = (t: OpsTask): boolean => {
    const earliest = getEarliestScheduleDate(t);
    const isOverdue = earliest !== null && earliest < easternDay;
    const isToday = earliest !== null && earliest === easternDay;
    return isOverdue || isToday || t.priorityLevel === 1;
  };

  const attentionTasks = actionableOrdered.filter(isAttention);
  const attentionIds = new Set(attentionTasks.map((t) => t.id));
  const highActionableTasks = actionableOrdered.filter(
    (t) => !attentionIds.has(t.id) && t.priorityLevel === 2,
  );
  const highIds = new Set(highActionableTasks.map((t) => t.id));
  const otherActionableTasks = actionableOrdered.filter(
    (t) => !attentionIds.has(t.id) && !highIds.has(t.id),
  );

  let heroTask: OpsTask | null = null;
  let heroMode: MorningPriorityPartition['heroMode'] = 'empty';
  if (explicitChoiceTaskId) {
    const chosen = actionableOrdered.find((t) => t.id === explicitChoiceTaskId) ?? null;
    if (chosen) {
      heroTask = chosen;
      heroMode = 'resume_choice';
    }
  }
  if (!heroTask && actionableOrdered.length > 0) {
    heroTask = actionableOrdered[0];
    heroMode = 'first_eligible';
  }

  const visibleListWithoutHero = heroTask
    ? actionableOrdered.filter((t) => t.id !== heroTask.id)
    : actionableOrdered;

  return {
    easternDay,
    heroTask,
    heroMode,
    attentionTasks,
    highActionableTasks,
    otherActionableTasks,
    waitingTasks,
    attentionCount: attentionTasks.length,
    highActionableCount: highActionableTasks.length,
    waitingCount: waitingTasks.length,
    visibleListWithoutHero,
  };
}

/**
 * Ported from V1 `plan-review-api.js` (PR #93):
 * Validates `oaktown.plan-review.v1` and `oaktown.plan-approval-receipt.v1` responses
 * against independent journal event identity and reviewer attribution.
 */
export interface PlanReviewV1 {
  schema_version: 'oaktown.plan-review.v1';
  proposal_id: string;
  review_token: string;
  confirmation: string;
  content_hash: string;
  expires_at: string;
  event: {
    id: string;
    entity_type: 'morning_plan';
    entity_id: string;
    event_type: 'morning_plan_approved_v1';
    event_metadata: {
      approval_contract: 'oaktown.sod-review.v1';
      review_request_id: string;
      plan: { planId: string };
    };
  };
}

export interface PlanApprovalReceiptResponseV1 {
  event: {
    id: string;
    actor_id: string;
    review_proof: {
      request_id: string;
      content_hash: string;
    };
  };
  receipt: {
    schema_version: 'oaktown.plan-approval-receipt.v1';
    proposal_id: string;
    event_id: string;
    reviewer_id: string;
    content_hash: string;
  };
}

export function validatePlanReviewV1(review: Partial<PlanReviewV1> | null | undefined): review is PlanReviewV1 {
  if (!review || review.schema_version !== 'oaktown.plan-review.v1') return false;
  if (!review.proposal_id || !UUID_RE.test(review.proposal_id)) return false;
  if (!review.review_token || !UUID_RE.test(review.review_token)) return false;
  if (review.confirmation !== `APPROVE ${review.proposal_id}`) return false;
  if (!review.content_hash || !SHA256_HEX_RE.test(review.content_hash)) return false;
  if (!review.expires_at || !Number.isFinite(Date.parse(review.expires_at))) return false;
  const ev = review.event;
  if (!ev || !UUID_RE.test(ev.id)) return false;
  if (ev.entity_type !== 'morning_plan' || ev.event_type !== 'morning_plan_approved_v1') return false;
  if (ev.event_metadata?.approval_contract !== 'oaktown.sod-review.v1') return false;
  if (ev.event_metadata?.review_request_id !== review.proposal_id) return false;
  if (ev.event_metadata?.plan?.planId !== ev.entity_id) return false;
  return true;
}

export function verifyPlanApprovalReceiptV1(
  review: PlanReviewV1,
  response: Partial<PlanApprovalReceiptResponseV1> | null | undefined,
  reviewerUserId: string,
): boolean {
  if (!response?.event || !response?.receipt) return false;
  const { event, receipt } = response;
  if (event.id !== review.event.id) return false;
  if (event.actor_id !== reviewerUserId) return false;
  if (event.review_proof?.request_id !== review.proposal_id) return false;
  if (event.review_proof?.content_hash !== review.content_hash) return false;
  if (receipt.schema_version !== 'oaktown.plan-approval-receipt.v1') return false;
  if (receipt.proposal_id !== review.proposal_id) return false;
  if (receipt.event_id !== event.id) return false;
  if (receipt.reviewer_id !== reviewerUserId) return false;
  if (receipt.content_hash !== review.content_hash) return false;
  return true;
}

/**
 * Master Prompt Section 6 Focus-to-tool invariant:
 * Captures exact task & relational context before opening an operational module and
 * verifies that returning from a tool (or downloading/checking off a draft) never
 * silently completes the task or drops its identity.
 */
export interface FocusToolReturnContext {
  module: OpsModuleId;
  taskId: string;
  taskCode: string;
  propertyId: string | null;
  unitId: string | null;
  expectedUpdatedAt: string;
  statusBeforeOpen: TaskStatus;
  elapsedSecondsBeforeOpen: number;
}

export function buildFocusToolReturnContext(
  task: OpsTask,
  module: OpsModuleId,
  elapsedSeconds: number,
): FocusToolReturnContext {
  if (!task || !task.id) throw new Error('Active Focus task is required to bind tool context');
  return {
    module,
    taskId: task.id,
    taskCode: task.code,
    propertyId: task.propertyId ?? null,
    unitId: task.unitId ?? null,
    expectedUpdatedAt: task.updatedAt,
    statusBeforeOpen: task.status,
    elapsedSecondsBeforeOpen: Math.max(0, Math.floor(elapsedSeconds)),
  };
}

export function assertToolActionPreservesActiveTask(
  ctx: FocusToolReturnContext,
  taskAfterReturn: OpsTask | null,
): { ok: true } | { ok: false; reason: string } {
  if (!taskAfterReturn) {
    return { ok: false, reason: 'Bound Focus task was lost while returning from operational module' };
  }
  if (taskAfterReturn.id !== ctx.taskId) {
    return { ok: false, reason: 'Returned Focus task ID does not match the original bound task' };
  }
  if ((taskAfterReturn.propertyId ?? null) !== ctx.propertyId || (taskAfterReturn.unitId ?? null) !== ctx.unitId) {
    return { ok: false, reason: 'Relational property/unit identity changed during module round trip' };
  }
  if (ctx.statusBeforeOpen !== 'completed' && taskAfterReturn.status === 'completed') {
    return {
      ok: false,
      reason: 'Opening a module or exporting a document must never automatically mark the task complete',
    };
  }
  return { ok: true };
}
