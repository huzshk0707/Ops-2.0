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
  property_id?: string | null;
  unit_id?: string | null;
  lease_id?: string | null;
  renewal_case_id?: string | null;
  workflow_key?: string | null;
  task_title: string;
  status?: string | null;
  priority?: string | null;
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
    due?: { date?: string | null } | null;
    follow_up?: { date?: string | null } | null;
    receipt_id?: string | null;
    eod?: {
      completed_by?: string | null;
      work_date?: string | null;
      summary?: string | null;
    } | null;
  } | null;
}

export interface RawSupabaseRenewalRow {
  id: string;
  property_id?: string | null;
  unit_id?: string | null;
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
    work_date?: string | null;
    activity?: {
      summary?: string | null;
      minutes?: number | null;
      duration_basis?: string | null;
      completed_by?: string | null;
    } | null;
  } | null;
}

export interface RawMorningPlanHeadResponse {
  schema_version?: string;
  work_date?: string;
  approval_id?: string | null;
  event?: {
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

function mapTaskStatus(raw: string | null | undefined): TaskStatus {
  const key = (raw ?? '').trim().toLowerCase();
  if (key === 'completed' || key === 'done' || key === 'closed') return 'completed';
  if (key === 'in_progress' || key === 'active') return 'in_progress';
  if (key === 'waiting') return 'waiting';
  if (key === 'blocked') return 'blocked';
  if (key === 'deferred' || key === 'snoozed') return 'deferred';
  return 'pending';
}

function mapPriorityLevel(raw: string | null | undefined): PriorityLevel {
  const key = (raw ?? '').trim().toLowerCase();
  if (key === 'urgent' || key === 'critical' || key === 'p1' || key === '1') return 1;
  if (key === 'high' || key === 'p2' || key === '2') return 2;
  return 3;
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

function mapSopForModule(mod: LinkedToolModule): string {
  switch (mod) {
    case 'notices':
      return 'sop-notices-delinquency';
    case 'renewals':
      return 'sop-renewals-offer';
    case 'new-lease':
      return 'sop-new-lease-prep';
    case 'leasing':
      return 'sop-leasing-intake';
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
 * - Exact database UUID (`id`) and `task_code`
 * - Exact microsecond `updated_at` for `expected_updated_at` optimistic concurrency
 * - Explicit recorded-only dependency fields (never guessing waiting parties)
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

  let dueDate: string | null = null;
  if (row.due_at) {
    try {
      dueDate = toEasternLocalDate(row.due_at);
    } catch {
      dueDate = null;
    }
  } else if (isValidIsoDate(details.due?.date)) {
    dueDate = details.due.date;
  }

  const followUpDate = isValidIsoDate(details.follow_up?.date) ? details.follow_up.date : null;
  const workflowModule = mapWorkflowModule(row.workflow_key, row.renewal_case_id);
  const rawWaiting = normalizeStaffSpelling(details.waiting_on);
  const waitingOn = mapWaitingParty(rawWaiting);
  const blockedReason = normalizeStaffSpelling(details.blocked_reason) ?? (rawWaiting && !waitingOn ? `Waiting on ${rawWaiting}` : null);

  const eodCompletedBy = normalizeStaffSpelling(details.eod?.completed_by);
  const eodWorkDate = isValidIsoDate(details.eod?.work_date)
    ? details.eod.work_date
    : row.completed_at
      ? (() => {
          try {
            return toEasternLocalDate(row.completed_at);
          } catch {
            return null;
          }
        })()
      : null;

  const taskCode = (row.task_code && row.task_code.trim()) || `ID-${row.id.slice(0, 8).toUpperCase()}`;

  return {
    id: row.id,
    code: taskCode,
    title: row.task_title,
    nextAction: (details.next_action ?? '').trim() || (row.notes ?? '').trim() || 'Review saved task record before taking action.',
    priorityLevel: mapPriorityLevel(row.priority),
    status: mapTaskStatus(row.status),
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
    sourceNote: `Staging Supabase · public.ops_tasks (${taskCode})`,
    sopId: mapSopForModule(workflowModule),
    archived: Boolean(row.archived_at),
    propertyId: row.property_id ?? null,
    unitId: row.unit_id ?? null,
    leaseId: row.lease_id ?? null,
    renewalCaseId: row.renewal_case_id ?? null,
    rawStatus: row.status ?? null,
    rawPriority: row.priority ?? null,
    assignedLabel: normalizeStaffSpelling(row.assigned_label),
    dueAt: row.due_at ?? null,
    followUpDate,
    taskReceiptId: details.receipt_id ?? null,
    auditEventCount: auditCountMap.get(row.id) ?? 0,
    dataSource: 'staging_supabase',
    eodCompletion:
      eodCompletedBy && eodWorkDate
        ? {
            completedBy: eodCompletedBy,
            workDate: eodWorkDate,
            summary: (details.eod?.summary ?? row.task_title).trim(),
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

    if (activity && performer) {
      let workDate: string | null = isValidIsoDate(meta.work_date) ? meta.work_date : null;
      if (!workDate) {
        try {
          workDate = toEasternLocalDate(row.occurred_at);
        } catch {
          workDate = null;
        }
      }
      if (!workDate) continue;

      const linkedTask = row.entity_id ? taskMap.get(row.entity_id) ?? null : null;
      const rawBasis = (activity.duration_basis ?? '').toLowerCase();
      const durationBasis: WorkActivityEvent['durationBasis'] =
        rawBasis === 'reported'
          ? 'reported'
          : rawBasis === 'user_estimate'
            ? 'user_estimate'
            : 'not_provided';

      activities.push({
        id: row.id,
        taskId: linkedTask?.id ?? row.entity_id ?? null,
        taskCode: linkedTask?.code ?? (row.entity_id ? `ID-${row.entity_id.slice(0, 8).toUpperCase()}` : 'OPS'),
        performer,
        workDate,
        label: linkedTask ? `${linkedTask.code} · ${linkedTask.title}` : `${row.entity_type} · ${row.event_type}`,
        summary: (activity.summary ?? row.summary ?? 'Recorded activity').trim(),
        minutes: typeof activity.minutes === 'number' && Number.isFinite(activity.minutes) && activity.minutes >= 0 ? activity.minutes : null,
        durationBasis,
        occurredAt: row.occurred_at,
      });
    }
  }

  return { auditEvents, activities };
}

export function mapSupabaseMorningPlanHead(
  response: RawMorningPlanHeadResponse | null | undefined,
): SodApprovalProof | null {
  if (!response || !response.event || !response.approval_id) return null;
  const ev = response.event;
  if (!ev.work_date || !ev.approved_at) return null;

  return {
    schemaVersion: 'oaktown.sod-review.v1',
    channel: 'native_staff_review',
    workDate: ev.work_date,
    reviewer: normalizeStaffSpelling(ev.reviewer_label) ?? ev.reviewer_id ?? 'Authorized Staff',
    approvedAt: ev.approved_at,
    contentHash: ev.content_hash ?? response.approval_id,
    approvedQueueIds: Array.isArray(ev.task_ids) ? ev.task_ids : [],
    intakeReviewedCount: typeof ev.intake_reviewed_count === 'number' ? ev.intake_reviewed_count : 0,
  };
}
