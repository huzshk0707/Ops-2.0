import type { KnowledgeSopRecord } from '../types/ops';

export type ChecklistState={context:string;identity:string;steps:Record<number,boolean>};

// Exact content, provenance and task/session context identify a local checklist.
// Never transfer a completed step by index to a different reviewed instruction.
export function checklistIdentity(context:string,sop:KnowledgeSopRecord):string{
  const approved=sop as KnowledgeSopRecord & {sourceHash?:string;expiresAt?:string};
  return JSON.stringify([context,sop.module,sop.sopId,sop.sourceStatus,sop.repoPath,
    sop.version,sop.approvedCommitSha,sop.approvedAt,approved.sourceHash,approved.expiresAt,
    sop.steps,sop.exceptions,sop.unknowns,sop.checkpointItems]);
}
export function visibleChecklist(state:ChecklistState|null,identity:string|null):Record<number,boolean>{
  return state&&identity!==null&&state.identity===identity?state.steps:{};
}
