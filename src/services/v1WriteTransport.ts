/**
 * Oaktown Ops — Phase 1C-A Reviewed Task Execution Write Transport Adapter
 *
 * Implements exact wire contracts for verified V1 Supabase RPCs (`Oaktown-ops@d1c01a3`):
 *   1. `public.ops_task_update_v1(p_task, p_expected_updated_at, p_changes)` (exact 12 keys)
 *   2. `public.ops_task_set_archived(p_task, p_expected_updated_at, p_archived)` (status-preserving)
 *   3. `public.ops_task_intake(p_action, p_session, p_payload)` (`oaktown.task-intake.v1` / `oaktown.task-receipt.v1`)
 *   4. `public.ops_morning_plan(action, payload)` (native staff `prepare` -> `review` -> `approve` -> `head`)
 *
 * Security & Reliability Invariants:
 * - Gated strictly behind `staging_write_test` mode (OFF by default) on pinned Staging host ONLY.
 * - NEVER silently promotes a `staging_readonly` session and NEVER targets production.
 * - Enforces active `editor`/`admin` staff role, complete (non-partial) snapshot, and `sessionEpoch` checks.
 * - Separates server-idempotent endpoints (`ops_task_intake(save)`, `ops_morning_plan`) from
 *   non-idempotent endpoints (`ops_task_update_v1`, `ops_task_set_archived`) that require independent
 *   readback reconciliation after network timeout/unknown outcome.
 * - Performs independent authorized readback (`ops_tasks` + `ops_events` or `ops_morning_plan(head)`)
 *   after every write and NEVER reports Saved/Approved on timeout, mismatch, or superseded session.
 */

import {
  canonicalJson,
  normalizeVersion,
  sameVersion,
  validatePlanReviewV1,
  verifyPlanApprovalReceiptV1,
  type PlanApprovalReceiptResponseV1,
  type PlanReviewV1,
} from '../domain/v1Contracts';
import { isValidIsoDate, LIVE_OPERATIONS_ENABLED } from '../domain/v1Parity';
import {
  OaktownStagingReadOnlyClient,
  StagingBackendError,
  stagingSupabaseClient,
} from './supabaseClient';
import {
  mapSupabaseMorningPlanHead,
  mapSupabaseTask,
  type RawMorningPlanHeadResponse,
  type RawSupabaseEventRow,
  type RawSupabaseTaskRow,
} from './supabaseMappers';
import type {
  OpsTask,
  PriorityLevel,
  PropertyRecord,
  ReviewedExecutionResult,
  SodApprovalProof,
  TaskStatus,
  UnitRecord,
  V1TaskArchiveReceipt,
  V1TaskUpdateChanges,
  V1TaskUpdateReceipt,
  WaitingParty,
  WorkActivityEvent,
} from '../types/ops';

const UUID_RE = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const BATCH_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

export type V1TaskStatus = V1TaskUpdateChanges['status'];
export type V1TaskPriority = V1TaskUpdateChanges['priority'];

export function toV1TaskStatus(status: TaskStatus, rawStatus?: string | null): V1TaskStatus {
  if (status === 'deferred') {
    const raw = (rawStatus ?? '').toLowerCase();
    return raw === 'cancelled' || raw === 'canceled' ? 'cancelled' : 'pending';
  }
  return status;
}

export function toV1TaskPriority(priorityLevel: PriorityLevel, rawPriority?: string | null): V1TaskPriority {
  if (priorityLevel === 1) return 'urgent';
  if (priorityLevel === 2) return 'high';
  return (rawPriority ?? '').toLowerCase() === 'low' ? 'low' : 'normal';
}

export interface V1TaskUpdatePatchInput {
  title?: string;
  status?: TaskStatus;
  priorityLevel?: PriorityLevel;
  assignedLabel?: string | null;
  dueDate?: string | null;
  followUpDate?: string | null;
  nextAction?: string | null;
  notes?: string | null;
  propertyId?: string | null;
  unitId?: string | null;
  leaseId?: string | null;
  renewalCaseId?: string | null;
}

/**
 * Builds the EXACT 12-key `p_changes` object required by `public.ops_task_update_v1`.
 * Fails closed on invalid dates, length caps, or archived tasks.
 */
export function buildTaskUpdateV1Changes(
  task: OpsTask,
  patch: V1TaskUpdatePatchInput,
): V1TaskUpdateChanges {
  if (task.archived) {
    throw new StagingBackendError('validation_failed', 'Restore archived tasks before editing.');
  }
  // V1 clears tenancy_id implicitly when unit or lease changes. The reviewed
  // task editor has no authority to reassign an existing tenancy.
  if (task.tenancyId && (['propertyId', 'unitId', 'leaseId', 'renewalCaseId'] as const).some(
    key => patch[key] !== undefined && patch[key] !== (task[key] ?? null),
  )) {
    throw new StagingBackendError('validation_failed', 'Review the linked tenancy before changing task relationships.');
  }
  const title = (patch.title !== undefined ? patch.title : task.title).trim();
  if (!title || title.length > 200) {
    throw new StagingBackendError('validation_failed', 'Task title must be 1 to 200 characters.');
  }
  const dueDate = patch.dueDate !== undefined ? patch.dueDate : task.dueDate;
  if (dueDate !== null && dueDate !== '' && !isValidIsoDate(dueDate)) {
    throw new StagingBackendError('validation_failed', 'Due date must be a valid YYYY-MM-DD Eastern date.');
  }
  const followUpDate = patch.followUpDate !== undefined ? patch.followUpDate : task.followUpDate ?? null;
  if (followUpDate !== null && followUpDate !== '' && !isValidIsoDate(followUpDate)) {
    throw new StagingBackendError('validation_failed', 'Follow-up date must be a valid YYYY-MM-DD Eastern date.');
  }

  const nextActionRaw = patch.nextAction !== undefined ? patch.nextAction : task.nextAction;
  const nextAction = nextActionRaw && nextActionRaw.trim() ? nextActionRaw.trim() : null;
  if (nextAction && nextAction.length > 1000) {
    throw new StagingBackendError('validation_failed', 'Next action cannot exceed 1,000 characters.');
  }

  const notesRaw = patch.notes !== undefined ? patch.notes : task.notes ?? null;
  const notes = notesRaw && notesRaw.trim() ? notesRaw.trim() : null;
  if (notes && notes.length > 2500) {
    throw new StagingBackendError('validation_failed', 'Notes cannot exceed 2,500 characters.');
  }

  const assignedRaw = patch.assignedLabel !== undefined ? patch.assignedLabel : task.assignedLabel ?? null;
  const assignedLabel = assignedRaw && assignedRaw.trim() ? assignedRaw.trim() : null;
  if (assignedLabel && assignedLabel.length > 120) {
    throw new StagingBackendError('validation_failed', 'Assigned label cannot exceed 120 characters.');
  }

  const nextStatus = patch.status !== undefined ? patch.status : task.status;
  const nextPriority = patch.priorityLevel !== undefined ? patch.priorityLevel : task.priorityLevel;

  return {
    property_id: patch.propertyId !== undefined ? patch.propertyId : task.propertyId ?? null,
    unit_id: patch.unitId !== undefined ? patch.unitId : task.unitId ?? null,
    lease_id: patch.leaseId !== undefined ? patch.leaseId : task.leaseId ?? null,
    renewal_case_id: patch.renewalCaseId !== undefined ? patch.renewalCaseId : task.renewalCaseId ?? null,
    task_title: title,
    status: toV1TaskStatus(nextStatus, task.rawStatus),
    priority: toV1TaskPriority(nextPriority, task.rawPriority),
    assigned_label: assignedLabel,
    due_date: dueDate || null,
    follow_up_date: followUpDate || null,
    next_action: nextAction,
    notes,
  };
}

export interface V1IntakeSource {
  source_ref: string;
  kind: 'voice' | 'image' | 'email' | 'text';
  label: string;
  occurred_at: string | null;
  evidence_excerpt: string;
}

export type V1IntakeWorkflowKey =
  | 'notices'
  | 'renewal'
  | 'properties'
  | 'maintenance'
  | 'listings'
  | 'general';

export interface V1IntakeProposalWire {
  proposal_ref: string;
  operation: 'create' | 'update' | 'activity' | 'duplicate' | 'clarify';
  task_id: string | null;
  expected_updated_at: string | null;
  match_reason: string;
  context: Record<string, unknown>;
  changes: Record<string, unknown>;
  suggestions: Record<string, unknown>;
  source_refs: string[];
  needs_clarification: boolean;
  proposed_clear_fields: string[];
}

export interface V1IntakeActivityWire {
  activity_ref: string;
  task_id: string | null;
  proposal_ref: string | null;
  work_date: string;
  summary: string;
  minutes: number | null;
  duration_basis: 'reported' | 'user_estimate' | 'not_provided';
  source_refs: string[];
  completed_by: string;
}

export interface V1TaskIntakeSavePayload {
  reviewed: true;
  resolutions: Record<string, unknown>;
  expected_versions: Record<string, string>;
  accept_clears: string[];
  accept_suggestions: string[];
  export: {
    schema_version: 'oaktown.task-intake.v1';
    session_id: string;
    batch_ref: string;
    work_date: string;
    timezone: 'America/New_York';
    snapshot_ref: string | null;
    sources: V1IntakeSource[];
    proposals: V1IntakeProposalWire[];
    activities: V1IntakeActivityWire[];
    questions: unknown[];
  };
}

export interface V1TaskIntakeReceipt {
  schema_version: 'oaktown.task-receipt.v1';
  session_id: string;
  batch_ref: string;
  saved_at: string;
  proposals: Array<{ proposal_ref: string; task_id: string; result: 'imported' | 'already_imported' }>;
  activities: Array<{ activity_ref: string; task_id: string; result: 'imported' | 'already_imported' }>;
  tasks: Array<RawSupabaseTaskRow & { context_label?: string }>;
}

export type V1MorningPlanSection =
  | 'Immediate priorities'
  | 'Deposits and payments'
  | 'Property operations'
  | 'Staff assignments'
  | 'Pending and blocked'
  | 'Additional work';

export interface V1MorningPlanDraft {
  schema_version: 'oaktown.sod-draft.v1';
  planId: string;
  revision: number;
  workDate: string;
  text: string;
  rows: Array<{
    id: string;
    type: 'task' | 'planning';
    code?: string;
    subject: string;
    action: string;
    section: V1MorningPlanSection;
    updatedAt?: string;
    sourceId: string;
  }>;
  sources: Record<
    string,
    {
      id: string;
      label: string;
      kind: 'saved_task' | 'manual_staff';
      taskId?: string;
      version?: string;
      verification: string;
    }
  >;
  stale: [];
  greeting: 'normal' | 'weekend';
  extras: string;
  constants: Array<{ id: string; text: string }>;
}

export interface V1MorningPlanSubmission {
  schema_version: 'oaktown.plan-submission.v1';
  proposal_id: string;
  expires_at: string;
  state: 'pending_staff_review' | 'approved' | 'expired';
  work_date: string;
  text: string;
  expected_approval_id: string | null;
  event_id: string;
  content_hash: string;
  approval_required: boolean;
  receipt: unknown | null;
}

export function generateSafeBatchRef(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'ops';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${cleanPrefix}_${Date.now().toString(36)}_${rand}`.slice(0, 79);
}

export function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function assertValidBatchRef(ref: string): void {
  if (!BATCH_REF_RE.test(ref)) {
    throw new StagingBackendError(
      'validation_failed',
      'Invalid immutable batch_ref / request_ref (must match ^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$).',
    );
  }
}

/**
 * Derives deterministic per-batch item references (`S_<batchRef>`, `P_<batchRef>`, `A_<batchRef>`)
 * so identical `batch_ref` retries produce byte-identical payloads while distinct batches within the
 * same `ops_task_intake` session never collide on `(session_id, kind, ref)`.
 */
function makeScopedRef(prefix: 'S' | 'P' | 'A', batchRef: string): string {
  return `${prefix}_${batchRef}`.slice(0, 79);
}

export function buildTaskIntakeCreatePayload(params: {
  sessionId: string;
  batchRef: string;
  workDate: string;
  title: string;
  nextAction: string | null;
  priorityLevel: PriorityLevel;
  assignedLabel?: string | null;
  dueDate?: string | null;
  followUpDate?: string | null;
  waitingOn?: WaitingParty | null;
  blockedReason?: string | null;
  propertyId?: string | null;
  unitId?: string | null;
  workflowKey?: V1IntakeWorkflowKey;
  sourceKind: 'voice' | 'image' | 'email' | 'text';
  sourceLabel: string;
  evidenceExcerpt: string;
}): V1TaskIntakeSavePayload {
  assertValidBatchRef(params.batchRef);
  if (!isValidIsoDate(params.workDate)) {
    throw new StagingBackendError('validation_failed', 'Valid Eastern YYYY-MM-DD work_date is required.');
  }
  const title = params.title.trim();
  const sourceLabel = params.sourceLabel.trim();
  const excerpt = params.evidenceExcerpt.trim();
  if (!title || title.length > 200) {
    throw new StagingBackendError('validation_failed', 'Task title is required (1 to 200 characters).');
  }
  if (!sourceLabel || !excerpt) {
    throw new StagingBackendError('validation_failed', 'Source label and evidence excerpt are required for reviewed intake.');
  }
  if (params.waitingOn && !params.blockedReason?.trim()) {
    throw new StagingBackendError('validation_failed', 'Waiting tasks require an explicit reason.');
  }

  const propertyId = params.propertyId ?? null;
  const unitId = params.unitId ?? null;
  if (unitId && !propertyId) {
    throw new StagingBackendError('validation_failed', 'A unit cannot be linked without its parent property.');
  }
  const workflowKey: V1IntakeWorkflowKey = params.workflowKey ?? (propertyId ? 'properties' : 'general');
  if (workflowKey === 'general' && (propertyId || unitId)) {
    throw new StagingBackendError(
      'validation_failed',
      'General workflow tasks cannot carry property or unit context.',
    );
  }
  if (workflowKey !== 'general' && !propertyId) {
    throw new StagingBackendError(
      'validation_failed',
      `Workflow "${workflowKey}" requires a resolved property_id.`,
    );
  }

  const changes: Record<string, unknown> = {
    task_title: title,
    status: params.waitingOn ? 'waiting' : 'pending',
    priority: toV1TaskPriority(params.priorityLevel),
  };
  if (params.assignedLabel?.trim()) changes.assigned_label = params.assignedLabel.trim();
  if (params.nextAction?.trim()) changes.next_action = params.nextAction.trim();
  if (params.waitingOn) changes.waiting_on = params.waitingOn;
  if (params.blockedReason?.trim()) changes.blocked_reason = params.blockedReason.trim();
  if (params.dueDate) {
    if (!isValidIsoDate(params.dueDate)) {
      throw new StagingBackendError('validation_failed', 'Due date must be YYYY-MM-DD.');
    }
    changes.due = {
      date: params.dueDate,
      time: null,
      timezone: 'America/New_York',
      original_text: params.dueDate,
    };
  }
  if (params.followUpDate) {
    if (!isValidIsoDate(params.followUpDate)) {
      throw new StagingBackendError('validation_failed', 'Follow-up date must be YYYY-MM-DD.');
    }
    changes.follow_up = {
      date: params.followUpDate,
      time: null,
      timezone: 'America/New_York',
      original_text: params.followUpDate,
    };
  }

  const sourceRef = makeScopedRef('S', params.batchRef);
  const proposalRef = makeScopedRef('P', params.batchRef);
  const context: Record<string, unknown> = {
    workflow_key: workflowKey,
  };
  if (propertyId) context.property_id = propertyId;
  if (unitId) context.unit_id = unitId;

  return {
    reviewed: true,
    resolutions: {
      [proposalRef]: {
        property_id: propertyId,
        unit_id: unitId,
      },
    },
    expected_versions: {},
    accept_clears: [],
    accept_suggestions: [],
    export: {
      schema_version: 'oaktown.task-intake.v1',
      session_id: params.sessionId,
      batch_ref: params.batchRef,
      work_date: params.workDate,
      timezone: 'America/New_York',
      snapshot_ref: null,
      sources: [
        {
          source_ref: sourceRef,
          kind: params.sourceKind,
          label: sourceLabel,
          occurred_at: null,
          evidence_excerpt: excerpt,
        },
      ],
      proposals: [
        {
          proposal_ref: proposalRef,
          operation: 'create',
          task_id: null,
          expected_updated_at: null,
          match_reason: 'Staff-reviewed intake capture',
          context,
          changes,
          suggestions: {},
          source_refs: [sourceRef],
          needs_clarification: false,
          proposed_clear_fields: [],
        },
      ],
      activities: [],
      questions: [],
    },
  };
}

export function buildFocusActionIntakePayload(params: {
  sessionId: string;
  batchRef: string;
  workDate: string;
  task: OpsTask;
  actionKind: 'complete' | 'defer' | 'waiting' | 'undo';
  performer?: string;
  completionSummary?: string;
  deferDate?: string;
  waitingOn?: WaitingParty;
  blockedReason?: string;
  undoTarget?: {
    previousStatus: TaskStatus;
    previousWaitingOn: WaitingParty | null;
    previousBlockedReason: string | null;
    previousFollowUpDate: string | null;
    reversingKind: 'complete' | 'defer' | 'waiting';
  };
}): V1TaskIntakeSavePayload {
  assertValidBatchRef(params.batchRef);
  if (!isValidIsoDate(params.workDate)) {
    throw new StagingBackendError('validation_failed', 'Valid Eastern YYYY-MM-DD work_date is required.');
  }
  const { task } = params;
  if (!task.id || !normalizeVersion(task.updatedAt)) {
    throw new StagingBackendError('validation_failed', 'Saved task ID and microsecond updated_at are required.');
  }
  if (task.archived) {
    throw new StagingBackendError('validation_failed', 'Restore archived tasks before running Focus actions.');
  }

  const sourceRef = makeScopedRef('S', params.batchRef);
  const proposalRef = makeScopedRef('P', params.batchRef);
  const activityRef = makeScopedRef('A', params.batchRef);
  const changes: Record<string, unknown> = {};
  const clears: string[] = [];
  const activities: V1IntakeActivityWire[] = [];
  let evidence = '';

  if (params.actionKind === 'complete') {
    const summary = (params.completionSummary ?? '').trim();
    if (!summary) {
      throw new StagingBackendError('validation_failed', 'Completion summary is required before marking done.');
    }
    const performer = (params.performer ?? 'Huzy').trim() || 'Huzy';
    changes.status = 'completed';
    changes.completion_summary = summary;
    if (task.waitingOn) clears.push('waiting_on');
    if (task.blockedReason) clears.push('blocked_reason');
    evidence = `Completed by ${performer}: ${summary}`;
    // Emit performer-attributed EOD activity via V1 20261123030000 export.activities
    // (V1 ops_intake_private.check_fields does not permit an `eod` key inside proposal.changes).
    activities.push({
      activity_ref: activityRef,
      task_id: task.id,
      proposal_ref: null,
      work_date: params.workDate,
      summary,
      minutes: null,
      duration_basis: 'not_provided',
      source_refs: [sourceRef],
      completed_by: performer,
    });
  } else if (params.actionKind === 'defer') {
    const targetDate = (params.deferDate ?? '').trim();
    if (!isValidIsoDate(targetDate) || targetDate <= params.workDate) {
      throw new StagingBackendError('validation_failed', 'Choose an Eastern follow-up date later than today.');
    }
    if (task.status === 'waiting' || task.status === 'blocked') {
      throw new StagingBackendError('validation_failed', 'Review waiting/blocked tasks before deferring.');
    }
    changes.follow_up = {
      date: targetDate,
      time: null,
      timezone: 'America/New_York',
      original_text: `Deferred to ${targetDate}`,
    };
    evidence = `Deferred follow-up to ${targetDate} (due date and status preserved).`;
  } else if (params.actionKind === 'waiting') {
    const party = params.waitingOn;
    const reason = (params.blockedReason ?? '').trim();
    if (!party || !reason) {
      throw new StagingBackendError('validation_failed', 'Waiting status requires an explicit party and reason.');
    }
    changes.status = 'waiting';
    changes.waiting_on = party;
    changes.blocked_reason = reason;
    evidence = `Marked waiting on ${party}: ${reason}`;
  } else if (params.actionKind === 'undo') {
    if (!params.undoTarget) {
      throw new StagingBackendError('validation_failed', 'Undo target state is required.');
    }
    const u = params.undoTarget;
    changes.status = toV1TaskStatus(u.previousStatus, task.rawStatus);
    if (u.reversingKind === 'complete') {
      clears.push('completion_summary');
    }
    if (u.previousWaitingOn) {
      changes.waiting_on = u.previousWaitingOn;
    } else if (task.waitingOn) {
      clears.push('waiting_on');
    }
    if (u.previousBlockedReason) {
      changes.blocked_reason = u.previousBlockedReason;
    } else if (task.blockedReason) {
      clears.push('blocked_reason');
    }
    if (u.reversingKind === 'defer') {
      if (u.previousFollowUpDate) {
        changes.follow_up = {
          date: u.previousFollowUpDate,
          time: null,
          timezone: 'America/New_York',
          original_text: u.previousFollowUpDate,
        };
      } else {
        clears.push('follow_up');
      }
    }
    evidence = `Staff 120-second Undo reversing ${u.reversingKind} back to ${changes.status}.`;
  }

  return {
    reviewed: true,
    resolutions: {},
    expected_versions: { [task.id]: task.updatedAt },
    accept_clears: clears.length > 0 ? [proposalRef] : [],
    accept_suggestions: [],
    export: {
      schema_version: 'oaktown.task-intake.v1',
      session_id: params.sessionId,
      batch_ref: params.batchRef,
      work_date: params.workDate,
      timezone: 'America/New_York',
      snapshot_ref: null,
      sources: [
        {
          source_ref: sourceRef,
          kind: 'text',
          label: `Staff-confirmed Focus Board ${params.actionKind}`,
          occurred_at: null,
          evidence_excerpt: evidence,
        },
      ],
      proposals: [
        {
          proposal_ref: proposalRef,
          operation: 'update',
          task_id: task.id,
          expected_updated_at: task.updatedAt,
          match_reason: `Focus Board ${params.actionKind}; reviewed fields: ${Object.keys(changes).concat(clears).join(', ')}`,
          context: {},
          changes,
          suggestions: {},
          source_refs: [sourceRef],
          needs_clarification: false,
          proposed_clear_fields: clears,
        },
      ],
      activities,
      questions: [],
    },
  };
}

export function buildWorkActivityIntakePayload(params: {
  sessionId: string;
  batchRef: string;
  workDate: string;
  task: OpsTask;
  performer: string;
  summary: string;
  minutes: number | null;
  durationBasis: WorkActivityEvent['durationBasis'];
  evidenceExcerpt: string;
}): V1TaskIntakeSavePayload {
  assertValidBatchRef(params.batchRef);
  if (!isValidIsoDate(params.workDate)) {
    throw new StagingBackendError('validation_failed', 'Valid Eastern YYYY-MM-DD work_date is required.');
  }
  if (params.task.archived) {
    throw new StagingBackendError('validation_failed', 'Restore archived tasks before recording work.');
  }
  const performer = params.performer.trim();
  const summary = params.summary.trim();
  const evidence = params.evidenceExcerpt.trim() || summary;
  if (!performer) {
    throw new StagingBackendError('validation_failed', 'Explicit performer attribution is required.');
  }
  if (!summary || summary.length > 2000) {
    throw new StagingBackendError('validation_failed', 'Work activity summary must be 1 to 2,000 characters.');
  }
  if (params.durationBasis === 'not_provided') {
    if (params.minutes !== null) {
      throw new StagingBackendError('validation_failed', 'Minutes must be null when duration_basis is not_provided.');
    }
  } else {
    if (
      typeof params.minutes !== 'number' ||
      !Number.isFinite(params.minutes) ||
      params.minutes < 0 ||
      params.minutes > 1440
    ) {
      throw new StagingBackendError('validation_failed', 'Activity duration must be between 0 and 1,440 minutes.');
    }
  }

  const sourceRef = makeScopedRef('S', params.batchRef);
  const activityRef = makeScopedRef('A', params.batchRef);

  return {
    reviewed: true,
    resolutions: {},
    expected_versions: {},
    accept_clears: [],
    accept_suggestions: [],
    export: {
      schema_version: 'oaktown.task-intake.v1',
      session_id: params.sessionId,
      batch_ref: params.batchRef,
      work_date: params.workDate,
      timezone: 'America/New_York',
      snapshot_ref: null,
      sources: [
        {
          source_ref: sourceRef,
          kind: 'text',
          label: `Staff work log (${performer})`,
          occurred_at: null,
          evidence_excerpt: evidence,
        },
      ],
      proposals: [],
      activities: [
        {
          activity_ref: activityRef,
          task_id: params.task.id,
          proposal_ref: null,
          work_date: params.workDate,
          summary,
          minutes: params.durationBasis === 'not_provided' ? null : params.minutes,
          duration_basis: params.durationBasis,
          source_refs: [sourceRef],
          completed_by: performer,
        },
      ],
      questions: [],
    },
  };
}

function sectionForTask(task: OpsTask): V1MorningPlanSection {
  if (task.status === 'waiting' || task.status === 'blocked' || task.waitingOn) {
    return 'Pending and blocked';
  }
  if (task.workflowModule === 'notices') return 'Deposits and payments';
  if (task.priorityLevel === 1) return 'Immediate priorities';
  return 'Property operations';
}

export function buildMorningPlanDraftV1(params: {
  workDate: string;
  revision: number;
  text: string;
  selectedTasks: OpsTask[];
  greeting: 'normal' | 'weekend';
  extras?: string;
  constants?: Array<{ id: string; text: string }>;
  planId?: string;
}): V1MorningPlanDraft {
  if (!isValidIsoDate(params.workDate)) {
    throw new StagingBackendError('validation_failed', 'Valid Eastern YYYY-MM-DD workDate is required for SOD draft.');
  }
  const planId = params.planId && UUID_RE.test(params.planId) ? params.planId : generateUuidV4();
  const rows: V1MorningPlanDraft['rows'] = [];
  const sources: V1MorningPlanDraft['sources'] = {};

  for (const t of params.selectedTasks) {
    if (t.archived || t.status === 'completed') {
      throw new StagingBackendError(
        'validation_failed',
        `Task "${t.title}" is completed or archived and cannot be included in SOD approval.`,
      );
    }
    if (!UUID_RE.test(t.id) || !normalizeVersion(t.updatedAt)) {
      throw new StagingBackendError(
        'validation_failed',
        `Saved task UUID and microsecond version are required for "${t.title}".`,
      );
    }
    const sourceId = `task:${t.id}`;
    rows.push({
      id: t.id,
      type: 'task',
      code: t.taskCode ?? '',
      subject: t.title.trim().slice(0, 220),
      action: (t.nextAction.trim() || 'Review saved task record').slice(0, 820),
      section: sectionForTask(t),
      updatedAt: t.updatedAt,
      sourceId,
    });
    sources[sourceId] = {
      id: sourceId,
      label: t.taskCode || t.title.slice(0, 120),
      kind: 'saved_task',
      taskId: t.id,
      version: t.updatedAt,
      verification: 'Saved task record; source facts reviewed by staff',
    };
  }

  return {
    schema_version: 'oaktown.sod-draft.v1',
    planId,
    revision: Math.max(1, Math.floor(params.revision)),
    workDate: params.workDate,
    text: params.text.trim(),
    rows,
    sources,
    stale: [],
    greeting: params.greeting,
    extras: params.extras ?? '',
    constants: params.constants ?? [],
  };
}

export interface WriteExecutionOptions {
  /** Must be false when writing; partial/truncated snapshots block writes fail-closed */
  snapshotPartial?: boolean;
  /** Optional explicit request/batch ref for deterministic retry testing */
  requestRef?: string;
  /** Optional cached intake session ID */
  intakeSessionId?: string;
  /** Optional lookup maps to enrich verified readback OpsTask */
  propertyMap?: Map<string, PropertyRecord>;
  unitMap?: Map<string, UnitRecord>;
  /**
   * Test-only flag to allow verifying server-side 42501 Viewer refusal even past client guard.
   * Always false/omitted in production UI.
   */
  allowServerRoleProbe?: boolean;
}

/**
 * Guarded V1 Reviewed Write Transport for Staging Write-Test Mode ONLY.
 */
export class OaktownReviewedWriteTransport {
  private readonly client: OaktownStagingReadOnlyClient;
  private cachedIntakeSessionId: string | null = null;
  private cachedIntakeSessionEpoch = -1;
  private readonly inFlightRefs = new Set<string>();
  private readonly refPayloads = new Map<string, string>();

  constructor(client: OaktownStagingReadOnlyClient = stagingSupabaseClient) {
    this.client = client;
  }

  resetSessionCache(): void {
    this.cachedIntakeSessionId = null;
    this.cachedIntakeSessionEpoch = -1;
    this.inFlightRefs.clear();
    this.refPayloads.clear();
  }

  private assertWritePreconditions(options?: WriteExecutionOptions): {
    accessToken: string;
    userId: string;
    startedEpoch: number;
  } {
    if (LIVE_OPERATIONS_ENABLED) {
      throw new StagingBackendError('live_disabled', 'Production writes are strictly prohibited in Phase 1C.');
    }
    const config = this.client.getConfig();
    if (!config.configured || !config.hostVerified) {
      throw new StagingBackendError('unconfigured', 'Pinned Staging Supabase configuration is required.');
    }
    if (!config.writeTestEnabled) {
      throw new StagingBackendError(
        'write_test_disabled',
        'Staging Write-Test mode is OFF by default. Enable VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED=true only during authorized Phase 1C-B testing.',
      );
    }
    const session = this.client.getSession();
    const accessToken = this.client.getActiveAccessToken();
    if (!session || !accessToken) {
      throw new StagingBackendError('invalid_credentials', 'Sign in with an authorized active Editor account first.');
    }
    if (session.mode !== 'staging_write_test') {
      throw new StagingBackendError(
        'write_blocked_readonly',
        'Write blocked: current session is Staging Read-Only. Read-only sessions are never silently promoted to write-test.',
      );
    }
    if (!session.isActive) {
      throw new StagingBackendError('inactive_staff', 'Inactive staff accounts cannot perform writes.');
    }
    if (!options?.allowServerRoleProbe && session.staffRole !== 'admin' && session.staffRole !== 'editor') {
      throw new StagingBackendError(
        'editor_role_required',
        `Write denied for role "${session.staffRole}": an active Editor or Admin account is required (42501).`,
      );
    }
    if (options?.snapshotPartial) {
      throw new StagingBackendError(
        'partial_snapshot_blocked',
        'Write blocked because the current task snapshot is partial/truncated. Refresh a complete snapshot before saving.',
      );
    }
    return {
      accessToken,
      userId: session.userId,
      startedEpoch: this.client.getSessionEpoch(),
    };
  }

  private claimRequestRef(requestRef: string, canonicalPayload: string): void {
    assertValidBatchRef(requestRef);
    if (this.inFlightRefs.has(requestRef)) {
      throw new StagingBackendError(
        'validation_failed',
        `Duplicate in-flight submission blocked for request_ref "${requestRef}".`,
      );
    }
    const previous = this.refPayloads.get(requestRef);
    if (previous !== undefined && previous !== canonicalPayload) {
      throw new StagingBackendError(
        'validation_failed',
        `Cannot reuse request_ref "${requestRef}" with modified payload content. Generate a new request_ref after reviewing.`,
      );
    }
    this.refPayloads.set(requestRef, canonicalPayload);
    this.inFlightRefs.add(requestRef);
  }

  private releaseRequestRef(requestRef: string): void {
    this.inFlightRefs.delete(requestRef);
  }

  private async ensureIntakeSession(
    accessToken: string,
    startedEpoch: number,
    explicitSessionId?: string,
  ): Promise<string> {
    if (explicitSessionId && UUID_RE.test(explicitSessionId)) {
      return explicitSessionId;
    }
    if (this.cachedIntakeSessionId && this.cachedIntakeSessionEpoch === startedEpoch) {
      return this.cachedIntakeSessionId;
    }
    const created = await this.client.requestJson<{ session_id?: string }>('/rest/v1/rpc/ops_task_intake', {
      method: 'POST',
      accessToken,
      expectedEpoch: startedEpoch,
      mode: 'staging_write_test',
      body: { p_action: 'new', p_session: null, p_payload: {} },
    });
    if (!created?.session_id || !UUID_RE.test(created.session_id)) {
      throw new StagingBackendError('schema_error', 'ops_task_intake(new) did not return a valid session_id.');
    }
    this.cachedIntakeSessionId = created.session_id;
    this.cachedIntakeSessionEpoch = startedEpoch;
    return created.session_id;
  }

  /**
   * Independent authorized readback of a single `ops_tasks` row + recent `ops_events` rows.
   * Used both for post-write verification and for reconciling unknown timeout outcomes.
   */
  async readbackTaskAndEvents(
    taskId: string,
    accessToken: string,
    startedEpoch: number,
    expectedEventType?: string,
  ): Promise<{ row: RawSupabaseTaskRow | null; events: RawSupabaseEventRow[] }> {
    const select =
      'id,task_code,parent_task_id,task_title,status,priority,due_at,intake_details,assigned_label,assigned_user_id,property_id,unit_id,tenancy_id,lease_id,renewal_case_id,notes,workflow_key,updated_at,completed_at,archived_at';
    const rows = await this.client.requestJson<RawSupabaseTaskRow[]>(
      `/rest/v1/ops_tasks?id=eq.${encodeURIComponent(taskId)}&select=${select}&limit=1`,
      {
        method: 'GET',
        accessToken,
        expectedEpoch: startedEpoch,
        mode: 'staging_write_test',
      },
    );
    const eventFilter = expectedEventType
      ? `&event_type=eq.${encodeURIComponent(expectedEventType)}`
      : '';
    const events = await this.client.requestJson<RawSupabaseEventRow[]>(
      `/rest/v1/ops_events?entity_type=eq.task&entity_id=eq.${encodeURIComponent(taskId)}${eventFilter}&select=id,entity_type,entity_id,event_type,actor_id,occurred_at,summary,event_metadata&order=occurred_at.desc,id.desc&limit=10`,
      {
        method: 'GET',
        accessToken,
        expectedEpoch: startedEpoch,
        mode: 'staging_write_test',
      },
    );
    return {
      row: Array.isArray(rows) && rows.length > 0 ? rows[0] : null,
      events: Array.isArray(events) ? events : [],
    };
  }

  /**
   * Reconciles a task after an unknown/timeout outcome on non-idempotent RPCs
   * (`ops_task_update_v1` or `ops_task_set_archived`) using independent readback.
   */
  async reconcileTaskByReadback(
    taskId: string,
    priorUpdatedAt: string,
    options?: WriteExecutionOptions,
  ): Promise<{
    changedOnServer: boolean;
    task: OpsTask | null;
    recentEvents: RawSupabaseEventRow[];
  }> {
    const { accessToken, startedEpoch } = this.assertWritePreconditions(options);
    const { row, events } = await this.readbackTaskAndEvents(taskId, accessToken, startedEpoch);
    if (!row) {
      return { changedOnServer: false, task: null, recentEvents: events };
    }
    const mapped = mapSupabaseTask(
      row,
      options?.propertyMap ?? new Map(),
      options?.unitMap ?? new Map(),
      new Map([[row.id, events.length]]),
    );
    return {
      changedOnServer: !sameVersion(row.updated_at, priorUpdatedAt),
      task: mapped,
      recentEvents: events,
    };
  }

  /**
   * 1. Reviewed Task Edit via `public.ops_task_update_v1` (NOT server-idempotent; requires readback reconciliation on timeout)
   */
  async executeTaskUpdateV1(
    task: OpsTask,
    patch: V1TaskUpdatePatchInput,
    options?: WriteExecutionOptions,
  ): Promise<ReviewedExecutionResult<V1TaskUpdateReceipt>> {
    const requestRef = options?.requestRef ?? generateSafeBatchRef('edit');
    let startedEpoch = -1;
    try {
      const pre = this.assertWritePreconditions(options);
      startedEpoch = pre.startedEpoch;
      const changes = buildTaskUpdateV1Changes(task, patch);
      const body = {
        p_task: task.id,
        p_expected_updated_at: task.updatedAt,
        p_changes: changes,
      };
      this.claimRequestRef(requestRef, canonicalJson(body));

      let receipt: V1TaskUpdateReceipt;
      try {
        receipt = await this.client.requestJson<V1TaskUpdateReceipt>('/rest/v1/rpc/ops_task_update_v1', {
          method: 'POST',
          accessToken: pre.accessToken,
          expectedEpoch: startedEpoch,
          mode: 'staging_write_test',
          body,
        });
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'network_error') {
          return {
            status: 'unknown_reconcile_required',
            readbackVerified: false,
            serverIdempotent: false,
            requestRef,
            receipt: null,
            errorCode: 'unknown_write_outcome',
            message:
              'Save outcome unknown (network/timeout). ops_task_update_v1 is not server-idempotent — run independent readback reconciliation before retrying.',
          };
        }
        throw err;
      }

      const receiptValid =
        Boolean(receipt) &&
        receipt.task_id === task.id &&
        Boolean(normalizeVersion(receipt.updated_at)) &&
        !sameVersion(receipt.updated_at, task.updatedAt) &&
        (receipt.status ?? '').toLowerCase() === changes.status &&
        (receipt.property_id ?? null) === changes.property_id &&
        (receipt.unit_id ?? null) === changes.unit_id &&
        (receipt.lease_id ?? null) === changes.lease_id &&
        (receipt.renewal_case_id ?? null) === changes.renewal_case_id;

      if (!receiptValid) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt: null,
          errorCode: 'readback_mismatch',
          message: 'Server returned an incomplete or inconsistent ops_task_update_v1 receipt; task edit is NOT verified.',
        };
      }

      // Mandatory independent readback of ops_tasks + ops_events
      let row: RawSupabaseTaskRow | null;
      let events: RawSupabaseEventRow[];
      try {
        const readback = await this.readbackTaskAndEvents(
          task.id,
          pre.accessToken,
          startedEpoch,
          'task_updated_from_today',
        );
        row = readback.row;
        events = readback.events;
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'session_superseded') {
          return {
            status: 'superseded',
            readbackVerified: false,
            serverIdempotent: false,
            requestRef,
            receipt,
            errorCode: 'session_superseded',
            message: 'Session changed while verifying task edit; stale result discarded.',
          };
        }
        return {
          status: 'unknown_reconcile_required',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt,
          errorCode: 'unknown_write_outcome',
          message:
            'Task edit RPC returned a receipt, but independent readback failed. Do NOT blindly retry — reconcile via refresh before editing again.',
        };
      }
      if (this.client.getSessionEpoch() !== startedEpoch) {
        return {
          status: 'superseded',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt,
          errorCode: 'session_superseded',
          message: 'Session changed while verifying task edit; stale result discarded.',
        };
      }

      const readbackDueDate =
        row?.intake_details?.due?.date ??
        (row?.due_at ? row.due_at.slice(0, 10) : null);
      const readbackFollowUpDate = row?.intake_details?.follow_up?.date ?? null;

      const fieldsMatch =
        Boolean(row) &&
        row!.id === task.id &&
        !row!.archived_at &&
        sameVersion(row!.updated_at, receipt.updated_at) &&
        row!.task_title.trim() === changes.task_title &&
        (row!.status ?? '').toLowerCase() === changes.status &&
        (row!.priority ?? '').toLowerCase() === changes.priority &&
        (row!.assigned_label ?? null) === changes.assigned_label &&
        (row!.property_id ?? null) === changes.property_id &&
        (row!.unit_id ?? null) === changes.unit_id &&
        (row!.tenancy_id ?? null) === (task.tenancyId ?? null) &&
        (row!.lease_id ?? null) === changes.lease_id &&
        (row!.renewal_case_id ?? null) === changes.renewal_case_id &&
        (row!.notes ?? null) === changes.notes &&
        ((row!.intake_details?.next_action ?? null) === changes.next_action) &&
        readbackDueDate === changes.due_date &&
        readbackFollowUpDate === changes.follow_up_date;

      const matchingAudit = events.find(
        (ev) => ev.entity_id === task.id && ev.event_type === 'task_updated_from_today' &&
          ev.actor_id === pre.userId && sameVersion(ev.event_metadata?.reviewed_version, task.updatedAt),
      );

      if (!fieldsMatch || !matchingAudit) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt,
          errorCode: 'readback_mismatch',
          message:
            'Independent readback did not match the reviewed task edit or audit event. Refresh saved records before retrying.',
        };
      }

      const verifiedTask = mapSupabaseTask(
        row!,
        options?.propertyMap ?? new Map(),
        options?.unitMap ?? new Map(),
        new Map([[row!.id, events.length]]),
      );

      return {
        status: 'verified',
        readbackVerified: true,
        serverIdempotent: false,
        requestRef,
        receipt,
        verifiedTask,
        auditEventId: matchingAudit.id,
        errorCode: null,
        message: 'Reviewed task edit saved and independently verified via ops_tasks + ops_events readback.',
      };
    } catch (err) {
      return this.mapErrorResult<V1TaskUpdateReceipt>(err, requestRef, false);
    } finally {
      this.releaseRequestRef(requestRef);
    }
  }

  /**
   * 2. Reviewed Single-Task Archive / Restore via `public.ops_task_set_archived`
   * Preserves saved status and audit history; requires independent readback verification.
   */
  async executeTaskSetArchived(
    task: OpsTask,
    archived: boolean,
    options?: WriteExecutionOptions,
  ): Promise<ReviewedExecutionResult<V1TaskArchiveReceipt>> {
    const requestRef = options?.requestRef ?? generateSafeBatchRef(archived ? 'archive' : 'restore');
    try {
      const pre = this.assertWritePreconditions(options);
      const startedEpoch = pre.startedEpoch;
      const body = {
        p_task: task.id,
        p_expected_updated_at: task.updatedAt,
        p_archived: archived,
      };
      this.claimRequestRef(requestRef, canonicalJson(body));

      let receipt: V1TaskArchiveReceipt;
      try {
        receipt = await this.client.requestJson<V1TaskArchiveReceipt>('/rest/v1/rpc/ops_task_set_archived', {
          method: 'POST',
          accessToken: pre.accessToken,
          expectedEpoch: startedEpoch,
          mode: 'staging_write_test',
          body,
        });
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'network_error') {
          return {
            status: 'unknown_reconcile_required',
            readbackVerified: false,
            serverIdempotent: false,
            requestRef,
            receipt: null,
            errorCode: 'unknown_write_outcome',
            message:
              'Archive/restore outcome unknown (network/timeout). Reconcile via independent readback before retrying.',
          };
        }
        throw err;
      }

      const receiptValid =
        Boolean(receipt) &&
        receipt.task_id === task.id &&
        Boolean(normalizeVersion(receipt.updated_at)) &&
        !sameVersion(receipt.updated_at, task.updatedAt) &&
        (archived ? Boolean(receipt.archived_at) : receipt.archived_at === null);

      if (!receiptValid) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt: null,
          errorCode: 'readback_mismatch',
          message: 'Server archive/restore receipt was incomplete or inconsistent.',
        };
      }

      const expectedEvent = archived ? 'task_archived' : 'task_restored';
      let row: RawSupabaseTaskRow | null;
      let events: RawSupabaseEventRow[];
      try {
        const readback = await this.readbackTaskAndEvents(
          task.id,
          pre.accessToken,
          startedEpoch,
          expectedEvent,
        );
        row = readback.row;
        events = readback.events;
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'session_superseded') {
          return {
            status: 'superseded',
            readbackVerified: false,
            serverIdempotent: false,
            requestRef,
            receipt,
            errorCode: 'session_superseded',
            message: 'Session changed while verifying archive/restore; stale result discarded.',
          };
        }
        return {
          status: 'unknown_reconcile_required',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt,
          errorCode: 'unknown_write_outcome',
          message:
            'Archive/restore RPC returned a receipt, but independent readback failed. Do NOT blindly retry — reconcile via refresh.',
        };
      }
      if (this.client.getSessionEpoch() !== startedEpoch) {
        return {
          status: 'superseded',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt,
          errorCode: 'session_superseded',
          message: 'Session changed while verifying archive/restore; stale result discarded.',
        };
      }

      const expectedRawStatus = toV1TaskStatus(task.status, task.rawStatus);
      const rowVerified =
        Boolean(row) &&
        row!.id === task.id &&
        sameVersion(row!.updated_at, receipt.updated_at) &&
        (row!.property_id ?? null) === (task.propertyId ?? null) &&
        (row!.unit_id ?? null) === (task.unitId ?? null) &&
        (row!.tenancy_id ?? null) === (task.tenancyId ?? null) &&
        (row!.lease_id ?? null) === (task.leaseId ?? null) &&
        (row!.renewal_case_id ?? null) === (task.renewalCaseId ?? null) &&
        (archived ? sameVersion(row!.archived_at, receipt.archived_at) : row!.archived_at === null) &&
        (row!.status ?? '').toLowerCase() === expectedRawStatus;
      const auditEvent = events.find(
        (e) => e.entity_id === task.id && e.event_type === expectedEvent && e.actor_id === pre.userId &&
          e.event_metadata?.archive_state === archived &&
          sameVersion(e.event_metadata.reviewed_task_version, task.updatedAt),
      );

      if (!rowVerified || !auditEvent) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: false,
          requestRef,
          receipt,
          errorCode: 'readback_mismatch',
          message:
            'Independent readback failed to confirm archive state, preserved status, or audit history.',
        };
      }

      const verifiedTask = mapSupabaseTask(
        row!,
        options?.propertyMap ?? new Map(),
        options?.unitMap ?? new Map(),
        new Map([[row!.id, events.length]]),
      );

      return {
        status: 'verified',
        readbackVerified: true,
        serverIdempotent: false,
        requestRef,
        receipt,
        verifiedTask,
        auditEventId: auditEvent.id,
        errorCode: null,
        message: archived
          ? 'Task archived and verified (saved status and audit history preserved).'
          : 'Task restored from archive and verified (saved status and audit history preserved).',
      };
    } catch (err) {
      return this.mapErrorResult<V1TaskArchiveReceipt>(err, requestRef, false);
    } finally {
      this.releaseRequestRef(requestRef);
    }
  }

  /**
   * 3. Server-Idempotent Reviewed Batch Save via `public.ops_task_intake('save', ...)`
   * Used for: Capture/Create, Complete, Defer, Waiting, 120s Undo, and Record Work Activity.
   * Preserves identical `batch_ref` + payload on retry; independently verifies task & audit readback.
   */
  async executeTaskIntakeSave(
    buildPayload: (sessionId: string, batchRef: string) => V1TaskIntakeSavePayload,
    options?: WriteExecutionOptions,
  ): Promise<ReviewedExecutionResult<V1TaskIntakeReceipt>> {
    const batchRef = options?.requestRef ?? generateSafeBatchRef('intake');
    try {
      const pre = this.assertWritePreconditions(options);
      const startedEpoch = pre.startedEpoch;
      const sessionId = await this.ensureIntakeSession(
        pre.accessToken,
        startedEpoch,
        options?.intakeSessionId,
      );
      const payload = buildPayload(sessionId, batchRef);
      const body = {
        p_action: 'save',
        p_session: sessionId,
        p_payload: payload,
      };
      this.claimRequestRef(batchRef, canonicalJson(body));

      let receipt: V1TaskIntakeReceipt;
      try {
        receipt = await this.client.requestJson<V1TaskIntakeReceipt>('/rest/v1/rpc/ops_task_intake', {
          method: 'POST',
          accessToken: pre.accessToken,
          expectedEpoch: startedEpoch,
          mode: 'staging_write_test',
          body,
        });
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'network_error') {
          return {
            status: 'unknown_reconcile_required',
            readbackVerified: false,
            serverIdempotent: true,
            requestRef: batchRef,
            receipt: null,
            errorCode: 'unknown_write_outcome',
            message:
              'Intake save timed out (outcome unknown). Safe to retry with the IDENTICAL batch_ref and payload, or refresh to reconcile.',
          };
        }
        throw err;
      }

      if (
        !receipt ||
        receipt.schema_version !== 'oaktown.task-receipt.v1' ||
        receipt.session_id !== sessionId ||
        receipt.batch_ref !== batchRef
      ) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef: batchRef,
          receipt: null,
          errorCode: 'readback_mismatch',
          message: 'Server did not return a matching oaktown.task-receipt.v1 receipt.',
        };
      }

      // These builders target one task, optionally with a paired activity.
      // Never verify a whole batch from only the first matching task or event.
      const { proposals, activities } = payload.export;
      const primaryTaskId = receipt.proposals?.[0]?.task_id ?? receipt.activities?.[0]?.task_id;
      if (
        !primaryTaskId || proposals.length > 1 || activities.length > 1 ||
        receipt.proposals?.length !== proposals.length || receipt.activities?.length !== activities.length ||
        receipt.tasks?.length !== 1 || receipt.tasks[0]?.id !== primaryTaskId ||
        proposals.some((p) => p.proposal_ref !== receipt.proposals[0]?.proposal_ref ||
          (p.task_id !== null && p.task_id !== primaryTaskId)) ||
        activities.some((a) => a.activity_ref !== receipt.activities[0]?.activity_ref ||
          receipt.activities[0]?.task_id !== primaryTaskId || (a.task_id !== null && a.task_id !== primaryTaskId))
      ) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef: batchRef,
          receipt,
          errorCode: 'readback_mismatch',
          message: 'Intake receipt did not match the reviewed items and saved task.',
        };
      }

      const hasProposals = payload.export.proposals.length > 0;
      const hasActivities = payload.export.activities.length > 0;
      const expectedEventFilter =
        hasProposals && hasActivities
          ? undefined
          : hasActivities
            ? 'task_work_recorded'
            : 'task_intake_reviewed';

      let row: RawSupabaseTaskRow | null;
      let events: RawSupabaseEventRow[];
      try {
        const readback = await this.readbackTaskAndEvents(
          primaryTaskId,
          pre.accessToken,
          startedEpoch,
          expectedEventFilter,
        );
        row = readback.row;
        events = readback.events;
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'session_superseded') {
          return {
            status: 'superseded',
            readbackVerified: false,
            serverIdempotent: true,
            requestRef: batchRef,
            receipt,
            errorCode: 'session_superseded',
            message: 'Session changed while verifying intake save; stale result discarded.',
          };
        }
        return {
          status: 'unknown_reconcile_required',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef: batchRef,
          receipt,
          errorCode: 'unknown_write_outcome',
          message:
            'Intake save RPC returned a receipt, but independent readback failed. Refresh to reconcile before assuming the task is saved.',
        };
      }
      if (this.client.getSessionEpoch() !== startedEpoch) {
        return {
          status: 'superseded',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef: batchRef,
          receipt,
          errorCode: 'session_superseded',
          message: 'Session changed while verifying intake save; stale result discarded.',
        };
      }

      const matchesSession = (event: RawSupabaseEventRow) =>
        event.entity_id === primaryTaskId && event.actor_id === pre.userId &&
        event.event_metadata?.session_id === sessionId;
      const versionMatches =
        Boolean(row) &&
        row!.id === primaryTaskId &&
        sameVersion(row!.updated_at, receipt.tasks[0].updated_at);
      const matchingIntakeEvent = hasProposals
        ? events.find(
            (ev) => matchesSession(ev) && ev.event_type === 'task_intake_reviewed' &&
              ev.event_metadata?.proposal?.proposal_ref === proposals[0].proposal_ref,
          )
        : undefined;
      const matchingWorkEvent = hasActivities
        ? events.find(
            (ev) =>
              matchesSession(ev) && ev.event_type === 'task_work_recorded' &&
              ev.event_metadata?.activity?.activity_ref === activities[0].activity_ref &&
              ev.event_metadata.activity.summary === activities[0].summary &&
              ev.event_metadata?.activity?.completed_by ===
                payload.export.activities[0].completed_by &&
              ev.event_metadata?.activity?.work_date ===
                payload.export.activities[0].work_date,
          )
        : undefined;

      const proposalsEventOk = !hasProposals || Boolean(matchingIntakeEvent);
      const activityCheckOk = !hasActivities || Boolean(matchingWorkEvent);
      const matchingEvent = matchingIntakeEvent ?? matchingWorkEvent;

      if (!versionMatches || !proposalsEventOk || !activityCheckOk || !matchingEvent) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef: batchRef,
          receipt,
          errorCode: 'readback_mismatch',
          message:
            'Independent readback of ops_tasks / ops_events did not match the intake receipt or work attribution.',
        };
      }

      const replayed =
        receipt.proposals?.some((p) => p.result === 'already_imported') ||
        receipt.activities?.some((a) => a.result === 'already_imported') ||
        false;

      const verifiedTask = mapSupabaseTask(
        row!,
        options?.propertyMap ?? new Map(),
        options?.unitMap ?? new Map(),
        new Map([[row!.id, events.length]]),
      );

      return {
        status: 'verified',
        readbackVerified: true,
        serverIdempotent: true,
        requestRef: batchRef,
        receipt,
        verifiedTask,
        auditEventId: matchingEvent.id,
        replayed,
        errorCode: null,
        message: replayed
          ? 'Idempotent intake replay verified via independent readback (no duplicate mutation).'
          : 'Reviewed intake write saved and independently verified via ops_tasks + ops_events readback.',
      };
    } catch (err) {
      return this.mapErrorResult<V1TaskIntakeReceipt>(err, batchRef, true);
    } finally {
      this.releaseRequestRef(batchRef);
    }
  }

  /**
   * 4a. Prepare + Review SOD Plan (`ops_morning_plan` `'prepare'` -> `'review'`)
   * Returns exact server-generated `oaktown.plan-review.v1` containing `review_token` and
   * `confirmation: "APPROVE <proposal_id>"` for explicit staff confirmation.
   */
  async prepareAndReviewMorningPlan(params: {
    draft: V1MorningPlanDraft;
    expectedApprovalId: string | null;
    options?: WriteExecutionOptions;
  }): Promise<ReviewedExecutionResult<PlanReviewV1>> {
    const requestRef = params.options?.requestRef ?? generateSafeBatchRef('sod');
    try {
      const pre = this.assertWritePreconditions(params.options);
      const startedEpoch = pre.startedEpoch;

      const preparePayload = {
        request_ref: requestRef,
        expected_approval_id: params.expectedApprovalId,
        plan: params.draft,
      };
      this.claimRequestRef(requestRef, canonicalJson(preparePayload));

      const submission = await this.client.requestJson<V1MorningPlanSubmission>(
        '/rest/v1/rpc/ops_morning_plan',
        {
          method: 'POST',
          accessToken: pre.accessToken,
          expectedEpoch: startedEpoch,
          mode: 'staging_write_test',
          body: { action: 'prepare', payload: preparePayload },
        },
      );

      if (
        !submission ||
        submission.schema_version !== 'oaktown.plan-submission.v1' ||
        !submission.proposal_id ||
        !UUID_RE.test(submission.proposal_id) ||
        (submission.state !== 'pending_staff_review' && submission.state !== 'approved')
      ) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef,
          receipt: null,
          errorCode: 'readback_mismatch',
          message: 'ops_morning_plan(prepare) did not return a valid oaktown.plan-submission.v1 envelope.',
        };
      }

      const review = await this.client.requestJson<PlanReviewV1>('/rest/v1/rpc/ops_morning_plan', {
        method: 'POST',
        accessToken: pre.accessToken,
        expectedEpoch: startedEpoch,
        mode: 'staging_write_test',
        body: { action: 'review', payload: { proposal_id: submission.proposal_id } },
      });

      if (!validatePlanReviewV1(review) || review.proposal_id!==submission.proposal_id ||
          submission.content_hash!==review.content_hash || submission.expected_approval_id!==params.expectedApprovalId ||
          submission.work_date!==params.draft.workDate || submission.text!==params.draft.text ||
          canonicalJson(review.event.event_metadata.plan)!==canonicalJson(params.draft)) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef,
          receipt: null,
          errorCode: 'readback_mismatch',
          message: 'Server returned an invalid oaktown.plan-review.v1 proof envelope.',
        };
      }

      return {
        status: 'verified',
        readbackVerified: true,
        serverIdempotent: true,
        requestRef,
        receipt: review,
        errorCode: null,
        message: `SOD review prepared (${review.confirmation}). Confirm exact plan text to approve.`,
      };
    } catch (err) {
      return this.mapErrorResult<PlanReviewV1>(err, requestRef, true);
    } finally {
      this.releaseRequestRef(requestRef);
    }
  }

  /**
   * 4b. Approve Reviewed SOD Plan (`ops_morning_plan('approve')`) + Independent `head` Readback
   */
  async approveMorningPlan(params: {
    review: PlanReviewV1;
    workDate: string;
    confirmationInput: string;
    options?: WriteExecutionOptions;
  }): Promise<ReviewedExecutionResult<PlanApprovalReceiptResponseV1>> {
    const requestRef = params.options?.requestRef ?? `approve_${params.review.proposal_id.slice(0, 12)}`;
    try {
      const pre = this.assertWritePreconditions(params.options);
      const startedEpoch = pre.startedEpoch;

      if (!validatePlanReviewV1(params.review)) {
        throw new StagingBackendError('validation_failed', 'Valid oaktown.plan-review.v1 review object is required.');
      }
      if (params.confirmationInput.trim() !== params.review.confirmation) {
        throw new StagingBackendError(
          'validation_failed',
          `Exact confirmation "${params.review.confirmation}" is required before approving SOD.`,
        );
      }
      if (Date.now() >= Date.parse(params.review.expires_at)) {
        throw new StagingBackendError(
          'validation_failed',
          'Plan review proposal expired; prepare a fresh SOD review.',
        );
      }

      const approveBody = {
        action: 'approve',
        payload: {
          proposal_id: params.review.proposal_id,
          review_token: params.review.review_token,
          reviewed: true,
          confirmation: params.review.confirmation,
        },
      };
      this.claimRequestRef(requestRef, canonicalJson(approveBody));

      let approveResp: PlanApprovalReceiptResponseV1 & { replayed?: boolean };
      try {
        approveResp = await this.client.requestJson<PlanApprovalReceiptResponseV1 & { replayed?: boolean }>(
          '/rest/v1/rpc/ops_morning_plan',
          {
            method: 'POST',
            accessToken: pre.accessToken,
            expectedEpoch: startedEpoch,
            mode: 'staging_write_test',
            body: approveBody,
          },
        );
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'network_error') {
          return {
            status: 'unknown_reconcile_required',
            readbackVerified: false,
            serverIdempotent: true,
            requestRef,
            receipt: null,
            errorCode: 'unknown_write_outcome',
            message:
              'SOD approval outcome unknown (network/timeout). Check ops_morning_plan(head) before retrying.',
          };
        }
        throw err;
      }

      if (!verifyPlanApprovalReceiptV1(params.review, approveResp, pre.userId)) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef,
          receipt: null,
          errorCode: 'readback_mismatch',
          message: 'SOD approval receipt failed review_proof / content_hash / reviewer verification.',
        };
      }

      // Mandatory independent readback via ops_morning_plan('head')
      let head: RawMorningPlanHeadResponse;
      try {
        head = await this.client.requestJson<RawMorningPlanHeadResponse>(
          '/rest/v1/rpc/ops_morning_plan',
          {
            method: 'POST',
            accessToken: pre.accessToken,
            expectedEpoch: startedEpoch,
            mode: 'staging_write_test',
            body: { action: 'head', payload: { work_date: params.workDate } },
          },
        );
      } catch (err) {
        if (err instanceof StagingBackendError && err.code === 'session_superseded') {
          return {
            status: 'superseded',
            readbackVerified: false,
            serverIdempotent: true,
            requestRef,
            receipt: approveResp,
            errorCode: 'session_superseded',
            message: 'Session changed while verifying SOD head readback; stale approval discarded.',
          };
        }
        return {
          status: 'unknown_reconcile_required',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef,
          receipt: approveResp,
          errorCode: 'unknown_write_outcome',
          message:
            'SOD approval RPC returned a receipt, but independent ops_morning_plan(head) readback failed. Refresh SOD status to reconcile.',
        };
      }

      if (this.client.getSessionEpoch() !== startedEpoch) {
        return {
          status: 'superseded',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef,
          receipt: approveResp,
          errorCode: 'session_superseded',
          message: 'Session changed while verifying SOD head readback; stale approval discarded.',
        };
      }

      const mappedHead = mapSupabaseMorningPlanHead(head);
      const headMatches =
        Boolean(mappedHead) &&
        head.approval_id === approveResp.receipt.event_id &&
        mappedHead!.eventId === params.review.event.id &&
        mappedHead!.requestId === params.review.proposal_id &&
        mappedHead!.contentHash === params.review.content_hash;

      if (!headMatches) {
        return {
          status: 'readback_mismatch',
          readbackVerified: false,
          serverIdempotent: true,
          requestRef,
          receipt: approveResp,
          errorCode: 'readback_mismatch',
          message:
            'Independent ops_morning_plan(head) readback did not match the approved SOD receipt.',
        };
      }

      return {
        status: 'verified',
        readbackVerified: true,
        serverIdempotent: true,
        requestRef,
        receipt: approveResp,
        verifiedSod: mappedHead,
        auditEventId: mappedHead!.eventId,
        replayed: Boolean(approveResp.replayed),
        errorCode: null,
        message: 'SOD plan approved and independently verified via ops_morning_plan(head).',
      };
    } catch (err) {
      return this.mapErrorResult<PlanApprovalReceiptResponseV1>(err, requestRef, true);
    } finally {
      this.releaseRequestRef(requestRef);
    }
  }

  private mapErrorResult<T>(
    err: unknown,
    requestRef: string,
    serverIdempotent: boolean,
  ): ReviewedExecutionResult<T> {
    if (err instanceof StagingBackendError) {
      if (err.code === 'session_superseded') {
        return {
          status: 'superseded',
          readbackVerified: false,
          serverIdempotent,
          requestRef,
          receipt: null,
          errorCode: err.code,
          message: err.message,
        };
      }
      return {
        status: 'failed',
        readbackVerified: false,
        serverIdempotent,
        requestRef,
        receipt: null,
        errorCode: err.code,
        message: err.message,
      };
    }
    return {
      status: 'failed',
      readbackVerified: false,
      serverIdempotent,
      requestRef,
      receipt: null,
      errorCode: 'network_error',
      message: err instanceof Error ? err.message : 'Unexpected error during reviewed write.',
    };
  }
}

export const stagingWriteTransport = new OaktownReviewedWriteTransport(stagingSupabaseClient);
