import { test } from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync(new URL('./Code.gs',import.meta.url),'utf8');
const token='c'.repeat(64),job='e'.repeat(32),area='a'.repeat(32);
const unit={id:'test',address:'TEST PROPERTY',unit:'A',city:'Test',bed:3,bath:2};
const other={id:'other',address:'OTHER TEST PROPERTY',unit:'',city:'Test',bed:1,bath:1};
function setup(change={},guest=true){
 const hash=createHash('sha256').update(token).digest('hex');
 const props=new Map([['GUEST_LINK',JSON.stringify({hash,job,unitId:unit.id,expires:Date.now()+60000,...change})]]);
 let sequence=0;
 const ctx=vm.createContext({LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Utilities:{getUuid:()=>String(++sequence).padStart(32,'0'),DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,x)=>[...createHash(a).update(x).digest()]},
   PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
   HtmlService:{createHtmlOutputFromFile:()=>({value:'const guestMode=false;',getContent(){return this.value},setContent(v){this.value=v;return this},setTitle(){return this},addMetaTag(){return this}})},
   Session:{getActiveUser:()=>({getEmail:()=>''}),getEffectiveUser:()=>({getEmail:()=>'owner@example.test'})}});
 vm.runInContext(code.replace('const GUEST_MODE = false;', 'const GUEST_MODE = '+guest+';').replace('/*CONFIG*/null/*END_CONFIG*/',JSON.stringify({folder:'fixture',sheet:'fixture',units:[unit,other]})),ctx);
 return {ctx,props};
}
const m={...unit,job,area,name:'Hallway',note:'Test',key:'b'.repeat(32),size:100,filename:'sample.mp4',type:'video/mp4'};
test('anonymous shell serves no roster, and every operation rejects absent/wrong/expired credentials',()=>{
 const {ctx,props}=setup();
 assert.equal(ctx.doGet().value,'const guestMode=true;');
 for (const candidate of [undefined,'d'.repeat(64)]) {
  assert.throws(()=>ctx.walkthroughStart(candidate),/invalid or expired/);
  assert.throws(()=>ctx.beginMedia(m,candidate),/invalid or expired/);
  assert.throws(()=>ctx.putMedia(m.key,0,'AA==',candidate),/invalid or expired/);
  assert.throws(()=>ctx.recordArea(m,candidate),/invalid or expired/);
  assert.throws(()=>ctx.finishWalkthrough(job,[],candidate),/invalid or expired/);
 }
 const cfg=JSON.parse(props.get('GUEST_LINK'));cfg.expires=Date.now();props.set('GUEST_LINK',JSON.stringify(cfg));
 assert.throws(()=>ctx.walkthroughStart(token),/invalid or expired/);
 props.delete('GUEST_LINK');
 assert.throws(()=>ctx.walkthroughStart(token),/invalid or expired/);
});
test('valid link returns one unit and denies unrelated unit and job operations before I/O',()=>{
 const {ctx}=setup();
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.walkthroughStart(token))),{job,units:[unit]});
 assert.throws(()=>ctx.beginMedia({...m,address:other.address},token),/invalid or expired/);
 assert.throws(()=>ctx.recordArea({...m,unit:'B'},token),/invalid or expired/);
 assert.throws(()=>ctx.finishWalkthrough('f'.repeat(32),[],token),/invalid or expired/);
});
test('guest reservations are bounded, and retry never charges twice',()=>{
 const {ctx,props}=setup(),g=ctx.guestGate_(token);
 for(let i=0;i<10;i++)ctx.guestReserve_(g,{...m,key:i.toString(16).padStart(32,'0')},true);
 ctx.guestReserve_(g,{...m,key:'0'.repeat(32)},true);
 assert.equal(JSON.parse(props.get('guestUsage.'+job)).files.length,10);
 assert.throws(()=>ctx.guestReserve_(g,m,true),/media limit/);
 for(let i=1;i<24;i++)ctx.guestReserve_(g,{...m,area:i.toString(16).padStart(32,'0')},false);
 assert.throws(()=>ctx.guestReserve_(g,{...m,area:'c'.repeat(32)},false),/24 areas/);
});
test('owner configuration stays private even if a guest token is supplied',()=>{
 const {ctx}=setup({},false);
 assert.throws(()=>ctx.walkthroughStart(token),/private owner test/);
 assert.throws(()=>ctx.doGet(),/private owner test/);
});

test('permanent bookmark makes separate, limited inspections without expiring the bookmark',()=>{
 const id='f'.repeat(32),{ctx,props}=setup({permanent:true,expires:null,id});
 const start=JSON.parse(JSON.stringify(ctx.walkthroughStart(token)));
 assert.deepEqual(start,{bookmark:id,units:[unit]});
 assert.throws(()=>ctx.guestNewInspection(other.id,token),/invalid or expired/);
 const first=ctx.guestNewInspection(unit.id,token).job,second=ctx.guestNewInspection(unit.id,token).job;
 assert.notEqual(first,second);
 assert.equal(ctx.guestJobScope_(ctx.guestGate_(token),first).job,first);
 assert.equal(ctx.guestJobScope_(ctx.guestGate_(token),second).job,second);
 assert.throws(()=>ctx.finishWalkthrough(job,[],token),/invalid or expired/);
 ctx.guestNewInspection(unit.id,token);ctx.guestNewInspection(unit.id,token);
 assert.throws(()=>ctx.guestNewInspection(unit.id,token),/limit/);
 props.delete('GUEST_LINK');
 assert.throws(()=>ctx.walkthroughStart(token),/invalid or expired/);
});

test('explicit roster scope exposes the authorized roster and locks each inspection to its chosen unit',()=>{
 const id='f'.repeat(32),{ctx}=setup({permanent:true,expires:null,id,allUnits:true});
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.walkthroughStart(token))).units,[unit,other]);
 assert.throws(()=>ctx.guestNewInspection('not-in-roster',token),/invalid or expired/);
 const jobA=ctx.guestNewInspection(unit.id,token).job, jobB=ctx.guestNewInspection(other.id,token).job;
 assert.equal(ctx.guestJobScope_(ctx.guestGate_(token),jobA).unit.id,unit.id);
 assert.equal(ctx.guestJobScope_(ctx.guestGate_(token),jobB).unit.id,other.id);
 assert.throws(()=>ctx.beginMedia({...m,job:jobB},token),/invalid or expired/);
 assert.throws(()=>ctx.recordArea({...m,job:jobA,address:other.address,unit:other.unit},token),/invalid or expired/);
});
