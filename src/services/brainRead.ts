import type { KnowledgeSopRecord } from '../types/ops';
import { PRIVATE_STAGING_PREVIEW, type OaktownStagingReadOnlyClient } from './supabaseClient';

// Build-time review gate. Never a URL, local-storage or query-string switch.
export const MANAGED_KNOWLEDGE_AVAILABLE = PRIVATE_STAGING_PREVIEW;
export const BRAIN_MODULES = ['notices','renewals','new-lease','leasing','portfolio','maintenance','inspections','accounting'] as const;
const sha = /^[a-f0-9]{40}$/;
const digest = /^[a-f0-9]{64}$/;
const sourcePath = /^workflows\/[a-z0-9-]+\/[a-zA-Z0-9_-]+\.md$/;
const text = (v: unknown, max=1500): v is string => typeof v==='string' && v.trim().length>0 && v.length<=max;
const list = (v: unknown): v is string[] => Array.isArray(v)&&v.length<=30&&v.every(x=>text(x));
export type ApprovedSop = KnowledgeSopRecord & { sourceStatus:'approved_brain'; expiresAt:string; sourceHash:string; syncedAt:string };
export type KnowledgeResult = { status:'approved'; record:ApprovedSop } | { status:'unavailable'|'stale'|'denied'|'ambiguous'; record:null };
const unavailable = (): KnowledgeResult => ({status:'unavailable',record:null});
export function validateBrainRead(value: unknown, module: string, now=Date.now()): KnowledgeResult {
  if(!BRAIN_MODULES.some(m=>m===module)||!value||typeof value!=='object'||Array.isArray(value))return unavailable();
  const envelope=value as Record<string,unknown>;
  if(envelope.schema_version!=='oaktown.knowledge-read.v1'||envelope.module!==module)return unavailable();
  if(envelope.status==='stale'||envelope.status==='ambiguous'||envelope.status==='unavailable')return {status:envelope.status,record:null};
  if(envelope.status!=='approved'||!envelope.record||typeof envelope.record!=='object'||Array.isArray(envelope.record))return unavailable();
  const r=envelope.record as Record<string,unknown>;
  if(r.module!==module||r.sourceStatus!=='approved_brain'||r.classification!=='staff_workflow'||r.reviewStatus!=='approved'||
    !text(r.sopId,128)||!text(r.title,200)||!text(r.summary)||!text(r.version,128)||
    !text(r.approvedBy,128)||!text(r.repoPath,240)||!sourcePath.test(r.repoPath)||
    typeof r.approvedCommitSha!=='string'||!sha.test(r.approvedCommitSha)||
    typeof r.sourceHash!=='string'||!digest.test(r.sourceHash)||
    !list(r.steps)||r.steps.length===0||!list(r.exceptions)||!list(r.unknowns)||!list(r.checkpointItems)||
    !text(r.approvedAt,64)||!text(r.syncedAt,64)||!text(r.expiresAt,64))return unavailable();
  const approved=Date.parse(r.approvedAt),synced=Date.parse(r.syncedAt),expires=Date.parse(r.expiresAt);
  if(!Number.isFinite(approved)||!Number.isFinite(synced)||!Number.isFinite(expires)||approved>synced||synced>now||expires<=synced)return unavailable();
  if(expires<=now)return {status:'stale',record:null};
  // Return only the validated projection; never spread arbitrary RPC fields.
  return {status:'approved',record:{sopId:r.sopId,module:module as KnowledgeSopRecord['module'],title:r.title,summary:r.summary,
    repoPath:r.repoPath,version:r.version,approvedCommitSha:r.approvedCommitSha,approvedBy:r.approvedBy,approvedAt:r.approvedAt,
    sourceStatus:'approved_brain',steps:r.steps,exceptions:r.exceptions,unknowns:r.unknowns,checkpointItems:r.checkpointItems,
    sourceHash:r.sourceHash,syncedAt:r.syncedAt,expiresAt:r.expiresAt}};
}
export async function readApprovedSop(client:OaktownStagingReadOnlyClient,module:string):Promise<KnowledgeResult>{
  if (!MANAGED_KNOWLEDGE_AVAILABLE) return unavailable();
  const session=client.getSession(),epoch=client.getSessionEpoch();
  const token=client.getActiveAccessToken();
  if(!session?.isActive||!token||client.expiresAt()<=Date.now()||!BRAIN_MODULES.some(m=>m===module))return {status:'denied',record:null};
  try{
    const data=await client.requestJson<unknown>('/rest/v1/rpc/ops_knowledge_read',{method:'POST',body:{p_module:module},
      accessToken:token,expectedEpoch:epoch,mode:session.mode});
    if(client.getSessionEpoch()!==epoch||client.getSession()!==session||client.expiresAt()<=Date.now())return {status:'denied',record:null};
    return validateBrainRead(data,module);
  }catch{return unavailable();}
}
