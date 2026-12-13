import { LeaseTools } from '../tools/LeaseTools';
import { Workspace } from '../tools/Workspace';
import { NoticeStudio, type NoticeSource } from '../notices/NoticeStudio';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckSquare,
  Download,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { detectMissingFieldFlags } from '../domain/opsEngine';
import { getSopByModule } from '../services/knowledgeCache';
import type { LinkedToolModule, OpsTask } from '../types/ops';
import { SopRail } from './SopRail';

interface LinkedModuleShellProps {
  moduleId: LinkedToolModule;
  source: NoticeSource;
  onNotice: (id: string) => void;
  boundTask: OpsTask | null;
  onReturnToFocus: () => void;
  onRecordModuleProgress: (note: string) => void;
}

const MODULE_META: Record<
  Exclude<LinkedToolModule, 'notices'>,
  {
    phaseLabel: string;
    title: string;
    subtitle: string;
    preservedCapabilities: string[];
    actionLabel: string;
    isVault?: boolean;
  }
> = {
  renewals: {
    phaseLabel: 'PHASE 3 EVOLUTION TARGET · EXISTING LOGIC PRESERVED',
    title: 'Leases & Renewals',
    subtitle:
      'Preserves the existing 5-page unsigned renewal PDF generator, journal-backed tracking, and Leslie owner sign-off boundaries without duplicating TurboTenant records.',
    preservedCapabilities: [
      '5-page unsigned renewal PDF template preserved verbatim',
      'Draft / Approved Preparation / Unsigned PDF / Executed states kept distinct',
      'In-place update of linked renewal task ID (zero duplicates)',
    ],
    actionLabel: 'Verify & Log Renewal Checkpoint',
  },
  'new-lease': {
    phaseLabel: 'PHASE 3 EVOLUTION TARGET · STAGED MIGRATION PROTECTED',
    title: 'Prepare New Lease & Page 8 Editor',
    subtitle:
      'Preserves independent 3–5 bedroom Page 8 room placements, unused-room N/A rules, and holding-deposit DOCX preparation. Full 10-page export stays gated pending clean-master & backend activation.',
    preservedCapabilities: [
      'Independent Page 8 room-condition placements with blank dependent fields for N/A rooms',
      'Approved-application holding-deposit DOCX packet (base deposit + $150/pet)',
      'Staged SQL migration 20261116060547 untouched in Phase 1 preview',
    ],
    actionLabel: 'Verify & Log Prep Checkpoint',
  },
  leasing: {
    phaseLabel: 'PHASE 4 EVOLUTION TARGET · GUIDED WORKFLOWS PRESERVED',
    title: 'Listings, Lead Handling & Applications',
    subtitle:
      'Wraps existing Listings, Lead Handling, and Application Processing guides with versioned Oaktown Brain SOPs while keeping TurboTenant as the applicant source of truth.',
    preservedCapabilities: [
      'Review-then-copy response templates (never auto-sends tenant messages)',
      'Anonymous income arithmetic helper without storing restricted PDFs in public code',
      'Direct external TurboTenant links instead of duplicating screening data',
    ],
    actionLabel: 'Verify & Copy Guided Handoff',
  },
  portfolio: {
    phaseLabel: 'EXISTING RELATIONAL PORTFOLIO PRESERVED',
    title: 'Portfolio Directory & Unit Hygiene',
    subtitle:
      'Protected unit-level directory across properties, units, people, tenancies, leases, and renewal cases with composite keys and RLS enforcement.',
    preservedCapabilities: [
      'Unit UUID isolation prevents multi-unit tenant contact cross-contamination',
      'Shared addressee editing gated by active admin/editor staff membership',
      'Confidential codes and restricted files separated into Secure Vault',
    ],
    actionLabel: 'Verify Unit Record Check',
  },
  'secure-vault': {
    phaseLabel: 'SEPARATE AUTHORIZED STORE · ISSUE #95 / DRAFT PR #97',
    title: 'Ops Secure Records Vault',
    subtitle:
      'Strictly separates confidential values (lockbox/gate codes, LG&E last-4, vendor accounts, private PDFs/transcripts) from Oaktown Brain SOPs, public JS bundles, URLs, and ChatGPT responses.',
    preservedCapabilities: [
      'Encrypted server-only secret payloads + private Supabase Storage bucket (opaque filenames)',
      'Masked-by-default reveal with explicit lookup reason and per-record ACL',
      'ChatGPT receives safe metadata & internal Ops deep link only — never raw secrets',
    ],
    actionLabel: 'Log Authorized Vault Check (Preview)',
    isVault: true,
  },
};

export function LinkedModuleShell({
  moduleId,
  onNotice,
  source,
  boundTask,
  onReturnToFocus,
  onRecordModuleProgress,
}: LinkedModuleShellProps) {
  const meta = moduleId === 'notices' ? null : MODULE_META[moduleId];
  const sop = getSopByModule(moduleId);
  const [checks, setChecks] = useState<Record<number, boolean>>({});
  const [vaultRevealed, setVaultRevealed] = useState(false);
  const [checkpointLogged, setCheckpointLogged] = useState(false);

  useEffect(() => {
    setChecks({});
    setVaultRevealed(false);
    setCheckpointLogged(false);
  }, [moduleId, boundTask?.id]);

  const missingFlags = boundTask ? detectMissingFieldFlags(boundTask) : [];
  const allChecked =
    sop.checkpointItems.length > 0 && sop.checkpointItems.every((_, idx) => Boolean(checks[idx]));

  const toggleCheck = (idx: number) => {
    setChecks((prev) => ({ ...prev, [idx]: !prev[idx] }));
    setCheckpointLogged(false);
  };

  return (
    <section aria-labelledby="linked-module-heading" className="mx-auto max-w-6xl px-6 py-6 space-y-5">
      {/* Persistent Bound Task Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#38BDF8]/30 bg-[#0A1424] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-slate-200">
          <span className="font-medium text-[#38BDF8]">Linked Focus Context:</span>
          {boundTask ? (
            <>
              <span className="font-mono-tabular font-semibold text-slate-100">{boundTask.code}</span>
              <span aria-hidden="true">·</span>
              <span>{boundTask.title}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">
                {[boundTask.propertyLabel, boundTask.unitLabel].filter(Boolean).join(' ') || 'Unassigned'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500">Task stays active until explicitly completed in Focus</span>
            </>
          ) : (
            <span className="text-slate-400">No active Focus task bound — browsing module standalone</span>
          )}
        </div>
        <button
          type="button"
          onClick={onReturnToFocus}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070C14] px-3 text-xs font-medium text-slate-100 hover:border-[#38BDF8]/40 whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span>Return to Focus</span>
        </button>
      </div>

      {!meta || moduleId !== 'secure-vault' ? (
        <>
          {moduleId === 'new-lease' || moduleId === 'renewals' ? (
            <LeaseTools
              key={moduleId + source.storageKey + source.version}
              task={boundTask}
              source={source}
              initial={moduleId === 'new-lease' ? 'lease' : 'watch'}
            />
          ) : moduleId === 'portfolio' || moduleId === 'leasing' ? (
            <Workspace
              key={moduleId + source.storageKey}
              source={source}
              guides={moduleId === 'leasing'}
              open={onNotice}
              task={boundTask}
            />
          ) : (
            <NoticeStudio key={source.storageKey} source={source} boundTask={boundTask} />
          )}
          <details className="text-sm text-slate-300">
            <summary className="mb-3 cursor-pointer">Oaktown Brain SOP · {sop.title}</summary>
            <SopRail sop={sop} />
          </details>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_312px] items-start">
          <div className="min-w-0 space-y-5">
            {/* Module Overview Panel */}
            <div className="hud-panel rounded-xl p-6 space-y-4">
              <div>
                <p className="text-xs font-medium tracking-[0.12em] text-[#38BDF8]">{meta.phaseLabel}</p>
                <h1
                  id="linked-module-heading"
                  className="mt-1.5 font-display text-2xl font-semibold text-slate-100"
                >
                  {meta.title}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{meta.subtitle}</p>
              </div>

              <div className="border-t border-slate-800/80 pt-4">
                <p className="text-xs font-medium text-slate-400 mb-2">
                  Preserved Oaktown Ops foundations (untouched in Phase 1)
                </p>
                <ul className="space-y-1.5 text-sm text-slate-200">
                  {meta.preservedCapabilities.map((cap, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Synthetic Masked Vault Preview for Secure Records */}
              {meta.isVault && (
                <div className="rounded-xl border border-slate-700/80 bg-[#080E18] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                      <Lock className="h-4 w-4 text-[#38BDF8]" />
                      <span>Fictional Masked Record Preview · Cedar Lane #1A Entry Access</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVaultRevealed((v) => !v)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-700 px-3 text-xs text-slate-200 hover:border-[#38BDF8]/40"
                    >
                      {vaultRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>{vaultRevealed ? 'Mask secret' : 'Reveal preview'}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs font-mono-tabular">
                    <div className="rounded-lg border border-slate-800 bg-[#0C1422] px-3 py-2">
                      <span className="block text-[11px] text-slate-500">Lockbox Code (Fictional)</span>
                      <span className="text-slate-100">{vaultRevealed ? '4829-DEMO' : '••••-••••'}</span>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-[#0C1422] px-3 py-2">
                      <span className="block text-[11px] text-slate-500">
                        LG&amp;E Verify Last-4 (Fictional)
                      </span>
                      <span className="text-slate-100">{vaultRevealed ? '0042 (demo)' : '••••'}</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Real secrets live strictly in the separate authorized Ops Secure Records encrypted store
                    (Issue #95 / PR #97) — never in Oaktown Brain or ChatGPT outputs.
                  </p>
                </div>
              )}
            </div>

            {/* Mandatory Verification Checkpoint Before Any Export/Action */}
            <div className="hud-panel-accent rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Pre-Action Verification Checkpoint
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Every item must be staff-verified before download, copy, or status update. Zero automated
                    sends.
                  </p>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400">
                  {Object.values(checks).filter(Boolean).length} / {sop.checkpointItems.length}
                </span>
              </div>

              {missingFlags.length > 0 && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/8 px-4 py-3 text-xs text-amber-200 space-y-1">
                  <p className="flex items-center gap-1.5 font-medium text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Unverified blank fields detected on bound task:
                  </p>
                  <p>{missingFlags.join(' · ')}</p>
                </div>
              )}

              <ul className="space-y-2">
                {sop.checkpointItems.map((item, idx) => {
                  const done = Boolean(checks[idx]);
                  return (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() => toggleCheck(idx)}
                        className="flex w-full items-center gap-3 rounded-lg border border-slate-800/90 bg-[#080E18] px-3.5 py-2.5 text-left text-sm transition-colors hover:border-slate-700"
                      >
                        {done ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-emerald-400" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-slate-500" />
                        )}
                        <span className={done ? 'text-slate-100' : 'text-slate-300'}>{item}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={!allChecked}
                  onClick={() => {
                    setCheckpointLogged(true);
                    onRecordModuleProgress(
                      `Completed ${meta.title} verification checkpoint${boundTask ? ` for ${boundTask.code}` : ''}.`,
                    );
                  }}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#38BDF8] px-5 text-xs font-semibold text-[#041320] transition-colors hover:bg-[#5CC3FA] disabled:opacity-35 whitespace-nowrap"
                >
                  {checkpointLogged ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                  <span>
                    {checkpointLogged ? 'Checkpoint Logged to Activity (Preview)' : meta.actionLabel}
                  </span>
                </button>

                <span className="text-[11px] text-slate-400">
                  Phase 1 Preview · No live PDF mutation or production write
                </span>
              </div>
            </div>
          </div>

          {/* Pinned Versioned Oaktown Brain SOP Rail */}
          <SopRail sop={sop} />
        </div>
      )}
    </section>
  );
}
