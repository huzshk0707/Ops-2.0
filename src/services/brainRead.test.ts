import test from 'node:test';
import assert from 'node:assert/strict';
import { readApprovedSop, validateBrainRead, MANAGED_KNOWLEDGE_AVAILABLE } from './brainRead';
import { getSopById,getSopByModule } from './knowledgeCache';
import { guardStagingRequest,ALLOWED_STAGING_ORIGIN } from './supabaseClient';
const now=Date.parse('2026-12-13T12:00:00Z');
const record={module:'notices',sopId:'fictional-reviewed',title:'Fictional guide',summary:'Check the fictional record.',
 version:'1',repoPath:'workflows/notices/example.md',approvedCommitSha:'a'.repeat(40),sourceHash:'b'.repeat(64),approvedBy:'Test reviewer',
 approvedAt:'2026-12-12T00:00:00Z',syncedAt:'2026-12-13T00:00:00Z',expiresAt:'2026-12-14T00:00:00Z',sourceStatus:'approved_brain',
 reviewStatus:'approved',classification:'staff_workflow',steps:['Verify example'],exceptions:[],unknowns:[],checkpointItems:[]};
const envelope=(r:unknown=record)=>({schema_version:'oaktown.knowledge-read.v1',module:'notices',status:'approved',record:r});
test('knowledge projection validates provenance, expiry, scope and discards extra fields',()=>{
 const ok=validateBrainRead(envelope({...record,privateRaw:'not projected'}),'notices',now);
 assert.equal(ok.status,'approved');assert.ok(!JSON.stringify(ok).includes('privateRaw'));
 assert.equal(validateBrainRead(envelope(),'portfolio',now).status,'unavailable');
 for(const patch of [{classification:'restricted'},{reviewStatus:'pending'},{sourceHash:'bad'},{repoPath:'knowledge/PRIVATE-OPERATIONS-REFERENCE.md'},{steps:[]},{syncedAt:'invalid'}])
  assert.equal(validateBrainRead(envelope({...record,...patch}),'notices',now).status,'unavailable');
 assert.equal(validateBrainRead(envelope(),'notices',Date.parse('2026-12-15')).status,'stale');
 assert.equal(validateBrainRead({...envelope(),status:'ambiguous'},'notices',now).record,null);
});
test('unknown demo ID is not an unrelated notice and managed knowledge defaults off',()=>{
 assert.equal(MANAGED_KNOWLEDGE_AVAILABLE,false);
 assert.deepEqual(getSopById('unknown').steps,[]);assert.deepEqual(getSopByModule('unknown').steps,[]);
});
test('ordinary builds stop an attempted guidance read before requesting any staff credentials', async () => {
  const client = new Proxy({} as Parameters<typeof readApprovedSop>[0], {
    get() { throw Error('Public build attempted to use the staff client'); },
  });
  assert.deepEqual(await readApprovedSop(client, 'notices'), { status: 'unavailable', record: null });
});
test('knowledge RPC guard permits only exact authenticated scoped reads',()=>{
 const params={origin:ALLOWED_STAGING_ORIGIN,method:'POST',path:'/rest/v1/rpc/ops_knowledge_read',hasAccessToken:true,body:{p_module:'notices'}};
 assert.equal(guardStagingRequest(params).allowed,true);
 for(const override of [{hasAccessToken:false},{body:{p_module:'secure-vault'}},{body:{p_module:'notices',write:true}},{method:'PATCH'},{path:params.path+'?select=*'}])
  assert.equal(guardStagingRequest({...params,...override}).allowed,false);
});

import { checklistIdentity, visibleChecklist } from './brainChecklist';
test('SOP checks are scoped to exact task, session and approved content; a refresh preserves only the same checklist',()=>{
 const result=validateBrainRead(envelope(),'notices',now);
 assert.equal(result.status,'approved');
 if(result.status!=='approved')throw new Error('Expected approved fixture');
 const sop=result.record,context='staging:session1:notices:task1';
 const identity=checklistIdentity(context,sop);
 const state={context,identity,steps:{0:true}};
 assert.deepEqual(visibleChecklist(state,checklistIdentity(context,{...sop,syncedAt:'2026-12-13T01:00:00Z'} as typeof sop)),{0:true});
 assert.deepEqual(visibleChecklist(state,null),{});
 for(const other of ['staging:session1:notices:task2','staging:session2:notices:task1','demo:session1:notices:task1']){
   assert.deepEqual(visibleChecklist(state,checklistIdentity(other,sop)),{});
 }
 for(const altered of [{...sop,version:'2'},{...sop,steps:['Different instruction']},{...sop,sourceHash:'c'.repeat(64)},{...sop,approvedCommitSha:'d'.repeat(40)}]){
   assert.deepEqual(visibleChecklist(state,checklistIdentity(context,altered)),{});
 }
});
