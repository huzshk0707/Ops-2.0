import { useEffect, useState } from 'react';
import { BookOpen, CheckSquare, GitCommitHorizontal, ShieldCheck, Square } from 'lucide-react';
import { KNOWLEDGE_SYNC_STATUS } from '../services/knowledgeCache';
import { MANAGED_KNOWLEDGE_AVAILABLE, readApprovedSop, type KnowledgeResult } from '../services/brainRead';
import { stagingSupabaseClient } from '../services/supabaseClient';
import type { KnowledgeSopRecord } from '../types/ops';
import { checklistIdentity, visibleChecklist, type ChecklistState } from '../services/brainChecklist';

interface SopRailProps {
  sop: KnowledgeSopRecord;
  compact?: boolean;
  managed?: boolean;
  moduleId?: string;
  taskId?: string;
}

export function SopRail({ sop: preview, compact = false, managed = false, moduleId, taskId }: SopRailProps) {
  const module = moduleId ?? preview.module;
  const epoch = managed ? stagingSupabaseClient.getSessionEpoch() : -1;
  const [loaded,setLoaded]=useState<{key:string;result:KnowledgeResult}|null>(null);
  const [now,setNow]=useState(Date.now);
  const key=JSON.stringify([managed,epoch,module]);
  const contextKey=JSON.stringify([key,taskId??null]);
  useEffect(()=>{
    if(!managed||!MANAGED_KNOWLEDGE_AVAILABLE)return;
    let active=true,sequence=0;
    const refresh=async()=>{
      const request=++sequence;
      setLoaded(null);
      const result=await readApprovedSop(stagingSupabaseClient,module);
      if(active&&request===sequence)setLoaded({key,result});
    };
    void refresh();
    const timer=setInterval(()=>{setNow(Date.now());void refresh();},30000);
    return ()=>{active=false;clearInterval(timer);};
  },[managed,module,key]);
  const approved=loaded?.key===key&&loaded.result.status==='approved'&&
    stagingSupabaseClient.getSessionEpoch()===epoch&&
    Date.parse(loaded.result.record.expiresAt)>now&&stagingSupabaseClient.expiresAt()>Date.now()
    ?loaded.result.record:null;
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
    <p>{!MANAGED_KNOWLEDGE_AVAILABLE?'Approved guidance is not connected. Brain sync is inactive.':loaded?.result.status==='stale'?'Approved guidance expired.':loaded?.result.status==='ambiguous'?'Multiple approved workflows require selection by a reviewer.':'Approved guidance is unavailable.'}</p>
    <p>Verify the workflow independently. No demo checklist is used for managed records.</p>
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
