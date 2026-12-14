export type ShiftStage = 'boot' | 'scan' | 'focus' | 'debrief';

export type WorkspaceMode = 'deck' | 'full-list';

export type OpsModuleId =
  | 'command-deck'
  | 'notices'
  | 'renewals'
  | 'new-lease'
  | 'leasing'
  | 'finance'
  | 'portfolio'
  | 'secure-vault'
  | 'roadmap';

export type PriorityLevel = 1 | 2 | 3;

export type TaskStatus = 'pending' | 'in_progress' | 'waiting' | 'blocked' | 'completed' | 'deferred';

export type WaitingParty = 'Leslie' | 'Garry' | 'Tenant' | 'Vendor';

export type LinkedToolModule = 'notices' | 'renewals' | 'new-lease' | 'leasing' | 'portfolio' | 'finance' | 'secure-vault';

export type OperatingMode =
  | 'synthetic_demo'
  | 'staging_readonly'
  | 'staging_write_test'
  | 'live_operations';

export type StaffRole = 'admin' | 'editor' | 'viewer';

export type SopSourceStatus = 'synthetic_preview' | 'unverified_suggestion' | 'approved_brain';

export type CollectionDiagnosticStatus =
  | 'complete'
  | 'partial'
  | 'empty'
  | 'permission_denied'
  | 'unavailable';

export interface CollectionDiagnostic {
  collection: 'ops_tasks' | 'properties' | 'units' | 'renewal_cases' | 'ops_events';
  status: CollectionDiagnosticStatus;
  totalReturned: number;
  pagesFetched: number;
  truncated: boolean;
  legacyFallbackUsed?: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
}

export type SodHeadStatus =
  | 'approved'
  | 'empty'
  | 'permission_denied'
  | 'unavailable'
  | 'unverified';

export interface StagingCollectionDiagnostics {
  ops_tasks: CollectionDiagnostic;
  properties: CollectionDiagnostic;
  units: CollectionDiagnostic;
  renewal_cases: CollectionDiagnostic;
  ops_events: CollectionDiagnostic;
}

export interface BackendAuthSession {
  userId: string;
  email: string;
  staffRole: StaffRole;
  isActive: boolean;
  verifiedAt: string;
  mode: 'staging_readonly' | 'staging_write_test';
}

export type BackendConnectionStatus =
  | 'demo'
  | 'unconfigured'
  | 'unauthenticated'
  | 'connecting'
  | 'connected_readonly'
  | 'connected_write_test'
  | 'error';

export interface BackendRecordCounts {
  tasks: number;
  properties: number;
  units: number;
  renewals: number;
  events: number;
  sodApprovals: number;
}

export type StagingErrorCode =
  | 'unconfigured'
  | 'invalid_url'
  | 'production_blocked'
  | 'invalid_key'
  | 'invalid_credentials'
  | 'inactive_staff'
  | 'network_error'
  | 'rls_denied'
  | 'schema_error'
  | 'live_disabled'
  | 'write_blocked_readonly'
  | 'write_test_disabled'
  | 'editor_role_required'
  | 'redirect_blocked'
  | 'conflict_stale_version'
  | 'validation_failed'
  | 'readback_mismatch'
  | 'unknown_write_outcome'
  | 'partial_snapshot_blocked'
  | 'session_superseded';

export interface BackendConnectionState {
  mode: OperatingMode;
  status: BackendConnectionStatus;
  endpointHost: string | null;
  hostVerified: boolean;
  writeTestEnabled?: boolean;
  session: BackendAuthSession | null;
  errorCode: null | StagingErrorCode;
  errorMessage: string | null;
  lastSyncedAt: string | null;
  recordCounts: BackendRecordCounts;
  collections: StagingCollectionDiagnostics | null;
  sodHeadStatus: SodHeadStatus;
  sodReadNote: string | null;
}

export interface PropertyRecord {
  id: string;
  portfolioId: string | null;
  streetAddress: string;
  unit: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  landlordEntity: string | null;
  portfolioState: string | null;
  updatedAt: string | null;
}

export interface UnitRecord {
  id: string;
  propertyId: string;
  unitCode: string | null;
  unitLabel: string | null;
  unitClass: string | null;
  occupancyStatus: string | null;
  managedBy: string | null;
  verificationStatus: string | null;
}

export interface AuditEventRecord {
  id: string;
  entityType: string;
  entityId: string | null;
  eventType: string;
  actorId: string | null;
  performer: string | null;
  occurredAt: string;
  summary: string | null;
  receiptId: string | null;
}

export interface ExternalLinkRef {
  label: string;
  system: 'REI Hub' | 'TurboTenant' | 'Secure Vault';
  url: string;
  note?: string;
}

export interface OpsTask {
  id: string;
  /** UI display code (persisted task_code when present, otherwise a non-authoritative short display fallback) */
  code: string;
  /** Actual persisted DB task_code (e.g. M01/W02/A03), or null when the DB row has no task_code */
  taskCode?: string | null;
  /** True only when `code` came from an actual persisted DB task_code (never an invented fallback) */
  hasPersistedTaskCode?: boolean;
  title: string;
  nextAction: string;
  priorityLevel: PriorityLevel;
  status: TaskStatus;
  workflowModule: LinkedToolModule;
  propertyLabel: string | null;
  unitLabel: string | null;
  recipientLabel: string | null;
  recordedAmountCents: number | null;
  dueDate: string | null; // YYYY-MM-DD (Eastern)
  waitingOn: WaitingParty | null;
  waitingSinceHours: number | null;
  blockedReason: string | null;
  updatedAt: string; // ISO timestamp (microsecond precision preserved for expected_updated_at)
  elapsedSeconds: number;
  externalLinks: ExternalLinkRef[];
  sourceNote: string;
  sopId: string;
  /** Explicitly distinguishes synthetic/unverified preview SOP suggestions from authoritative Brain records */
  sopSourceStatus?: SopSourceStatus;
  archived?: boolean;
  archivedAt?: string | null;
  notes?: string | null;
  completionSummary?: string | null;
  // Preserved V1 backend relational IDs & audit metadata
  parentTaskId?: string | null;
  assignedUserId?: string | null;
  propertyId?: string | null;
  unitId?: string | null;
  tenancyId?: string | null;
  leaseId?: string | null;
  renewalCaseId?: string | null;
  rawStatus?: string | null;
  rawPriority?: string | null;
  rawWaitingOn?: string | null;
  rawWorkflowKey?: string | null;
  statusUnrecognized?: boolean;
  priorityUnrecognized?: boolean;
  assignedLabel?: string | null;
  dueAt?: string | null;
  followUpDate?: string | null;
  completedAt?: string | null;
  taskReceiptId?: string | null;
  auditEventCount?: number;
  dataSource?: 'synthetic_demo' | 'staging_supabase';
  eodCompletion?: {
    completedBy: string;
    workDate: string; // YYYY-MM-DD Eastern
    summary: string;
    completedAt: string;
  };
}

export interface IntakeProposal {
  id: string;
  code: string;
  source: 'Gmail' | 'SMS' | 'Call Transcript';
  receivedAtLabel: string;
  title: string;
  proposedAction: string;
  priorityLevel: PriorityLevel;
  matchedTaskId: string | null;
  propertyLabel: string | null;
  unitLabel: string | null;
  recipientLabel: string | null;
  reportedAmountCents: number | null;
  requestedDueDate: string | null;
  category: 'Notice' | 'Renewal' | 'Deposit Report' | 'Maintenance' | 'General' | null;
  depositUnverified?: boolean;
  status: 'pending_review' | 'approved' | 'merged' | 'parked' | 'dismissed';
}

export interface RenewalWatchItem {
  id: string;
  propertyLabel: string;
  unitLabel: string;
  leaseEndDate: string;
  daysRemaining: number;
  status: 'Owner review (Leslie)' | 'Draft ready' | 'Awaiting tenant response';
  linkedTaskId: string | null;
}

export interface WorkActivityEvent {
  id: string;
  taskId: string | null;
  taskCode: string;
  performer: string; // Explicit attribution: 'Huzy', 'Leslie', 'Garry'
  workDate: string; // YYYY-MM-DD Eastern
  label: string;
  summary: string;
  minutes: number | null;
  durationBasis: 'reported' | 'user_estimate' | 'not_provided';
  occurredAt: string;
}

export interface ParkedItem {
  id: string;
  text: string;
  sourceStage: ShiftStage | OpsModuleId;
  linkedTaskCode: string | null;
  capturedAt: string;
  persistenceStatus: 'saved_local_preview';
  resolved: boolean;
}

export interface PausedTaskEntry {
  taskId: string;
  elapsedSeconds: number;
  pausedAt: string;
  reason: string;
}

export interface PendingInterruption {
  id: string;
  sender: 'Leslie' | 'Garry' | 'Tenant' | 'Vendor';
  headline: string;
  detail: string;
  taskTitle: string;
  nextAction: string;
  propertyLabel: string | null;
  unitLabel: string | null;
  workflowModule: LinkedToolModule;
  sopId: string;
  receivedAt: string;
}

export interface SodApprovalProof {
  schemaVersion: 'oaktown.sod-review.v1';
  channel: 'native_staff_review';
  workDate: string;
  reviewer: string;
  approvedAt: string;
  contentHash: string;
  approvedQueueIds: string[];
  intakeReviewedCount: number;
  eventId?: string;
  requestId?: string;
  planText?: string;
  revision?: number;
  planId?: string;
}

export interface UndoSnapshot {
  id: string;
  taskId: string;
  taskCode: string;
  taskTitle: string;
  actionKind: 'complete' | 'defer' | 'waiting';
  expectedUpdatedAt: string;
  previousTask: OpsTask;
  addedActivityId: string | null;
  expiresAtMs: number;
}

export interface KnowledgeSopRecord {
  sopId: string;
  module: LinkedToolModule | 'maintenance' | 'inspections' | 'accounting';
  title: string;
  repoPath: string;
  version: string;
  approvedCommitSha: string;
  approvedBy: string;
  approvedAt: string;
  sourceStatus: SopSourceStatus;
  summary: string;
  steps: string[];
  exceptions: string[];
  unknowns: string[];
  checkpointItems: string[];
}

export interface KnowledgeSyncMetadata {
  architecture: 'private_github_server_sync_to_supabase_cache';
  cacheTable: 'ops_knowledge_cache';
  sourceRepo: 'huzshk0707/Oaktownbrain';
  productionSyncActive: false;
  auditStatus: 'inactive_pending_authorized_phase4_sync';
  lastSyncedLabel: string;
}

export interface CommandDeckState {
  schemaVersion: 1;
  dataMode: 'explicit_synthetic_demo';
  stage: ShiftStage;
  workspaceMode: WorkspaceMode;
  activeModule: OpsModuleId;
  lowStim: boolean;
  shiftStreak: number;
  tasks: OpsTask[];
  approvedQueueIds: string[];
  activeTaskId: string | null;
  timerRunning: boolean;
  timerStartedAtMs: number | null;
  focusBlockMinutes: number;
  pausedStack: PausedTaskEntry[];
  pendingInterruption: PendingInterruption | null;
  interruptionDemoIndex: number;
  intakeProposals: IntakeProposal[];
  renewals: RenewalWatchItem[];
  activities: WorkActivityEvent[];
  parkedItems: ParkedItem[];
  sodApproval: SodApprovalProof | null;
  undoSnapshot: UndoSnapshot | null;
  tomorrowPriorities: string[];
  lastSavedAt: string;
}

/**
 * Exact V1 `public.ops_task_update_v1` `p_changes` 12-field contract
 * (`supabase/schema/today_task_editor_v1.sql`).
 */
export interface V1TaskUpdateChanges {
  property_id: string | null;
  unit_id: string | null;
  lease_id: string | null;
  renewal_case_id: string | null;
  task_title: string;
  status: 'pending' | 'in_progress' | 'waiting' | 'blocked' | 'completed' | 'cancelled';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  assigned_label: string | null;
  due_date: string | null;
  follow_up_date: string | null;
  next_action: string | null;
  notes: string | null;
}

export interface V1TaskUpdateReceipt {
  task_id: string;
  updated_at: string;
  status: string;
  property_id: string | null;
  unit_id: string | null;
  lease_id: string | null;
  renewal_case_id: string | null;
}

export interface V1TaskArchiveReceipt {
  task_id: string;
  archived_at: string | null;
  updated_at: string;
}

export type ReviewedWriteOutcomeStatus =
  | 'verified'
  | 'failed'
  | 'unknown_reconcile_required'
  | 'readback_mismatch'
  | 'superseded';

export interface ReviewedExecutionResult<TReceipt = unknown> {
  status: ReviewedWriteOutcomeStatus;
  readbackVerified: boolean;
  serverIdempotent: boolean;
  requestRef: string;
  receipt: TReceipt | null;
  verifiedTask?: OpsTask | null;
  verifiedSod?: SodApprovalProof | null;
  auditEventId?: string | null;
  replayed?: boolean;
  errorCode: StagingErrorCode | null;
  message: string;
}

