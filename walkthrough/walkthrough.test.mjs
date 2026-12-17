import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

const html=readFileSync(new URL('./Index.html',import.meta.url),'utf8');
const source=html.split('<script>')[1].split('</script>')[0].replace(/\nboot\(\);\s*$/,'');
const server=readFileSync(new URL('./Code.gs',import.meta.url),'utf8');
const key='a'.repeat(32),job='b'.repeat(32),area='c'.repeat(32);
function app(extra={}){
  const els={},saved=new Map();
  const get=id=>els[id]??=( {id,style:{},classList:{toggle(){}},addEventListener(){},querySelector(){return null},showModal(){this.open=true},close(){this.open=false}} );
  const context=vm.createContext({window:{scrollTo(){}},document:{getElementById:get,addEventListener(){},querySelectorAll:()=>[],querySelector:()=>null},
    localStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)},crypto:webcrypto,URL,Blob,console,setTimeout:fn=>fn(),clearTimeout(){},...extra});
  const run=code=>vm.runInContext(code,context);
  run(source);return {run,els,saved,context}
}
function backend(config={}){
 const memory=new Map(),ctx=vm.createContext({
   Session:{getActiveUser:()=>({getEmail:()=>'owner'}),getEffectiveUser:()=>({getEmail:()=>'owner'})},
   PropertiesService:{getUserProperties:()=>({getProperty:k=>memory.get(k),setProperty:(k,v)=>memory.set(k,v),deleteProperty:k=>memory.delete(k)})},
   LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},...config
 });
 const run=s=>vm.runInContext(s,ctx);
 run(server.replace('/*CONFIG*/null/*END_CONFIG*/',"{sheet:'sample',folder:'sample',units:[{}]}"));
 return {run,ctx,memory}
}
test('three beds, two baths, common rooms, half bath and studio',()=>{
 const {run}=app();
 assert.deepEqual([...run('areaNames(3,2)')],['Living room','Kitchen','Bedroom 1','Bedroom 2','Bedroom 3','Bathroom 1','Bathroom 2']);
 assert.equal(run('areaNames(0,1).length'),3);
 assert.equal(run('areaNames(1,1.5).at(-1)'),'Half bath')
});
test('unit search and saved layout isolate units on the same street',async()=>{
 const {run,els}=app();await run('boot()');run("query='Sample #B';results()");
 assert.match(els.results.innerHTML,/Unit B/);assert.doesNotMatch(els.results.innerHTML,/Unit A/);
 run("selectUnit('example3');$('begin').onclick()");
 assert.equal(run('session.rooms.length'),7);
 assert.equal(run("pending('example2')"),undefined);
 assert.equal(run("state.layouts['example3'].bed"),3);
 run("insertArea('Hallway');insertArea('hallway')");
 assert.equal(run('session.rooms.length'),8);assert.equal(run('room.name'),'Hallway');
 run("insertArea('Exterior');room.note='Door';draft();state.jobs=[];restore()");
 assert.equal(run('state.jobs[0].rooms.at(-1).note'),'Door');
 assert.equal(run('state.page.r===room.id'),true)
});
test('a missing file cannot be marked saved or finished',async()=>{
 const {run}=app();await run('boot()');run("selectUnit('example3');$('begin').onclick();openRoom(session.rooms[0])");
 await run('finishRoom()');assert.equal(run('room.status'),'pending');
 await run('complete()');assert.equal(run('session.finished'),undefined);
 run("room.files.push({name:'gone.mov',size:5,id:'x'});draft()");
 await run("finishRoom()");assert.equal(run("room.status"),"draft");
 assert.equal(run('doneCount(session)'),0)
});
test('device rehearsal supports notes, next area, review and reopen without sending',async()=>{
 const {run}=app();await run('boot()');run("selectUnit('example2');$('begin').onclick();openRoom(session.rooms[0]);room.files=[{id:'x',name:'a.mov',size:3}];room.note='Watch door';draft();tempFiles.set('x',new Blob(['abc']))");
 await run("finishRoom()");assert.equal(run("room.name"),'Kitchen');
 await run("(async()=>{while(room)await finishRoom(true)})()");
 assert.equal(run("screen"),'review');await run('complete()');assert.ok(run("session.finished"));
 run("restore();overview(state.jobs[0])");assert.equal(run("screen"),'review');assert.equal(run("session.rooms[0].note"),'Watch door')
});
test('movie and HEIC accepted, empty or oversized files rejected, text escaped',()=>{
 const {run}=app();
 for(const name of ['a.MOV','a.heic','a.mp4'])assert.equal(run("validateFile({name:'"+name+"',size:1073741824,type:''})"),'');
 assert.ok(run("validateFile({size:0})"));assert.ok(run('validateFile({size:1073741825})'));
 assert.ok(!run("esc('<img src=x>')").includes('<'))
});
test('3 MiB chunks resume at the server offset after losing a response',async()=>{
 const {run}=app({FileReader:class{readAsDataURL(blob){this.result='bytes,'+blob.size;this.onload()}}});
 await run("boot()");
 run(`selectUnit('example3');$('begin').onclick();openRoom(session.rooms[0]);
   const file={id:'clip',size:3145733}, mock=new Blob([new Uint8Array(file.size)]);
   let resume=0,steps=[];google={script:{get run(){let ok,fail;return {
     withSuccessHandler(o){ok=o;return this},withFailureHandler(f){fail=f;return this},
     beginMedia(){ok({next:resume})},putMedia(id,offset,data){steps.push([offset,Number(data)]);if(!resume){resume=3145728;fail(Error('lost reply'))}else ok({id:'stored',size:file.size})}
   }}}};`);
 await run("uploadFile(session,room,file,mock,()=>{})");
 assert.equal(run('JSON.stringify(steps)'),"[[0,3145728],[3145728,5]]");assert.equal(run('file.remote'),'stored')
});
test('private configuration required and owner enforced',()=>{
 const {run}=backend();run('guard_()');assert.throws(()=>run("Session.getActiveUser=()=>({getEmail:()=>''});guard_()"),/private owner/);
 assert.match(server,/\/\*CONFIG\*\/null/);assert.ok(!html.includes('docs.google.com/spreadsheets'))
});
test('Drive reply validates range, size, case and folder',()=>{
 const {run,ctx}=backend();ctx.info={id:'file',key,area,job,size:5,folder:'safe'};
 ctx.item={id:'file',parents:['safe'],appProperties:{clip:key,area,walk:job},size:'5'};
 assert.equal(run("reply_({getResponseCode:()=>308,getAllHeaders:()=>({range:'bytes=0-3'})},info).next"),4);
 assert.equal(run("confirm_(item,info).id"),'file');
 for(const bad of ["{size:'4'}","{parents:['wrong']}","{appProperties:{}}","{trashed:true}"])
 assert.throws(()=>run('confirm_({...item,...'+bad+'},info)'))
});
test('a retried tracker write is idempotent and completion checks revisions',()=>{
 const {run,ctx}=backend();const rows=[];ctx.m={job,area,name:'Bedroom 1',bed:3,bath:2,address:'Test Home',city:'Sample',unit:'A',rev:1,note:'=unsafe',files:[{id:'clip',key}],skipped:false};
 ctx.rows=rows;ctx.SpreadsheetApp={flush(){}};
 run(`tab_=()=>({getLastRow:()=>rows.length+1,getMaxRows:()=>99,getRange(n,c){return {setNumberFormat(){},setValues(v){rows[n-2]=v[0].map(x=>typeof x==='string'?x.replace(/^'/,''):x)},getValues:()=>[rows[n-2]]}},getRangeList(){return {setValue(t){rows[0][10]=t}}}});
 rows_=()=>rows.map((v,i)=>({v,row:i+2}));place_=()=>({getId:()=>'folder',getUrl:()=>'folder-url'});
 lookup_=()=>({id:'clip',size:'3',parents:['folder'],appProperties:{clip:m.files[0].key,walk:m.job,area:m.area}});`);
 assert.ok(run("recordArea(m).ok"));assert.ok(run("recordArea(m).ok"));assert.equal(rows.length,1);
 assert.equal(run('safeCell_(m.note)'),"'=unsafe");
 assert.throws(()=>run('finishWalkthrough(m.job,[{area:m.area,rev:2}])'));
 assert.ok(run('finishWalkthrough(m.job,[{area:m.area,rev:1}]).ok'));
 assert.throws(()=>run('recordArea(m)'),/finished/)
})
