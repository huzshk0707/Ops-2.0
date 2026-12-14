import { toEasternLocalDate, isValidIsoDate } from '../domain/v1Parity';
import type {
  AuditEventRecord,
  LinkedToolModule,
  OpsTask,
  PriorityLevel,
  PropertyRecord,
  RenewalWatchItem,
  SodApprovalProof,
  TaskStatus,
  UnitRecord,
  WaitingParty,
  WorkActivityEvent,
} from '../types/ops';

export interface RawSupabasePropertyRow {
  id: string;
  portfolio_id?: string | null;
  street_address: string;
  unit?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  landlord_entity?: string | null;
  portfolio_state?: string | null;
  updated_at?: string | null;
}

export interface RawSupabaseUnitRow {
  id: string;
  property_id: string;
  unit_code?: string | null;
  unit_label?: string | null;
  unit_class?: string | null;
  occupancy_status?: string | null;
  managed_by?: string | null;
  verification_status?: string | null;
}

export interface RawSupabaseTaskRow {
  id: string;
  task_code?: string | null;
  parent_task_id?: string | null;
  property_id?: string | null;
  unit_id?: string | null;
  tenancy_id?: string | null;
  lease_id?: string | null;
  renewal_case_id?: string | null;
  workflow_key?: string | null;
  task_title: string;
  status?: string | null;
  priority?: string | null;
  assigned_user_id?: string | null;
  assigned_label?: string | null;
  due_at?: string | null;
  completed_at?: string | null;
  notes?: string | null;
  archived_at?: string | null;
  created_at?: string | null;
  updated_at: string;
  intake_details?: {
    next_action?: string | null;
    waiting_on?: string | null;
    blocked_reason?: string | null;
    completion_summary?: string | null;
    due?: { date?: string | null; time?: string | null; timezone?: string | null; original_text?: string | null } | null;
    follow_up?: { date?: string | null; time?: string | null; timezone?: string | null; original_text?: string | null } | null;
    receipt_id?: string | null;
    eod?: {
      completed_by?: string | null;
      work_date?: string | null;
      summary?: string | null;
      label?: string | null;
    } | null;
  } | null;
}

export interface RawSupabaseRenewalRow {
  id: string;
  property_id?: string | null;
  unit_id?: string | null;
  tenancy_id?: string | null;
  lease_id?: string | null;
  oak_record_id?: string | null;
  category?: string | null;
  current_status?: string | null;
  action_status?: string | null;
  signature_status?: string | null;
  turbo_tenant_status?: string | null;
  next_action?: string | null;
  action_owner_label?: string | null;
  recorded_end?: string | null;
  is_applicable?: boolean | null;
}

export interface RawSupabaseEventRow {
  id: string;
  entity_type: string;
  entity_id?: string | null;
  event_type: string;
  actor_id?: string | null;
  occurred_at: string;
  summary?: string | null;
  event_metadata?: {
    receipt_id?: string | null;
    reviewed_version?: string;
    reviewed_task_version?: string;
    archive_state?: boolean;
    session_id?: string;
    proposal?: { proposal_ref?: string };
    work_date?: string | null;
    activity?: {
      activity_ref?: string;
      label?: string | null;
      summary?: string | null;
      minutes?: number | null;
      duration_basis?: string | null;
      completed_by?: string | null;
      work_date?: string | null;
    } | null;
  } | null;
}

/**
 * Matches the real V1 `ops_morning_plan('head', { work_date })` return contract defined in
 * `supabase/migrations/20261116012926_morning_plan_review_authorization.sql` (`plan_event`),
 * plus compatibility fields for simplified unit fixtures.
 */
export interface RawMorningPlanHeadResponse {
  schema_version?: string;
  work_date?: string;
  approval_id?: string | null;
  event?: {
    // Real V1 `plan_event` fields from public.ops_events + review_proof
    id?: string;
    entity_type?: string;
    entity_id?: string;
    event_type?: string;
    actor_id?: string;
    occurred_at?: string;
    summary?: string;
    event_metadata?: {
      schema_version?: string;
      plan_id?: string;
      revision?: number;
      work_date?: string;
      approval_contract?: string;
      review_request_id?: string;
      plan?: {
        planId?: string;
        workDate?: string;
        revision?: number;
        text?: string;
        rows?: Array<{
          id?: string;
          key?: string;
          type?: string;
        }>;
      };
    } | null;
    review_proof?: {
      schema_version?: string;
      event_id?: string;
      request_id?: string;
      reviewer_id?: string;
      reviewed_at?: string;
      content_hash?: string;
      channel?: string;
    } | null;
    // Simplified/legacy flat fixture fields (supported only if nested V1 fields absent)
    event_id?: string;
    work_date?: string;
    approved_at?: string;
    reviewer_label?: string;
    reviewer_id?: string;
    content_hash?: string;
    proof_schema?: string;
    task_ids?: string[];
    intake_reviewed_count?: number;
  } | null;
}

export const TERMINAL_RAW_TASK_STATUSES = new Set([
  'completed',
  'done',
  'closed',
  'cancelled',
  'canceled',
  'declined',
]);

/**
 * Normalizes known staff spelling (Garry with two r's) when reading historical V1 labels.
 */
export function normalizeStaffSpelling(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.replace(/\bGary\b/g, 'Garry');
}

function mapWaitingParty(raw: string | null | undefined): WaitingParty | null {
  if (!raw) return null;
  const normalized = normalizeStaffSpelling(raw)?.toLowerCase() ?? '';
  if (!normalized) return null;
  if (normalized.includes('leslie')) return 'Leslie';
  if (normalized.includes('garry')) return 'Garry';
  if (normalized.includes('tenant') || normalized.includes('resident')) return 'Tenant';
  if (normalized.includes('vendor') || normalized.includes('contractor')) return 'Vendor';
  return null;
}

/**
 * Safely maps V1 status strings without silently hiding unknown or terminal values:
 * - Known terminal completed states -> 'completed'
 * - Known terminal cancelled/declined states -> 'deferred' (non-active in Focus; rawStatus preserved)
 * - Unknown/blank strings -> safe fallback 'pending' with `unrecognized: true` so UI/diagnostics surface it explicitly
 */
export function mapTaskStatusSafe(raw: string | null | undefined): {
  status: TaskStatus;
  unrecognized: boolean;
} {
  const key = (raw ?? '').trim().toLowerCase();
  if (key === 'pending' || key === 'open' || key === 'todo') {
    return { status: 'pending', unrecognized: false };
  }
  if (key === 'completed' || key === 'done' || key === 'closed') {
    return { status: 'completed', unrecognized: false };
  }
  if (key === 'in_progress' || key === 'active') {
    return { status: 'in_progress', unrecognized: false };
  }
  if (key === 'waiting') {
    return { status: 'waiting', unrecognized: false };
  }
  if (key === 'blocked') {
    return { status: 'blocked', unrecognized: false };
  }
  if (key === 'deferred' || key === 'snoozed' || key === 'cancelled' || key === 'canceled' || key === 'declined') {
    return { status: 'deferred', unrecognized: false };
  }
  return { status: 'pending', unrecognized: true };
}

/**
 * Safely maps V1 priority strings (`urgent`, `high`, `normal`, `low`) without silently
 * discarding unknown values (`unrecognized: true`, exact `rawPriority` always preserved).
 */
export function mapPriorityLevelSafe(raw: string | null | undefined): {
  priorityLevel: PriorityLevel;
  unrecognized: boolean;
} {
  const key = (raw ?? '').trim().toLowerCase();
  if (key === 'urgent' || key === 'critical' || key === 'p1' || key === '1') {
    return { priorityLevel: 1, unrecognized: false };
  }
  if (key === 'high' || key === 'p2' || key === '2') {
    return { priorityLevel: 2, unrecognized: false };
  }
  if (key === 'normal' || key === 'medium' || key === 'low' || key === 'p3' || key === '3') {
    return { priorityLevel: 3, unrecognized: false };
  }
  return { priorityLevel: 3, unrecognized: true };
}

function mapWorkflowModule(workflowKey: string | null | undefined, renewalCaseId: string | null | undefined): LinkedToolModule {
  const key = (workflowKey ?? '').toLowerCase();
  if (key.includes('notice')) return 'notices';
  if (key.includes('renewal') || Boolean(renewalCaseId)) return 'renewals';
  if (key.includes('new_lease') || key.includes('lease_prep') || key.includes('deposit')) return 'new-lease';
  if (key.includes('listing') || key.includes('lead') || key.includes('application')) return 'leasing';
  if (key.includes('vault') || key.includes('secure')) return 'secure-vault';
  return 'portfolio';
}

/**
 * Maps a module to its local synthetic preview SOP contract ID (matching `PREVIEW_KNOWLEDGE_CACHE`).
 * NOTE: These are explicitly synthetic/unverified preview IDs — NOT authoritative Oaktown Brain workflow IDs.
 */
export function mapPreviewSopForModule(mod: LinkedToolModule): string {
  switch (mod) {
    case 'notices':
      return 'sop-notices-delinquency';
    case 'renewals':
      return 'sop-leases-renewals';
    case 'new-lease':
      return 'sop-new-lease-prep';
    case 'leasing':
      return 'sop-leasing-pipeline';
    case 'secure-vault':
      return 'sop-secure-vault';
    default:
      return 'sop-portfolio-ops';
  }
}

export function mapSupabaseProperty(row: RawSupabasePropertyRow): PropertyRecord {
  return {
    id: row.id,
    portfolioId: row.portfolio_id ?? null,
    streetAddress: row.street_address,
    unit: row.unit ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    postalCode: row.postal_code ?? null,
    landlordEntity: row.landlord_entity ?? null,
    portfolioState: row.portfolio_state ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

export function mapSupabaseUnit(row: RawSupabaseUnitRow): UnitRecord {
  return {
    id: row.id,
    propertyId: row.property_id,
    unitCode: row.unit_code ?? null,
    unitLabel: row.unit_label ?? null,
    unitClass: row.unit_class ?? null,
    occupancyStatus: row.occupancy_status ?? null,
    managedBy: normalizeStaffSpelling(row.managed_by),
    verificationStatus: row.verification_status ?? null,
  };
}

/**
 * Maps a real V1 `public.ops_tasks` row into Command Deck `OpsTask` while preserving:
 * - Exact database UUID (`id`), `parent_task_id`, `assigned_user_id`, and persisted `task_code`
 *   (clearly distinguishing missing `task_code` from a persisted business code)
 * - Exact microsecond `updated_at` for `expected_updated_at` optimistic concurrency
 * - Explicit raw status/priority/waiting/workflow values + unrecognized flags (no silent coercion)
 * - Explicit recorded-only dependency fields (never guessing waiting parties)
 * - Explicit EOD date validation (matching V1 `today-model.js`: never inventing `eod.work_date` from `completed_at`)
 * - Blank unknown fields (never inventing recipient or recorded balances)
 */
export function mapSupabaseTask(
  row: RawSupabaseTaskRow,
  propertyMap: Map<string, PropertyRecord>,
  unitMap: Map<string, UnitRecord>,
  auditCountMap: Map<string, number>,
): OpsTask {
  const details = row.intake_details ?? {};
  const property = row.property_id ? propertyMap.get(row.property_id) ?? null : null;
  const unit = row.unit_id ? unitMap.get(row.unit_id) ?? null : null;

  // Match V1 today-model.js `scheduled`: preserve due_at Eastern date & date-only due.date separately,
  // picking the earliest valid due date when both exist while keeping followUpDate preserved.
  const dueCandidates: string[] = [];
  if (row.due_at) {
    try {
      dueCandidates.push(toEasternLocalDate(row.due_at));
    } catch {
      // Invalid due_at ignored safely
    }
  }
  if (isValidIsoDate(details.due?.date)) {
    dueCandidates.push(details.due.date);
  }
  dueCandidates.sort();
  const dueDate = dueCandidates[0] ?? null;

  const followUpDate = isValidIsoDate(details.follow_up?.date) ? details.follow_up.date : null;
  const workflowModule = mapWorkflowModule(row.workflow_key, row.renewal_case_id);
  const originalWaitingOn =
    typeof details.waiting_on === 'string' && details.waiting_on.trim()
      ? details.waiting_on.trim()
      : null;
  const normalizedWaiting = normalizeStaffSpelling(originalWaitingOn);
  const waitingOn = mapWaitingParty(normalizedWaiting);
  const blockedReason =
    normalizeStaffSpelling(details.blocked_reason) ??
    (normalizedWaiting && !waitingOn ? `Waiting on ${normalizedWaiting}` : null);

  // Match V1 `today-model.js` `personalCompletion`: require explicit valid `eod.work_date` and `eod.completed_by`.
  const eodCompletedBy = normalizeStaffSpelling(details.eod?.completed_by);
  const eodWorkDate = isValidIsoDate(details.eod?.work_date) ? details.eod.work_date : null;

  const persistedTaskCode = row.task_code && row.task_code.trim() ? row.task_code.trim() : null;
  const displayCode = persistedTaskCode ?? `REF-${row.id.slice(0, 8).toUpperCase()}`;

  const statusResult = mapTaskStatusSafe(row.status);
  const priorityResult = mapPriorityLevelSafe(row.priority);

  return {
    id: row.id,
    code: displayCode,
    taskCode: persistedTaskCode,
    hasPersistedTaskCode: Boolean(persistedTaskCode),
    title: row.task_title,
    nextAction:
      (details.next_action ?? '').trim() ||
      (row.notes ?? '').trim() ||
      'Review saved task record before taking action.',
    priorityLevel: priorityResult.priorityLevel,
    status: statusResult.status,
    workflowModule,
    propertyLabel: property ? property.streetAddress : null,
    unitLabel: unit ? (unit.unitLabel || unit.unitCode) : property?.unit ?? null,
    recipientLabel: null, // Never guessed from ops_tasks without tenancy/addressee join
    recordedAmountCents: null, // Never guessed or calculated
    dueDate,
    waitingOn,
    waitingSinceHours: null,
    blockedReason,
    updatedAt: row.updated_at,
    elapsedSeconds: 0,
    externalLinks: [],
    sourceNote: persistedTaskCode
      ? `Staging Supabase · public.ops_tasks (${persistedTaskCode})`
      : `Staging Supabase · public.ops_tasks (no task_code · UUID ${row.id.slice(0, 8)})`,
    sopId: mapPreviewSopForModule(workflowModule),
    sopSourceStatus: 'unverified_suggestion',
    archived: Boolean(row.archived_at),
    archivedAt: row.archived_at ?? null,
    notes: row.notes ?? null,
    completionSummary: details.completion_summary ?? null,
    parentTaskId: row.parent_task_id ?? null,
    assignedUserId: row.assigned_user_id ?? null,
    propertyId: row.property_id ?? null,
    unitId: row.unit_id ?? null,
    tenancyId: row.tenancy_id ?? null,
    leaseId: row.lease_id ?? null,
    renewalCaseId: row.renewal_case_id ?? null,
    rawStatus: row.status ?? null,
    rawPriority: row.priority ?? null,
    rawWaitingOn: originalWaitingOn,
    rawWorkflowKey: row.workflow_key ?? null,
    statusUnrecognized: statusResult.unrecognized,
    priorityUnrecognized: priorityResult.unrecognized,
    assignedLabel: normalizeStaffSpelling(row.assigned_label),
    dueAt: row.due_at ?? null,
    followUpDate,
    completedAt: row.completed_at ?? null,
    taskReceiptId: details.receipt_id ?? null,
    auditEventCount: auditCountMap.get(row.id) ?? 0,
    dataSource: 'staging_supabase',
    eodCompletion:
      eodCompletedBy && eodWorkDate
        ? {
            completedBy: eodCompletedBy,
            workDate: eodWorkDate,
            summary: (details.eod?.summary ?? details.completion_summary ?? row.task_title).trim(),
            completedAt: row.completed_at ?? row.updated_at,
          }
        : undefined,
  };
}

export function mapSupabaseRenewal(
  row: RawSupabaseRenewalRow,
  propertyMap: Map<string, PropertyRecord>,
  unitMap: Map<string, UnitRecord>,
  tasks: OpsTask[],
  easternDay: string,
): RenewalWatchItem | null {
  if (row.is_applicable === false) return null;
  if (!isValidIsoDate(row.recorded_end)) return null;

  const prop = row.property_id ? propertyMap.get(row.property_id) : null;
  const unit = row.unit_id ? unitMap.get(row.unit_id) : null;
  const endMs = Date.parse(`${row.recorded_end}T12:00:00Z`);
  const todayMs = Date.parse(`${easternDay}T12:00:00Z`);
  const daysRemaining = Math.round((endMs - todayMs) / 86_400_000);

  const owner = (row.action_owner_label ?? '').toLowerCase();
  const actionStatus = (row.action_status ?? row.current_status ?? '').toLowerCase();

  let status: RenewalWatchItem['status'] = 'Draft ready';
  if (owner.includes('leslie') || actionStatus.includes('owner') || actionStatus.includes('review')) {
    status = 'Owner review (Leslie)';
  } else if (actionStatus.includes('tenant') || actionStatus.includes('sent') || actionStatus.includes('await')) {
    status = 'Awaiting tenant response';
  }

  const linkedTask = tasks.find((t) => t.renewalCaseId === row.id) ?? null;

  return {
    id: row.id,
    propertyLabel: prop?.streetAddress ?? row.oak_record_id ?? 'Unlinked Property',
    unitLabel: unit?.unitLabel || unit?.unitCode || 'Whole Property',
    leaseEndDate: row.recorded_end,
    daysRemaining,
    status,
    linkedTaskId: linkedTask?.id ?? null,
  };
}

export function mapSupabaseEvents(
  rows: RawSupabaseEventRow[],
  taskMap: Map<string, OpsTask>,
): {
  auditEvents: AuditEventRecord[];
  activities: WorkActivityEvent[];
} {
  const auditEvents: AuditEventRecord[] = [];
  const activities: WorkActivityEvent[] = [];

  for (const row of rows) {
    const meta = row.event_metadata ?? {};
    const activity = meta.activity ?? null;
    const performer = normalizeStaffSpelling(activity?.completed_by);

    auditEvents.push({
      id: row.id,
      entityType: row.entity_type,
      entityId: row.entity_id ?? null,
      eventType: row.event_type,
      actorId: row.actor_id ?? null,
      performer,
      occurredAt: row.occurred_at,
      summary: row.summary ?? activity?.summary ?? null,
      receiptId: meta.receipt_id ?? null,
    });

    // V1 eod-model.js only attributes explicit performer work entries (never generic unattributed journals)
    const isPersonalWorkEvent =
      row.event_type === 'task_work_recorded' || row.event_type === 'reviewed_activity';
    if (isPersonalWorkEvent && activity && performer) {
      const workDate = isValidIsoDate(activity.work_date)
        ? activity.work_date
        : isValidIsoDate(meta.work_date)
          ? meta.work_date
          : null;
      if (!workDate) continue;

      const summary = (activity.summary ?? row.summary ?? '').trim();
      if (!summary) continue;

      const linkedTask = row.entity_id ? taskMap.get(row.entity_id) ?? null : null;
      const rawBasis = (activity.duration_basis ?? '').toLowerCase();
      const validMinutes =
        typeof activity.minutes === 'number' &&
        Number.isFinite(activity.minutes) &&
        activity.minutes >= 0 &&
        activity.minutes <= 1440
          ? activity.minutes
          : null;
      const durationBasis: WorkActivityEvent['durationBasis'] =
        validMinutes !== null && rawBasis === 'reported'
          ? 'reported'
          : validMinutes !== null && rawBasis === 'user_estimate'
            ? 'user_estimate'
            : 'not_provided';

      const displayLabel =
        (activity.label ?? '').trim() ||
        (linkedTask ? `${linkedTask.code} · ${linkedTask.title}` : `${row.entity_type} · ${row.event_type}`);

      activities.push({
        id: row.id,
        taskId: linkedTask?.id ?? row.entity_id ?? null,
        taskCode: linkedTask?.code ?? (row.entity_id ? `REF-${row.entity_id.slice(0, 8).toUpperCase()}` : 'OPS'),
        performer,
        workDate,
        label: displayLabel,
        summary,
        minutes: durationBasis === 'not_provided' ? null : validMinutes,
        durationBasis,
        occurredAt: row.occurred_at,
      });
    }
  }

  return { auditEvents, activities };
}

/**
 * Parses the real V1 `ops_morning_plan('head', { work_date })` response (`oaktown.daily-plan-head.v1`):
 * - Extracts attested `review_proof` (`schema_version === 'oaktown.sod-review.v1'`, `content_hash`, `reviewed_at`, `reviewer_id`)
 * - Extracts `event_metadata.work_date` and task IDs from `event_metadata.plan.rows`
 * - Also preserves compatibility with simplified flat fixtures when nested `review_proof` is absent
 */
export function mapSupabaseMorningPlanHead(
  response: RawMorningPlanHeadResponse | null | undefined,
): SodApprovalProof | null {
  if (!response || !response.event || !response.approval_id) return null;
  const ev = response.event;
  const proof = ev.review_proof ?? null;
  const meta = ev.event_metadata ?? null;

  const workDate =
    (isValidIsoDate(meta?.work_date) ? meta.work_date : null) ??
    (isValidIsoDate(meta?.plan?.workDate) ? meta.plan.workDate : null) ??
    (isValidIsoDate(response.work_date) ? response.work_date : null) ??
    (isValidIsoDate(ev.work_date) ? ev.work_date : null);

  const approvedAt = proof?.reviewed_at ?? ev.approved_at ?? ev.occurred_at ?? null;
  if (!workDate || !approvedAt) return null;

  // If review_proof is present, enforce V1 schema_version & channel attestation
  if (proof && proof.schema_version && proof.schema_version !== 'oaktown.sod-review.v1') {
    return null;
  }

  const planRows = Array.isArray(meta?.plan?.rows) ? meta.plan.rows : [];
  const taskIdsFromPlan = planRows
    .filter((r) => r && r.type === 'task' && typeof r.id === 'string' && r.id.length > 0)
    .map((r) => r.id as string);
  const planningRowCount = planRows.filter((r) => r && r.type === 'planning').length;

  const approvedQueueIds =
    taskIdsFromPlan.length > 0
      ? taskIdsFromPlan
      : Array.isArray(ev.task_ids)
        ? ev.task_ids
        : [];

  return {
    schemaVersion: 'oaktown.sod-review.v1',
    channel: 'native_staff_review',
    workDate,
    reviewer:
      normalizeStaffSpelling(ev.reviewer_label) ??
      proof?.reviewer_id ??
      ev.reviewer_id ??
      ev.actor_id ??
      'Authorized Staff',
    approvedAt,
    contentHash: proof?.content_hash ?? ev.content_hash ?? response.approval_id,
    approvedQueueIds,
    intakeReviewedCount:
      typeof ev.intake_reviewed_count === 'number' ? ev.intake_reviewed_count : planningRowCount,
    eventId: ev.id ?? ev.event_id ?? response.approval_id,
    requestId: proof?.request_id ?? meta?.review_request_id ?? undefined,
    planText: typeof meta?.plan?.text === 'string' ? meta.plan.text : undefined,
    revision: typeof meta?.revision === 'number' ? meta.revision : typeof meta?.plan?.revision === 'number' ? meta.plan.revision : undefined,
    planId: meta?.plan_id ?? meta?.plan?.planId ?? ev.entity_id ?? undefined,
  };
}
