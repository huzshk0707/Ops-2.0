// Oaktown-ops v0.5.6 (d1c01a3) · see docs/NOTICES-PARITY.md
const defaultNoticeOwner='Joe Burnett Jr. dba Oaktown Rental';
function cleanCourt(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid court record');
 const out={authorized:value.authorized===true,confirmed:value.confirmed===true};
 for(const key of ['reference','courtDate','courtTime','timezone','reminderDate','owner','notes']){
  const v=value[key]??'';if(typeof v!=='string'||v.length>(key==='notes'?4000:500))throw Error('Invalid court '+key);out[key]=v;
 }return out;
}
function cleanWorkspace(input){
 if(!input||typeof input!=='object'||!Array.isArray(input.notices)||input.notices.length<1||input.notices.length>250||!Array.isArray(input.properties)||input.properties.length>1000)throw Error('Invalid workspace');
 const text=(value,key,max=2000)=>{if(value===undefined||value===null)return '';if(typeof value!=='string'||value.length>max)throw Error('Invalid '+key);return value};
 const ids=new Set();
 const notices=input.notices.map(item=>{
  if(!item||typeof item!=='object')throw Error('Invalid notice');
  const n={};for(const key of ['id','tenant','street','cityline','owner','noticeDate','refNumber','firmSender'])n[key]=text(item[key],key);
  if(!n.id||ids.has(n.id))throw Error('Missing or duplicate notice ID');ids.add(n.id);
  if(item.sourcePropertyId!==undefined)n.sourcePropertyId=text(item.sourcePropertyId,'sourcePropertyId',200);
  if(!Array.isArray(item.charges)||item.charges.length>200)throw Error('Invalid charges');
  const rowIds=new Set();n.charges=item.charges.map(row=>{if(!row||typeof row!=='object')throw Error('Invalid charge');const r={};for(const key of ['id','dueDate','category','description','status'])r[key]=text(row[key],key);if(!r.id||rowIds.has(r.id))throw Error('Invalid charge ID');rowIds.add(r.id);for(const key of ['amount','amountDue']){const v=row[key]??'';if(typeof v!=='string'&&!(typeof v==='number'&&Number.isFinite(v)))throw Error('Invalid '+key);r[key]=v;}return r});
  n.court=cleanCourt(item.court||{});return n;
 });
 const propertyIds=new Set();const properties=input.properties.map(item=>{if(!item||typeof item!=='object')throw Error('Invalid property');const p={};for(const key of ['id','street','cityline','owner'])p[key]=text(item[key],key);if(!p.id||propertyIds.has(p.id))throw Error('Invalid property ID');propertyIds.add(p.id);return p});
 return {notices,properties,selected:ids.has(input.selected)?input.selected:notices[0].id};
}
function safeFirmSender(n){let v=(n.firmSender||'').trim();return v||String(n.owner||'').split(/\s+dba\s+/i)[0].trim();}
function safePropertyFilename(notice) {
  let base=String(notice.street||'Property').normalize('NFKC')
    .replace(/[<>:"\/\\|?*\u0000-\u001f\u007f]/g,' ')
    .replace(/\s+/g,' ').replace(/^\.+|\.+$/g,'').trim().slice(0,120);
  if(!base)base='Property';
  if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(base))base='Property '+base;
  if(/\.pdf$/i.test(base))base=base.slice(0,-4);
  return base.trim()||'Property';
}
export { cleanWorkspace, safeFirmSender, safePropertyFilename, defaultNoticeOwner };
