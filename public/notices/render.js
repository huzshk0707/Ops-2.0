// Oaktown-ops v0.5.6 (d1c01a3) · see docs/NOTICES-PARITY.md
'use strict';
const $ = id => document.getElementById(id);
const FIRM_BACKGROUND_DATA = './form-3877.png';
let data = { notices: [] };
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const asNum=v=>Number(String(v??'').replace(/[$,]/g,''));
const money=v=>{const n=asNum(v);return '$'+(Number.isFinite(n)?n:0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})};
const dateDisplay=v=>{if(!v)return '';const a=v.split('-');return a.length===3?Number(a[1])+'/'+Number(a[2])+'/'+a[0]:v};
const defaultNoticeOwner='Joe Burnett Jr. dba Oaktown Rental';
function chargeMarkup(r){return `<tr><td>${esc(dateDisplay(r.dueDate))}</td><td>${esc(r.category)}</td><td>${esc(r.description)}</td><td>${esc(r.status)}</td><td>${esc(money(r.amount))}</td><td>${esc(money(r.amountDue))}</td></tr>`;}
function tableMarkup(rows){return `<table class="statement"><colgroup><col><col><col><col><col><col></colgroup><thead><tr><th>Due Date</th><th>Category</th><th>Description</th><th>Status</th><th>Amount</th><th>Amount Due</th></tr></thead><tbody>${rows.map(chargeMarkup).join('')}</tbody></table>`;}
function noticePages(n){let total=n.charges.reduce((s,r)=>s+(asNum(r.amountDue)||0),0), t=money(total),rows=n.charges.length?n.charges:[];
let sender=esc(n.owner||defaultNoticeOwner)+'\nPo Box 7\nHillview, KY 40129';
let recipients=esc(formRecipient(n))+'\n'+esc(n.street||'PROPERTY ADDRESS REQUIRED')+'\n'+esc(n.cityline||'CITY, STATE ZIP REQUIRED');
let p1=`<article class="sheet"><div class="sheet-inner"><div class="sender">${sender}</div><div class="recipient">${recipients}</div><div class="overdue">Your account is past due</div><div class="notice-date">${esc(dateDisplay(n.noticeDate))}</div><div class="greeting">Dear Tenant(s) and all occupants,</div><div class="headline">7 DAY NOTICE PAY OR DELIVER POSSESSION</div><div class="letter"><p class="tight">Your payment for this month's rent that was due on the 1st has not been received. Please make your payment immediately in accordance with the terms and conditions of your Rental Agreement and avoid late payment credit reporting.</p><p>If rent and late charge are not received within 7 (SEVEN) days of this letter, YOU will unfortunately cause legal eviction action to be initiated and additional legal expenses will accrue. Eviction actions are reported to National Tenant Network and to credit bureaus. This notice is being delivered via U.S. Postal Service Certified Mail.</p><p class="certified">ONLY CERTIFIED FUNDS from a LOCAL BANK can be accepted after the 10th day.</p><p class="due-line">Please note that your account is currently due in the amount of <span class="highlight">${esc(t)}</span></p><p>If payment has not already been sent, please do so immediately to avoid receiving late fees, additional notices and a possible eviction.</p><p class="sincerely">Sincerely,</p><p class="signature">Thanks and have a great day! Leslie w/ Joe Burnett Jr. dba Oaktown Rentals</p></div><div class="statement-title">Current statement</div>${tableMarkup(rows.slice(0,1))}</div></article>`;
let rest=rows.slice(1), result=[p1];if(rest.length){for(let i=0;i<rest.length;i+=17){result.push(`<article class="sheet continuation"><div class="sheet-inner">${tableMarkup(rest.slice(i,i+17))}</div></article>`)}}return result;}
// The tenant message is extracted from the actual notice markup, not a
// separately maintained version of the letter. This keeps wording, date,
// total, salutation, and sign-off in sync with the printed notice.
function tenantMessageFromNotice(n) {
  const wrapper=document.createElement('div');
  wrapper.innerHTML=noticePages(n)[0];
  const recipient=wrapper.querySelector('.recipient');
  const fields=['.overdue','.notice-date','.greeting','.headline'];
  const parts=[recipient ? recipient.textContent.trim() : ''];
  for(const selector of fields) {
    const element=wrapper.querySelector(selector);
    if(element) parts.push(element.textContent.trim());
  }
  const paragraphs=wrapper.querySelectorAll('.letter p');
  for(const paragraph of paragraphs) parts.push(paragraph.textContent.replace(/\s+/g,' ').trim());
  return parts.filter(Boolean).join('\n\n');
}
function safeFirmSender(n){let v=(n.firmSender||'').trim();return v||String(n.owner||'').split(/\s+dba\s+/i)[0].trim();}
function formRecipient(n){let tenant=String(n.tenant||'').trim();if(!tenant)return 'TENANT NAME REQUIRED';return /\ball occupants\b/i.test(tenant)?tenant:tenant+' & All Occupants';}
function fitTextHTML(text,maxPt,minPt,widthPx,font){let px=maxPt*4/3;let ctx=document.createElement('canvas').getContext('2d');if(!ctx)return maxPt;for(let pt=maxPt;pt>=minPt;pt-=0.25){ctx.font=`${pt*4/3}px ${font}`;if(ctx.measureText(text).width<=widthPx)return pt;}return minPt;}
function formEntry(n,i){const sender=safeFirmSender(n);const person=n.tenant||'TENANT NAME REQUIRED';const street=n.street||'PROPERTY ADDRESS REQUIRED';const city=n.cityline||'CITY, STATE ZIP REQUIRED';const y=(162.4+i*47.9)*4/3;
const nameSize=fitTextHTML(person,11.5,8.25,276,'Times New Roman');const streetSize=fitTextHTML(street,11.5,8.25,276,'Times New Roman');const citySize=fitTextHTML(city,11.5,8.25,276,'Times New Roman');const senderSize=fitTextHTML(sender,11,9,166,'Arial');
return `<div class="firm-entry" style="top:${y.toFixed(2)}px"><div class="firm-sender" style="font-size:${(senderSize*4/3).toFixed(2)}px">${esc(sender)}\nPO Box 7\nHillview, KY 40129</div><div class="firm-address"><span style="font-size:${(nameSize*4/3).toFixed(2)}px">${esc(person)}</span><span style="font-size:${(streetSize*4/3).toFixed(2)}px">${esc(street)}</span><span style="font-size:${(citySize*4/3).toFixed(2)}px">${esc(city)}</span></div></div>`;}
function renderFirmPreview(){let out=[];for(let i=0;i<data.notices.length;i+=8){let ns=data.notices.slice(i,i+8);out.push(`<article class="firm-sheet" aria-label="PS Form 3877 sheet ${Math.floor(i/8)+1}"><img class="firm-template" src="${FIRM_BACKGROUND_DATA}" alt="">${ns.map((n,j)=>formEntry(n,j)).join('')}<div class="firm-piece-count">${ns.length}</div></article>`)}$('firmPages').innerHTML=out.join('');}
function safePropertyFilename(notice) {
  let base=String(notice.street||'Property').normalize('NFKC')
    .replace(/[<>:"\/\\|?*\u0000-\u001f\u007f]/g,' ')
    .replace(/\s+/g,' ').replace(/^\.+|\.+$/g,'').trim().slice(0,120);
  if(!base)base='Property';
  if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(base))base='Property '+base;
  if(/\.pdf$/i.test(base))base=base.slice(0,-4);
  return base.trim()||'Property';
}
async function createNoticePdf(notice) {
  if(typeof window.html2canvas!=='function'||!window.jspdf||typeof window.jspdf.jsPDF!=='function')
    throw new Error('Local PDF libraries did not load. Reload the page and try again.');
  const pdf=new window.jspdf.jsPDF({unit:'pt',format:[612,792],orientation:'portrait',compress:true});
  const sandbox=document.createElement('div');
  sandbox.id='pdf-export-root';
  document.body.appendChild(sandbox);
  try{
    if(document.fonts&&document.fonts.ready)await document.fonts.ready;
    const pages=noticePages(notice);
    for(let i=0;i<pages.length;i++){
      sandbox.innerHTML=pages[i];
      const sheet=sandbox.querySelector('.sheet');
      if(!sheet)throw new Error('Notice page '+(i+1)+' could not be rendered.');
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const canvas=await window.html2canvas(sheet,{
        backgroundColor:'#ffffff',scale:2,logging:false,
        scrollX:0,scrollY:0,useCORS:false,width:816,height:1056
      });
      if(canvas.width<816||canvas.height<1056)
        throw new Error('The PDF page was rendered incompletely.');
      if(i)pdf.addPage([612,792],'portrait');
      pdf.addImage(canvas.toDataURL('image/jpeg',0.95),'JPEG',0,0,612,792,undefined,'FAST');
      canvas.width=0;canvas.height=0;
    }
    return pdf.output('blob');
  }finally{
    sandbox.remove();
  }
}

async function createFirmPdf() {
  if(document.fonts?.ready)await document.fonts.ready;
  const pdf=new window.jspdf.jsPDF({unit:'pt',format:[792,612],orientation:'landscape',compress:true});
  const sheets=[...$('firmPages').querySelectorAll('.firm-sheet')];
  if(!sheets.length)throw Error('No Firm Book sheets available.');
  for(let i=0;i<sheets.length;i++){
   const image=sheets[i].querySelector('.firm-template');
   if(image?.decode)await image.decode();
   const canvas=await window.html2canvas(sheets[i],{backgroundColor:'#fff',scale:2,logging:false,
     scrollX:0,scrollY:0,useCORS:false,width:1056,height:816});
   if(canvas.width<1056||canvas.height<816)throw Error('Firm Book sheet '+(i+1)+' rendered incompletely.');
   if(i)pdf.addPage([792,612],'landscape');
   pdf.addImage(canvas.toDataURL('image/jpeg',0.96),'JPEG',0,0,792,612,undefined,'FAST');
   canvas.width=0;canvas.height=0;
  }
  return pdf.output('blob');
}

async function createBatchZip(notices, progress) {
      if(typeof window.JSZip!=='function')throw new Error('Local ZIP library did not load. Reload the page and retry.');
      const zip=new window.JSZip(),used=new Map();
      for(let i=0;i<notices.length;i++){
        const n=notices[i],name=safePropertyFilename(n),key=name.toLocaleLowerCase('en-US');
        const count=(used.get(key)||0)+1;
        used.set(key,count);
        let filename=name+(count===1?'':' ('+count+')')+'.pdf';
        let suffix=count;
        // Also protect against an actual address ending in the generated suffix.
        while (zip.file(filename)) filename=name+' ('+(++suffix)+').pdf';
        progress(i+1);
        const pdf=await createNoticePdf(n);
        zip.file(filename,pdf,{binary:true});
      }
      return zip.generateAsync({type:'blob',compression:'STORE'});
}

function preview(notices, mode) {
  data = { notices };
  $('firmPages').replaceChildren();
  $('printPages').replaceChildren();
  if (mode === 'firm') renderFirmPreview();
  else if (mode !== 'message') $('printPages').innerHTML = notices.flatMap(noticePages).join('');
  window.scrollTo(0,0);
  const pages = [...document.querySelectorAll('.firm-sheet,.sheet')];
  const overflow = pages.findIndex(page => {
    if (mode === 'firm') {
      return [...page.querySelectorAll('.firm-address span,.firm-sender')].some(line =>
        line.scrollWidth > line.clientWidth + 1 || line.offsetHeight > 49);
    }
    const inner = page.querySelector('.sheet-inner');
    return inner.scrollWidth > page.clientWidth || inner.querySelector('.statement').getBoundingClientRect().bottom >
      page.getBoundingClientRect().bottom;
  }) + 1;
  return {
    overflow,
    count: pages.length,
    message: tenantMessageFromNotice(notices[0]),
  };
}

window.noticeRenderer = Object.freeze({ preview, createBatchZip, createFirmPdf, createNoticePdf });
