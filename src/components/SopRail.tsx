import { createContext, useContext, useEffect, useState } from 'react';
import { BookOpen, CheckSquare, GitCommitHorizontal, ShieldCheck, Square } from 'lucide-react';
import { KNOWLEDGE_SYNC_STATUS } from '../services/knowledgeCache';
import { BRAIN_MODULES, MANAGED_KNOWLEDGE_AVAILABLE, readApprovedSop, type KnowledgeResult } from '../services/brainRead';
import { stagingSupabaseClient } from '../services/supabaseClient';
import type { KnowledgeSopRecord } from '../types/ops';
import { checklistIdentity, visibleChecklist, type ChecklistState } from '../services/brainChecklist';

export const NativeGuidance = createContext<{read:(module:string)=>Promise<KnowledgeResult>;expires:number}|null>(null);

interface SopRailProps {
  sop: KnowledgeSopRecord;
  compact?: boolean;
  managed?: boolean;
  moduleId?: string;
  taskId?: string;
}

export function SopRail({ sop: preview, compact = false, managed = false, moduleId, taskId }: SopRailProps) {
  const native=useContext(NativeGuidance);
  const available = !!native || MANAGED_KNOWLEDGE_AVAILABLE;
  const scope = moduleId ?? preview.module;
  const epoch = managed ? stagingSupabaseClient.getSessionEpoch() : -1;
  const context = JSON.stringify([epoch, scope, taskId]);
  const [selection, select] = useState<{ context: string; module: string } | null>(null);
  const canBrowse = managed && available && scope === 'portfolio';
  const module = canBrowse && selection?.context === context ? selection.module : scope;
  const selector = canBrowse && (
    <label className="block text-xs text-slate-300">
      Guidance for
      <select
        className="mt-1 block w-full rounded-lg border border-slate-700 bg-[#080E18] p-2 capitalize"
        value={module}
        onChange={event => select({ context, module: event.target.value })}
      >
        {BRAIN_MODULES.map(name => <option key={name} value={name}>{name.replace('-', ' ')}</option>)}
      </select>
    </label>
  );

  const [loaded, setLoaded] = useState<{key: string; result: KnowledgeResult} | null>(null);
  const key = JSON.stringify([managed, epoch, module]);
  const contextKey = JSON.stringify([key, taskId ?? null]);
  useEffect(() => {
    if (!managed || !available) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      setLoaded(null);
      const result = native ? await native.read(module).catch(():KnowledgeResult=>({status:'unavailable',record:null})) : await readApprovedSop(stagingSupabaseClient, module);
      if (!active) return;
      setLoaded({key, result});
      const deadline = result.status === 'approved'
        ? Math.min(Date.parse(result.record.expiresAt), (native?.expires ?? stagingSupabaseClient.expiresAt()))
        : Infinity;
      timer = setTimeout(refresh, Math.max(0, Math.min(30000, deadline - Date.now())));
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [managed, module, key]);
  const current = loaded?.key === key ? loaded.result : null;
  const approved = current?.status === 'approved' &&
    stagingSupabaseClient.getSessionEpoch() === epoch &&
    Date.parse(current.record.expiresAt) > Date.now() && (native?.expires ?? stagingSupabaseClient.expiresAt()) > Date.now()
    ? current.record : null;
  const sop=managed?approved:preview;
  const [checklist, setChecklist] = useState<ChecklistState | null>(null);
  const identity=sop?checklistIdentity(contextKey,sop):null;
  const checkedSteps=visibleChecklist(checklist,identity);
  // Hide checks immediately when context changes. A same-version refresh can
  // retain them, but a denied/revoked/expired result requires a fresh review.
  useEffect(()=>{
    setChecklist(prev=>{
      if(!prev)return null;
      if(prev.context!==contextKey)return null;
      if(loaded?.key===key&&loaded.result.status!=='approved'&&managed)return null;
      if(loaded?.key===key&&loaded.result.status==='approved'&&managed&&!approved)return null;
      if(identity!==null&&prev.identity!==identity)return null;
      return prev;
    });
  },[contextKey,key,identity,loaded,managed,approved]);
  if(!sop)return <aside aria-label="Versioned Oaktown Brain SOP Rail" className="hud-panel rounded-xl p-5 text-xs text-slate-400 space-y-2">
    <h3 className="text-sm font-semibold text-slate-100">Oaktown Brain SOP</h3>
    {selector}
    <p role="status">{!available ? 'Approved guidance is not connected. Brain sync is inactive.'
      : !current ? 'Checking approved guidance…'
      : current.status === 'stale' ? 'Approved guidance expired.'
      : current.status === 'ambiguous' ? 'Multiple approved workflows require selection by a reviewer.'
      : 'Approved guidance is unavailable.'}</p>
    {current && <p>Verify the workflow independently before proceeding.</p>}
  </aside>;
  const toggleStep = (idx: number) => {
    if(identity===null)return;
    setChecklist(prev=>{
      const current=visibleChecklist(prev,identity);
      return {context:contextKey,identity,steps:{...current,[idx]:!current[idx]}};
    });
  };

  return (
    <aside
      aria-label="Versioned Oaktown Brain SOP Rail"
      className="hud-panel min-w-0 rounded-xl p-5 space-y-4"
    >
      {selector}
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
          <span>{sop.sourceStatus==='approved_brain'?'Approved staff workflow · versioned source':'Synthetic preview placeholder · Brain sync inactive'}</span>
        </div>
        <p className="font-mono-tabular text-slate-400 break-all">
          {sop.sourceStatus==='approved_brain'?'Source: ':'Unverified placeholder path: '}{sop.repoPath}
        </p>
        <p className="text-slate-500">
          {sop.sourceStatus==='approved_brain'?<>Commit: {sop.approvedCommitSha} · Reviewed: {sop.approvedAt}</>:<>Not authoritative Oaktown Brain content. Server-side read-only sync into Supabase{' '}<code className="text-slate-300">{KNOWLEDGE_SYNC_STATUS.cacheTable}</code> requires separate approval.</>}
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

      {approved && approved.checkpointItems.length > 0 && (
        <div className="text-xs text-slate-300">
          <h4 className="font-medium">Before proceeding</h4>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {approved.checkpointItems.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </div>
      )}
      {approved && approved.unknowns.length > 0 && (
        <div className="text-xs text-amber-200">
          <h4 className="font-medium">Needs confirmation</h4>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            {approved.unknowns.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </div>
      )}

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
