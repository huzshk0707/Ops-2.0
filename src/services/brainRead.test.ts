import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBrainRead,MANAGED_KNOWLEDGE_AVAILABLE } from './brainRead';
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
test('knowledge RPC guard permits only exact authenticated scoped reads',()=>{
 const params={origin:ALLOWED_STAGING_ORIGIN,method:'POST',path:'/rest/v1/rpc/ops_knowledge_read',hasAccessToken:true,body:{p_module:'notices'}};
 assert.equal(guardStagingRequest(params).allowed,true);
 for(const override of [{hasAccessToken:false},{body:{p_module:'secure-vault'}},{body:{p_module:'notices',write:true}},{method:'PATCH'},{path:params.path+'?select=*'}])
  assert.equal(guardStagingRequest({...params,...override}).allowed,false);
});
