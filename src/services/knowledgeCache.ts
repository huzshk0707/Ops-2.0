import type { KnowledgeSopRecord, KnowledgeSyncMetadata } from '../types/ops';

/**
 * Approved target architecture for Oaktown Brain integration:
 * Private GitHub (`huzshk0707/Oaktownbrain`) -> read-only server-side sync ->
 * approved, versioned knowledge cache table (`ops_knowledge_cache`) in Supabase.
 *
 * Phase 1 Status: Interface designed and previewed with versioned schema metadata.
 * Production GitHub synchronization is explicitly INACTIVE until a direct
 * authorized audit of Oaktownbrain is completed prior to Phase 2.
 */
export const KNOWLEDGE_SYNC_STATUS: KnowledgeSyncMetadata = {
  architecture: 'private_github_server_sync_to_supabase_cache',
  cacheTable: 'ops_knowledge_cache',
  sourceRepo: 'huzshk0707/Oaktownbrain',
  productionSyncActive: false,
  auditStatus: 'inactive_pending_authorized_phase4_sync',
  lastSyncedLabel: 'Synthetic preview contracts only · Brain sync inactive (not authoritative Brain workflow IDs)',
};

export const PREVIEW_KNOWLEDGE_CACHE: KnowledgeSopRecord[] = [
  {
    sopId: 'sop-notices-delinquency',
    module: 'notices',
    title: 'Delinquency Notices & Firm Book Assembly',
    repoPath: 'preview-contract/notices/delinquency-and-firm-book (synthetic placeholder)',
    version: 'synthetic-preview-v1 (unverified)',
    approvedCommitSha: 'sync-inactive-unverified',
    approvedBy: 'Unverified Preview (Sync Inactive)',
    approvedAt: 'Inactive in Phase 1B',
    sourceStatus: 'synthetic_preview',
    summary:
      'Guided pre-download SOP contract for notice selection, local CSV ledger verification, and USPS PS Form 3877 assembly.',
    steps: [
      'Confirm unit UUID matches an unambiguous active tenancy before drafting.',
      'Import recorded rent statement CSV locally — verify rent and late-fee rows separately.',
      'Never calculate or estimate new late fees; use recorded ledger transactions only.',
      'Verify recipient name and read-only tenant email match the exact unit tenancy.',
      'Complete Verification Checkpoint before exporting untouched Notice PDF/ZIP or Firm Book PDF.',
    ],
    exceptions: [
      'If property/unit addressee is blank, stop and flag — never guess from street address alone.',
      'Never send notices, emails, or filings automatically; copy/download for manual review only.',
    ],
    unknowns: ['Exact state notice day-count edge cases will bind directly after authorized Oaktownbrain audit.'],
    checkpointItems: [
      'Unit UUID and recipient identity verified against tenancy record',
      'Recorded balance matches REI Hub statement (zero calculated late fees)',
      'Zero blank required fields remain unflagged',
      'Existing Notice PDF and USPS PS Form 3877 layout preserved unchanged',
    ],
  },
  {
    sopId: 'sop-leases-renewals',
    module: 'renewals',
    title: 'Lease Renewal Offer & Owner Sign-Off',
    repoPath: 'preview-contract/leases/renewal-preparation-and-tracking (synthetic placeholder)',
    version: 'synthetic-preview-v1 (unverified)',
    approvedCommitSha: 'sync-inactive-unverified',
    approvedBy: 'Unverified Preview (Sync Inactive)',
    approvedAt: 'Inactive in Phase 1B',
    sourceStatus: 'synthetic_preview',
    summary:
      'Step-by-step renewal cadence aligning 90/60/30-day review windows, Leslie owner approval, and untouched 5-page renewal PDF generation.',
    steps: [
      'Review lease end date, current rent schedule, and renewal case status.',
      'Confirm owner rent/term direction with Leslie (log explicit Waiting on Leslie if pending).',
      'Generate unsigned 5-page renewal PDF using existing verified template.',
      'Run Verification Checkpoint before downloading and updating existing renewal task in place.',
    ],
    exceptions: [
      'Treat Draft, Approved Preparation, Unsigned PDF, and Executed Lease as distinct states.',
      'Update the existing renewal task ID rather than creating duplicate follow-up tasks.',
    ],
    unknowns: ['Specific renewal notice lead-time exceptions will hydrate from Oaktownbrain in Phase 2.'],
    checkpointItems: [
      'Proposed rent and renewal term explicitly approved by Leslie',
      'Lease dates and tenant names match active tenancy record',
      'Existing 5-page unsigned renewal PDF template unchanged',
      'Linked renewal task updated in place (no duplicate created)',
    ],
  },
  {
    sopId: 'sop-new-lease-prep',
    module: 'new-lease',
    title: 'Prepare New Lease & Page 8 Condition Editor',
    repoPath: 'preview-contract/leases/new-lease-and-page8-prep (synthetic placeholder)',
    version: 'synthetic-preview-v1 (unverified)',
    approvedCommitSha: 'sync-inactive-unverified',
    approvedBy: 'Unverified Preview (Sync Inactive)',
    approvedAt: 'Inactive in Phase 1B',
    sourceStatus: 'synthetic_preview',
    summary:
      'Guided preparation for holding-deposit packet, Page 8 room-condition mapping, and move-in readiness checks.',
    steps: [
      'Confirm approved applicant, move-in date, base security deposit, and pet count (never infer proration).',
      'Review independent Page 8 room placements and mark confirmed unused areas N/A.',
      'Link to TurboTenant lease record rather than duplicating applicant screening records.',
      'Verify staged Page 8 migration status before treating native Draft/Ready approvals as live.',
    ],
    exceptions: [
      'Full ten-page clean unsigned master export stays gated until clean-master acceptance and migration approval.',
    ],
    unknowns: ['Final page-7 disclosure choices remain gated on operator review.'],
    checkpointItems: [
      'Zero blank required move-in fields (start date, rent, deposit, occupants)',
      'Confirmed unused rooms marked N/A with dependent fields blank',
      'TurboTenant reference linked without duplicating applicant records',
    ],
  },
  {
    sopId: 'sop-leasing-pipeline',
    module: 'leasing',
    title: 'Listings, Lead Handling & Application Intake',
    repoPath: 'preview-contract/leasing/leads-and-applications (synthetic placeholder)',
    version: 'synthetic-preview-v1 (unverified)',
    approvedCommitSha: 'sync-inactive-unverified',
    approvedBy: 'Unverified Preview (Sync Inactive)',
    approvedAt: 'Inactive in Phase 1B',
    sourceStatus: 'synthetic_preview',
    summary:
      'Guided communication prep and screening verification while keeping TurboTenant as the external applicant source of truth.',
    steps: [
      'Verify unit availability and current rent before preparing any reply draft.',
      'Use anonymous income worksheet helper without uploading restricted applicant PDFs to public code.',
      'Flag missing documents explicitly and copy vetted reply text for manual send only.',
    ],
    exceptions: [
      'Never auto-send replies or make automated housing eligibility determinations.',
    ],
    unknowns: ['Landlord-reference form templates will bind after authorized Oaktownbrain audit.'],
    checkpointItems: [
      'Unit availability confirmed in Portfolio',
      'Zero guessed lease terms or unverified screening conclusions',
      'External TurboTenant applicant link preserved',
    ],
  },
  {
    sopId: 'sop-portfolio-ops',
    module: 'portfolio',
    title: 'Portfolio Directory & Addressee Hygiene',
    repoPath: 'preview-contract/portfolio/unit-and-addressee-hygiene (synthetic placeholder)',
    version: 'synthetic-preview-v1 (unverified)',
    approvedCommitSha: 'sync-inactive-unverified',
    approvedBy: 'Unverified Preview (Sync Inactive)',
    approvedAt: 'Inactive in Phase 1B',
    sourceStatus: 'synthetic_preview',
    summary:
      'Unit-level relational verification across properties, tenancies, people, and external REI Hub / TurboTenant references.',
    steps: [
      'Verify changes at the unit UUID level so multi-unit addresses never cross-contaminate contacts.',
      'Keep confidential lockbox/gate codes and vendor last-4 verification strictly in Secure Vault.',
      'Record external REI Hub / TurboTenant links instead of copying ledgers.',
    ],
    exceptions: ['Never expose tenant names, emails, or addresses in URLs, console logs, or GitHub issues.'],
    unknowns: ['Portfolio reconciliation cadence to hydrate from Oaktownbrain in Phase 2.'],
    checkpointItems: [
      'Unit UUID verified before editing shared addressee record',
      'Confidential codes kept out of ordinary property notes',
    ],
  },
  {
    sopId: 'sop-secure-vault',
    module: 'secure-vault',
    title: 'Secure Records Vault Access & Masked Lookup',
    repoPath: 'preview-contract/security/secure-records-boundary (synthetic placeholder)',
    version: 'synthetic-preview-v1 (unverified)',
    approvedCommitSha: 'sync-inactive-unverified',
    approvedBy: 'Unverified Preview (Sync Inactive)',
    approvedAt: 'Inactive in Phase 1B',
    sourceStatus: 'synthetic_preview',
    summary:
      'Strict separation of confidential codes, utility verification digits, and restricted PDFs inside Ops-only private storage (Issue #95 / PR #97).',
    steps: [
      'Search sanitized metadata only — never place raw codes or SSN digits in URLs, logs, or ChatGPT.',
      'Reveal masked fields only after explicit staff lookup reason inside an authenticated session.',
      'Keep reusable SOPs in Oaktown Brain and active confidential facts strictly in Secure Vault.',
    ],
    exceptions: ['Google Drive is never a runtime dependency; confidential records stay inside Ops private storage.'],
    unknowns: ['Per-record ACL roles finalize alongside PR #97 review.'],
    checkpointItems: [
      'Lookup reason logged in authenticated session',
      'Raw secret never pasted into external chat or public issue',
    ],
  },
];

const unavailablePreview: KnowledgeSopRecord = {
  sopId: 'unavailable', module: 'portfolio', title: 'Workflow guidance unavailable',
  repoPath: 'No matching source', version: 'unverified', approvedCommitSha: '',
  approvedBy: '', approvedAt: '', sourceStatus: 'unverified_suggestion',
  summary: 'No matching preview checklist. Confirm the workflow independently.',
  steps: [], exceptions: [], unknowns: [], checkpointItems: [],
};

export function getSopById(sopId: string | null | undefined): KnowledgeSopRecord {
  return PREVIEW_KNOWLEDGE_CACHE.find((sop) => sop.sopId === sopId) ?? unavailablePreview;
}

export function getSopByModule(moduleId: string): KnowledgeSopRecord {
  return PREVIEW_KNOWLEDGE_CACHE.find((sop) => sop.module === moduleId) ?? unavailablePreview;
}
