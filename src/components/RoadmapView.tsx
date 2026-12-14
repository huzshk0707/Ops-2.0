import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Database,
  GitBranch,
  KeyRound,
  Layers,
  MessageSquareText,
  Receipt,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { KNOWLEDGE_SYNC_STATUS, PREVIEW_KNOWLEDGE_CACHE } from '../services/knowledgeCache';
import {
  AUDITED_SOURCE_COMMITS,
  FEATURE_PARITY_MATRIX,
  PROPOSED_TERMINOLOGY_REVIEW,
  V1_BACKEND_AUDIT_ITEMS,
  type ParityStatus,
} from '../services/parityAudit';
import type { BackendConnectionState, OperatingMode } from '../types/ops';

interface RoadmapViewProps {
  operatingMode: OperatingMode;
  backendState: BackendConnectionState;
  onOpenBackendModal: () => void;
}

type AuditTab = 'parity' | 'audit' | 'terminology' | 'roadmap';

const ROADMAP_PHASES = [
  {
    phase: 'Phase 0 (Complete · Brain Audit Gated)',
    title: 'Comprehensive Consolidation Audit & Permanent Governance',
    detail:
      'Audited V1 (d1c01a3, v0.5.6, PR #98 merged, Draft PR #97 open/inactive) and V2 (2adb686); established AGENTS.md, HANDOFF.md, TASKS.md, MASTER-ROADMAP.md, FEATURE-PARITY-MATRIX.md, ARCHITECTURE.md, INTEGRATION-STATUS.md, DECISION-LOG.md, TERMINOLOGY.md, and RELEASE-AND-ROLLBACK.md.',
    gate: 'Oaktownbrain returned HTTP 404 (private repo) — honestly flagged as blocker; zero Brain content fabricated.',
  },
  {
    phase: 'Phase 1C-B (Staging installed · testing deferred)',
    title: 'Unified Command Deck, Phase 1B Acceptance & Reviewed Task Execution Foundation',
    detail:
      'Preserved 100% of V2 Command Deck UX; passed hosted CI (run 49059072308) and Huzy’s Phase 1B Staging Viewer sign-in on plfzlbuoqqxfckslfrev (4 tasks, 2 properties, 2 units, 1 renewal, 4 events); built default-off Staging Write-Test mode, exact V1 RPC transport + independent readback verification, reviewed Capture/Edit/Work/Archive/Restore/Defer/SOD UI, and conditional Staging SQL & Editor plans.',
    gate: 'Migration 20261213055130 installed. Backup waived. Editor and Viewer acceptance deferred to consolidated testing. Live Operations locked.',
  },
  {
    phase: 'Phase 2',
    title: 'Notices & Working Document Generators (incl. PR #98 Firm Book)',
    detail:
      'Local individual & bulk 7-day notices, CSV statement import (zero calculated late fees), draft persistence, JSON backup/restore, copy-message, PDF/ZIP download, and USPS PS Form 3877 Firm Book with PR #98 inline sender/recipient correction and verbatim recipient lines.',
    gate: 'Side-by-side fictional fixture output comparison (V1 vs V2 text, dimensions, pagination, downloads). Zero automated sends.',
  },
  {
    phase: 'Phase 3',
    title: 'Portfolio, Leases, Renewals & Additional Operational Tools',
    detail:
      'Migrate Portfolio directory & save_property editing, Renewal Watch & 5-page unsigned Renewal PDF, New Lease & Page 8 editor, Holding-Deposit packet, Listings/Leads/Applications guided workflows, Monthly Bill Reminders, Master Backlog Import, and Lease Reference Library.',
    gate: 'Preserve all V1 safety gates (full 10-page export disabled; Page 8 DB migration 20261116060547 unexecuted without separate approval).',
  },
  {
    phase: 'Phase 4',
    title: 'Supabase Parity, ChatGPT MCP Compatibility & Oaktown Brain Sync',
    detail:
      'Reconcile Staging vs Production Supabase contracts, design OAuth consent & Site URL transition for oaktown-task-api MCP without rotating credentials (accounting for ChatGPT plan eligibility), and complete authorized Oaktownbrain audit before activating server-side ops_knowledge_cache sync.',
    gate: 'Separate security review & operator sign-off for ChatGPT OAuth/MCP and Oaktown Brain activation.',
  },
  {
    phase: 'Phase 5',
    title: 'Final Parity, Fictional Workday Rehearsals & Controlled Cutover',
    detail:
      'Run full fictional workday rehearsals (morning intake -> SOD approval -> notices -> renewal prep -> interruption -> waiting on Leslie -> maintenance follow-up -> completion -> return to interrupted work -> EOD -> next-shift resume) plus responsive, keyboard, and rollback checks.',
    gate: 'Explicit Huzy approval required before enabling Live Operations or retiring V1 as primary UI.',
  },
  {
    phase: 'Phase 6 (Future — Not Prematurely Built)',
    title: 'Maintenance, Inspections, Accounting (#83) & Secure Records Vault (PR #97)',
    detail:
      'Preserved roadmap expansions: maintenance work orders & Garry coordination, move-in/out/renewal inspections, damage documentation, REI Hub accounting/payment tracking (Issue #83), and separately authorized Secure Records encrypted vault (Issue #95 / Draft PR #97).',
    gate: 'Strictly deferred until V1->V2 consolidation completes; REI Hub stays financial posting source of truth.',
  },
];

function parityBadgeTone(status: ParityStatus): string {
  switch (status) {
    case 'Working (Ported)':
      return 'text-emerald-300';
    case 'Staging Read-Only Ready':
      return 'text-[#38BDF8]';
    case 'Contract Ported (Phase 1)':
      return 'text-teal-300';
    case 'Simulated in Demo':
      return 'text-amber-300';
    case 'Placeholder Shell':
      return 'text-slate-300';
    case 'Missing in V2 (Phase 3)':
      return 'text-amber-200';
    case 'Future Roadmap':
      return 'text-slate-400';
  }
}

export function RoadmapView({
  operatingMode,
  backendState,
  onOpenBackendModal,
}: RoadmapViewProps) {
  const [activeTab, setActiveTab] = useState<AuditTab>('parity');

  return (
    <section aria-labelledby="roadmap-heading" className="mx-auto max-w-6xl px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-[0.14em] text-[#38BDF8]">
            OAKTOWN OPS · PERMANENT REPO OPS-2.0 · PHASE 1C-A REVIEWED EXECUTION FOUNDATION
          </p>
          <h1 id="roadmap-heading" className="mt-1.5 font-display text-2xl font-semibold text-slate-100">
            Unified Parity Matrix, Backend Audit &amp; Terminology Review
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Active <code className="text-[#38BDF8]">{AUDITED_SOURCE_COMMITS.unifiedRepo}@{AUDITED_SOURCE_COMMITS.unifiedSha.slice(0, 7)}</code> · Ref V1{' '}
            <code className="text-slate-200">{AUDITED_SOURCE_COMMITS.v1Repo}@{AUDITED_SOURCE_COMMITS.v1Sha.slice(0, 7)}</code> · Ref V2{' '}
            <code className="text-slate-200">{AUDITED_SOURCE_COMMITS.v2Repo}@{AUDITED_SOURCE_COMMITS.v2Sha.slice(0, 7)}</code>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenBackendModal}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1524] px-3.5 text-xs font-medium text-slate-200 hover:border-[#38BDF8]/50 hover:text-white whitespace-nowrap"
          >
            <Database className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>
              Mode:{' '}
              {operatingMode === 'staging_write_test'
                ? backendState.status === 'connected_write_test'
                  ? 'Staging Write-Test'
                  : 'Staging Write-Test (Auth Needed)'
                : operatingMode === 'staging_readonly'
                  ? backendState.status === 'connected_readonly'
                    ? (backendState.endpointHost==='Native staff'?'Private · Read-only':'Staging Read-Only')
                    : 'Staging (Auth Needed)'
                  : 'Synthetic Demo'}
            </span>
          </button>
        </div>
      </div>

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Parity and roadmap sections"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-[#080E18] p-1 w-fit"
      >
        {(
          [
            ['parity', 'Feature-Parity Matrix (V1 vs V2)'],
            ['audit', 'Supabase, ChatGPT & Brain Audit'],
            ['terminology', 'Terminology Review (Proposed)'],
            ['roadmap', 'Phased Roadmap'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === id
                ? 'bg-[#38BDF8]/18 text-slate-100 ring-1 ring-[#38BDF8]/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Feature-Parity Matrix */}
      {activeTab === 'parity' && (
        <div className="hud-panel rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
              <Layers className="h-4 w-4 text-[#38BDF8]" />
              <span>Comprehensive V1 vs. V2 Feature Parity Inventory</span>
            </div>
            <span className="text-xs text-slate-400">
              V1 remains operational &amp; unchanged · Includes PR #98 Firm Book &amp; Draft PR #97 boundary
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="w-[21%] px-4 py-3">Module / Capability</th>
                  <th className="w-[18%] px-3 py-3">V1 Foundation</th>
                  <th className="w-[15%] px-3 py-3">V2 Status</th>
                  <th className="w-[25%] px-3 py-3">Verified / Ported / Placeholder Details</th>
                  <th className="w-[21%] px-4 py-3">Migration Gate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {FEATURE_PARITY_MATRIX.map((row) => (
                  <tr key={row.module} className="align-top">
                    <td className="px-4 py-3.5 font-medium text-slate-100 break-words">{row.module}</td>
                    <td className="px-3 py-3.5 text-slate-400 font-mono-tabular text-[11px] break-words">
                      {row.v1Foundation}
                    </td>
                    <td className="px-3 py-3.5">
                      <span className={`font-medium ${parityBadgeTone(row.v2Status)}`}>{row.v2Status}</span>
                    </td>
                    <td className="px-3 py-3.5 text-slate-300 leading-relaxed break-words">{row.details}</td>
                    <td className="px-4 py-3.5 text-slate-400 leading-relaxed break-words">
                      {row.integrationRequirement}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Supabase, ChatGPT & Brain Audit */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="hud-panel-accent rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-medium text-[#38BDF8] flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                Direct Audit of Oaktown-ops@d1c01a3 &amp; OAK-OPS-@2adb686 Completed
              </p>
              <p className="text-slate-300">
                Verified 14 SQL migrations, 5 schema files, oaktown-task-api Edge Function (ACTIVE v3), plugins/oaktown-ops, 108 V1 test files, PR #98 (merged), and Draft PR #97 (open, untouched).
              </p>
            </div>
            <span className="font-mono-tabular text-emerald-300 whitespace-nowrap">
              Live Operations: LOCKED · Staging: Read-Only
            </span>
          </div>

          <div className="rounded-xl border border-amber-500/35 bg-amber-500/8 p-4 flex items-start gap-3 text-xs text-amber-100">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-300">
                Oaktown Brain Boundary: ChatGPT Read Access (7bda9f9e) · AI Studio Builder HTTP 404 · Sync INACTIVE
              </p>
              <p className="leading-relaxed text-amber-100/90">
                The private repository huzshk0707/Oaktownbrain is readable via ChatGPT’s connected GitHub account (7bda9f9e) for governance planning, while this AI Studio builder environment receives HTTP 404. No Brain SOPs or workflow IDs were fabricated; all UI SOP cards are labeled as synthetic preview placeholders, and server-side ops_knowledge_cache synchronization remains strictly INACTIVE until Phase 4 approval.
              </p>
            </div>
          </div>

          <div className="hud-panel rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="w-[19%] px-4 py-3">Integration Surface</th>
                    <th className="w-[20%] px-3 py-3">Audited Source</th>
                    <th className="w-[13%] px-3 py-3">Status</th>
                    <th className="w-[26%] px-3 py-3">Audit Finding</th>
                    <th className="w-[22%] px-4 py-3">Active Safeguard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {V1_BACKEND_AUDIT_ITEMS.map((item) => (
                    <tr key={item.surface} className="align-top">
                      <td className="px-4 py-3.5 font-medium text-slate-100 break-words">{item.surface}</td>
                      <td className="px-3 py-3.5 font-mono-tabular text-[11px] text-slate-400 break-words">
                        {item.v1Source}
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={
                            item.classification === 'Read-Only Wired'
                              ? 'text-[#38BDF8] font-medium'
                              : item.classification === 'Ported to V2' || item.classification === 'Reused Contract'
                                ? 'text-emerald-300 font-medium'
                                : 'text-amber-300 font-medium'
                          }
                        >
                          {item.classification}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-slate-300 leading-relaxed break-words">{item.summary}</td>
                      <td className="px-4 py-3.5 text-slate-400 leading-relaxed break-words">{item.safeguard}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Terminology Review (Proposed Only) */}
      {activeTab === 'terminology' && (
        <div className="space-y-4">
          <div className="hud-panel-accent rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-medium text-[#38BDF8] flex items-center gap-1.5">
                <MessageSquareText className="h-4 w-4" />
                Terminology Proposals Only — Existing Command Deck Labels Unchanged
              </p>
              <p className="text-slate-300">
                Per Section 3 of the Master Prompt, these plain-language property-management replacements are staged in <code className="text-slate-100">docs/TERMINOLOGY.md</code> for Huzy’s review before any UI labels are renamed.
              </p>
            </div>
            <span className="font-mono-tabular text-amber-300 whitespace-nowrap">
              Status: Awaiting Operator Review
            </span>
          </div>

          <div className="hud-panel rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="w-[14%] px-4 py-3">Area</th>
                    <th className="w-[18%] px-3 py-3">Current V2 Label</th>
                    <th className="w-[20%] px-3 py-3">Proposed Replacement</th>
                    <th className="w-[34%] px-3 py-3">Rationale</th>
                    <th className="w-[14%] px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {PROPOSED_TERMINOLOGY_REVIEW.map((row) => (
                    <tr key={row.area} className="align-top">
                      <td className="px-4 py-3.5 font-mono-tabular text-[11px] text-slate-400">{row.area}</td>
                      <td className="px-3 py-3.5 font-medium text-slate-200">{row.currentLabel}</td>
                      <td className="px-3 py-3.5 font-semibold text-[#38BDF8]">{row.proposedReplacement}</td>
                      <td className="px-3 py-3.5 text-slate-300 leading-relaxed">{row.reason}</td>
                      <td className="px-4 py-3.5">
                        <span
                          className={
                            row.status === 'Keep Recommended'
                              ? 'text-emerald-300 font-medium'
                              : 'text-amber-300 font-medium'
                          }
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Phased Roadmap & Oaktown Brain Architecture */}
      {activeTab === 'roadmap' && (
        <div className="space-y-6">
          <div className="hud-panel-accent rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="flex items-center gap-2 text-xs font-medium text-[#38BDF8]">
                  <BookOpen className="h-4 w-4" />
                  <span>Oaktown Brain Knowledge Sync Interface (Strictly Inactive)</span>
                </p>
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Private GitHub Read-Only Server Sync → Approved Supabase Cache
                </h2>
              </div>
              <span className="font-mono-tabular text-xs text-amber-300">
                Sync: INACTIVE · Pending Authorized Oaktownbrain Audit
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#080E18] p-4 space-y-1">
                <p className="flex items-center gap-1.5 font-medium text-slate-200">
                  <GitBranch className="h-3.5 w-3.5 text-[#38BDF8]" />
                  1. Source Repository
                </p>
                <p className="font-mono-tabular text-slate-300">{KNOWLEDGE_SYNC_STATUS.sourceRepo}</p>
                <p className="text-slate-400">
                  Server-side read-only pull via private GitHub credentials. Zero tokens in browser bundle.
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080E18] p-4 space-y-1">
                <p className="flex items-center gap-1.5 font-medium text-slate-200">
                  <Database className="h-3.5 w-3.5 text-[#38BDF8]" />
                  2. Approved Versioned Cache
                </p>
                <p className="font-mono-tabular text-slate-300">Supabase · {KNOWLEDGE_SYNC_STATUS.cacheTable}</p>
                <p className="text-slate-400">
                  Stores commit SHA, workflow ID, review status, citations, and stale/unavailable flags ({PREVIEW_KNOWLEDGE_CACHE.length} contracts modeled).
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080E18] p-4 space-y-1">
                <p className="flex items-center gap-1.5 font-medium text-slate-200">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                  3. Confidential Records Excluded
                </p>
                <p className="font-mono-tabular text-slate-300">Ops Secure Vault Only</p>
                <p className="text-slate-400">
                  Lockbox codes, utility digits, applicant files, and restricted PDFs never enter Oaktown Brain or client bundles.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {ROADMAP_PHASES.map((item) => (
              <article key={item.title} className="hud-panel rounded-xl p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono-tabular font-medium text-[#38BDF8]">{item.phase}</span>
                  {item.title.includes('Inspections') && <ClipboardCheck className="h-4 w-4 text-slate-400" />}
                  {item.title.includes('Accounting') && <Receipt className="h-4 w-4 text-slate-400" />}
                  {item.title.includes('Notices') && <Wrench className="h-4 w-4 text-slate-400" />}
                </div>
                <h3 className="font-display text-base font-semibold text-slate-100">{item.title}</h3>
                <p className="text-xs leading-relaxed text-slate-300">{item.detail}</p>
                <p className="border-t border-slate-800/80 pt-2 text-[11px] text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{item.gate}</span>
                </p>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
