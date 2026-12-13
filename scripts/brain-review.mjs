// Server/operator-side only. No CLI entrypoint, no writes, no automatic sync.
import { createHash } from 'node:crypto';
const hash=value=>createHash('sha256').update(value).digest('hex');
const modules=new Set(['notices','renewals','new-lease','leasing','portfolio','maintenance','inspections','accounting']);
const pathPattern=/^workflows\/[a-z0-9-]+\/[a-zA-Z0-9_-]+\.md$/;
const sha=/^[a-f0-9]{40}$/,digest=/^[a-f0-9]{64}$/;
const fields=['title','summary','steps','exceptions','unknowns','checkpointItems'];
const text=(s,n=1500)=>typeof s==='string'&&s.trim()&&s.length<=n;
const validProjection=p=>p&&Object.keys(p).sort().join(',')===[...fields].sort().join(',')&&text(p.title,200)&&text(p.summary)&&['steps','exceptions','unknowns','checkpointItems'].every(k=>Array.isArray(p[k])&&p[k].length<=30&&p[k].every(s=>text(s)))&&p.steps.length>0;
const projectionBytes=p=>JSON.stringify(Object.fromEntries(fields.map(k=>[k,p[k]])));
export const projectionHash=p=>hash(projectionBytes(p));

// The manifest and allowlist are trusted, owner-reviewed inputs supplied from
// private operator storage, NEVER from fetched Markdown or browser input.
// No heuristic can prove content is free of confidential data: review the
// exact projection bytes before approval. No source body is ever returned.
export async function prepareReviewedKnowledge({manifest,allowedPaths,token,fetchImpl=fetch,now=Date.now()}){
  if(!Array.isArray(manifest)||manifest.length>100||!(allowedPaths instanceof Set)||!text(token,4096))throw Error('Private review inputs required');
  const seen=new Set(),result=[];
  for(const m of manifest){
    if(!m||!text(m.sopId,128)||!modules.has(m.module)||seen.has(m.sopId))throw Error('Invalid or duplicate workflow');
    seen.add(m.sopId);
    if(m.reviewStatus==='revoked'){
      // Explicit revocation is data, not a GitHub deletion or SQL operation.
      result.push({sopId:m.sopId,reviewStatus:'revoked'});continue;
    }
    if(m.reviewStatus!=='approved'||m.classification!=='staff_workflow')throw Error('Unapproved workflow in manifest');
    if(!text(m.sourcePath,240)||!pathPattern.test(m.sourcePath)||!allowedPaths.has(m.sourcePath)||
      !sha.test(m.commit)||!digest.test(m.sourceHash)||!text(m.version,128)||!text(m.reviewedBy,128)||
      !validProjection(m.projection)||projectionHash(m.projection)!==m.projectionHash)throw Error('Unreviewed source or projection');
    const reviewed=Date.parse(m.reviewedAt),expires=Date.parse(m.expiresAt);
    if(!Number.isFinite(reviewed)||!Number.isFinite(expires)||reviewed>now||expires<=now||expires-reviewed>30*86400000)throw Error('Expired or invalid approval');
    const url='https://api.github.com/repos/huzshk0707/Oaktownbrain/contents/'+m.sourcePath.split('/').map(encodeURIComponent).join('/')+'?ref='+m.commit;
    const response=await fetchImpl(url,{redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github.raw+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(10000)});
    if(!response.ok||response.redirected||(response.url&&new URL(response.url).origin!=='https://api.github.com'))throw Error('Approved source unavailable');
    const declared=Number(response.headers.get('content-length')||0);
    if(declared>262144||!response.body)throw Error('Source size exceeds limit');
    const reader=response.body.getReader();let size=0;const chunks=[];
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144)throw Error('Source size exceeds limit');chunks.push(Buffer.from(value));}}
    finally{await reader.cancel().catch(()=>{});}
    if(hash(Buffer.concat(chunks))!==m.sourceHash)throw Error('Source bytes changed; require fresh review');
    result.push({sopId:m.sopId,module:m.module,sourcePath:m.sourcePath,sourceCommit:m.commit,sourceHash:m.sourceHash,
      version:m.version,reviewedBy:m.reviewedBy,reviewedAt:m.reviewedAt,expiresAt:m.expiresAt,syncedAt:new Date(now).toISOString(),
      reviewStatus:'approved',classification:'staff_workflow',projection:JSON.parse(projectionBytes(m.projection))});
  }
  return result;
}
