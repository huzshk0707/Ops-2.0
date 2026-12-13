import { useState } from 'react';
import { BookOpen, CheckSquare, GitCommitHorizontal, ShieldCheck, Square } from 'lucide-react';
import { KNOWLEDGE_SYNC_STATUS } from '../services/knowledgeCache';
import type { KnowledgeSopRecord } from '../types/ops';

interface SopRailProps {
  sop: KnowledgeSopRecord;
  compact?: boolean;
}

export function SopRail({ sop, compact = false }: SopRailProps) {
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});

  const toggleStep = (idx: number) => {
    setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <aside
      aria-label="Versioned Oaktown Brain SOP Rail"
      className="hud-panel min-w-0 rounded-xl p-5 space-y-4"
    >
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#38BDF8]">
          <BookOpen className="h-3.5 w-3.5 shrink-0" />
          <span>Oaktown Brain SOP</span>
        </div>
        <h3 className="font-display text-base font-semibold text-slate-100">
          {sop.title}
        </h3>
        <p className="font-mono-tabular text-[11px] text-slate-500">{sop.version}</p>
        <p className="text-xs leading-relaxed text-slate-400">{sop.summary}</p>
      </div>

      {/* Sync Architecture Provenance Banner */}
      <div className="rounded-lg border border-slate-800 bg-[#080E18] p-3 text-[11px] space-y-1">
        <div className="flex items-center gap-1.5 font-medium text-amber-300">
          <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0" />
          <span>Synthetic preview placeholder · Brain sync inactive</span>
        </div>
        <p className="font-mono-tabular text-slate-400 break-all">
          Unverified placeholder path: {sop.repoPath}
        </p>
        <p className="text-slate-500">
          Not authoritative Oaktown Brain content. Server-side read-only sync into Supabase{' '}
          <code className="text-slate-300">{KNOWLEDGE_SYNC_STATUS.cacheTable}</code> activates only in Phase 4 after explicit approval.
        </p>
      </div>

      {/* Guided SOP Steps */}
      <div>
        <p className="text-xs font-medium text-slate-300 mb-2">Guided checklist</p>
        <ul className="space-y-2">
          {sop.steps.map((step, idx) => {
            const done = Boolean(checkedSteps[idx]);
            return (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => toggleStep(idx)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-slate-800/50"
                >
                  {done ? (
                    <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                  )}
                  <span className={done ? 'text-slate-500 line-through' : 'text-slate-200 leading-relaxed'}>
                    {step}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Exceptions & Guardrails */}
      {!compact && sop.exceptions.length > 0 && (
        <div className="border-t border-slate-800 pt-3.5 space-y-1.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
            Hard guardrails &amp; exceptions
          </p>
          <ul className="space-y-1.5 text-xs text-slate-400 leading-relaxed">
            {sop.exceptions.map((ex, i) => (
              <li key={i}>· {ex}</li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
