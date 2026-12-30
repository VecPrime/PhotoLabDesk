"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const STATUS=["Received","In Progress","Ready for Pickup","Given/Completed"];
const SIZES=["3.5×5","4×6","5×7","6×8","8×10","8×12","10×15","11×14","11×17","12×16","12×18","13×19","16×20","16×24","18×24","20×30","24×36"];
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const nice=d=>/^\d{4}-\d\d-\d\d$/.test(d)?new Date(d+"T12:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"—";
const number=(y,s)=>y+"-"+String(s).padStart(3,"0");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const BRANCHES=["Horizon - Port of Spain","Horizon - Valpark","Horizon - South","Horizon - Tobago"];
const MAX_PHOTOS=15;
const CONSULTANTS=["Annicia","Nicole","Angelique","Desiree"];
const FRAMING=["consultant","photosSent","finished","frame","frameNo","glazing","matColour","matSize"];
const balanceOf=o=>Math.round(((+o.cost||0)-(+o.deposit||0))*100)/100;
/* orders from before 2.1.0: before/after become one list, and a branch typed as the name moves to Branch */
function upgradeOrder(o){
  const {before,after,...rest}=o;
  const list=v=>(Array.isArray(v)?v:[v]).filter(r=>typeof r==="string"&&r);
  let name=String(o.name||""),branch=String(o.branch||"");
  const old=name==="Horizon - POS"?BRANCHES[0]:name;
  if(!branch&&BRANCHES.includes(old)){branch=old;name=""}
  /* photos gained their own size and copies in 2.2.0; blank means "same as the order" */
  const photos=(o.photos||[...list(before),...list(after)]).map(p=>typeof p==="string"?{ref:p,size:"",cw:"",ch:"",qty:""}:p).filter(p=>p&&p.ref);
  const framing=Object.fromEntries([...FRAMING,"email"].map(k=>[k,String(o[k]??"")]));
  return{...rest,...framing,deposit:+o.deposit||0,name,branch,photos,qty:o.qty||1,paper:o.paper==="canvas"?"canvas":"photo",restore:String(o.restore||""),scan:o.scan==="yes"?"yes":"",due:String(o.due||""),manualCost:o.manualCost??true};
}
const SAMPLES=[
 [1,"Alicia Mohammed","(555) 201-4417","Photo Restoration","5×7",45,"2027-01-04","2027-01-11",3,"Wedding portrait. Repair creases and lower-left tear. Matte finish."],
 [2,"Kevin Charles","(555) 348-9021","Photo Printing","4×6",18,"2027-01-05","",2,"30 holiday prints, glossy."],
 [3,"Priya Ramdeen","(555) 672-1180","Print + Restoration","8×10",85,"2027-01-08","",1,"Grandfather's service photo. Remove water stains. Customer wants it framed, black frame."],
 [4,"Marcus Joseph","(555) 915-3306","Photo Restoration","11×14",120,"2027-01-12","",1,"Heavy fading. Restore tones, keep a natural sepia look."],
 [5,"Natalie Baptiste","(555) 430-7754","Print + Restoration","16×20",160,"2027-01-15","",0,"Family group. Lustre paper. Call before printing."]
].map(([seq,name,phone,service,size,cost,received,given,status,notes])=>({year:2027,seq,name,phone,service,size,cw:"",ch:"",cost,received,given,status,notes,branch:BRANCHES[(seq-1)%4],photos:status?["sample:"+seq+":b","sample:"+seq+":a"]:["sample:"+seq+":b"],sample:true}));

/* Drawn example photos, so samples take no storage */
const art={};
function sampleArt(ref){
  if(art[ref])return art[ref];
  const [,n,k]=ref.split(":"),c=document.createElement("canvas");c.width=600;c.height=450;
  const x=c.getContext("2d"),h=[18,200,95,32,265][(n-1)%5];
  const g=x.createLinearGradient(0,0,0,450);g.addColorStop(0,`hsl(${h+180} 55% 75%)`);g.addColorStop(1,`hsl(${h} 45% 45%)`);x.fillStyle=g;x.fillRect(0,0,600,450);
  const person=(px,s,col)=>{x.fillStyle=col;x.beginPath();x.ellipse(px,450,80*s,190*s,0,Math.PI,0);x.fill();x.fillStyle="#e3b08c";x.beginPath();x.arc(px,450-235*s,50*s,0,7);x.fill();x.fillStyle="#35241c";x.beginPath();x.arc(px,450-250*s,52*s,Math.PI,0);x.fill()};
  person(210,1,`hsl(${h+90} 40% 28%)`);person(390,.85,`hsl(${h+220} 45% 35%)`);
  if(k==="b"){
    const d=x.getImageData(0,0,600,450),p=d.data;let r=+n*997;const rnd=()=>(r=(r*16807)%2147483647)/2147483647;
    for(let i=0;i<p.length;i+=4){const l=.3*p[i]+.6*p[i+1]+.1*p[i+2],z=(rnd()-.5)*34;p[i]=l*.62+82+z;p[i+1]=l*.55+70+z;p[i+2]=l*.45+52+z}
    x.putImageData(d,0,0);x.strokeStyle="rgba(255,250,235,.85)";
    for(let i=0;i<14;i++){x.lineWidth=rnd()*3+.5;x.beginPath();const a=rnd()*600,b=rnd()*450;x.moveTo(a,b);x.lineTo(a+rnd()*120-60,b+rnd()*160-40);x.stroke()}
  }
  return art[ref]=c.toDataURL("image/jpeg",.85);
}
/* kind: "thumb" for lists, "view" for the order page, nothing for the original */
const src=(ref,kind)=>!ref?"":ref.startsWith("sample:")?sampleArt(ref):/^[a-z0-9-]+\.[a-z]+$/.test(ref)?convertFileSrc(photoDir+sep+(kind==="thumb"?ref+".thumb.jpg":kind==="view"&&!ref.endsWith(".gif")?ref+".view.jpg":ref)):"";

/* appearance settings live in the webview's own database */
function idb(){return new Promise((ok,no)=>{const r=indexedDB.open("photolab",1);r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function kv(key,val){try{const db=await idb();return await new Promise((ok,no)=>{const t=db.transaction("kv",val===undefined?"readonly":"readwrite"),st=t.objectStore("kv"),q=val===undefined?st.get(key):st.put(val,key);t.oncomplete=()=>ok(q.result);t.onerror=()=>no(t.error)})}catch(e){if(val!==undefined)throw e}}

/* ---------- storage: files in the app's data folder ---------- */
const {invoke,convertFileSrc}=window.__TAURI__.core;
let photoDir="",sep="\\";
const blobURL=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(b)});
const bytes=async b=>new Uint8Array(await b.arrayBuffer());

async function diskStore(){
  const boot=await invoke("load");
  photoDir=boot.photoDir;sep=boot.sep;
  let data=boot.data;
  let cb=()=>{},queue=Promise.resolve();
  const emit=()=>cb(Object.entries(data.orders).map(([id,o])=>({...o,id})),data);
  /* one write at a time; memory only changes after the disk write succeeds */
  const change=fn=>{const run=queue.then(async()=>{const next=structuredClone(data),out=fn(next);await invoke("save",{data:next});data=next;emit();queueBackup();return out});queue=run.catch(()=>{});return run};
  if(!data){data={orders:{},counters:{},currency:"TT$"};await change(d=>{for(const o of SAMPLES)d.orders[number(o.year,o.seq)]=o})}
  /* every customer an order is saved or deleted for stays in the database */
  const remember=(d,o)=>{
    if(o.sample)return;
    const key=customerKey(o);if(!key)return;
    d.clients||=[];
    const c=d.clients.find(a=>customerKey(a)===key);
    if(c)Object.assign(c,{name:o.name||c.name,phone:o.phone||c.phone,email:o.email||c.email});
    else d.clients.push({id:crypto.randomUUID(),name:o.name,phone:o.phone,email:o.email||""});
  };
  return{
    watch(f){cb=f;emit()},
    client:(c,orderIds)=>change(d=>{
      d.clients||=[];
      const i=d.clients.findIndex(a=>a.id===c.id);
      if(i<0)d.clients.push(c);else d.clients[i]=c;
      for(const id of orderIds)Object.assign(d.orders[id],{name:c.name,phone:c.phone,email:c.email});
    }),
    forget:id=>change(d=>{d.clients=(d.clients||[]).filter(a=>a.id!==id)}),
    create:o=>change(d=>{
      const y=+o.received.slice(0,4);
      if(y>=2027)for(const [id,a] of Object.entries(d.orders))if(a.sample)delete d.orders[id];
      const used=Object.values(d.orders).filter(a=>a.year===y&&!a.sample).map(a=>a.seq);
      let n=Math.max(0,d.counters[y]||0,...used)+1;
      while(d.orders[number(y,n)])n++;
      d.counters[y]=n;d.orders[number(y,n)]={...o,year:y,seq:n};remember(d,o);return number(y,n)}),
    update:(id,o)=>change(d=>{
      const was=d.orders[id],key=was&&customerKey(was);
      d.orders[id]=o;remember(d,o);
      /* a corrected number must not leave the mistyped customer behind */
      if(key&&key!==customerKey(o)&&was.name.toLowerCase()===o.name.toLowerCase()&&!Object.values(d.orders).some(a=>customerKey(a)===key))d.clients=d.clients.filter(a=>customerKey(a)!==key);
    }),
    remove:id=>change(d=>{if(d.orders[id])remember(d,d.orders[id]);delete d.orders[id]}),
    settings:patch=>change(d=>{Object.assign(d,patch)}),
    async upload(p){
      const ref=await invoke("save_photo",await bytes(p.file),{headers:{ext:p.ext}});
      await invoke("save_thumb",await bytes(p.thumb),{headers:{name:ref}});
      /* a missing preview only means the original is shown instead */
      if(p.ext!=="gif")try{await makeView(ref,p.file)}catch{}
      return ref;
    },
    async drop(ref){if(ref&&!ref.startsWith("sample:"))try{await invoke("delete_photo",{name:ref})}catch{}}
  };
}

/* ---------- state and rendering ---------- */
/* Photos added before previews existed get one the first time they are opened */
const makeView=async(ref,file)=>invoke("save_view",await bytes(await shrink(file,1600,.88)),{headers:{name:ref}});
document.addEventListener("error",async e=>{
  const img=e.target,ref=img.dataset?.full;if(!ref)return;
  delete img.dataset.full;img.src=src(ref);
  if(ref.endsWith(".gif"))return;
  try{await makeView(ref,new Blob([await invoke("read_photo",{name:ref})]))}catch{}
},true);

const DEFAULT_QUOTE="Hello {name}, here is your quote for order {order}.\n{job}\n{breakdown}\nTotal: {total}\nPlease reply YES to go ahead.";
const DEFAULT_MESSAGE="Hello {name}, your order {order} is ready for pickup at {branch}. Total: {total}. Balance due: {balance}. Thank you!";
const PAGE=50;
const state={orders:[],cur:"TT$",rates:{},sizePrices:{},clients:[],message:"",quote:"",backupDir:"",page:null,itemised:true,shopName:"",shopContact:"",taxPct:"",vatMode:"add",ready:false,sort:"num",dir:1,filter:""};
let store;
const money=n=>state.cur+Number(n||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const sizeText=o=>o.size==="Custom"?`${o.cw}×${o.ch}`:o.size;
/* blank on a photo means "same as the order" */
const lineFor=(p,o)=>({size:p.size||o.size,cw:p.size?p.cw:o.cw,ch:p.size?p.ch:o.ch,qty:Math.max(1,Math.floor(+(p.qty||o.qty)||1)),
  paper:p.paper||o.paper||"photo",restore:+(p.restore||o.restore)||0,scan:(p.scan||o.scan)==="yes"});
const linesOf=o=>o.photos.length?o.photos.map(p=>lineFor(p,o)):[lineFor({},o)];
const describe=(l,o)=>sizeText(l)+(l.paper==="canvas"&&o.service!=="Photo Restoration"?" canvas":"");
const whole=v=>Math.max(1,Math.floor(+v||1));
/* The print, scan and restoration lines of a job. Orders from before 2.7.0 kept these on their photos. */
function jobOf(o){
  const print=o.service!=="Photo Restoration",restoring=o.service!=="Photo Printing";
  if(Array.isArray(o.prints))return{prints:print?o.prints:[],scans:o.scans||[],restores:restoring?o.restores||[]:[]};
  const merge=list=>{const m=new Map();for(const {qty,...l} of list){const k=JSON.stringify(l),had=m.get(k);if(had)had.qty+=qty;else m.set(k,{...l,qty})}return[...m.values()]};
  const old=linesOf(o),size=l=>({size:l.size,cw:l.cw,ch:l.ch});
  return{prints:print?merge(old.map(l=>({...size(l),paper:l.paper,qty:l.qty}))):[],
    scans:merge(old.filter(l=>l.scan).map(l=>({...size(l),qty:1}))),
    restores:restoring?merge(old.map(l=>({time:l.restore||"",qty:1}))):[]};
}
function sizeSummary(o){
  const totals=new Map(),j=jobOf(o);
  const listed=!Array.isArray(o.prints)?linesOf(o):j.prints.length?j.prints:j.scans;
  if(!listed.length){const n=j.restores.reduce((t,r)=>t+whole(r.qty),0);return n?`${n} restoration${n>1?"s":""}`:"—"}
  for(const l of listed)totals.set(describe(l,o),(totals.get(describe(l,o))||0)+whole(l.qty));
  const many=[...totals.values()].reduce((a,b)=>a+b,0)>1;
  return [...totals].map(([s,n])=>many?`${s} ×${n}`:s).join(", ");
}
/* The shop's rates: printing by the square inch, scanning per 8×10 or part, restoration per half hour or part */
const RATES={photo:1.2,canvas:1.75,scan:38,restore:75},SCAN_AREA=80;
const rate=k=>state.rates[k]??RATES[k];
const areaOf=l=>{const [w,h]=l.size==="Custom"?[l.cw,l.ch]:l.size.split("×");return w>0&&h>0?w*h:0};
const cents=n=>Math.round((n+Number.EPSILON)*100)/100;
const scanUnits=area=>Math.ceil(area/SCAN_AREA-1e-9);
const TIERS=["Minor","Moderate","Extensive","Heavy"];
const tier=n=>`${TIERS[n-1]||"Extended"}, up to ${n*30} min`;
/* a price set for one size wins; otherwise it is worked out from the rates */
const worked=(kind,l)=>kind==="scan"?cents(scanUnits(areaOf(l))*rate("scan")):cents(areaOf(l)*rate(kind));
const ownPrice=(kind,l)=>l.size==="Custom"?undefined:state.sizePrices[l.size]?.[kind];
const unitPrice=(kind,l)=>ownPrice(kind,l)??worked(kind,l);
const printKind=l=>l.paper==="canvas"?"canvas":"photo";
function priceOf(o){
  const j=jobOf(o),missing=new Set(),parts={printing:0,scanning:0,restoration:0};
  for(const [list,part,kind] of [[j.prints,"printing",printKind],[j.scans,"scanning",()=>"scan"]])
    for(const l of list){
      if(!areaOf(l))missing.add("the custom width and height");
      else parts[part]=cents(parts[part]+unitPrice(kind(l),l)*whole(l.qty));
    }
  if(o.service!=="Photo Printing"){
    if(!j.restores.length||j.restores.some(r=>!+r.time))missing.add("the restoration time");
    for(const r of j.restores)parts.restoration=cents(parts.restoration+(+r.time||0)*rate("restore")*whole(r.qty));
  }else if(!j.prints.length&&!j.scans.length)missing.add("a print or scan size");
  return{total:cents(parts.printing+parts.scanning+parts.restoration),parts,missing:[...missing]};
}
/* a job is late until it is ready for pickup */
const late=o=>!!o.due&&o.status<2&&o.due<today();
const dueToday=o=>!!o.due&&o.status<2&&o.due===today();
const dueLine=o=>o.given?"Collected "+nice(o.given):o.due?(late(o)?"Late, due "+nice(o.due):dueToday(o)?"Due today":"Due "+nice(o.due)):"No due date";
/* Trinidad and Tobago numbers are often written without the country code */
function waNumber(phone){
  const d=phone.replace(/\D/g,"");
  if(phone.trim().startsWith("+"))return d;
  return d.length===7?"1868"+d:d.length===10?"1"+d:d;
}
/* each charge behind the price, for the summary and the printed sheets */
function itemsOf(o){
  const j=jobOf(o),items=[],times=q=>whole(q)>1?` ×${whole(q)}`:"",name=l=>areaOf(l)?sizeText(l):"custom size";
  for(const l of j.prints)if(areaOf(l))items.push({part:"printing",label:`${name(l)} ${l.paper==="canvas"?"canvas":"photo paper"}${times(l.qty)}`,amount:cents(unitPrice(printKind(l),l)*whole(l.qty))});
  for(const l of j.scans)if(areaOf(l)){const u=scanUnits(areaOf(l));items.push({part:"scanning",label:`${name(l)}${ownPrice("scan",l)===undefined?`, ${u} unit${u>1?"s":""}`:""}${times(l.qty)}`,amount:cents(unitPrice("scan",l)*whole(l.qty))})}
  for(const r of j.restores)if(+r.time)items.push({part:"restoration",label:`${tier(+r.time)}${times(r.qty)}`,amount:cents(r.time*rate("restore")*whole(r.qty))});
  return items;
}
const percent=v=>Math.min(100,Math.max(0,+v||0));
/* discount comes off first, then VAT is either added on top or found inside */
function totalsOf(o){
  const p=priceOf(o),subtotal=p.total,discount=cents(subtotal*percent(o.discountPct)/100),net=cents(subtotal-discount);
  const r=percent(o.taxPct),included=o.vatMode==="included";
  const tax=cents(included?net*r/(100+r):net*r/100);
  return{...p,subtotal,discount,tax,total:included?net:cents(net+tax),rate:r,included};
}
const PARTS={printing:"Printing",scanning:"Scanning",restoration:"Restoration"};
/* true when the price list explains the order's cost exactly */
const exact=(o,t=totalsOf(o))=>!t.missing.length&&t.total===+o.cost;
const vatName=t=>`VAT (${t.rate}%${t.included?", included":""})`;
/* every part is listed, so it is clear what scanning and restoration come to */
function linesHTML(o){
  const t=totalsOf(o),items=itemsOf(o);
  return Object.entries(PARTS).map(([k,name])=>{
    const mine=items.filter(i=>i.part===k),wanted=k==="printing"?o.service!=="Photo Restoration":k==="restoration"?o.service!=="Photo Printing":jobOf(o).scans.length>0;
    const hint=!mine.length&&wanted?`<div class="ln sub soon"><span>${k==="restoration"?`Choose the time, from ${esc(money(rate("restore")))}`:"Enter the width and height"}</span></div>`:"";
    return `<div class="part${mine.length?"":" off"}"><div class="ln"><span>${name}</span><span>${esc(money(t.parts[k]))}</span></div>${mine.map(i=>`<div class="ln sub"><span>${esc(i.label)}</span><span>${esc(money(i.amount))}</span></div>`).join("")}${hint}</div>`;
  }).join("");
}
function itemised(o){
  const t=totalsOf(o);
  if(!exact(o,t))return[];
  const out=state.itemised?itemsOf(o).map(i=>[`${PARTS[i.part]}: ${i.label}`,i.amount]):Object.entries(t.parts).filter(([,v])=>v).map(([k,v])=>[PARTS[k],v]);
  if(t.discount||t.tax)out.push(["Subtotal",t.subtotal]);
  if(t.discount)out.push([`Discount (${percent(o.discountPct)}%)`,-t.discount]);
  if(t.tax)out.push([vatName(t),t.tax]);
  return out;
}
const minus=n=>(n<0?"-":"")+money(Math.abs(n));
const summaryText=o=>[state.shopName,state.shopContact,`Order ${o.id} · ${nice(o.received)}`,`Customer: ${o.name}${o.phone?` (${o.phone})`:""}`,`${o.service}: ${sizeSummary(o)}`,"",...itemised(o).map(([l,v])=>`${l}: ${minus(v)}`),`TOTAL: ${money(o.cost)}`,...(+o.deposit?[`Deposit paid: ${money(o.deposit)}`,`Balance due: ${money(balanceOf(o))}`]:[]),o.due?`Ready by: ${nice(o.due)}`:""].filter((l,i)=>l||i===5).join("\n");
const sendText=o=>o.status===2?readyMessage(o):quoteMessage(o);

const framingLines=o=>[["Consultant",o.consultant],["Photos sent to frame",o.photosSent],["Finished size",o.finished],["Frame",o.frame],["Frame number",o.frameNo],["Glazing",o.glazing],["Matting colour",o.matColour],["Matting size",o.matSize]].filter(([,v])=>v);

/* ---------- printing ---------- */
async function printSheet(o,kind){
  const head=`<header><div><h1>${esc(state.shopName||"Photo Lab Desk")}</h1><p>${esc(state.shopContact)}</p></div><div class="r"><b>${kind==="ticket"?"Workshop ticket":o.status<2?"Quote":"Invoice"}</b><h2>${esc(o.id)}</h2><p>${nice(o.received)}</p></div></header>
    <p><b>Customer:</b> ${esc(o.name)}${o.phone?` · ${esc(o.phone)}`:""}<br><b>Branch:</b> ${esc(o.branch)||"—"}<br><b>Due:</b> ${o.due?nice(o.due):"—"}<br><b>Job:</b> ${esc(o.service)}, ${esc(sizeSummary(o))}</p>`;
  let body;
  const extras=`${framingLines(o).length?`<p><b>Framing</b><br>${framingLines(o).map(([l,v])=>`${l}: ${esc(v)}`).join("<br>")}</p>`:""}${o.notes?`<p class="pre"><b>Notes</b><br>${esc(o.notes)}</p>`:""}`;
  if(kind==="ticket"&&Array.isArray(o.prints)){
    const j=jobOf(o),row=(work,size,qty)=>`<tr><td>${work}</td><td>${esc(size)}</td><td>${whole(qty)}</td></tr>`;
    body=`<table><tr><th>Work</th><th>Size</th><th>Copies</th></tr>${j.prints.map(l=>row(l.paper==="canvas"?"Print on canvas":"Print on photo paper",sizeText(l),l.qty)).join("")}${j.scans.map(l=>row("Scan",sizeText(l),l.qty)).join("")}${j.restores.map(r=>row("Restore: "+(+r.time?tier(+r.time):"time not chosen"),"—",r.qty)).join("")}</table><p>${o.photos.map(p=>`<img src="${esc(src(p.ref,"thumb"))}" alt="">`).join("")}</p>${extras}`;
  }else if(kind==="ticket"){
    const printing=o.service!=="Photo Restoration";
    body=`<table><tr><th>Photo</th><th>Size</th><th>Copies</th><th>Work</th></tr>${linesOf(o).map((l,i)=>`<tr><td>${o.photos[i]?`<img src="${esc(src(o.photos[i].ref,"thumb"))}" alt="">`:""} ${i+1}</td><td>${esc(sizeText(l))}</td><td>${l.qty}</td><td>${[printing?(l.paper==="canvas"?"Print on canvas":"Print on photo paper"):"",o.service!=="Photo Printing"&&l.restore?"Restore: "+tier(l.restore):"",l.scan?"Scan original":""].filter(Boolean).join("<br>")}</td></tr>`).join("")}</table>${extras}`;
  }else{
    body=`<table>${itemised(o).map(([l,v])=>`<tr><td>${esc(l)}</td><td class="r">${esc(minus(v))}</td></tr>`).join("")}<tr class="total"><td>Total</td><td class="r">${esc(money(o.cost))}</td></tr>${+o.deposit?`<tr><td>Deposit paid</td><td class="r">${esc(money(o.deposit))}</td></tr><tr class="total"><td>Balance due</td><td class="r">${esc(money(balanceOf(o)))}</td></tr>`:""}</table>`;
  }
  $("print").innerHTML=head+body;
  await Promise.all([...$("print").querySelectorAll("img")].map(i=>i.decode().catch(()=>{})));
  window.print();
}
async function act(what,o){
  try{
    if(what==="wa")await invoke("whatsapp",{number:waNumber(o.phone),text:sendText(o)});
    else if(what==="copy"){await navigator.clipboard.writeText(summaryText(o));toast("Summary copied")}
    else await printSheet(o,what);
  }catch(err){toast(what==="copy"?"Copying is blocked.":why(err))}
}
/* a new order with the same customer and job; photos stay with the order they came in on */
function duplicate(o){
  const{id,year,seq,photos,sample,...rest}=o;
  openForm(null,{...rest,deposit:"",photosSent:"",cost:"",manualCost:false,status:0,received:today(),due:"",given:""});
}
const actions=(o,save)=>{
  const b=(what,ic,label)=>save?`<button type="button" class="btn${what==="wa"?" wa":""}" data-after="${what}">${icon(ic)}${label}</button>`:`<button type="button" class="btn${what==="wa"?" wa":""}" data-act="${what}" data-of="${esc(o.id)}">${icon(ic)}${label}</button>`;
  return b("wa","chat","WhatsApp")+b("copy","copy","Copy text")+b("print","download","Print / PDF")+b("ticket","note","Workshop ticket");
};
/* the summary on the order page */
function summaryCard(o,cls){
  const t=totalsOf(o),ok=exact(o,t);
  return `<div class="glass panel summary ${cls}"><h3>Summary</h3>${linesHTML(o)}
    ${ok?`<div class="ln"><span>Subtotal</span><span>${esc(money(t.subtotal))}</span></div>${t.discount?`<div class="ln muted"><span>Discount ${percent(o.discountPct)}%</span><span>-${esc(money(t.discount))}</span></div>`:""}${t.tax?`<div class="ln muted"><span>${esc(vatName(t))}</span><span>${esc(money(t.tax))}</span></div>`:""}`:`<p class="muted">This cost was set by hand or at earlier rates. The price list now says ${esc(money(t.total))}.</p>`}
    <div class="ln grand"><span>Grand total</span><b>${esc(money(o.cost))}</b></div>
    <div class="ln muted"><span>Deposit paid</span><span>${esc(money(o.deposit))}</span></div><div class="ln"><span>Balance due</span><b>${esc(money(balanceOf(o)))}</b></div>
    <div class="acts">${actions(o,false)}<button type="button" class="btn" data-dup="${esc(o.id)}">${icon("copy")}Duplicate</button><button type="button" class="btn" data-newform>${icon("plus")}New</button></div></div>`;
}

const readyMessage=o=>(state.message||DEFAULT_MESSAGE).replace(/\{(name|order|branch|total|balance)\}/g,(_,k)=>({name:o.name||"there",order:o.id,branch:o.branch||"the lab",total:money(o.cost),balance:money(balanceOf(o))})[k]);
/* the lines only appear when they add up to the order's cost */
function quoteMessage(o){
  const t=totalsOf(o);
  const rows=Object.entries(t.parts).filter(([,v])=>v).map(([k,v])=>[PARTS[k],v]);
  if(t.discount)rows.push([`Discount (${percent(o.discountPct)}%)`,-t.discount]);
  if(t.tax)rows.push([vatName(t),t.tax]);
  const breakdown=exact(o,t)?rows.map(([l,v])=>`${l}: ${minus(v)}`).join("\n"):"";
  const fill={name:o.name||"there",order:o.id,branch:o.branch||"the lab",total:money(o.cost),balance:money(balanceOf(o)),job:`${o.service}: ${sizeSummary(o)}`,breakdown};
  return (state.quote||DEFAULT_QUOTE).replace(/\{(name|order|branch|total|balance|job|breakdown)\}/g,(_,k)=>fill[k]).replace(/\n{2,}/g,"\n").trim();
}

/* ---------- returning customers: matched by phone number, then by name ---------- */
const customerKey=o=>{const d=waNumber(o.phone||"");return d.length>=7?d:(o.name||"").trim().toLowerCase()};
function customers(except){
  const found=new Map();
  for(const o of [...state.orders].sort(byNum)){
    if(o.sample||o.id===except)continue;
    const key=customerKey(o);if(!key)continue;
    const c=found.get(key)||{key,orders:[]};
    /* the newest order gives the current spelling and branch */
    c.email=o.email||c.email||"";c.name=o.name||c.name||"";c.phone=o.phone||c.phone||"";c.branch=o.branch||c.branch||"";
    c.orders.unshift(o);found.set(key,c);
  }
  /* the database has the last word on spelling and contact details */
  for(const a of state.clients){
    const key=customerKey(a);if(!key)continue;
    const c=found.get(key)||{key,orders:[],branch:""};
    found.set(key,Object.assign(c,{id:a.id,name:a.name,phone:a.phone||"",email:a.email||""}));
  }
  return [...found.values()];
}
const pastLine=o=>`<b>${esc(o.id)}</b><span>${nice(o.received)} · ${esc(sizeSummary(o))} ${esc(o.service)}</span><span>${esc(money(o.cost))} · ${STATUS[o.status]}</span>`;

const pill=s=>`<span class="pill s${+s||0}">${STATUS[+s||0]}</span>`;
const dial=p=>esc(p.replace(/[^\d+]/g,""));
const phoneLine=p=>p?`<a href="#" data-call="${dial(p)}" title="Call">${esc(p)}</a><button type="button" class="mini" data-copy="${esc(p)}" aria-label="Copy number" title="Copy number">${icon("copy")}</button>`:"—";
const byNum=(a,b)=>a.year-b.year||a.seq-b.seq;
/* moves the sliding pill of a segmented control */
function seg(el,at){
  const buttons=[...el.querySelectorAll("button")];
  el.style.setProperty("--n",buttons.length);el.style.setProperty("--at",at);
  buttons.forEach((b,i)=>b.setAttribute("aria-pressed",i===at));
}

function sorted(){
  const q=$("q").value.trim().toLowerCase(),f=state.filter,digits=q.replace(/\D/g,"");
  const key={num:()=>0,name:o=>o.name.toLowerCase()||"\uffff",size:o=>{const [w,h]=o.size==="Custom"?[o.cw,o.ch]:o.size.split("×");return w*h},cost:o=>+o.cost,received:o=>o.received,status:o=>o.status}[state.sort];
  return state.orders.filter(o=>(f===""||(f==="late"?late(o):o.status==f))&&(!q||o.id.includes(q)||o.name.toLowerCase().includes(q)||o.phone.toLowerCase().includes(q)||o.branch.toLowerCase().includes(q)||(/^[\d\s()+-]+$/.test(q)&&digits.length>2&&o.phone.replace(/\D/g,"").includes(digits))||o.notes.toLowerCase().includes(q)||[o.email,o.consultant,o.frameNo].some(v=>v.toLowerCase().includes(q))))
    .sort((a,b)=>{const x=key(a),y=key(b);return ((x>y)-(x<y)||byNum(a,b))*state.dir});
}

function renderStats(){
  const year=Math.max(2027,new Date().getFullYear()),yr=state.orders.filter(o=>o.year===year);
  const count=s=>state.orders.filter(o=>o.status===s).length;
  const revenue=yr.reduce((t,o)=>t+(+o.cost||0),0);
  const stats=[
    ["Total orders",yr.length,`received in ${year}`,"inbox","var(--accent)",""],
    ["In progress",count(1),"being worked on","clock","var(--prog)","1"],
    ["Ready for pickup",count(2),"waiting for collection","bag","var(--ready)","2"],
    ["Revenue",money(revenue),`from ${year} orders`,"money","var(--accent2)",""]];
  const html=stats.map(([l,v,s,ic,tone,f],i)=>`<button type="button" class="glass stat" style="--tone:${tone};--n:${i}" data-filter="${f}"><span class="label">${l}</span><span class="chip">${icon(ic)}</span><b>${esc(v)}</b><small>${s}</small></button>`).join("");
  const el=$("stats");
  if(el.dataset.h===html)return;
  const entering=!el.dataset.h;
  el.innerHTML=html;el.dataset.h=html;
  if(entering)for(const c of el.children)c.classList.add("rise");
  countUp();
}

const COLS=[["num","Order"],["","Photos"],["name","Customer"],["size","Job"],["cost","Cost"],["received","Received"],["status","Status"],["",""]];
const stack=refs=>{
  const pics=refs.slice(0,2).map(r=>`<span class="shot"><img src="${esc(src(r,"thumb"))}" alt="" loading="lazy"></span>`).join("");
  return refs.length?pics+(refs.length>2?`<em>+${refs.length-2}</em>`:""):`<span class="shot none" title="No photos yet">${icon("image")}</span>`;
};
let shownIds="";
function renderList(){
  renderStats();
  const names=["All","Received","In progress","Ready","Completed"];
  const lateCount=state.orders.filter(late).length;
  if(!lateCount&&state.filter==="late")state.filter="";
  $("filters").innerHTML=names.map((n,i)=>{const v=i?String(i-1):"",c=i?state.orders.filter(o=>o.status===i-1).length:state.orders.length;return `<button type="button" data-filter="${v}" aria-pressed="${state.filter===v}">${n}<em>${c}</em></button>`}).join("")+(lateCount?`<button type="button" class="latechip" data-filter="late" aria-pressed="${state.filter==="late"}">Late<em>${lateCount}</em></button>`:"");
  $("cols").innerHTML=COLS.map(([k,l])=>{const cls=k==="received"?' class="c-date"':"";return k?`<span${cls}><button type="button" data-sort="${k}" class="${state.sort===k?"on":""}">${l}${state.sort===k?(state.dir>0?" ↑":" ↓"):""}</button></span>`:`<span>${l}</span>`}).join("");
  const all=sorted(),pages=Math.max(1,Math.ceil(all.length/PAGE));
  /* in order-number order the newest work is on the last page, so it opens there and that page is full */
  const fromEnd=state.sort==="num"&&state.dir>0,page=Math.min(state.page??(fromEnd?pages-1:0),pages-1);
  const first=fromEnd?all.length-(pages-page)*PAGE:page*PAGE,from=Math.max(0,first),list=all.slice(from,first+PAGE);
  $("pager").hidden=pages<2;
  $("pager").innerHTML=`<button type="button" class="btn" data-page="${page-1}"${page?"":" disabled"}>${icon("back")}Previous</button><span>${from+1}–${from+list.length} of ${all.length}</span><button type="button" class="btn" data-page="${page+1}"${page<pages-1?"":" disabled"}>Next${icon("chev")}</button>`;
  const ids=list.map(o=>o.id).join(),animate=ids!==shownIds;shownIds=ids;
  $("rows").innerHTML=list.map((o,i)=>`<div class="order${animate?" rise":""}${late(o)?" late":""}" style="--n:${Math.min(i,12)+1}" data-id="${esc(o.id)}" tabindex="0" role="link" aria-label="Order ${esc(o.id)}, ${esc(o.name)}">
    <div><span class="no">${esc(o.id)}</span></div>
    <div class="stack" title="${o.photos.length} photo${o.photos.length===1?"":"s"}">${stack(o.photos.map(p=>p.ref))}</div>
    <div><span class="top">${esc(o.name)||"—"}</span><span class="sub">${phoneLine(o.phone)}</span></div>
    <div><span class="top">${esc(sizeSummary(o))} · ${esc(o.service)}</span><span class="sub">${esc(o.branch)||"No branch"}</span></div>
    <div><span class="top">${esc(money(o.cost))}</span>${+o.deposit&&balanceOf(o)?`<span class="sub">${esc(money(balanceOf(o)))} due</span>`:""}</div>
    <div class="c-date"><span class="top">${nice(o.received)}</span><span class="sub${late(o)?" bad":dueToday(o)?" soon":""}">${dueLine(o)}</span></div>
    <div>${pill(o.status)}</div>
    <div class="go">${icon("chev")}</div></div>`).join("");
  $("empty").hidden=list.length>0;
  $("empty").innerHTML=icon(state.orders.length?"search":"inbox")+`<p>${state.orders.length?"No orders match. Clear the search or choose another status.":"No orders yet. Press New order to log the first one."}</p>`;
  $("samplebar").hidden=!state.orders.some(o=>o.sample);
}

let shot=0;
const fact=(ic,label,value,extra="")=>`<div><span class="ic">${icon(ic)}</span><div><small>${label}</small><strong>${value}</strong></div><span class="row">${extra}</span></div>`;
function renderDetail(id){
  const o=state.orders.find(a=>a.id===id),el=$("v-detail");
  if(!o){el.innerHTML=`<div class="glass panel empty">${icon("search")}<p>Order ${esc(id)} is not here.</p><button type="button" class="btn" data-go="">Back to orders</button></div>`;el.dataset.sig="";return}
  if(el.dataset.id!==id)shot=0;
  const count=o.photos.length;shot=Math.max(0,Math.min(shot,count-1));
  const past=customers(id).find(c=>c.key===customerKey(o))?.orders||[];
  const sig=JSON.stringify([o,past,state.cur,state.rates,state.itemised,shot,today()]);if(el.dataset.sig===sig)return;
  const entering=!el.dataset.sig||el.dataset.id!==id;el.dataset.sig=sig;el.dataset.id=id;
  const scrolled=el.querySelector(".strip")?.scrollLeft||0;
  const big=count?`<figure class="big"><img class="develop" src="${esc(src(o.photos[shot].ref,"view"))}"${o.photos[shot].ref.startsWith("sample:")?"":` data-full="${esc(o.photos[shot].ref)}"`} alt="Photo ${shot+1} of ${count}"><span class="tag">${shot+1} of ${count} · ${esc(describe(lineFor(o.photos[shot],o),o))} ×${lineFor(o.photos[shot],o).qty}</span>${count>1?`<button type="button" class="arrow prev" data-shot="${(shot+count-1)%count}" aria-label="Previous photo">${icon("chev")}</button><button type="button" class="arrow next" data-shot="${(shot+1)%count}" aria-label="Next photo">${icon("chev")}</button>`:""}</figure>`:`<figure class="big">${icon("image")}<p>No photos yet. Press Edit order to add some.</p></figure>`;
  const strip=count>1?`<div class="strip" role="group" aria-label="Photos in this order">${o.photos.map((p,i)=>`<button type="button" data-shot="${i}" aria-pressed="${i===shot}" aria-label="Photo ${i+1} of ${count}"><img src="${esc(src(p.ref,"thumb"))}" alt=""><span>${i+1}</span></button>`).join("")}</div>`:"";
  const hasFiles=o.photos.some(p=>!p.ref.startsWith("sample:"));
  const rise=n=>entering?`rise" style="--n:${n}`:"";
  el.innerHTML=`<div class="glass head ${rise(0)}"><button type="button" class="btn square" data-go="" aria-label="Back to orders" title="Back to orders">${icon("back")}</button><h2>${esc(o.id)}</h2>${pill(o.status)}${late(o)?'<span class="pill lateflag">Late</span>':""}<div class="spacer"></div>
    ${o.status===2&&o.phone?`<button type="button" class="btn wa" data-wa="${esc(o.id)}">${icon("chat")}WhatsApp: order ready</button>`:""}
    ${o.status<3?`<button type="button" class="btn primary" data-next="${esc(o.id)}">${icon("check")}Mark ${STATUS[o.status+1]}</button>`:""}
    ${hasFiles?`<button type="button" class="btn" data-folder="${esc(o.id)}">${icon("folder")}Open photo folder</button>`:""}
    <button type="button" class="btn" data-edit="${esc(o.id)}">${icon("edit")}Edit order</button><button type="button" class="btn square" data-del="${esc(o.id)}" aria-label="Delete order" title="Delete order">${icon("trash")}</button></div>
  <div class="glass steps ${rise(1)}" role="group" aria-label="Order status">${STATUS.map((s,i)=>`<button type="button" data-status="${i}" class="${i===o.status?"now":i<o.status?"past":""}" aria-pressed="${i===o.status}"><i>${i<o.status?icon("check"):i+1}</i>${s}</button>`).join("")}</div>
  <div class="detail"><div class="glass panel viewer${count>1?" many":""} ${rise(2)}">
    ${big}
    ${strip}
  </div><div class="aside">
    ${summaryCard(o,rise(3))}
    <div class="glass panel facts ${rise(3)}">
      ${fact("user","Customer",esc(o.name)||"—")}
      ${fact("store","Branch",esc(o.branch)||"—")}
      ${o.email?fact("chat","Email",esc(o.email)):""}
      ${fact("phone","Telephone",esc(o.phone)||"—",o.phone?`<button type="button" class="btn square" data-call="${dial(o.phone)}" aria-label="Call" title="Call">${icon("phone")}</button><button type="button" class="btn square" data-copy="${esc(o.phone)}" aria-label="Copy number" title="Copy number">${icon("copy")}</button>`:"")}
    </div>
    <div class="glass panel facts ${rise(4)}">
      ${fact("wrench","Service",esc(o.service))}
      ${fact("ruler","Sizes and copies",esc(sizeSummary(o)))}
      ${jobOf(o).restores.some(r=>+r.time)?fact("spark","Restoration",esc(jobOf(o).restores.filter(r=>+r.time).map(r=>tier(+r.time)+(whole(r.qty)>1?` ×${whole(r.qty)}`:"")).join("; "))):""}
      ${jobOf(o).scans.length?fact("upload","Scanning",esc(jobOf(o).scans.map(l=>`${sizeText(l)} ×${whole(l.qty)}`).join(", "))):""}
      ${fact("calendar","Order date",nice(o.received))}
      ${fact("clock","Due",`<span class="${late(o)?"bad":dueToday(o)?"soon":""}">${o.due?nice(o.due):"—"}</span>`)}
      ${fact("bag","Collected",o.status===3?nice(o.given):"Outstanding")}
    </div>
    ${framingLines(o).length?`<div class="glass panel facts ${rise(4)}">${framingLines(o).map(([l,v])=>fact("ruler",l,esc(v))).join("")}</div>`:""}
    <div class="glass panel ${rise(5)}">${fact("note","Notes",`<span class="notes">${esc(o.notes)||"None"}</span>`).replace("<div>",'<div class="facts"><div>')}</div></div>
    ${past.length?`<div class="glass panel past ${rise(6)}"><small>Other orders from this customer (${past.length})</small>${past.slice(0,8).map(a=>`<button type="button" data-go="order-${esc(a.id)}">${pastLine(a)}</button>`).join("")}</div>`:""}
  </div></div>`;
  const bar=el.querySelector(".strip");
  if(bar){bar.scrollLeft=scrolled;bar.children[shot].scrollIntoView({block:"nearest",inline:"nearest"})}
}

function route(){
  const h=location.hash.slice(1),m=h.match(/^order-(\d{4}-\d+)$/),app=h==="appearance",prices=h==="prices",report=h==="report",people=h==="customers";
  $("v-orders").hidden=!!m||app||prices||report||people;$("v-report").hidden=!report;$("v-customers").hidden=!people;$("v-prices").hidden=!prices;$("v-detail").hidden=!m;$("v-appearance").hidden=!app;
  seg($("nav"),app?4:prices?3:people?2:report?1:0);
  if(!booted)return;
  syncBackup();
  if(h!==lastRoute){
    lastRoute=h;shownIds="";$("v-detail").dataset.sig="";$("stats").dataset.h="";$("main").scrollTop=0;
    if(app)showAppearance();
    if(prices)showPrices();
  }
  if(!state.ready)return;
  if(prices)syncPrices();
  if(app||prices)return;
  if(people)renderCustomers();else if(report)renderReport();else if(m)renderDetail(m[1]);else renderList();
}
const go=h=>{if(location.hash.slice(1)===h)route();else location.hash=h};
let toastT;
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("show"),3500)}
const why=e=>typeof e==="string"?e:(e?.message||"Something went wrong. Try again.");

/* ---------- motion ---------- */
let lastRoute=null,booted=false;
const moving=()=>look.animations&&!look.low;
function countUp(){
  if(!moving())return;
  for(const el of document.querySelectorAll(".stat b")){
    const text=el.textContent,m=text.match(/^(\D*)([\d,]+(?:\.\d+)?)$/);if(!m)continue;
    const end=+m[2].replace(/,/g,""),dec=(m[2].split(".")[1]||"").length,t0=performance.now();
    const step=t=>{const p=Math.min(1,(t-t0)/900);el.textContent=p<1?m[1]+(end*(1-(1-p)**3)).toLocaleString(undefined,{minimumFractionDigits:dec,maximumFractionDigits:dec}):text;if(p<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  }
}
document.addEventListener("pointerdown",e=>{
  const b=e.target.closest(".btn,.stat,.seg button,.chips button,.steps button");if(!b||!moving())return;
  const r=b.getBoundingClientRect(),dot=document.createElement("span"),d=Math.max(r.width,r.height)*2;
  dot.className="ripple";dot.style.cssText=`width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  b.append(dot);setTimeout(()=>dot.remove(),650);
});

/* ---------- overlays ---------- */
let lastFocus=null;
function lock(){
  const open=!$("form").hidden||!$("confirm").hidden;
  $("main").inert=open;$("nav").inert=open;$("new").inert=open;
  $("form").inert=!$("confirm").hidden;
}
function closeForm(){$("form").hidden=true;lock();lastFocus?.focus?.()}
function confirmBox(text){
  return new Promise(ok=>{
    const d=$("confirm"),done=v=>{d.hidden=true;lock();ok(v)};
    $("ctext").textContent=text;$("cyes").onclick=()=>done(true);$("cno").onclick=()=>done(false);
    d.hidden=false;lock();$("cno").focus();
  });
}
addEventListener("keydown",e=>{
  if(e.key==="Escape"){
    if(!$("confirm").hidden)$("cno").click();
    else if(!$("form").hidden&&!busy)closeForm();
  }else if((e.key==="ArrowLeft"||e.key==="ArrowRight")&&!$("v-detail").hidden&&$("form").hidden&&$("confirm").hidden){
    document.querySelector(e.key==="ArrowLeft"?".arrow.prev":".arrow.next")?.click();
  }else if(e.key==="Enter"&&e.target.matches?.(".order"))go("order-"+e.target.dataset.id);
  else if(e.key==="Enter"&&e.target.matches?.("#v-report tr[data-go]"))go(e.target.dataset.go);
});

/* ---------- form ---------- */
const FIELDS=["email",...FRAMING,"deposit","discountPct","taxPct","vatMode","name","branch","phone","service","cost","status","received","due","given","notes"];
let pending=[];
/* manual: staff typed the cost. filled: the box holds a figure from the price list */
let manual=false,filled=false;
let editing=null,busy=false;
$("branch").innerHTML='<option value="">Choose a branch</option>'+BRANCHES.map(b=>`<option>${b}</option>`).join("");
$("consultant").innerHTML='<option value="">Choose</option>'+CONSULTANTS.map(n=>`<option>${n}</option>`).join("");
$("status").innerHTML=STATUS.map((s,i)=>`<option value="${i}">${s}</option>`).join("");

function formatPhone(v){
  if(v.trim().startsWith("+"))return v.replace(/[^\d+ ()-]/g,"").slice(0,22);
  const d=v.replace(/\D/g,"").slice(0,15);
  if(d.length>10)return d;
  if(d.length>7)return `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}`;
  if(d.length>3)return `${d.slice(0,3)}-${d.slice(3)}`;
  return d;
}
function drawZone(){
  const n=pending.length,full=n>=MAX_PHOTOS,printing=$("service").value!=="Photo Restoration",restoring=$("service").value!=="Photo Printing";
  const opts=(first,list,chosen)=>`<option value="">${first}</option>`+list.map(([v,l])=>`<option value="${v}"${chosen===v?" selected":""}>${l}</option>`).join("");
  $("dz").innerHTML=`<label class="drop${full?" full":""}" data-zone><input type="file" id="files" accept="image/*" multiple aria-label="Photos"${full?" disabled":""}>${icon("upload")}<b>${full?`All ${MAX_PHOTOS} photos added`:n?"Add more photos":"Add photos or artwork"}</b><small>${full?"Remove one to add another":`Drop, paste or click to choose. ${n} of ${MAX_PHOTOS} added`}</small></label>
  <div class="picks">${pending.map((p,i)=>`<div class="pick"><div class="ph"><img src="${esc(p.url||src(p.ref,"thumb"))}" alt="Photo ${i+1}"><i>${i+1}</i><button type="button" data-clear="${i}" aria-label="Remove photo ${i+1}">${icon("x")}</button></div></div>`).join("")}</div>`;
}
/* ---------- the print, scan and restoration lines in the form ---------- */
let job={prints:[],scans:[],restores:[]};
const LINE={prints:"Print",scans:"Scan",restores:"Restoration"};
const newLine=list=>list==="restores"?{time:"",qty:1}:{size:job[list].at(-1)?.size||job.prints.at(-1)?.size||"4×6",cw:"",ch:"",qty:1,...(list==="prints"?{paper:job.prints.at(-1)?.paper||"photo"}:{})};
/* only a line that was just added slides in */
function drawLines(added){
  const option=(value,label,chosen)=>`<option value="${value}"${String(chosen)===String(value)?" selected":""}>${label}</option>`;
  for(const list of Object.keys(LINE))$("l-"+list).innerHTML=job[list].map((l,i)=>{
    const at=`data-list="${list}" data-i="${i}"`,label=what=>`aria-label="${LINE[list]} ${what} ${i+1}"`;
    const first=list==="restores"
      ?`<select class="field grow" ${at} data-k="time" ${label("time")}>${option("","Choose the time",l.time)}${Array.from({length:16},(_,n)=>option(n+1,`${tier(n+1)} · ${esc(money((n+1)*rate("restore")))}`,l.time)).join("")}</select>`
      :`<select class="field grow" ${at} data-k="size" ${label("size")}>${SIZES.concat("Custom").map(s=>option(s,s,l.size)).join("")}</select>${l.size==="Custom"?["cw","ch"].map(k=>`<input class="field num" type="number" min="0.1" step="0.1" ${at} data-k="${k}" value="${esc(l[k])}" placeholder="${k==="cw"?"W":"H"}" ${label(k==="cw"?"width":"height")}>`).join(""):""}`;
    const paper=list==="prints"?`<select class="field" ${at} data-k="paper" ${label("paper")}>${option("photo","Photo paper",l.paper)}${option("canvas","Canvas",l.paper)}</select>`:"";
    return `<div class="line${added===list&&i===job[list].length-1?" added":""}">${first}<input class="field num" type="number" min="1" max="999" step="1" ${at} data-k="qty" value="${esc(l.qty)}" title="How many" ${label("copies")}>${paper}<b class="amount"></b><button type="button" class="btn square" data-drop="${list}" data-i="${i}" ${label("remove")}>${icon("x")}</button></div>`;
  }).join("");
}
function lineAmounts(){
  for(const list of Object.keys(LINE))[...$("l-"+list).querySelectorAll(".amount")].forEach((el,i)=>{
    const l=job[list][i],ready=list==="restores"?+l.time:areaOf(l);
    el.textContent=!ready?"—":money(cents((list==="restores"?l.time*rate("restore"):unitPrice(list==="scans"?"scan":printKind(l),l))*whole(l.qty)));
  });
}
$("jobs").addEventListener("input",e=>{
  const d=e.target.dataset;if(!d.k)return;
  job[d.list][+d.i][d.k]=e.target.value;
  if(d.k==="size"){drawLines();$("jobs").querySelector(`[data-list="${d.list}"][data-i="${d.i}"][data-k="size"]`).focus()}
  refreshPrice();
});
$("jobs").addEventListener("click",e=>{
  const b=e.target.closest("[data-add],[data-drop]");if(!b)return;
  if(b.dataset.add)job[b.dataset.add].push(newLine(b.dataset.add));else job[b.dataset.drop].splice(+b.dataset.i,1);
  drawLines(b.dataset.add);refreshPrice();
});
const draft=()=>({...Object.fromEntries(["service","discountPct","taxPct","vatMode"].map(f=>[f,$(f).value])),...job,photos:pending});
/* fills the cost from the price list unless staff have typed their own */
function suggest(){
  const name=$("name").value.trim().toLowerCase(),phone=$("phone").value,digits=phone.replace(/\D/g,"");
  const all=customers(editing?.id),el=$("suggest");
  const known=all.find(c=>digits.length>=7&&c.key===waNumber(phone))||all.find(c=>digits.length<7&&name&&c.name.toLowerCase()===name&&c.picked);
  if(known){
    const n=known.orders.length;
    el.innerHTML=`<div class="past"><small>${n?`Returning customer: ${n} past order${n>1?"s":""}`:"Saved customer"}${known.name.toLowerCase()!==name?` as ${esc(known.name)}`:""}</small>${known.orders.slice(0,4).map(o=>`<div>${pastLine(o)}</div>`).join("")}</div>`;
    return;
  }
  const matches=editing?[]:all.filter(c=>(name.length>=2&&c.name.toLowerCase().includes(name))||(digits.length>=3&&c.phone.replace(/\D/g,"").includes(digits))).slice(-4).reverse();
  el.innerHTML=matches.length?`<div class="matches"><small>Past customers</small>${matches.map(c=>`<button type="button" class="btn" data-pick="${esc(c.key)}">${esc(c.name||"No name")}<em>${esc(c.phone)}</em></button>`).join("")}</div>`:"";
}
function pickCustomer(key){
  const c=customers(editing?.id).find(a=>a.key===key);if(!c)return;
  $("name").value=c.name;$("phone").value=c.phone;$("email").value=c.email;
  if(!$("branch").value&&BRANCHES.includes(c.branch))$("branch").value=c.branch;
  $("ferr").textContent="";suggest();
}
function refreshPrice(changed=true){
  const d=draft(),{total,missing}=totalsOf(d),hint=$("pricehint");
  if(changed&&!manual){
    if(!missing.length){$("cost").value=total;filled=true}
    else if(filled){$("cost").value="";filled=false}
  }
  if(missing.length)hint.textContent=`Choose ${missing.join(" and ")} to work out the price, or type the cost.`;
  else if($("cost").value!==""&&+$("cost").value===total)hint.textContent="";
  else hint.innerHTML=`Price list says ${esc(money(total))}. <button type="button" class="link" id="useprice">Use it</button>`;
  lineAmounts();drawSummary(d);
}
function drawSummary(d=draft()){
  const t=totalsOf(d),typed=$("cost").value,byHand=typed!==""&&(t.missing.length||+typed!==t.total);
  $("sumlines").innerHTML=linesHTML(d);
  $("sumsub").textContent=money(t.subtotal);
  $("sumdisc").textContent=(t.discount?"-":"")+money(t.discount);
  $("sumtax").textContent=money(t.tax);
  $("sumtotal").textContent=money(typed===""?t.total:typed);
  $("sumnote").textContent=byHand?"Total typed by hand in the Cost box.":"";
  seg($("vatseg"),$("vatMode").value==="included"?1:0);
  const deposit=+$("deposit").value||0,due=balanceOf({cost:typed===""?t.total:typed,deposit});
  $("sumdeposit").textContent=money(deposit);
  $("sumbalance").textContent=$("balance").textContent=money(due);
  $("balance").classList.toggle("bad",due<0);
}
/* collected and the last status are the same thing, shown both ways */
const syncCollection=()=>{$("collection").value=$("status").value==="3"?"collected":"outstanding"};
/* shows only the choices the service needs */
function showService(){
  $("sec-prints").hidden=$("service").value==="Photo Restoration";
  $("sec-restores").hidden=$("service").value==="Photo Printing";
}
$("pricehint").onclick=e=>{if(e.target.id==="useprice"){manual=false;refreshPrice()}};
$("cost").oninput=()=>{manual=$("cost").value!=="";filled=false;refreshPrice(false)};
$("deposit").oninput=()=>drawSummary();
for(const id of ["discountPct","taxPct"])$(id).oninput=()=>refreshPrice();
$("vatseg").onclick=e=>{const b=e.target.closest("[data-vat]");if(b){$("vatMode").value=b.dataset.vat;refreshPrice()}};
$("itemised").onchange=()=>store.settings({itemised:$("itemised").checked}).catch(err=>toast(why(err)));
$("service").onchange=()=>{
  const print=$("service").value!=="Photo Restoration",restoring=$("service").value!=="Photo Printing";
  if(print&&!job.prints.length)job.prints.push(newLine("prints"));
  if(restoring&&!job.restores.length)job.restores.push(newLine("restores"));
  showService();drawLines();refreshPrice();
};
const TYPES={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/bmp":"bmp"};
/* the original file is kept at full size; lists and the order page use smaller copies */
async function shrink(file,max,quality){
  const img=await createImageBitmap(file),r=Math.min(1,max/Math.max(img.width,img.height));
  const c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.width*r));c.height=Math.max(1,Math.round(img.height*r));
  const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
  img.close();
  return new Promise(ok=>c.toBlob(ok,"image/jpeg",quality));
}
async function takeFiles(files){
  const chosen=pending;let skipped=0,over=0;
  for(const file of [...files]){
    const ext=TYPES[file.type];
    if(!ext){skipped++;continue}
    if(chosen.length>=MAX_PHOTOS){over++;continue}
    try{
      const thumb=await shrink(file,240,.85);
      /* two drops can overlap, so the limit is checked again */
      if(chosen.length>=MAX_PHOTOS){over++;continue}
      chosen.push({file,ext,thumb,url:URL.createObjectURL(file)});
    }catch{skipped++}
    if(pending!==chosen)return; /* the form was reopened meanwhile */
    drawZone();refreshPrice();
  }
  if(over)toast(`An order holds up to ${MAX_PHOTOS} photos, so ${over} ${over>1?"were":"was"} left out.`);
  else if(skipped)toast(`${skipped} file${skipped>1?"s were":" was"} skipped. Use JPEG, PNG, WebP, GIF or BMP images.`);
}
function openForm(id,from){
  if(!state.ready||!$("form").hidden)return;
  editing=id?state.orders.find(o=>o.id===id):null;
  const o=editing?{discountPct:"",taxPct:"",vatMode:"add",...editing,deposit:editing.deposit||""}:from||{email:"",deposit:"",...Object.fromEntries(FRAMING.map(k=>[k,""])),discountPct:"",taxPct:state.taxPct,vatMode:state.vatMode,name:"",branch:"",phone:"",service:"Photo Printing",prints:[{size:"4×6",cw:"",ch:"",qty:1,paper:"photo"}],scans:[],restores:[],cost:"",status:0,received:today(),due:"",given:"",notes:"",manualCost:false};
  FIELDS.forEach(f=>$(f).value=o[f]);
  syncCollection();$("depositl").textContent=`Deposit paid (${state.cur})`;
  $("itemised").checked=state.itemised;
  job=structuredClone(jobOf(o));
  pending=(o.photos||[]).map(p=>({...p}));showService();drawLines();drawZone();
  manual=!!o.manualCost;filled=!manual&&o.cost!=="";
  $("ftitle").textContent=editing?"Edit order "+editing.id:"New order";
  $("fnum").textContent=editing?"The order number can't be changed.":"The order number is assigned when you save, based on the year received.";
  $("costl").textContent=`Cost (${state.cur})`;$("ferr").textContent="";
  lastFocus=document.activeElement;
  $("form").hidden=false;lock();
  document.querySelector("#form .body").scrollTop=0;
  suggest();
  $("sumacts").innerHTML=actions(null,true)+`<button type="button" class="btn" id="sumdup">${icon("copy")}Duplicate</button><button type="button" class="btn" id="sumnew">${icon("plus")}New</button>`;
  $("sumdup").hidden=$("sumnew").hidden=!editing;
  $("sumdup").onclick=()=>{const o=editing;closeForm();duplicate(o)};
  $("sumnew").onclick=()=>{closeForm();openForm()};
  refreshPrice(!editing); /* a saved price is never changed just by opening it */
  $("name").focus({preventScroll:true});
}
$("phone").oninput=e=>{if(e.inputType!=="deleteContentBackward")e.target.value=formatPhone(e.target.value);suggest()};
$("name").oninput=suggest;
$("status").onchange=()=>{if($("status").value==="3"){$("given").value||=today()}else $("given").value="";syncCollection()};
$("collection").onchange=()=>{$("status").value=$("collection").value==="collected"?"3":"2";$("status").onchange()};
/* the date is optional, so clearing it leaves a collected order collected */
$("given").onchange=()=>{if($("given").value)$("status").value="3";syncCollection()};
$("f").addEventListener("input",()=>$("ferr").textContent="");
$("cancel").onclick=$("fclose").onclick=()=>{if(!busy)closeForm()};
let afterSave="";
$("sumacts").addEventListener("click",e=>{const b=e.target.closest("[data-after]");if(b&&!busy){afterSave=b.dataset.after;$("f").requestSubmit()}});
$("f").onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const after=afterSave;afterSave="";
  const v=Object.fromEntries(FIELDS.map(f=>[f,$(f).value.trim()]));
  const fail=m=>{$("ferr").textContent=m};
  if(!v.name)return fail("Type the customer's name.");
  if(!v.branch)return fail("Choose the branch the job came from.");
  if((v.phone||!v.email)&&v.phone.replace(/\D/g,"").length<7)return fail("Enter a telephone number with at least 7 digits, or an email.");
  if(v.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))return fail("Check the email address.");
  const lines=jobOf({service:v.service,...job,prints:job.prints});
  for(const list of Object.keys(LINE))for(const [i,l] of lines[list].entries()){
    const q=+l.qty,at=`${LINE[list]} line ${i+1}`;
    if(!(Number.isInteger(q)&&q>=1&&q<=999))return fail(`${at}: the number must be a whole number from 1 to 999.`);
    if(l.size==="Custom"&&!(l.cw>0&&l.ch>0))return fail(`${at}: enter the custom width and height.`);
  }
  if([v.discountPct,v.taxPct].some(p=>p!==""&&!(+p>=0&&+p<=100)))return fail("Discount and VAT are percentages from 0 to 100.");
  if(v.cost===""||!(+v.cost>=0))return fail("Enter the cost (0 or more).");
  if(v.deposit!==""&&!(+v.deposit>=0))return fail("Deposit must be 0 or more.");
  if(+v.deposit>+v.cost)return fail("The deposit is more than the total price.");
  if(!v.received)return fail("Choose the order date.");
  if(v.due&&v.due<v.received)return fail("Due date can't be earlier than the order date.");
  if(v.given&&v.given<v.received)return fail("Date collected can't be earlier than the order date.");
  busy=true;$("save").disabled=true;$("save").textContent="Saving…";fail("");
  try{
    const o={...v,cost:Math.round(+v.cost*100)/100,deposit:Math.round((+v.deposit||0)*100)/100,status:+v.status,...structuredClone(lines),manualCost:manual,sample:false,updatedAt:Date.now(),photos:[]};
    for(const p of pending){
      if(p.file){p.ref=await store.upload(p);delete p.file}
      o.photos.push({ref:p.ref});
    }
    /* the first size is what the order list sorts by */
    const first=o.prints[0]||o.scans[0];Object.assign(o,{size:first?.size||"",cw:first?.cw||"",ch:first?.ch||""});
    const old=editing;let id;
    if(old){id=old.id;await store.update(id,{...o,year:old.year,seq:old.seq})}
    else id=await store.create(o);
    if(old)for(const {ref} of old.photos)if(!o.photos.some(p=>p.ref===ref))store.drop(ref);
    closeForm();toast(old?`Order ${id} updated`:`Order ${id} saved`);go("order-"+id);
    /* the summary buttons save first, so the number is on whatever goes out */
    if(after)await act(after,{...o,id,status:o.status});
  }catch(err){fail(why(err))}
  finally{busy=false;$("save").disabled=false;$("save").textContent="Save order"}
};

/* ---------- events ---------- */
async function setStatus(id,status){
  const o=state.orders.find(a=>a.id===id);if(!o||o.status===status)return;
  const {id:_,...rest}=o;
  try{await store.update(id,{...rest,status,given:status===3?o.given||today():"",updatedAt:Date.now()});toast(`Order ${id}: ${STATUS[status]}`)}catch(err){toast(why(err))}
}
document.addEventListener("click",async e=>{
  const t=e.target.closest("[data-act],[data-dup],[data-newform],[data-go],[data-page],[data-pick],[data-copy],[data-call],[data-sort],[data-filter],[data-edit],[data-del],[data-next],[data-status],[data-wa],[data-clear],[data-shot],[data-folder],.order");
  if(!t)return;const d=t.dataset;
  if("go" in d)go(d.go);
  else if(d.page!==undefined){state.page=+d.page;renderList();$("main").scrollTop=0}
  else if(d.pick!==undefined)pickCustomer(d.pick);
  else if(d.act){const o=state.orders.find(a=>a.id===d.of);if(o)await act(d.act,o)}
  else if(d.dup){const o=state.orders.find(a=>a.id===d.dup);if(o)duplicate(o)}
  else if("newform" in d)openForm();
  else if("copy" in d){try{await navigator.clipboard.writeText(d.copy);toast("Number copied")}catch{toast("Copy is blocked. Select the number instead.")}}
  else if("call" in d){e.preventDefault();try{await invoke("call",{number:d.call})}catch{toast("No calling app is set up on this PC.")}}
  else if(d.sort){state.dir=state.sort===d.sort?-state.dir:1;state.sort=d.sort;state.page=null;renderList()}
  else if("filter" in d){state.filter=d.filter;state.page=null;renderList()}
  else if(d.edit)openForm(d.edit);
  else if(d.clear){e.preventDefault();pending.splice(+d.clear,1);drawZone();refreshPrice()}
  else if(d.wa){
    const o=state.orders.find(a=>a.id===d.wa);if(!o)return;
    try{await invoke("whatsapp",{number:waNumber(o.phone),text:readyMessage(o)})}catch(err){toast(why(err))}
  }
  else if("shot" in d){shot=+d.shot;route()}
  else if(d.status!==undefined)setStatus($("v-detail").dataset.id,+d.status);
  else if(d.folder){
    const o=state.orders.find(a=>a.id===d.folder);if(!o)return;
    /* size and copies go in the file name, ready for printing */
    const files=o.photos.map((p,i)=>{const l=lineFor(p,o);return{name:p.ref,label:Array.isArray(o.prints)?`photo-${i+1}`:`photo-${i+1}-${sizeText(l).replace("×","x").replace(/[^0-9x.]/g,"").replace(/\.{2,}/g,".")}${l.paper==="canvas"&&o.service!=="Photo Restoration"?"-canvas":""}-x${l.qty}`}}).filter(f=>!f.name.startsWith("sample:"));
    try{await invoke("order_folder",{id:o.id,files})}catch(err){toast(why(err))}
  }
  else if(d.del){
    const o=state.orders.find(a=>a.id===d.del);
    if(!o||!await confirmBox(`Delete order ${o.id} and its photos? This can't be undone. Its number won't be used again.`))return;
    try{await store.remove(o.id);o.photos.forEach(p=>store.drop(p.ref));go("");toast(`Order ${o.id} deleted`)}catch(err){toast(why(err))}
  }else if(d.next){
    const o=state.orders.find(a=>a.id===d.next);if(o)setStatus(o.id,o.status+1);
  }else if(d.id)go("order-"+d.id);
});
document.addEventListener("change",e=>{if(e.target.id==="files")takeFiles(e.target.files)});
/* Ctrl+V adds a copied picture to the open order; pasting text works as usual */
addEventListener("paste",e=>{
  if($("form").hidden||!$("confirm").hidden||busy)return;
  const files=[...e.clipboardData?.items||[]].filter(i=>i.kind==="file"&&i.type.startsWith("image/")).map(i=>i.getAsFile()).filter(Boolean);
  if(!files.length)return;
  e.preventDefault();takeFiles(files);
});
for(const ev of ["dragover","dragleave","drop"])document.addEventListener(ev,e=>{
  if(ev!=="dragleave")e.preventDefault();
  const z=e.target.closest?.("[data-zone]");if(!z)return;
  z.classList.toggle("over",ev==="dragover");
  if(ev==="drop")takeFiles(e.dataTransfer.files);
});
$("new").onclick=()=>openForm();
$("q").oninput=()=>{state.page=null;renderList()};
$("clearSamples").onclick=async()=>{try{for(const s of state.orders.filter(a=>a.sample))await store.remove(s.id);toast("Examples removed")}catch(err){toast(why(err))}};
addEventListener("hashchange",route);

/* ---------- appearance (this device) ---------- */
const defaultLook=()=>({v:2,theme:"dark",accent:"#38bdf8",accent2:"#8b5cf6",bgDark:"#0a0c16",bgLight:"#e9edf7",picture:null,dim:45,blur:8,panel:100,corners:16,size:100,glow:true,drift:true,animations:true,low:false});
const look=defaultLook();
const ACCENTS=[["Ocean","#38bdf8","#8b5cf6"],["Emerald","#34d399","#0ea5e9"],["Sunset","#fb923c","#ec4899"],["Rose","#fb7185","#a855f7"],["Gold","#fbbf24","#f97316"],["Graphite","#94a3b8","#64748b"]];
const BACKGROUNDS={dark:["#0a0c16","#000000","#17102b","#0a1f1c","#210c14","#0b1a33","#1c1917"],light:["#e9edf7","#ffffff","#f1ebfb","#e6f5ee","#fcecef","#e3f1fb","#f6f1e7"]};
/* settings from versions before 2.0 */
function upgradeLook(old){
  if(old.v===2)return old;
  const next={animations:old.motion!=="off",theme:old.theme==="light"||old.theme==="dark"?old.theme:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"};
  if(old.accent&&old.accent!=="#b3261e")next.accent=next.accent2=old.accent;
  if(old.bg){next.picture=old.bg;next.dim=old.dim??45;next.blur=0}
  return next;
}
function luminance(hex){
  const [r,g,b]=[1,3,5].map(i=>{const c=parseInt(hex.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
  return .2126*r+.7152*g+.0722*b;
}
let picURL="",picFor=null,picStill=false,zoomed=100;
/* in low-power mode a GIF is held on its first frame */
async function showPicture(picture,still){
  let blob=picture;
  if(still)try{blob=await shrink(picture,2560,.9)}catch{}
  if(picture!==picFor||still!==picStill)return;
  if(picURL)URL.revokeObjectURL(picURL);
  picURL=blob?URL.createObjectURL(blob):"";
  $("picture").style.backgroundImage=picURL?`url("${picURL}")`:"none";
  syncAppearance();
}
function applyLook(){
  const root=document.documentElement;
  root.dataset.theme=look.theme;root.dataset.motion=moving()?"on":"off";root.dataset.low=look.low?"on":"off";
  const vars={"--accent":look.accent,"--accent2":look.accent2,"--on-accent":(luminance(look.accent)+luminance(look.accent2))/2>.32?"#111827":"#ffffff",
    "--halo":(luminance(look.accent)+luminance(look.accent2))/2>.32?"rgb(255 255 255/.6)":"rgb(0 0 0/.35)",
    "--bg":look.theme==="dark"?look.bgDark:look.bgLight,"--panel-strength":look.panel/100,"--corner":look.corners+"px"};
  for(const [k,v] of Object.entries(vars))root.style.setProperty(k,v);
  const still=look.low&&look.picture?.type==="image/gif";
  if(picFor!==look.picture||picStill!==still){
    picFor=look.picture;picStill=still;showPicture(picFor,still);
  }
  $("picture").hidden=$("shade").hidden=!look.picture;
  $("picture").style.filter=look.blur&&!look.low?`blur(${look.blur}px)`:"";
  $("shade").style.opacity=look.dim/100;
  $("ambient").hidden=!look.glow||look.low;
  $("ambient").classList.toggle("drift",look.drift&&look.animations);
  $("flip").innerHTML=icon(look.theme==="dark"?"sun":"moon");
  if(zoomed!==look.size){zoomed=look.size;window.__TAURI__.webview.getCurrentWebview().setZoom(look.size/100).catch(()=>{})}
  syncAppearance();
}
let saveT,keeping=Promise.resolve();
function keep(){clearTimeout(saveT);saveT=null;keeping=kv("look",{...look}).catch(()=>toast("That setting could not be kept."))}
function setLook(patch){Object.assign(look,patch);applyLook();clearTimeout(saveT);saveT=setTimeout(keep,250)}
/* the new theme opens out as a circle from the button that was pressed */
function setTheme(theme,from){
  const apply=()=>setLook({theme});
  if(!document.startViewTransition||!moving()||!from)return apply();
  const {x,y}=from,r=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
  document.startViewTransition(apply).ready.then(()=>document.documentElement.animate({clipPath:[`circle(0 at ${x}px ${y}px)`,`circle(${r}px at ${x}px ${y}px)`]},{duration:650,easing:"cubic-bezier(.6,0,.2,1)",pseudoElement:"::view-transition-new(root)"})).catch(()=>{});
}
/* a background too pale for dark (or too deep for light) switches theme, so text stays readable */
function setBackground(c){
  const theme=luminance(c)>.3?"light":"dark";
  setLook(theme==="light"?{bgLight:c,theme}:{bgDark:c,theme});
}
$("flip").onclick=e=>setTheme(look.theme==="dark"?"light":"dark",{x:e.clientX,y:e.clientY});

const card=(title,ic,body,aside="")=>`<section class="glass panel card"><header>${icon(ic)}<h2>${title}</h2><div class="aside-slot">${aside}</div></header><div class="stackv">${body}</div></section>`;
const slider=(key,label,min,max,unit)=>`<label class="slide"><span>${label}</span><input class="r" type="range" min="${min}" max="${max}" data-slide="${key}" data-unit="${unit}" aria-label="${label}"><output></output></label>`;
const toggle=(key,label,hint)=>`<button type="button" class="toggle" role="switch" data-toggle="${key}"><span>${label}<small>${hint}</small></span><i></i></button>`;
const colour=(key,label,dots="")=>`<div class="line-row"><span>${label}</span>${dots}<input type="color" class="swatch" data-colour="${key}" aria-label="Custom ${label.toLowerCase()}" title="Pick any colour"></div>`;
function buildAppearance(){
  $("v-appearance").innerHTML=
    card("Theme and colours","palette",
      `<div class="presets">${ACCENTS.map(([n,a,b])=>`<button type="button" class="btn" data-preset="${n}"><i style="background:linear-gradient(135deg,${a},${b})"></i>${n}</button>`).join("")}</div>`
      +colour("accent","Main colour")+colour("accent2","Second colour")+colour("bg","Background",`<span class="row" id="bgdots"></span>`),
      `<div class="seg" id="themeseg"><span class="thumbpill"></span><button type="button" data-set-theme="dark">${icon("moon")}Dark</button><button type="button" data-set-theme="light">${icon("sun")}Light</button></div>`)
   +card("Background picture","image",
      `<div class="line-row"><input type="file" id="bgfile" accept="image/*" hidden><img id="preview" class="preview" alt="Your background"><button type="button" class="btn" id="choose">${icon("upload")}<span id="chooset"></span></button><button type="button" class="btn" id="match">${icon("wand")}Match colours</button><button type="button" class="btn" id="nobg">${icon("trash")}Remove</button></div>
       <p class="muted" id="bghint">Use any picture or GIF of your own.</p>
       <div class="stackv" id="picsliders">${slider("dim","Shade over picture",0,90,"%")}${slider("blur","Picture blur",0,30,"px")}</div>`)
   +card("Panels and text","layers",
      slider("panel","Panel strength",40,250,"%")+slider("corners","Rounded corners",4,28,"px")
      +`<div class="slide"><span>Text size</span><div class="seg" id="sizeseg" style="justify-self:start"><span class="thumbpill"></span><button type="button" data-size="90">Small</button><button type="button" data-size="100">Normal</button><button type="button" data-size="110">Large</button></div></div>`)
   +card("Motion","spark",
      toggle("low","Low-power mode","For an older PC: no animations, glows or blur")+toggle("animations","Animations","Fades, entrances, ripples and the theme change")+toggle("glow","Colour glows","Soft light in your two colours behind the panels")+toggle("drift","Moving background","The glows drift slowly"))
   +card("Shop and data","store",
      `<div class="line-row"><span>Currency symbol</span><input id="currency" class="field" maxlength="5" style="width:96px" aria-label="Currency symbol"></div>
       <div class="line-row"><span>Automatic backup<small class="muted" id="backupwhere"></small></span><span class="row"><button type="button" class="btn" id="backupdir">${icon("folder")}<span id="backupdirt"></span></button><button type="button" class="btn" id="backupnow">Back up now</button><button type="button" class="btn" id="backupoff">Turn off</button></span></div>
       <div class="row"><button type="button" class="btn" id="backup">${icon("save")}Back up everything…</button><button type="button" class="btn" id="folder">${icon("folder")}Open data folder</button><button type="button" class="btn" id="check">${icon("refresh")}Check for updates</button></div>
       <p class="muted" id="version"></p>`)
   +`<button type="button" class="btn" id="reset" style="align-self:center">${icon("reset")}Reset appearance</button>`;
  $("choose").onclick=()=>$("bgfile").click();
  $("bgfile").onchange=()=>choosePicture($("bgfile").files[0]);
  $("nobg").onclick=()=>setLook({picture:null});
  $("match").onclick=matchColours;
  $("reset").onclick=()=>setLook(defaultLook());
  $("currency").value=state.cur;
  $("currency").onchange=async()=>{try{await store.settings({currency:$("currency").value.trim()||"$"});toast("Currency saved")}catch(err){toast(why(err))}};
  $("backup").onclick=async()=>{try{const p=await invoke("backup");if(p)toast("Backup saved to "+p)}catch(err){toast(why(err))}};
  $("backupdir").onclick=chooseBackup;
  $("backupnow").onclick=async()=>{if(await runBackup())toast("Backup is up to date.")};
  $("backupoff").onclick=async()=>{try{await store.settings({backupDir:""})}catch(err){toast(why(err))}};
  syncBackup();
  $("folder").onclick=()=>invoke("open_folder").catch(err=>toast(why(err)));
  $("check").onclick=()=>checkUpdate(true);
  window.__TAURI__.app.getVersion().then(v=>$("version").textContent="Photo Lab Desk "+v);
  syncAppearance();
}
function showAppearance(){
  if(!$("v-appearance").firstChild)buildAppearance();
  [...$("v-appearance").children].forEach((c,i)=>{c.classList.remove("rise");void c.offsetWidth;c.style.setProperty("--n",i);c.classList.add("rise")});
}
function syncAppearance(){
  const view=$("v-appearance");if(!view.firstChild)return;
  const bg=look.theme==="dark"?look.bgDark:look.bgLight;
  seg($("themeseg"),look.theme==="light"?1:0);seg($("sizeseg"),[90,100,110].indexOf(look.size));
  for(const b of view.querySelectorAll("[data-preset]")){const [,a,c]=ACCENTS.find(p=>p[0]===b.dataset.preset),on=look.accent===a&&look.accent2===c;b.classList.toggle("on",on);b.setAttribute("aria-pressed",on)}
  $("bgdots").innerHTML=BACKGROUNDS[look.theme].map(c=>`<button type="button" class="dot" data-bg="${c}" style="background:${c}" aria-label="Background ${c}" aria-pressed="${bg===c}"></button>`).join("");
  for(const i of view.querySelectorAll("[data-colour]"))i.value=i.dataset.colour==="bg"?bg:look[i.dataset.colour];
  for(const i of view.querySelectorAll("[data-slide]")){i.value=look[i.dataset.slide];i.nextElementSibling.textContent=look[i.dataset.slide]+i.dataset.unit}
  for(const b of view.querySelectorAll("[data-toggle]"))b.setAttribute("aria-checked",look[b.dataset.toggle]);
  view.querySelector('[data-toggle="drift"]').hidden=!look.glow;
  const has=!!look.picture;
  $("preview").hidden=$("match").hidden=$("nobg").hidden=$("picsliders").hidden=!has;
  $("bghint").hidden=has;$("chooset").textContent=has?"Change picture":"Choose a picture";
  if(has&&$("preview").dataset.url!==picURL){$("preview").src=picURL;$("preview").dataset.url=picURL}
}
$("v-appearance").addEventListener("click",e=>{
  const t=e.target.closest("[data-preset],[data-set-theme],[data-bg],[data-size],[data-toggle]");if(!t)return;const d=t.dataset;
  if(d.preset){const [,accent,accent2]=ACCENTS.find(p=>p[0]===d.preset);setLook({accent,accent2})}
  else if(d.setTheme)setTheme(d.setTheme,{x:e.clientX,y:e.clientY});
  else if(d.bg)setBackground(d.bg);
  else if(d.size)setLook({size:+d.size});
  else setLook({[d.toggle]:!look[d.toggle]});
});
$("v-appearance").addEventListener("input",e=>{
  const d=e.target.dataset;
  if(d.slide)setLook({[d.slide]:+e.target.value});
  else if(d.colour==="bg")setBackground(e.target.value);
  else if(d.colour)setLook({[d.colour]:e.target.value});
});
/* GIFs are kept whole so they still move; big still pictures are shrunk so they draw quickly */
async function choosePicture(file){
  $("bgfile").value="";if(!file)return;
  if(file.size>25e6)return toast("Choose a picture under 25 MB.");
  try{
    const img=await createImageBitmap(file),r=Math.min(1,2560/Math.max(img.width,img.height));
    let picture=file;
    if(file.type!=="image/gif"&&r<1){
      const c=document.createElement("canvas");c.width=Math.round(img.width*r);c.height=Math.round(img.height*r);
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);
      picture=await new Promise(ok=>c.toBlob(ok,"image/jpeg",.9));
    }
    setLook({picture});
  }catch{toast("That picture could not be opened.")}
}
/* picks the two strongest, clearly different colours in the picture */
async function matchColours(){
  try{
    const img=await createImageBitmap(look.picture),c=document.createElement("canvas");c.width=c.height=32;
    const x=c.getContext("2d");x.drawImage(img,0,0,32,32);
    const p=x.getImageData(0,0,32,32).data,found=[];
    for(let i=0;i<p.length;i+=4){const hi=Math.max(p[i],p[i+1],p[i+2]),lo=Math.min(p[i],p[i+1],p[i+2]);found.push([(hi-lo)*(1-Math.abs(hi-170)/255),p[i],p[i+1],p[i+2]])}
    found.sort((a,b)=>b[0]-a[0]);
    if(found[0][0]<12)return toast("That picture has no strong colour to match.");
    const first=found[0],second=found.find(f=>f[0]>12&&Math.abs(f[1]-first[1])+Math.abs(f[2]-first[2])+Math.abs(f[3]-first[3])>110)||first;
    const hex=f=>"#"+f.slice(1).map(v=>v.toString(16).padStart(2,"0")).join("");
    setLook({accent:hex(first),accent2:hex(second)});
  }catch{toast("Could not read colours from that picture.")}
}

/* ---------- automatic backup ---------- */
const backup={timer:0,running:null,again:false,error:"",at:null,later:false};
function queueBackup(){clearTimeout(backup.timer);backup.timer=setTimeout(runBackup,8000)}
/* resolves true when the folder is up to date */
function runBackup(){
  clearTimeout(backup.timer);backup.timer=0;
  if(!state.backupDir)return Promise.resolve(false);
  if(backup.running){backup.again=true;return backup.running}
  backup.running=(async()=>{
    do{
      backup.again=false;
      try{await invoke("auto_backup",{folder:state.backupDir});backup.error="";backup.at=new Date()}
      catch(err){backup.error=why(err)}
      syncBackup();
    }while(backup.again&&state.backupDir);
    backup.running=null;
    return !backup.error;
  })();
  syncBackup();
  return backup.running;
}
async function chooseBackup(){
  try{
    const folder=await invoke("pick_folder");if(!folder)return;
    await store.settings({backupDir:folder});
    if(await runBackup())toast("Backed up. It now happens by itself.");
  }catch(err){toast(why(err))}
}
function syncBackup(){
  const on=!!state.backupDir,bar=$("backupbar"),failed=on&&!!backup.error;
  /* the reminder stays on the order list; a failure shows everywhere */
  bar.hidden=!state.ready||(on?!failed:backup.later||!!location.hash.slice(1));
  bar.classList.toggle("warn",failed);
  $("backuptext").textContent=failed?`Automatic backup failed: ${backup.error}. Plug the drive back in, or choose another folder.`:"Photos are only on this PC. Choose a USB drive or OneDrive folder to back up to.";
  $("backuplater").hidden=failed;
  if(!$("backupwhere"))return;
  $("backupwhere").textContent=!on?"Off":state.backupDir+(backup.running?" · backing up…":backup.error?" · not working: "+backup.error:backup.at?" · last backed up "+backup.at.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}):"");
  $("backupdirt").textContent=on?"Change folder":"Choose folder";
  $("backupnow").hidden=$("backupoff").hidden=!on;
}
$("backupchoose").onclick=chooseBackup;
$("backuplater").onclick=()=>{backup.later=true;syncBackup()};
/* catches a drive that was plugged back in */
setInterval(runBackup,3600e3);

/* ---------- price list and message ---------- */
function showPrices(){
  const view=$("v-prices");
  if(!view.firstChild){
    const field=(key,label,unit)=>`<label><span>${label}</span><input class="field" type="number" min="0" step="0.01" inputmode="decimal" data-rate="${key}" aria-label="${label}"><small class="muted">${unit}</small></label>`;
    view.innerHTML=card("Rates","money",`<div class="grid four rates">${field("photo","Photo paper","per square inch")}${field("canvas","Archival canvas","per square inch")}${field("scan","Scanning","per 8×10 or part of one")}${field("restore","Restoration","per 30 minutes or part")}</div>`,`<span class="muted" id="curtag"></span>`)
      +card("Price list","ruler",`<div class="prices" id="table"></div><p class="muted">Grey figures come from the rates above. Type your own price for any size, or clear it to go back. Saved orders keep the price they were given.</p><h3 class="mid">Restoration and retouching</h3><div class="prices two" id="tiers"></div>`)
      +card("VAT and printed sheets","note",`<div class="grid"><label><span>VAT % on new orders</span><input class="field" type="number" min="0" max="100" step="0.1" data-shop="taxPct" placeholder="0"></label><label><span>VAT is</span><select class="field" data-shop="vatMode"><option value="add">Added to prices</option><option value="included">Already in prices</option></select></label>
        <label><span>Shop name on sheets</span><input class="field" maxlength="60" data-shop="shopName"></label><label><span>Phone or address on sheets</span><input class="field" maxlength="120" data-shop="shopContact"></label></div>`)
      +card("WhatsApp: order ready","chat",`<textarea id="message" class="field" rows="3" maxlength="600" aria-label="Order ready message"></textarea>
        <p class="muted">{name}, {order}, {branch}, {total} and {balance} are filled in for each order.</p><p class="bubble" id="bubble"></p>`)
      +card("WhatsApp quote","chat",`<textarea id="quote" class="field" rows="6" maxlength="600" aria-label="Quote message"></textarea>
        <p class="muted">Also fills in {job} and {breakdown}. The breakdown is left out if you changed the cost by hand.</p><p class="bubble" id="qbubble"></p>`);
    $("table").innerHTML="<b>Size</b><b>Photo paper</b><b>Canvas</b><b>Scanning</b>"+SIZES.map(s=>`<span>${s}</span>`+[["photo","photo paper"],["canvas","canvas"],["scan","scanning"]].map(([k,l])=>`<input class="field" type="number" min="0" step="0.01" inputmode="decimal" data-size="${s}" data-kind="${k}" aria-label="${s} ${l} price">`).join("")).join("");
    view.addEventListener("change",async e=>{
      const key=e.target.dataset.rate,shop=e.target.dataset.shop,{size,kind}=e.target.dataset;
      try{
        if(size){
          const sizePrices=structuredClone(state.sizePrices),v=e.target.value.trim();
          sizePrices[size]={...sizePrices[size]};
          if(v===""||!(+v>=0))delete sizePrices[size][kind];else sizePrices[size][kind]=cents(+v);
          if(!Object.keys(sizePrices[size]).length)delete sizePrices[size];
          await store.settings({sizePrices});syncPrices();toast("Price saved");return;
        }
        if(shop){await store.settings({[shop]:e.target.value.trim()});toast("Saved");return}
        if(key){
          const rates={...state.rates},v=e.target.value.trim();
          if(v===""||!(+v>=0))delete rates[key];else rates[key]=+v;
          await store.settings({rates});e.target.blur();syncPrices();toast("Rate saved");
        }else if(e.target.id==="message"||e.target.id==="quote"){await store.settings({[e.target.id]:e.target.value.trim()});toast("Message saved")}
      }catch(err){toast(why(err))}
    });
    $("message").oninput=()=>preview($("message").value);
    $("quote").oninput=()=>previewQuote($("quote").value);
  }
  syncPrices();
  [...view.children].forEach((c,i)=>{c.classList.remove("rise");void c.offsetWidth;c.style.setProperty("--n",i);c.classList.add("rise")});
}
function preview(template){
  const keep=state.message;state.message=template;
  $("bubble").textContent=readyMessage({name:"Alicia",id:"2027-001",branch:BRANCHES[1],cost:45,deposit:20});
  state.message=keep;
}
function previewQuote(template){
  const keep=state.quote;state.quote=template;
  const o={name:"Alicia",id:"2027-001",service:"Print + Restoration",size:"8×10",qty:1,restore:"1",photos:[]};
  $("qbubble").textContent=quoteMessage({...o,cost:priceOf(o).total});
  state.quote=keep;
}
function syncPrices(){
  if(!$("v-prices").firstChild)return;
  $("curtag").textContent=state.cur;
  for(const i of $("v-prices").querySelectorAll("[data-rate]"))if(i!==document.activeElement)i.value=rate(i.dataset.rate);
  for(const i of $("table").querySelectorAll("input")){
    const {size,kind}=i.dataset;
    i.placeholder=worked(kind,{size}).toFixed(2);
    if(i!==document.activeElement)i.value=state.sizePrices[size]?.[kind]??"";
  }
  $("tiers").innerHTML="<b>Level</b><b>Price</b>"+[1,2,3,4].map(n=>`<span>${tier(n)}</span><span>${esc(money(n*rate("restore")))}</span>`).join("")+`<span>Each further 30 minutes</span><span>+${esc(money(rate("restore")))}</span>`;
  for(const i of $("v-prices").querySelectorAll("[data-shop]"))if(i!==document.activeElement)i.value=state[i.dataset.shop];
  if($("message")!==document.activeElement){$("message").value=state.message||DEFAULT_MESSAGE;preview($("message").value)}
  if($("quote")!==document.activeElement){$("quote").value=state.quote||DEFAULT_QUOTE;previewQuote($("quote").value)}
}
/* orders turn late at midnight, even if the app is left open */
let day=today();
setInterval(()=>{if(day!==today()){day=today();shownIds="";route()}},60e3);

/* ---------- export, updates, window ---------- */
$("csv").onclick=async()=>{
  const rows=[["Order","Name","Branch","Phone","Email","Service","Size","Total price","Deposit paid","Balance due","Order date","Due","Date collected","Status","Consultant","Photos sent to frame","Finished size","Frame","Frame number","Glazing","Matting colour","Matting size","Notes","Scans"],...[...state.orders].sort(byNum).map(o=>[o.id,o.name,o.branch,o.phone,o.email,o.service,sizeSummary(o),o.cost,o.deposit,balanceOf(o),o.received,o.due,o.given,STATUS[o.status],o.consultant,o.photosSent,o.finished,o.frame,o.frameNo,o.glazing,o.matColour,o.matSize,o.notes,jobOf(o).scans.map(l=>`${sizeText(l)} x${whole(l.qty)}`).join("; ")])];
  await saveCSV(`orders-${today()}.csv`,rows);
};
async function saveCSV(name,rows){
  const cell=v=>{let t=String(v??"");if(/^[=+\-@\t]/.test(t))t="'"+t;return `"${t.replace(/"/g,'""')}"`};
  try{if(await invoke("export_csv",{name,text:"\ufeff"+rows.map(r=>r.map(cell).join(",")).join("\r\n")}))toast("CSV saved")}catch(e){toast(why(e))}
}

/* ---------- monthly report: what has not been collected ---------- */
let month=today().slice(0,7);
const REPORT=["Customer Name","Customer Contact","Order Date","Framing Consultant","Finished Size","Balance Due"];
/* example orders are not money anyone owes */
const outstanding=m=>state.orders.filter(o=>!o.sample&&o.status<3&&(!m||o.received.startsWith(m))).sort((a,b)=>a.received.localeCompare(b.received)||byNum(a,b));
const owing=list=>list.reduce((t,o)=>t+Math.round(balanceOf(o)*100),0)/100;
const reportCells=o=>[o.name,o.phone||o.email||"—",nice(o.received),o.consultant||"—",o.finished||sizeSummary(o),money(balanceOf(o))];
const monthName=m=>m?new Date(m+"-15T12:00").toLocaleDateString(undefined,{month:"long",year:"numeric"}):"all months";
let kind="all";
const ALL=["Order","Order Date","Customer Name","Customer Contact","Job","Status","Total","Balance Due"];
const jobs=m=>state.orders.filter(o=>!o.sample&&(!m||o.received.startsWith(m))).sort((a,b)=>a.received.localeCompare(b.received)||byNum(a,b));
const sum=(list,of)=>list.reduce((t,o)=>t+Math.round(of(o)*100),0)/100;
function report(){
  const all=kind==="all",list=all?jobs(month):outstanding(month),done=list.filter(o=>o.status>=2).length;
  const head=all?ALL:REPORT;
  const cells=all?o=>[o.id,nice(o.received),o.name,o.phone||o.email||"—",`${o.service}: ${sizeSummary(o)}`,STATUS[o.status],money(o.cost),money(balanceOf(o))]:reportCells;
  const raw=all?o=>[o.id,o.received,o.name,o.phone||o.email,`${o.service}: ${sizeSummary(o)}`,STATUS[o.status],o.cost,balanceOf(o)]:o=>[o.name,o.phone||o.email,o.received,o.consultant,o.finished||sizeSummary(o),balanceOf(o)];
  const label=all?`Total jobs: ${list.length} (${done} ready or collected)`:`Total outstanding jobs: ${list.length}`;
  const totals=all?[sum(list,o=>+o.cost),owing(list)]:[owing(list)];
  return{all,list,head,cells,raw,label,totals,title:all?"All jobs":"Outstanding jobs"};
}
const table=(r,links)=>`<table><thead><tr>${r.head.map((c,i)=>`<th${i>=r.head.length-r.totals.length?' class="r"':""}>${c}</th>`).join("")}</tr></thead><tbody>${r.list.map(o=>`<tr${links?` data-go="order-${esc(o.id)}" tabindex="0"`:""}>${r.cells(o).map((v,i)=>`<td${i>=r.head.length-r.totals.length?' class="r"':""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody><tfoot><tr class="total"><td colspan="${r.head.length-r.totals.length}">${r.label}</td>${r.totals.map(t=>`<td class="r">${esc(money(t))}</td>`).join("")}</tr></tfoot></table>`;
function renderReport(){
  const view=$("v-report");
  if(!view.firstChild){
    view.innerHTML=`<div class="glass panel report rise"><div class="tools"><div class="seg" id="rkind"><span class="thumbpill"></span><button type="button" data-kind="all">All jobs</button><button type="button" data-kind="due">Outstanding</button></div><h2 id="rtitle"></h2><div class="spacer"></div>
      <input type="month" class="field" id="rmonth" aria-label="Report month"><button type="button" class="btn" id="rall"></button>
      <button type="button" class="btn" id="rprint">${icon("download")}Print / PDF</button><button type="button" class="btn" id="rcsv">CSV</button></div><div id="rbody"></div></div>`;
    $("rkind").onclick=e=>{const b=e.target.closest("[data-kind]");if(b){kind=b.dataset.kind;renderReport()}};
    $("rmonth").onchange=()=>{month=$("rmonth").value;renderReport()};
    $("rall").onclick=()=>{month=month?"":today().slice(0,7);renderReport()};
    $("rprint").onclick=()=>{const r=report();$("print").innerHTML=`<header><div><h1>${esc(state.shopName||"Photo Lab Desk")}</h1><p>${esc(state.shopContact)}</p></div><div class="r"><b>${r.title}</b><h2>${esc(monthName(month))}</h2><p>Printed ${nice(today())}</p></div></header>${table(r,false)}`;window.print()};
    $("rcsv").onclick=()=>{const r=report();saveCSV(`${r.all?"jobs":"outstanding"}-${month||"all"}.csv`,[r.head,...r.list.map(r.raw),[r.label,...Array(r.head.length-1-r.totals.length).fill(""),...r.totals]])};
  }
  const r=report(),more=!r.all&&month?outstanding("").length-r.list.length:0;
  seg($("rkind"),r.all?0:1);
  $("rtitle").textContent=monthName(month);
  if(document.activeElement!==$("rmonth"))$("rmonth").value=month;
  $("rall").textContent=month?"All months":"This month";
  $("rbody").innerHTML=table(r,true)+(r.list.length?"":`<p class="empty">No ${r.all?"jobs":"outstanding jobs"}${month?` for ${esc(monthName(month))}`:""}.</p>`)+(more?`<p class="soon">${more} more outstanding from other months. Choose All months to include ${more>1?"them":"it"}.</p>`:"");
}

/* ---------- customer database ---------- */
let editClient=null;
function renderCustomers(){
  const view=$("v-customers");
  if(!view.firstChild){
    view.innerHTML=`<form class="glass panel report" id="cform" hidden novalidate><h2 id="ctitle"></h2><div class="grid three"><label><span>Name</span><input class="field" id="cname" maxlength="80"></label><label><span>Number</span><input class="field" id="cphone" type="tel"></label><label><span>Email</span><input class="field" id="cemail" type="email" maxlength="120"></label></div>
      <div class="tools"><p class="bad" id="cerr" role="alert"></p><div class="spacer"></div><button type="button" class="btn" id="ccancel">Cancel</button><button type="submit" class="btn primary">Save customer</button></div></form>
      <div class="glass panel report rise"><div class="tools"><input class="field grow" id="cq" type="search" placeholder="Search by name, number or email" aria-label="Search customers"><button type="button" class="btn" id="cadd">${icon("plus")}Add customer</button><button type="button" class="btn" id="ccsv">CSV</button></div><div id="cbody"></div></div>`;
    $("cq").oninput=renderCustomers;
    $("cadd").onclick=()=>openClient({name:"",phone:"",email:"",orders:[]});
    $("ccancel").onclick=()=>{editClient=null;$("cform").hidden=true};
    $("cphone").oninput=e=>{if(e.inputType!=="deleteContentBackward")e.target.value=formatPhone(e.target.value)};
    $("cform").onsubmit=saveClient;
    $("ccsv").onclick=()=>saveCSV("customers.csv",[["Name","Number","Email","Orders","Total spent","Last order"],...clientList().map(c=>[c.name,c.phone,c.email,c.orders.length,sum(c.orders,o=>+o.cost),c.orders[0]?.received||""])]);
    $("cbody").onclick=async e=>{
      const b=e.target.closest("[data-c]");if(!b)return;
      const c=customers().find(a=>a.key===b.dataset.key);if(!c)return;
      if(b.dataset.c==="edit")openClient(c);
      else if(b.dataset.c==="order"){openForm();pickCustomer(c.key)}
      else if(await confirmBox(`Remove ${c.name} from the customer database?`))try{await store.forget(c.id);toast("Customer removed")}catch(err){toast(why(err))}
    };
  }
  const q=$("cq").value.trim().toLowerCase(),digits=q.replace(/\D/g,""),all=clientList();
  const found=all.filter(c=>!q||c.name.toLowerCase().includes(q)||(c.email||"").toLowerCase().includes(q)||(digits.length>2&&c.phone.replace(/\D/g,"").includes(digits)));
  $("cbody").innerHTML=`<table><thead><tr><th>Name</th><th>Number</th><th>Email</th><th>Orders</th><th>Total spent</th><th>Last order</th><th></th></tr></thead><tbody>${found.slice(0,100).map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phone)||"—"}</td><td>${esc(c.email)||"—"}</td><td>${c.orders.length}</td><td>${esc(money(sum(c.orders,o=>+o.cost)))}</td><td>${c.orders[0]?nice(c.orders[0].received):"—"}</td><td class="r"><span class="row"><button type="button" class="btn" data-c="order" data-key="${esc(c.key)}">New order</button><button type="button" class="btn square" data-c="edit" data-key="${esc(c.key)}" aria-label="Edit ${esc(c.name)}" title="Edit">${icon("edit")}</button>${c.orders.length?"":`<button type="button" class="btn square" data-c="delete" data-key="${esc(c.key)}" aria-label="Remove ${esc(c.name)}" title="Remove">${icon("trash")}</button>`}</span></td></tr>`).join("")}</tbody></table>${found.length?"":`<p class="empty">${all.length?"No customer matches that.":"No customers yet. They are saved as you take orders, or add one here."}</p>`}${found.length>100?`<p class="soon">Showing 100 of ${found.length}. Search to find the rest.</p>`:`<p class="muted">${all.length} customer${all.length===1?"":"s"}</p>`}`;
}
const clientList=()=>customers().filter(c=>c.id||c.orders.some(o=>!o.sample)).sort((a,b)=>a.name.localeCompare(b.name));
function openClient(c){
  editClient=c;
  $("ctitle").textContent=c.name?"Edit "+c.name:"Add customer";
  $("cname").value=c.name;$("cphone").value=c.phone;$("cemail").value=c.email||"";$("cerr").textContent="";
  $("cform").hidden=false;$("main").scrollTop=0;$("cname").focus({preventScroll:true});
}
async function saveClient(e){
  e.preventDefault();
  const c={id:editClient.id||crypto.randomUUID(),name:$("cname").value.trim(),phone:$("cphone").value.trim(),email:$("cemail").value.trim()};
  const fail=m=>{$("cerr").textContent=m};
  if(!c.name)return fail("Type the customer's name.");
  if((c.phone||!c.email)&&c.phone.replace(/\D/g,"").length<7)return fail("Enter a number with at least 7 digits, or an email.");
  const clash=customers().find(a=>a.key===customerKey(c)&&a.key!==editClient.key);
  if(clash)return fail(`That is already saved for ${clash.name}.`);
  try{await store.client(c,editClient.orders.map(o=>o.id));editClient=null;$("cform").hidden=true;toast("Customer saved")}catch(err){fail(why(err))}
}

async function checkUpdate(manual){
  try{
    const up=await window.__TAURI__.updater.check();
    if(!up){if(manual)toast("You have the latest version.");return}
    $("uptext").textContent=`Version ${up.version} is ready.`;$("updatebar").hidden=false;
    $("upnow").onclick=async()=>{
      if(!$("form").hidden)return toast("Save or close the open order first.");
      $("upnow").disabled=true;$("uptext").textContent="Downloading the update…";
      try{await up.downloadAndInstall();await window.__TAURI__.process.relaunch()}
      catch(e){$("upnow").disabled=false;$("uptext").textContent="The update failed. Try again later."}
    };
  }catch{if(manual)toast("Could not check for updates. Check the internet connection.")}
}
$("later").onclick=()=>$("updatebar").hidden=true;

const appWindow=window.__TAURI__.window.getCurrentWindow();
$("w-min").onclick=()=>appWindow.minimize();
$("w-max").onclick=()=>appWindow.toggleMaximize();
$("w-close").onclick=async()=>{
  if(busy)return toast("Still saving. Try again in a moment.");
  if(saveT)keep();
  /* a change still waiting to be backed up is copied first, within reason */
  const last=backup.timer?runBackup():backup.running;
  if(last)await Promise.race([last,sleep(5000)]);
  await Promise.race([keeping,sleep(1500)]);
  appWindow.close();
};

/* ---------- start ---------- */
function notice(t){$("notice").textContent=t;$("notice").hidden=!t}
function receive(list,data){
  const cur=data.currency;
  state.orders=list.filter(o=>o&&Number.isInteger(o.seq)).map(upgradeOrder).map(o=>({...o,phone:String(o.phone??""),name:o.name||(o.sample&&SAMPLES[o.seq-1]?.name)||"",branch:o.branch||(o.sample&&SAMPLES[o.seq-1]?.branch)||"",notes:String(o.notes??""),size:String(o.size??""),status:[0,1,2,3].includes(o.status)?o.status:0}));
  state.cur=cur;state.rates=data.rates||{};state.sizePrices=data.sizePrices||{};state.clients=data.clients||[];state.message=data.message||"";state.quote=data.quote||"";state.itemised=data.itemised!==false;state.shopName=data.shopName||"";state.shopContact=data.shopContact||"";state.taxPct=data.taxPct||"";state.vatMode=data.vatMode||"add";state.ready=true;
  if(state.backupDir!==(data.backupDir||"")){state.backupDir=data.backupDir||"";backup.error="";backup.at=null}
  syncBackup();
  if($("currency")&&document.activeElement!==$("currency"))$("currency").value=cur;
  route();
}
function enter(){
  booted=true;lastRoute=null;
  document.body.classList.add("booted");$("splash").classList.add("gone");
  route();
}
async function start(){
  for(const el of document.querySelectorAll("[data-ic]"))el.insertAdjacentHTML("afterbegin",icon(el.dataset.ic));
  try{const saved=await kv("look");if(saved)Object.assign(look,upgradeLook(saved))}catch{}
  applyLook();route();
  /* the window stays hidden until there is something painted, so there is no white flash */
  appWindow.show().then(()=>appWindow.setFocus()).catch(()=>{});
  const shown=sleep(moving()?1600:200);
  try{
    store=await diskStore();store.watch(receive);
    await shown;enter();
    runBackup();checkUpdate();setInterval(checkUpdate,4*3600e3);
  }catch(e){await shown;enter();$("new").disabled=true;notice("Your orders could not be opened, so nothing has been changed. "+why(e))}
}
start();
