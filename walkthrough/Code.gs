// Standalone Apps Script. Deploy "Execute as me" and "Only myself" for owner testing.
// Put configuration ONLY in the private project, never in the source repository.
const SETTINGS = /*CONFIG*/null/*END_CONFIG*/;
const AREAS = ['Timestamp','Property Address','Room / Area','Walkthrough Videos & Photos','Damage / Notes','Property Drive Folder','Walkthrough ID','Area ID','Revision','Area state','Finished at','Bedrooms','Bathrooms','Original filenames','Unit','City'];
const api_ = 'https://www.googleapis.com/';
function ensure_(test, message) { if (!test) throw new Error(message); }
// Leave false in the owner project. Turn on only in a separate guest project.
const GUEST_MODE = false;
const GUEST_DENIED = 'This inspection link is invalid or expired. Ask Oaktown Rentals for a new one.';
function guestGate_(token) {
  ensure_(typeof token==='string' && /^[a-f0-9]{64}$/.test(token),GUEST_DENIED);
  const raw=PropertiesService.getScriptProperties().getProperty('GUEST_LINK');
  let grant;
  try { grant=JSON.parse(raw||'null'); } catch (_) {}
  const now=Date.now();
  ensure_(grant && typeof grant.hash==='string' && /^[a-f0-9]{64}$/.test(grant.hash) &&
    ((grant.permanent===true && grant.expires===null && typeof grant.id==='string' && /^[a-f0-9]{32}$/.test(grant.id)) ||
     (Number.isSafeInteger(grant.expires) && grant.expires>now && grant.expires<=now+259200000 &&
      typeof grant.job==='string' && /^[a-f0-9]{32}$/.test(grant.job))),GUEST_DENIED);
  const hex=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token)
    .map(b=>(b&255).toString(16).padStart(2,'0')).join('');
  let different=0;
  for(let i=0;i<64;i++)different|=hex.charCodeAt(i)^grant.hash.charCodeAt(i);
  ensure_(!different,GUEST_DENIED);
  const unit=SETTINGS?.units?.find(u=>u.id===grant.unitId);
  ensure_(unit && SETTINGS.sheet && SETTINGS.folder,GUEST_DENIED);
  // Full roster is explicit and is available only after a valid permanent key.
  return grant.permanent===true?{permanent:true,id:grant.id,unit,units:grant.allUnits===true?SETTINGS.units:[unit]}:{job:grant.job,unit};
}
function guard_(token) {
  if(GUEST_MODE)return guestGate_(token);
  const who = Session.getActiveUser().getEmail();
  ensure_(who && who === Session.getEffectiveUser().getEmail(), 'This is a private owner test.');
  ensure_(SETTINGS && SETTINGS.sheet && SETTINGS.folder && SETTINGS.units?.length,'Set the private tracker, folder and roster before using this app.');
}
function doGet() {
  if(!GUEST_MODE)guard_();
  const page=HtmlService.createHtmlOutputFromFile('Index');
  if(GUEST_MODE)page.setContent(page.getContent().replace('const guestMode=false;', 'const guestMode=true;'));
  return page.setTitle('Oaktown Walkthroughs')
    .addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover');
}
function walkthroughStart(token) {
  const grant=guard_(token);
  if(grant){
    const result={units:(grant.units||[grant.unit]).map(({id,address,unit,city,bed,bath})=>({id,address,unit,city,bed,bath}))};
    return grant.permanent?Object.assign(result,{bookmark:grant.id}):Object.assign(result,{job:grant.job});
  }
  const root=DriveApp.getFolderById(SETTINGS.folder);
  ensure_(!root.isTrashed(),'The inspection folder is in Trash.');
  const sheet=SpreadsheetApp.openById(SETTINGS.sheet).getSheetByName('Walkthroughs');
  const units=SETTINGS.units.map(u=>Object.assign({},u));
  if(sheet && sheet.getLastRow()>1 && sheet.getRange(1,1,1,AREAS.length).getValues()[0].every((v,i)=>v===AREAS[i])){
    const known=new Map(units.map(u=>[location_(u),u]));
    const rows=sheet.getRange(2,1,sheet.getLastRow()-1,AREAS.length).getValues();
    for(const row of rows){
      const u=known.get(String(row[1])),bed=row[11],bath=row[12];
      if(u && String(row[14])===u.unit && Number.isInteger(bed) && bed>=0 && bed<=30 &&
          typeof bath==='number' && Number.isInteger(bath*2) && bath>=0 && bath<=30)Object.assign(u,{bed,bath});
    }
  }
  return {units};
}
function guestJobs_(grant) {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('guestJobs.'+grant.id)||'[]');
}
function guestNewInspection(unitId,token) {
  ensure_(GUEST_MODE,GUEST_DENIED);
  const grant=guestGate_(token);
  ensure_(grant.permanent && typeof unitId==='string' && grant.units.some(u=>u.id===unitId),GUEST_DENIED);
  return locked_(()=>{
    const props=PropertiesService.getScriptProperties(), jobs=guestJobs_(grant), now=Date.now(),
      active=jobs.filter(x=>x[1]>now);
    ensure_(active.length<30 && active.filter(x=>x[1]-604800000>now-86400000).length<4,'This bookmark has reached its new-inspection limit for now.');
    for(const [job,end] of jobs)if(end<=now){
      const usageKey='guestUsage.'+job;
      const use=JSON.parse(props.getProperty(usageKey)||'null');
      if(use)for(const file of use.files)PropertiesService.getUserProperties().deleteProperty('upload.'+file[0]);
      props.deleteProperty(usageKey);
    }
    const job=key_(Utilities.getUuid().toLowerCase().replace(/-/g,''));
    active.push([job,now+604800000,unitId]);
    props.setProperty('guestJobs.'+grant.id,JSON.stringify(active));
    return {job};
  });
}
function guestJobScope_(grant,job){
  if(!grant)return grant;
  if(!grant.permanent){ensure_(job===grant.job,GUEST_DENIED);return grant;}
  const match=guestJobs_(grant).find(x=>x[0]===job && x[1]>Date.now());
  const unit=match && grant.units.find(u=>u.id===(match[2]||grant.unit.id));
  ensure_(unit,GUEST_DENIED);
  return {job,unit};
}
function guestScope_(grant,m){
  if(!grant)return grant;
  const scoped=guestJobScope_(grant,m.job),u=scoped.unit;
  ensure_(m.address===u.address && m.unit===u.unit && m.city===u.city,GUEST_DENIED);
  return scoped;
}
// Call under the script lock. A retry reuses its reservation, including after tracker confirmation.
function guestReserve_(grant,m,file){
  if(!grant)return;
  const props=PropertiesService.getScriptProperties(), key='guestUsage.'+grant.job;
  const use=JSON.parse(props.getProperty(key)||'{"areas":[],"files":[]}');
  if(!use.areas.includes(m.area)){
    ensure_(use.areas.length<24,'This link allows up to 24 areas.');
    use.areas.push(m.area);
  }
  if(file){
    const known=use.files.find(x=>x[0]===m.key);
    if(known)ensure_(known[1]===m.area&&known[2]===m.size,'File selection changed.');
    else{
      ensure_(use.files.length<40 && use.files.filter(x=>x[1]===m.area).length<10 &&
        use.files.reduce((n,x)=>n+x[2],0)+m.size<=3221225472,'This inspection link reached its media limit.');
      use.files.push([m.key,m.area,m.size]);
    }
  }
  props.setProperty(key,JSON.stringify(use));
}
function locked_(fn) {
  const lock=LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function key_(k) {
  ensure_(typeof k==='string' && /^[a-f0-9-]{32,36}$/i.test(k),'Invalid walkthrough identifier.');
  return k;
}
function text_(s,max,optional) {
  ensure_(typeof s==='string' && s.length<=max && (optional || s.trim()), 'Check the area, property or note.');
  return s.trim();
}
function name_(s) { return s.replace(/[\/\\:*?"<>|\x00-\x1f]/g,'-').trim(); }
function check_(m) {
  key_(m.job); key_(m.area);
  text_(m.address,110); text_(m.unit,38,true); text_(m.city,60,true); text_(m.name,56); text_(m.note,3000,true);
  ensure_(Number.isInteger(m.bed) && m.bed>=0 && m.bed<=30 && Number.isInteger(m.bath*2) && m.bath>=0 && m.bath<=30,'Check room counts.');
}
function location_(m) { return name_(m.address+(m.unit?' - Unit '+m.unit:'')); }
function place_(m) {
  const root=DriveApp.getFolderById(SETTINGS.folder);
  ensure_(!root.isTrashed(),'The inspection folder is in Trash.');
  const name=location_(m), existing=root.getFoldersByName(name);
  if(!existing.hasNext())return root.createFolder(name);
  const folder=existing.next();
  ensure_(!existing.hasNext(),'More than one folder has this address. Resolve the duplicate before uploading.');
  return folder;
}
function drive_(url,method,headers,body,contentType) {
  ensure_(url.startsWith(api_+'upload/drive/v3/files?')||url.startsWith(api_+'drive/v3/files/'),'Invalid Drive endpoint.');
  const options={method,followRedirects:false,muteHttpExceptions:true,headers:Object.assign({},headers,{Authorization:'Bearer '+ScriptApp.getOAuthToken()})};
  if(body!=null)options.payload=body;
  if(contentType)options.contentType=contentType;
  try{return UrlFetchApp.fetch(url,options)}
  catch(e){throw new Error('Could not reach Drive. Keep the original and retry.')}
}
function header_(res,key) {
  const h=res.getAllHeaders(),k=Object.keys(h).find(k=>k.toLowerCase()===key.toLowerCase());
  return k?String(h[k]):'';
}
function safeResponse_(r) {
  ensure_([200,201].includes(r.getResponseCode()),'Drive could not complete the request ('+r.getResponseCode()+'). Check access and available storage.');
  return JSON.parse(r.getContentText());
}
function load_(key) {
  return JSON.parse(PropertiesService.getUserProperties().getProperty('upload.'+key_(key))||'null');
}
function store_(key,x) {
  PropertiesService.getUserProperties().setProperty('upload.'+key_(key),JSON.stringify(x));
}
function confirm_(item,x) {
  ensure_(item.id===x.id && item.trashed!==true && Number(item.size)===x.size && item.parents?.includes(x.folder),'Drive could not verify the file and folder.');
  ensure_(item.appProperties?.walk===x.job && item.appProperties?.area===x.area && item.appProperties?.clip===x.key,'This clip belongs to another room.');
  return {id:item.id,size:x.size};
}
function fields_(){return 'id,size,parents,appProperties,trashed,description';}
function lookup_(id) {
  ensure_(typeof id==='string'&&/^[a-zA-Z0-9_-]{10,155}$/.test(id),'Invalid Drive reference.');
  const r=drive_(api_+'drive/v3/files/'+id+'?fields='+encodeURIComponent(fields_()),'get',{});
  return r.getResponseCode()===404?null:safeResponse_(r);
}
function reply_(response,x) {
  const code=response.getResponseCode();
  if(code===308){
    const match=header_(response,'Range').match(/(?:bytes=)?0-(\d+)/i);
    x.next=match?Number(match[1])+1:0;store_(x.key,x);
    return {next:x.next};
  }
  if(code===404||code===410){
    const item=lookup_(x.id);
    if(item)return confirm_(item,x);
    x.url=null;x.next=0;store_(x.key,x);
    throw new Error('The temporary upload expired. Retry to start from the original.');
  }
  const result=confirm_(safeResponse_(response),x);
  x.done=true;delete x.url;store_(x.key,x);
  return result;
}
function beginMedia(m,token) {
  const auth=guard_(token);check_(m);key_(m.key);const grant=guestScope_(auth,m);
  ensure_(Number.isSafeInteger(m.size) && m.size>0 && m.size<=1073741824,'Select a file up to 1 GB.');
  const original=text_(m.filename,180);
  const mime=/^(?:video|image)\/[a-zA-Z0-9.+_-]+$/.test(m.type)?m.type:'application/octet-stream';
  ensure_(mime!=='application/octet-stream'||/\.(heic|heif|jpeg|jpg|png|webp|gif|avif|mp4|m4v|mov|webm|3gp|mkv|avi)$/i.test(original),'Choose a video or a photo.');
  return locked_(()=>{
    guestReserve_(grant,m,true);
    let x=load_(m.key);
    if(x){
      ensure_(x.job===m.job && x.area===m.area && x.size===m.size && x.label===location_(m) && x.original===original,'File selection changed.');
      if(x.done)return {id:x.id,size:x.size};
      if(x.url)return reply_(drive_(x.url,'put',{'Content-Range':'bytes */'+x.size},'',x.mime),x);
    }else{
      const folder=place_(m),id=safeResponse_(drive_(api_+'drive/v3/files/generateIds?count=1&space=drive','get',{})).ids[0];
      const extension=original.match(/\.[a-z0-9]{1,8}$/i)?.[0]||'';
      const stamp=Utilities.formatDate(new Date(),'America/New_York','yyyy-MM-dd_HHmmss');
      x={id,key:m.key,job:m.job,area:m.area,size:m.size,folder:folder.getId(),label:location_(m),original,mime,
         name:name_(m.name)+'_'+stamp+'_'+m.key.slice(0,8)+extension,next:0};
    }
    const metadata={id:x.id,name:x.name,description:original,parents:[x.folder],mimeType:x.mime,appProperties:{walk:x.job,area:x.area,clip:x.key}};
    const r=drive_(api_+'upload/drive/v3/files?uploadType=resumable&fields='+encodeURIComponent(fields_()),'post',
      {'X-Upload-Content-Type':x.mime,'X-Upload-Content-Length':String(x.size)},JSON.stringify(metadata),'application/json; charset=UTF-8');
    ensure_(r.getResponseCode()===200,'Drive refused the upload session ('+r.getResponseCode()+'). Check Drive API access.');
    x.url=header_(r,'Location');
    ensure_(x.url.startsWith(api_+'upload/drive/v3/files?'),'Missing Drive upload session.');
    store_(m.key,x);return {next:0};
  });
}
function putMedia(key,offset,base64,token) {
  const grant=guard_(token);key_(key);
  ensure_(typeof base64==='string' && base64.length<=4194304,'Invalid chunk.');
  return locked_(()=>{
    const x=load_(key);ensure_(x,'Restart this upload.');
    if(grant){const scoped=guestJobScope_(grant,x.job);ensure_(x.label===location_(scoped.unit),GUEST_DENIED);}
    if(x.done)return {id:x.id,size:x.size};
    ensure_(x.url && offset===x.next,'Resume this upload to check the last saved byte.');
    const data=Utilities.base64Decode(base64),end=offset+data.length;
    ensure_(data.length>0&&end<=x.size&&(end===x.size||data.length%262144===0),'Invalid transfer range.');
    return reply_(drive_(x.url,'put',{'Content-Range':'bytes '+offset+'-'+(end-1)+'/'+x.size},data,x.mime),x);
  });
}
function tab_() {
  const book=SpreadsheetApp.openById(SETTINGS.sheet);
  let sheet=book.getSheetByName('Walkthroughs');
  if(!sheet){sheet=book.insertSheet('Walkthroughs');sheet.getRange(1,1,1,AREAS.length).setValues([AREAS]).setBackground('#103f34').setFontColor('white').setFontWeight('bold');sheet.setFrozenRows(1);sheet.setColumnWidths(1,6,220)}
  ensure_(sheet.getRange(1,1,1,AREAS.length).getValues()[0].every((x,i)=>x===AREAS[i]),'The Walkthroughs headers do not match. No changes made to existing rows.');
  return sheet;
}
function rows_(sheet,job){
  if(sheet.getLastRow()<2)return [];
  return sheet.getRange(2,1,sheet.getLastRow()-1,AREAS.length).getValues().map((v,i)=>({row:i+2,v})).filter(a=>a.v[6]===job);
}
function safeCell_(s){return /^[\s]*[=+@-]/.test(s)?"'"+s:s;}
function recordArea(m,token) {
  const auth=guard_(token);check_(m);const grant=guestScope_(auth,m);
  ensure_(typeof m.skipped==='boolean'&&Array.isArray(m.files)&&m.files.length<=10&&(m.skipped?(!m.files.length&&!m.note):m.files.length>0),'Check the room media.');
  ensure_(Number.isInteger(m.rev)&&m.rev>0,'Missing revision.');
  return locked_(()=>{
    guestReserve_(grant,m,false);
    const sheet=tab_(),rows=rows_(sheet,m.job),prev=rows.find(a=>a.v[7]===m.area);
    ensure_(!rows.some(a=>a.v[10]),'This walkthrough is already finished.');
    ensure_(rows.every(a=>a.v[1]===location_(m)&&String(a.v[14])===m.unit&&String(a.v[15])===m.city),'Wrong unit for this walkthrough.');
    const folder=place_(m),links=[],names=[];
    for(const file of m.files){
      const item=lookup_(file.id);
      ensure_(item&&Number(item.size)>0,'A file is missing from Drive.');
      confirm_(item,{id:file.id,job:m.job,area:m.area,key:key_(file.key),size:Number(item.size),folder:folder.getId()});
      const link='https://drive.google.com/open?id='+item.id;
      ensure_(!links.includes(link),'Duplicate attachment.');
      links.push(link);names.push(item.description||'')
    }
    const row=[new Date(),location_(m),m.name,links.join(', '),m.note,folder.getUrl(),m.job,m.area,m.rev,m.skipped?'N/A':'Uploaded','',m.bed,m.bath,names.join('\n'),m.unit,m.city];
    if(prev&&prev.v[8]===m.rev){
      ensure_([1,2,3,4,9,11,12,14,15].every(i=>String(row[i])===String(prev.v[i])),'A newer version is in the tracker. Check before editing.');
      return {ok:true};
    }
    ensure_(m.rev===(prev?Number(prev.v[8])+1:1),'Room revision changed.');
    const n=prev?prev.row:sheet.getLastRow()+1;
    if(n>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),100);
    sheet.getRange(n,15,1,2).setNumberFormat('@');
    sheet.getRange(n,2,1,5).setNumberFormat('@');
    sheet.getRange(n,1,1,row.length).setValues([row.map(x=>typeof x==='string'?safeCell_(x):x)]);
    SpreadsheetApp.flush();
    const check=sheet.getRange(n,1,1,row.length).getValues()[0];
    ensure_([3,6,7,8,9].every(i=>check[i]===row[i]),'The tracker did not confirm this entry.');
    for(const file of m.files)PropertiesService.getUserProperties().deleteProperty('upload.'+file.key);
    return {ok:true};
  });
}
function finishWalkthrough(job,items,token){
  const grant=guard_(token);key_(job);
  guestJobScope_(grant,job);
  return locked_(()=>{
    const sheet=tab_(),rows=rows_(sheet,job);
    ensure_(Array.isArray(items)&&items.length===rows.length&&rows.some(a=>a.v[9]==='Uploaded')&&
      rows.every(a=>items.some(i=>i.area===a.v[7]&&i.rev===a.v[8])),'Review each room before finishing.');
    const missing=rows.filter(a=>!a.v[10]).map(a=>'K'+a.row);
    if(missing.length)sheet.getRangeList(missing).setValue(new Date());
    SpreadsheetApp.flush();
    return {ok:rows_(sheet,job).every(a=>!!a.v[10])};
  })
}
