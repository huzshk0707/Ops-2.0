export type ShiftStage = 'boot' | 'scan' | 'focus' | 'debrief';

export type WorkspaceMode = 'deck' | 'full-list';

export type OpsModuleId =
  | 'command-deck'
  | 'notices'
  | 'renewals'
  | 'new-lease'
  | 'leasing'
  | 'portfolio'
  | 'secure-vault'
  | 'roadmap';

export type PriorityLevel = 1 | 2 | 3;

export type TaskStatus = 'pending' | 'in_progress' | 'waiting' | 'blocked' | 'completed' | 'deferred';

export type WaitingParty = 'Leslie' | 'Garry' | 'Tenant' | 'Vendor';

export type LinkedToolModule = 'notices' | 'renewals' | 'new-lease' | 'leasing' | 'portfolio' | 'secure-vault';

export type OperatingMode = 'synthetic_demo' | 'staging_readonly' | 'live_operations';

export type StaffRole = 'admin' | 'editor' | 'viewer';

export interface BackendAuthSession {
  userId: string;
  email: string;
  staffRole: StaffRole;
  isActive: boolean;
  verifiedAt: string;
  mode: 'staging_readonly';
}

export type BackendConnectionStatus =
  | 'demo'
  | 'unconfigured'
  | 'unauthenticated'
  | 'connecting'
  | 'connected_readonly'
  | 'error';

export interface BackendRecordCounts {
  tasks: number;
  properties: number;
  units: number;
  renewals: number;
  events: number;
  sodApprovals: number;
}

export interface BackendConnectionState {
  mode: OperatingMode;
  status: BackendConnectionStatus;
  endpointHost: string | null;
  session: BackendAuthSession | null;
  errorCode:
    | null
    | 'unconfigured'
    | 'invalid_url'
    | 'invalid_credentials'
    | 'inactive_staff'
    | 'network_error'
    | 'rls_denied'
    | 'schema_error'
    | 'live_disabled'
    | 'write_blocked_readonly';
  errorMessage: string | null;
  lastSyncedAt: string | null;
  recordCounts: BackendRecordCounts;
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
  code: string;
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
  archived?: boolean;
  // Preserved V1 backend relational IDs & audit metadata
  propertyId?: string | null;
  unitId?: string | null;
  leaseId?: string | null;
  renewalCaseId?: string | null;
  rawStatus?: string | null;
  rawPriority?: string | null;
  assignedLabel?: string | null;
  dueAt?: string | null;
  followUpDate?: string | null;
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
  auditStatus: 'awaiting_direct_authorized_audit_before_phase_2';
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
