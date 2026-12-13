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
  unifiedRepo: 'huzshk0707/Ops-2.0',
  unifiedSha: 'd38d2662ca610ce2b36615c6157247f1fbf5dbfc',
  v1Repo: 'huzshk0707/Oaktown-ops',
  v1Sha: 'd1c01a334e3c0a2b2c272cedc602569ef5002522',
  v1Tag: 'v0.5.6 (PR #98 merged)',
  v2Repo: 'huzshk0707/OAK-OPS-',
  v2Sha: '2adb686eda978e48fb5800ed626662a75cef4678',
  brainRepo: 'huzshk0707/Oaktownbrain',
  brainStatus: 'Private repo · ChatGPT GitHub read access (7bda9f9e); AI Studio builder HTTP 404 · Sync INACTIVE',
} as const;

export const V1_BACKEND_AUDIT_ITEMS: V1BackendAuditItem[] = [
  {
    surface: 'Staff Auth, Host Allowlist, Redirect Guard & Session Epoch',
    v1Source: 'cloud.js (POST /auth/v1/token, GET /auth/v1/user, GET /rest/v1/staff_memberships)',
    classification: 'Read-Only Wired',
    summary:
      'Ops-2.0 pins Staging exclusively to https://plfzlbuoqqxfckslfrev.supabase.co (hard-blocking production wjdzaexhhjsjtdgxivyw), passed Huzy’s Phase 1B Viewer verification (4 tasks, 2 properties, 2 units, 1 renewal, 4 events), and gates Staging Write-Test OFF by default.',
    safeguard:
      'Memory-only JWT storage, fail-closed HTTP redirect blocking, non-promoting mode sessions, monotonic sessionEpoch guard, and zero fictional demo fallback.',
  },
  {
    surface: 'Relational Core Tables & Bounded Keyset Reader',
    v1Source: 'migrations/20261026171822 + ops-task-reader.js',
    classification: 'Read-Only Wired',
    summary:
      'Bounded keyset pagination across ops_tasks (including task_code, parent_task_id, assigned_user_id + V1 400/404 legacy fallback), properties, units, renewal_cases, and ops_events.',
    safeguard:
      'Explicit complete/partial/empty/permission_denied/unavailable diagnostics per collection; partial snapshots fail-closed against writes.',
  },
  {
    surface: 'Reviewed-Write Transport, Concurrency, Intake & Status-Preserving Archive',
    v1Source: 'reviewed-write-model.js, focus-actions-model.js, task-intake-model.js, task-edit-model.js, today-history.js, task_cleanup_v1.sql',
    classification: 'Ported to V2',
    summary:
      'Phase 1C-A wired v1WriteTransport.ts + Capture/Edit/Work/Archive/Restore UI for ops_task_update_v1 (exact 12 keys), ops_task_set_archived (status-preserving), and ops_task_intake (oaktown.task-receipt.v1) with mandatory independent readback.',
    safeguard:
      'Gated behind default-off staging_write_test + active Editor/Admin role; live Staging SQL rollout & testing gated on Phase 1C-B.',
  },
  {
    surface: 'Morning Priority Snapshot & SOD Review Proof (PR #93, #96)',
    v1Source: 'migrations/20261116012926, 20261122064143, 20261122070313 + plan-review-api.js + morning-model.js',
    classification: 'Read-Only Wired',
    summary:
      'Phase 1B verified read-only ops_morning_plan(head) stub on Staging; Phase 1C-A wired SodReviewModal & native staff prepare -> review (APPROVE <proposal_id>) -> approve -> head readback while blocking OAuth/MCP agent actions.',
    safeguard:
      'Staging write RPCs are proposed conditionally in docs/STAGING-PHASE1C-MIGRATION-PROPOSAL.md and remain unexecuted until Phase 1C-B review.',
  },
  {
    surface: 'Performer Attribution & Personal EOD',
    v1Source: 'migrations/20261123030000_reviewed_activity_performer.sql + eod-model.js + today-model.js',
    classification: 'Ported to V2',
    summary:
      'Reads ops_events (task_work_recorded, activity.work_date / completed_by) and explicit intake_details.eod.work_date on America/New_York dates; strictly excludes Leslie and Garry entries from Huzy EOD.',
    safeguard:
      'Never fabricates EOD work_date from completed_at; manual copy-only draft; never auto-sends emails.',
  },
  {
    surface: 'ChatGPT Scoped MCP Task API (oaktown-task-api)',
    v1Source: 'supabase/functions/oaktown-task-api/ + plugins/oaktown-ops/ + docs/CHATGPT-TASK-CONNECTION.md',
    classification: 'Blocked / Deferred',
    summary:
      'Dated historical Nov 22 V1 audit recorded Edge Function v3 active on wjdzaexhhjsjtdgxivyw, clients allowlist = 0, oauth_consents = 0, token-hook unverified, and ChatGPT Go ineligible for write MCP (current live state unverified).',
    safeguard:
      'Keep 3-path separation (Admin Supabase connector vs Scoped MCP vs Staff browser session). Never rotate credentials or alter V1 OAuth Site URL without Phase 4 compatibility plan.',
  },
  {
    surface: 'Oaktown Brain Private Repository & Knowledge Cache',
    v1Source: 'huzshk0707/Oaktownbrain -> planned ops_knowledge_cache',
    classification: 'Blocked / Deferred',
    summary:
      'ChatGPT connected GitHub account has read access (observed main 7bda9f9e); AI Studio builder gets HTTP 404. Preview SOP mappings are explicitly labeled synthetic/unverified; production sync remains strictly INACTIVE.',
    safeguard:
      'Zero GitHub tokens in frontend bundle; activate only after authorized cross-repo review, security check, and explicit operator approval.',
  },
  {
    surface: 'Pending Page 8 Migration & Open Draft PR #97 (Secure Records)',
    v1Source: 'migrations/20261116060547 + V1 Draft PR #97 (6c1ea87)',
    classification: 'Blocked / Deferred',
    summary:
      'Dated historical Nov 22 V1 audit recorded Page 8 DB migration 20261116060547 as staged/not live (current live DB state unverified); Draft PR #97 (Secure Records) inspected read-only and left unmerged/inactive.',
    safeguard:
      'Zero unapproved migrations executed; zero Secure Records infrastructure activated in Phase 1B.',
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
      'Phase 1B pure TS adapters in v1Contracts.ts verify microsecond updated_at precision, 200-char title cap, client-side reviewed-write lifecycle (distinct from server RPC idempotency), intake duplicate detection, PR #92 restore-status preservation, and non-completing Focus-to-tool return.',
    integrationRequirement: 'Bind UI edit/archive/intake drawers to Staging RPCs in Phase 1C after read-only Staging sign-off.',
  },
  {
    module: 'SOD Composition, Morning Priority Snapshot & Personal EOD',
    v1Foundation: 'sod-model.js, morning-model.js (PR #96), eod-model.js, ops_morning_plan RPC (PR #93)',
    v2Status: 'Staging Read-Only Ready',
    details:
      'Reads ops_morning_plan(action:"head") & ops_events in Staging with explicit approved/empty/permission_denied/unavailable diagnostics; ports PR #96 dependency-first snapshot partition, earliest due/follow-up date, plan review/receipt validation, and Huzy-only Eastern-date EOD.',
    integrationRequirement: 'Bind native prepare/approve plan review UI to Staging RPC in Phase 1C.',
  },
  {
    module: 'Full List & Bulk Mode',
    v1Foundation: 'today.js + today-editor.js + today-workstation.js',
    v2Status: 'Working (Ported)',
    details:
      '1-click toggle from Command Deck with search, filters, multi-select checkboxes, and reviewed bulk actions (blocked safely in Staging Read-Only).',
    integrationRequirement: 'Wire bulk updates to ops_task_update_v1 with per-task microsecond expected_updated_at in Phase 1C.',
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
      'Staging properties & units load read-only with bounded keyset pagination; multi-unit editing & addressee management remain in V1.',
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
      'SOP Rail renders clearly labeled synthetic preview placeholders; ChatGPT has read access (7bda9f9e) while AI Studio builder receives HTTP 404; live synchronization strictly INACTIVE.',
    integrationRequirement: 'Phase 4: authorized source-backed workflow sync -> security review -> operator approval -> server-side read-only sync.',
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
