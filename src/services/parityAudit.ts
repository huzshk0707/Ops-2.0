export type ParityStatus =
  | 'Working (Ported)'
  | 'Staging Read-Only Ready'
  | 'Contract Ported (Phase 1)'
  | 'Simulated in Demo'
  | 'Placeholder Shell'
  | 'Missing in V2 (Phase 3)'
  | 'Future Roadmap';

export interface ParityMatrixRow {
  module: string;
  v1Foundation: string;
  v2Status: ParityStatus;
  details: string;
  integrationRequirement: string;
}

export interface V1BackendAuditItem {
  surface: string;
  v1Source: string;
  classification: 'Reused Contract' | 'Ported to V2' | 'Read-Only Wired' | 'Blocked / Deferred';
  summary: string;
  safeguard: string;
}

export interface TerminologyProposalRow {
  area: string;
  currentLabel: string;
  proposedReplacement: string;
  reason: string;
  status: 'Pending Huzy Review' | 'Keep Recommended';
}

export const AUDITED_SOURCE_COMMITS = {
  v1Repo: 'huzshk0707/Oaktown-ops',
  v1Sha: 'd1c01a334e3c0a2b2c272cedc602569ef5002522',
  v1Tag: 'v0.5.6 (PR #98 merged)',
  v2Repo: 'huzshk0707/OAK-OPS-',
  v2Sha: '2adb686eda978e48fb5800ed626662a75cef4678',
  brainRepo: 'huzshk0707/Oaktownbrain',
  brainStatus: 'BLOCKED (HTTP 404 — private repository; not fabricated)',
} as const;

export const V1_BACKEND_AUDIT_ITEMS: V1BackendAuditItem[] = [
  {
    surface: 'Staff Auth & Active Membership Check',
    v1Source: 'cloud.js (POST /auth/v1/token, GET /auth/v1/user, GET /rest/v1/staff_memberships)',
    classification: 'Read-Only Wired',
    summary:
      'V2 replicates V1 staff authentication and staff_memberships.is_active + role (admin/editor/viewer) verification against dedicated Staging Supabase (plfzlbuoqqxfckslfrev).',
    safeguard:
      'Upgraded to memory-only JWT storage (zero localStorage/sessionStorage token persistence) and fails closed with zero fictional demo fallback.',
  },
  {
    surface: 'Relational Core Tables & Keyset Reader',
    v1Source: 'migrations/20261026171822 + ops-task-reader.js',
    classification: 'Read-Only Wired',
    summary:
      'Keyset-paginated read of ops_tasks plus properties, units, renewal_cases, and ops_events under ops_staff_read_* RLS policies.',
    safeguard:
      'Preserves exact UUIDs, task_code, microsecond updated_at, intake_details, and relational IDs without altering production wjdzaexhhjsjtdgxivyw.',
  },
  {
    surface: 'Reviewed-Write, Concurrency, Intake & Archive Contracts',
    v1Source: 'reviewed-write-model.js, focus-actions-model.js, task-intake-model.js, task-edit-model.js, PR #92',
    classification: 'Ported to V2',
    summary:
      'Pure TypeScript adapters in v1Parity.ts & v1Contracts.ts enforce microsecond sameVersion checks, reviewed-write state transitions, immutable request_ref idempotency, deterministic intake validation, archive/restore to in_progress, and oaktown.task-receipt.v1 verification.',
    safeguard:
      'Remote write RPCs (ops_task_intake, ops_task_update_v1, ops_task_set_archived) remain gated until read-only Staging verification completes.',
  },
  {
    surface: 'Morning Priority Snapshot & SOD Review Proof (PR #93, #96)',
    v1Source: 'migrations/20261116012926, 20261122064143, 20261122070313 + plan-review-api.js + morning-model.js',
    classification: 'Read-Only Wired',
    summary:
      'Reads ops_morning_plan(head) in Staging; ports PR #96 dependency-first partition (attention vs high-actionable vs waiting, undated never late) and oaktown.plan-review.v1 / approval receipt verification.',
    safeguard:
      'Native prepare/approve RPC writes remain gated until Phase 1.6 isolated Staging write verification.',
  },
  {
    surface: 'Performer Attribution & Personal EOD',
    v1Source: 'migrations/20261123030000_reviewed_activity_performer.sql + eod-model.js',
    classification: 'Ported to V2',
    summary:
      'Reads ops_events.event_metadata.activity.completed_by and intake_details.eod.completed_by on America/New_York dates; strictly excludes Leslie and Garry entries from Huzy EOD.',
    safeguard:
      'Manual copy-only draft; never auto-sends emails and never fabricates completion or time.',
  },
  {
    surface: 'ChatGPT Scoped MCP Task API (oaktown-task-api)',
    v1Source: 'supabase/functions/oaktown-task-api/ (ACTIVE v3) + plugins/oaktown-ops/ + docs/CHATGPT-TASK-CONNECTION.md',
    classification: 'Blocked / Deferred',
    summary:
      'Edge Function v3 is ACTIVE on wjdzaexhhjsjtdgxivyw, but ops_agent_private.clients allowlist = 0, auth.oauth_consents = 0, token-hook dashboard setting is unverified, and Huzy ChatGPT Go plan is not eligible for write-capable custom MCP.',
    safeguard:
      'Distinguish Admin Supabase connector vs Scoped MCP vs Staff session. Never rotate credentials or change V1 OAuth Site URL without Phase 4 compatibility plan.',
  },
  {
    surface: 'Oaktown Brain Private Repository & Knowledge Cache',
    v1Source: 'huzshk0707/Oaktownbrain -> planned ops_knowledge_cache',
    classification: 'Blocked / Deferred',
    summary:
      'Direct repository inspection returned HTTP 404 (private repo). No Brain SOPs or workflow IDs were fabricated; production sync remains strictly INACTIVE.',
    safeguard:
      'Zero GitHub tokens in frontend bundle; activate only after authorized read-only audit, security review, and explicit operator approval.',
  },
  {
    surface: 'Pending Page 8 Migration & Open Draft PR #97 (Secure Records)',
    v1Source: 'migrations/20261116060547 + V1 Draft PR #97 (6c1ea87)',
    classification: 'Blocked / Deferred',
    summary:
      'Page 8 DB migration 20261116060547 is staged/not live; Draft PR #97 (Secure Records vault design outside migrations) was inspected read-only and left unmerged/inactive.',
    safeguard:
      'Zero unapproved migrations executed; zero Secure Records infrastructure activated in Phase 0/1.',
  },
];

export const FEATURE_PARITY_MATRIX: ParityMatrixRow[] = [
  {
    module: 'Command Deck (Boot, Scan, Focus, Debrief)',
    v1Foundation: 'Morning Center + Focus Board (PR #89, #90, #96)',
    v2Status: 'Working (Ported)',
    details:
      'Preserved 4-stage ADHD-friendly HUD, 3-item Scan window, Focus timer, Interruption Pause/Switch/Resume stack, reload recovery, Park It, Low-Stim mode, and Ctrl+K palette.',
    integrationRequirement: 'Staging read-only wired; reviewed Staging write RPCs next after read-only Staging sign-off.',
  },
  {
    module: 'Operating Modes & Zero-Fallback Staging Gate',
    v1Foundation: 'cloud.js single-project auth',
    v2Status: 'Staging Read-Only Ready',
    details:
      'Synthetic Demo, Staging / Test Backend (Read-Only on plfzlbuoqqxfckslfrev), and hard-locked Live Operations. Failed Staging auth/network never falls back to demo data.',
    integrationRequirement: 'Run authorized staff read-only verification against plfzlbuoqqxfckslfrev.supabase.co.',
  },
  {
    module: 'Dual Eastern (Louisville) & IST Clocks',
    v1Foundation: 'workspace-clocks.js',
    v2Status: 'Working (Ported)',
    details:
      '1-second DST-aware America/New_York and Asia/Kolkata clocks verified against V1 spring-forward & fall-back tests.',
    integrationRequirement: 'Complete — pure client logic with unit test parity.',
  },
  {
    module: 'Reviewed Task Intake, Edit, Archive/Restore & Concurrency Contracts',
    v1Foundation: 'task-intake-model.js, task-edit-model.js, reviewed-write-model.js, today-history.js (PR #92)',
    v2Status: 'Contract Ported (Phase 1)',
    details:
      'Phase 1 pure TS adapters in v1Contracts.ts verify microsecond updated_at precision, immutable request_ref idempotency, intake duplicate detection, PR #92 restore-to-in_progress, and non-completing Focus-to-tool return.',
    integrationRequirement: 'Bind UI edit/archive/intake drawers to Staging RPCs in Phase 1.6 after read-only Staging sign-off.',
  },
  {
    module: 'SOD Composition, Morning Priority Snapshot & Personal EOD',
    v1Foundation: 'sod-model.js, morning-model.js (PR #96), eod-model.js, ops_morning_plan RPC (PR #93)',
    v2Status: 'Staging Read-Only Ready',
    details:
      'Reads ops_morning_plan(head) & ops_events in Staging; ports PR #96 dependency-first snapshot partition, plan review/receipt validation, and Huzy-only Eastern-date EOD excluding Leslie/Garry.',
    integrationRequirement: 'Bind native prepare/approve plan review UI to Staging RPC in Phase 1.6.',
  },
  {
    module: 'Full List & Bulk Mode',
    v1Foundation: 'today.js + today-editor.js + today-workstation.js',
    v2Status: 'Working (Ported)',
    details:
      '1-click toggle from Command Deck with search, filters, multi-select checkboxes, and reviewed bulk actions (blocked safely in Staging Read-Only).',
    integrationRequirement: 'Wire bulk updates to ops_task_update_v1 with per-task microsecond expected_updated_at in Phase 1.6.',
  },
  {
    module: '7-Day Notices, CSV Statement Import, PDF/ZIP & PR #98 Firm Book',
    v1Foundation: 'generator.html (PR #98), notice-picker.js, notice-bulk-model.js, notice-statement.js',
    v2Status: 'Placeholder Shell',
    details:
      'Linked Focus shell active; real Notice PDF, batch ZIP, and PR #98 USPS PS Form 3877 Firm Book (inline sender/recipient correction, verbatim recipient lines) remain live in V1.',
    integrationRequirement: 'Phase 2: wrap validated V1 PDF/ZIP/Firm Book generators and verify fictional fixture output parity.',
  },
  {
    module: 'Portfolio Directory & Protected Property Editing',
    v1Foundation: 'portfolio.js + save_property RPC + operations.js',
    v2Status: 'Placeholder Shell',
    details:
      'Staging properties & units load read-only into Command Deck; multi-unit editing & addressee management remain in V1.',
    integrationRequirement: 'Phase 3: build V2 Portfolio workspace backed by save_property RPC and staff role guards.',
  },
  {
    module: 'Renewals, 5-Page Renewal PDF, Page 8 Editor & Holding-Deposit Packet',
    v1Foundation: 'renewal-pdf.js, renewal-tracking.js, lease-template-editor.js (PR #85/#94), deposit-export.js',
    v2Status: 'Placeholder Shell',
    details:
      'Staging renewal_cases load read-only into Scan Renewal Watch; 5-page renewal PDF, Page 8 editor (migration 20261116060547 unapplied), and Holding-Deposit DOCX/PDF stay in V1.',
    integrationRequirement: 'Phase 3: migrate generators while keeping full 10-page export & Page 8 DB migration strictly gated.',
  },
  {
    module: 'Guided Leasing Workflows (Listings, Leads, Applications)',
    v1Foundation: 'listing-guide.js, lead-guide.js, application-guide.js, guided-workflows.js',
    v2Status: 'Placeholder Shell',
    details:
      'V1 modules are guided checklists and prompt builders (not live external integrations). Preserved accurately in Phase 0 audit.',
    integrationRequirement: 'Phase 3: migrate into V2 Leasing module with explicit guided-only capability labels.',
  },
  {
    module: 'Monthly Bill Reminders, Master Backlog Import & Lease Reference Library',
    v1Foundation: 'bill-reminders.js (20261109221343), backlog-import.js (20261108050604), lease_reference_documents',
    v2Status: 'Missing in V2 (Phase 3)',
    details:
      'Verified working V1 modules identified during comprehensive Phase 0 audit (absent from earlier V2 parity table).',
    integrationRequirement: 'Phase 3: migrate into V2 operational tools without duplicating DB tables or turning Ops into an accounting ledger.',
  },
  {
    module: 'Oaktown Brain Knowledge Sync (ops_knowledge_cache)',
    v1Foundation: 'Private repo huzshk0707/Oaktownbrain',
    v2Status: 'Placeholder Shell',
    details:
      'SOP Rail contract modeled; direct repo audit blocked (HTTP 404 private repo); live synchronization strictly INACTIVE.',
    integrationRequirement: 'Phase 4: authorized Oaktownbrain audit -> security review -> operator approval -> server-side read-only sync.',
  },
  {
    module: 'Phase 6 Future Expansions (Maintenance, Inspections, Accounting #83, Secure Records PR #97)',
    v1Foundation: 'V1 Roadmap, Issue #83, Issue #95 / Open Draft PR #97',
    v2Status: 'Future Roadmap',
    details:
      'Preserved on roadmap without premature implementation. Draft PR #97 (Secure Records) inspected read-only and NOT merged or activated.',
    integrationRequirement: 'Phase 6: separate design, authorization, and security gates after V1->V2 cutover.',
  },
];

export const PROPOSED_TERMINOLOGY_REVIEW: TerminologyProposalRow[] = [
  {
    area: 'Stage 01',
    currentLabel: 'Boot',
    proposedReplacement: 'Start My Day',
    reason: 'Plain property-management language; removes sci-fi startup jargon while keeping the readiness check.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Stage 02',
    currentLabel: 'Scan',
    proposedReplacement: "Today's Priorities",
    reason: 'Clearly explains reviewing intake, urgent items, waiting items, and choosing today’s focus set.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Stage 03',
    currentLabel: 'Focus',
    proposedReplacement: 'Focus (Keep)',
    reason: 'Already simple, natural, and immediately clear for single-task work.',
    status: 'Keep Recommended',
  },
  {
    area: 'Stage 04',
    currentLabel: 'Debrief',
    proposedReplacement: 'End of Day',
    reason: 'Matches Oaktown’s actual daily routine (EOD handoff & tomorrow prep) instead of flight/military jargon.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Quick Capture',
    currentLabel: 'Park It',
    proposedReplacement: 'Save for Later',
    reason: 'Self-explanatory for any operator while keeping the instant P shortcut and zero-friction capture.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Queue View',
    currentLabel: 'Full List',
    proposedReplacement: 'All Tasks',
    reason: 'Natural contrast with Today’s Priorities without sounding like an engineering view mode.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Side Guidance',
    currentLabel: 'SOP Rail',
    proposedReplacement: 'Workflow Guide',
    reason: 'Avoids acronym + layout jargon while preserving versioned Oaktown Brain source citations.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Sensory Mode',
    currentLabel: 'Low-Stim',
    proposedReplacement: 'Calm Mode',
    reason: 'Warmer, plain-English description of reduced motion and quieter visual contrast.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Focus Timer',
    currentLabel: 'Reactor Timer / Arc-Reactor',
    proposedReplacement: 'Focus Timer',
    reason: 'Keeps the calm circular timer visual without sci-fi terminology.',
    status: 'Pending Huzy Review',
  },
  {
    area: 'Action Menu',
    currentLabel: 'Command Palette (Ctrl+K)',
    proposedReplacement: 'Quick Jump (Ctrl+K)',
    reason: 'Everyday language while keeping the exact Ctrl/Cmd+K instant search and navigation shortcut.',
    status: 'Pending Huzy Review',
  },
];
