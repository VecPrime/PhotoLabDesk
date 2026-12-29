"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const STATUS=["Received","In Progress","Ready for Pickup","Given/Completed"];
const SIZES=["3.5×5","4×6","5×7","6×8","8×10","8×12","11×14","16×20","20×30"];
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const nice=d=>/^\d{4}-\d\d-\d\d$/.test(d)?new Date(d+"T12:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"—";
const number=(y,s)=>y+"-"+String(s).padStart(3,"0");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const SAMPLES=[
 [1,"Alicia Mohammed","(555) 201-4417","Photo Restoration","5×7",45,"2027-01-04","2027-01-11",3,"Wedding portrait. Repair creases and lower-left tear. Matte finish."],
 [2,"Kevin Charles","(555) 348-9021","Photo Printing","4×6",18,"2027-01-05","",2,"30 holiday prints, glossy."],
 [3,"Priya Ramdeen","(555) 672-1180","Print + Restoration","8×10",85,"2027-01-08","",1,"Grandfather's service photo. Remove water stains. Customer wants it framed, black frame."],
 [4,"Marcus Joseph","(555) 915-3306","Photo Restoration","11×14",120,"2027-01-12","",1,"Heavy fading. Restore tones, keep a natural sepia look."],
 [5,"Natalie Baptiste","(555) 430-7754","Print + Restoration","16×20",160,"2027-01-15","",0,"Family group. Lustre paper. Call before printing."]
].map(([seq,name,phone,service,size,cost,received,given,status,notes])=>({year:2027,seq,name,phone,service,size,cw:"",ch:"",cost,received,given,status,notes,before:"sample:"+seq+":b",after:status?"sample:"+seq+":a":"",sample:true}));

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
const src=(ref,small)=>!ref?"":ref.startsWith("sample:")?sampleArt(ref):/^[a-z0-9-]+\.[a-z]+$/.test(ref)?convertFileSrc(photoDir+sep+(small?ref+".thumb.jpg":ref)):"";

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
  const emit=()=>cb(Object.entries(data.orders).map(([id,o])=>({...o,id})),data.currency);
  /* one write at a time; memory only changes after the disk write succeeds */
  const change=fn=>{const run=queue.then(async()=>{const next=structuredClone(data),out=fn(next);await invoke("save",{data:next});data=next;emit();return out});queue=run.catch(()=>{});return run};
  if(!data){data={orders:{},counters:{},currency:"TT$"};await change(d=>{for(const o of SAMPLES)d.orders[number(o.year,o.seq)]=o})}
  return{
    watch(f){cb=f;emit()},
    create:o=>change(d=>{
      const y=+o.received.slice(0,4);
      if(y>=2027)for(const [id,a] of Object.entries(d.orders))if(a.sample)delete d.orders[id];
      const used=Object.values(d.orders).filter(a=>a.year===y&&!a.sample).map(a=>a.seq);
      let n=Math.max(0,d.counters[y]||0,...used)+1;
      while(d.orders[number(y,n)])n++;
      d.counters[y]=n;d.orders[number(y,n)]={...o,year:y,seq:n};return number(y,n)}),
    update:(id,o)=>change(d=>{d.orders[id]=o}),
    remove:id=>change(d=>{delete d.orders[id]}),
    currency:v=>change(d=>{d.currency=v}),
    async upload(p){
      const ref=await invoke("save_photo",await bytes(p.file),{headers:{ext:p.ext}});
      await invoke("save_thumb",await bytes(p.thumb),{headers:{name:ref}});
      return ref;
    },
    async drop(ref){if(ref&&!ref.startsWith("sample:"))try{await invoke("delete_photo",{name:ref})}catch{}}
  };
}

/* ---------- state and rendering ---------- */
const state={orders:[],cur:"TT$",ready:false,sort:"num",dir:1,view:"slider"};
let store;
const money=n=>state.cur+Number(n||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const sizeText=o=>o.size==="Custom"?`${o.cw}×${o.ch} (custom)`:o.size;
const pill=s=>`<span class="pill s${+s||0}">${STATUS[+s||0]}</span>`;
const tel=p=>p?`<span class="phone"><a href="#" data-call="${esc(p.replace(/[^\d+]/g,""))}">📞 ${esc(p)}</a><button type="button" class="btn small" data-copy="${esc(p)}">Copy</button></span>`:"—";
const thumb=(refs,label)=>src(refs[0],true)?`<span class="thumb"><img src="${esc(src(refs[0],true))}" alt="${label}" loading="lazy">${refs.length>1?`<b>+${refs.length-1}</b>`:""}</span>`:`<span class="thumb">${label}</span>`;
/* orders saved before 1.3.0 held one photo as a string */
const list_=v=>(Array.isArray(v)?v:[v]).filter(r=>typeof r==="string"&&r);
const byNum=(a,b)=>a.year-b.year||a.seq-b.seq;

function sorted(){
  const q=$("q").value.trim().toLowerCase(),f=$("filter").value,digits=q.replace(/\D/g,"");
  const key={num:()=>0,phone:o=>o.phone,name:o=>o.name.toLowerCase()||"\uffff",size:o=>{const [w,h]=o.size==="Custom"?[o.cw,o.ch]:o.size.split("×");return w*h},cost:o=>+o.cost,received:o=>o.received,given:o=>o.given||"9999",status:o=>o.status}[state.sort];
  return state.orders.filter(o=>(f===""||o.status==f)&&(!q||o.id.includes(q)||o.name.toLowerCase().includes(q)||o.phone.toLowerCase().includes(q)||(/^[\d\s()+-]+$/.test(q)&&digits.length>2&&o.phone.replace(/\D/g,"").includes(digits))||o.notes.toLowerCase().includes(q)))
    .sort((a,b)=>{const x=key(a),y=key(b);return ((x>y)-(x<y)||byNum(a,b))*state.dir});
}

const COLS=[["num","Order #"],["","Before / After"],["name","Customer"],["phone","Phone"],["size","Size"],["cost","Cost"],["received","Received"],["given","Given"],["status","Status"]];
let shownIds="";
function renderList(){
  const year=Math.max(2027,new Date().getFullYear()),yr=state.orders.filter(o=>o.year===year);
  const count=s=>state.orders.filter(o=>o.status===s).length;
  const stats=[[yr.length,`Total orders in ${year}`,""],[count(1),"In progress","1"],[count(2),"Ready for pickup","2"],[money(yr.reduce((t,o)=>t+(+o.cost||0),0)),`Total revenue ${year}`,""]];
  const html=stats.map(([v,l,f])=>`<button class="stat" data-filter="${f}"><b>${esc(v)}</b><span>${l}</span></button>`).join("");
  if($("stats").dataset.h!==html){$("stats").innerHTML=html;$("stats").dataset.h=html;countUp()}
  $("thead").innerHTML="<tr>"+COLS.map(([k,l])=>k?`<th aria-sort="${state.sort===k?(state.dir>0?"ascending":"descending"):"none"}"><button data-sort="${k}">${l}${state.sort===k?(state.dir>0?" ▲":" ▼"):""}</button></th>`:`<th><span>${l}</span></th>`).join("")+"</tr>";
  const list=sorted(),ids=list.map(o=>o.id).join(),animate=ids!==shownIds;shownIds=ids;
  $("rows").innerHTML=list.map((o,i)=>`<tr data-id="${esc(o.id)}" style="${animate?`animation-delay:${Math.min(i,12)*90}ms`:"animation:none"}">
  <td data-l="Order #"><a class="num" href="#order-${esc(o.id)}">${esc(o.id)}</a></td>
  <td data-l="Before / After"><span class="thumbs">${thumb(o.before,"Before")}${thumb(o.after,"After")}</span></td>
  <td data-l="Customer"><b>${esc(o.name)||"—"}</b></td><td data-l="Phone">${tel(o.phone)}</td><td data-l="Size">${esc(sizeText(o))}</td><td data-l="Cost">${esc(money(o.cost))}</td>
  <td data-l="Received">${nice(o.received)}</td><td data-l="Given">${nice(o.given)}</td><td data-l="Status">${pill(o.status)}</td></tr>`).join("");
  $("empty").hidden=list.length>0;
  $("empty").innerHTML=state.orders.length?"No orders match. Clear the search or choose another status.":'No orders yet. Press "+ New order" to log the first one.';
  $("samplebar").hidden=!state.orders.some(o=>o.sample);
}

let shot=0;
function renderDetail(id){
  const o=state.orders.find(a=>a.id===id),el=$("v-detail");
  if(!o){el.innerHTML=`<div class="panel empty">Order ${esc(id)} is not here. <button class="btn" data-go="">Back to orders</button></div>`;return}
  if(el.dataset.id!==id)shot=0;
  const count=Math.max(o.before.length,o.after.length,1);shot=Math.min(shot,count-1);
  const sig=JSON.stringify([o,state.view,state.cur,shot]);if(el.dataset.sig===sig)return;el.dataset.sig=sig;
  const b=src(o.before[shot]),a=src(o.after[shot]),both=b&&a;
  const fig=(u,l)=>`<figure>${u?`<img src="${esc(u)}" alt="${l} photo">`:`No ${l.toLowerCase()} photo yet`}<span class="tag" style="left:10px">${l}</span></figure>`;
  const strip=count>1?`<div class="strip" role="group" aria-label="Photos in this order">${Array.from({length:count},(_,i)=>{const u=src(o.before[i]||o.after[i],true);return `<button data-shot="${i}" aria-pressed="${i===shot}" aria-label="Photo ${i+1} of ${count}"><img src="${esc(u)}" alt=""><span>${i+1}</span></button>`}).join("")}</div>`:"";
  const hasFiles=[...o.before,...o.after].some(r=>!r.startsWith("sample:"));
  const sweep=el.dataset.id!==id||!el.dataset.shown;el.dataset.id=id;
  el.innerHTML=`<div class="detail-head"><button class="btn" data-go="">← Orders</button><h2>${esc(o.id)}</h2>${pill(o.status)}
   ${o.status<3?`<button class="btn" data-next="${esc(o.id)}">Mark ${STATUS[o.status+1]}</button>`:""}
   ${hasFiles?`<button class="btn" data-folder="${esc(o.id)}">Open photo folder</button>`:""}<button class="btn primary" data-edit="${esc(o.id)}">Edit order</button><button class="btn" data-del="${esc(o.id)}">Delete</button></div>
  <div class="detail"><div class="panel">
    ${both?`<div class="seg"><button class="btn small" data-view="slider" aria-pressed="${state.view==="slider"}">Slider</button><button class="btn small" data-view="side" aria-pressed="${state.view==="side"}">Side by side</button></div>`:""}
    ${both&&state.view==="slider"?`<div class="compare"><img src="${esc(b)}" alt="Unedited photo"><img class="after" src="${esc(a)}" alt="Edited photo"><div class="bar"></div><span class="tag" style="left:10px">Before</span><span class="tag" style="right:10px">After</span><input type="range" min="0" max="100" value="50" aria-label="Drag to compare before and after"></div>`:`<div class="side">${fig(b,"Before")}${fig(a,"After")}</div>`}
    ${strip}
  </div><div class="panel">
    <dl><dt>Customer</dt><dd>${esc(o.name)||"—"}</dd><dt>Phone</dt><dd>${tel(o.phone)}</dd><dt>Service</dt><dd>${esc(o.service)}</dd><dt>Size</dt><dd>${esc(sizeText(o))}</dd><dt>Cost</dt><dd>${esc(money(o.cost))}</dd><dt>Received</dt><dd>${nice(o.received)}</dd><dt>Given</dt><dd>${nice(o.given)}</dd></dl>
    <h3 style="margin-top:16px">Notes</h3><p class="notes">${esc(o.notes)||"None"}</p></div></div>`;
  if(sweep)sweepCompare();
}

function route(){
  const h=location.hash.slice(1),m=h.match(/^order-(\d{4}-\d+)$/),app=h==="appearance";
  $("v-orders").hidden=!!m||app;$("v-detail").hidden=!m;$("v-appearance").hidden=!app;
  $("nav-orders").setAttribute("aria-current",app?"false":"page");$("nav-appearance").setAttribute("aria-current",app?"page":"false");
  moveInk();
  if(!state.ready)return;
  if(h!==lastRoute){lastRoute=h;shownIds="";$("v-detail").dataset.sig="";$("stats").dataset.h=""}
  if(m)renderDetail(m[1]);else if(!app)renderList();
}
const go=h=>{if(location.hash.slice(1)===h)route();else location.hash=h};
let toastT;
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("show"),3500)}
const why=e=>typeof e==="string"?e:(e?.message||"Something went wrong. Try again.");

/* ---------- motion ---------- */
let lastRoute=null,sweepRun=0;
const full=()=>look.motion==="full";
function countUp(){
  if(!full())return;
  for(const el of document.querySelectorAll(".stat b")){
    const text=el.textContent,m=text.match(/^(\D*)([\d,]+(?:\.\d+)?)$/);if(!m)continue;
    const end=+m[2].replace(/,/g,""),dec=(m[2].split(".")[1]||"").length,t0=performance.now();
    const step=t=>{const p=Math.min(1,(t-t0)/900);el.textContent=p<1?m[1]+(end*(1-(1-p)**3)).toLocaleString(undefined,{minimumFractionDigits:dec,maximumFractionDigits:dec}):text;if(p<1)requestAnimationFrame(step)};
    requestAnimationFrame(step);
  }
}
/* the before/after divider sweeps across once when an order opens */
function sweepCompare(){
  const box=document.querySelector(".compare"),run=++sweepRun;$("v-detail").dataset.shown="1";
  if(!box||!full())return;
  const range=box.querySelector("input"),t0=performance.now();let touched=false;
  range.addEventListener("pointerdown",()=>touched=true);range.addEventListener("keydown",()=>touched=true);
  const step=t=>{if(touched||run!==sweepRun||!box.isConnected)return;const p=Math.min(1,Math.max(0,(t-t0-250)/1600)),v=p<1?50+45*Math.sin(p*Math.PI*2)*(1-p*.35):50;box.style.setProperty("--pos",v+"%");range.value=v;if(p<1)requestAnimationFrame(step)};
  requestAnimationFrame(step);
}
/* sliding marker under the current tab */
function moveInk(){
  const on=document.querySelector('nav [aria-current="page"]'),ink=$("ink");if(!on)return;
  ink.style.width=on.offsetWidth+"px";ink.style.transform=`translateX(${on.offsetLeft}px)`;
}
addEventListener("resize",moveInk);document.fonts.ready.then(moveInk);
document.addEventListener("pointerdown",e=>{
  const b=e.target.closest(".btn,.stat,nav button");if(!b||!full())return;
  const r=b.getBoundingClientRect(),dot=document.createElement("span"),d=Math.max(r.width,r.height)*2;
  dot.className="ripple";dot.style.cssText=`width:${d}px;height:${d}px;left:${e.clientX-r.left-d/2}px;top:${e.clientY-r.top-d/2}px`;
  b.append(dot);setTimeout(()=>dot.remove(),650);
});
function closeForm(){
  const d=$("form");if(look.motion==="off"){d.close();return}
  d.classList.add("closing");setTimeout(()=>{d.close();d.classList.remove("closing")},220);
}

/* ---------- form ---------- */
const FIELDS=["name","phone","service","size","cw","ch","cost","status","received","given","notes"];
const pending={before:[],after:[]};
let editing=null,busy=false;
const CUSTOMERS=["Horizon - POS","Horizon - Valpark","Horizon - South","Horizon - Tobago"];
$("who").innerHTML='<option value="">Choose a customer</option>'+CUSTOMERS.map(c=>`<option>${c}</option>`).join("")+'<option value="custom">Custom name…</option>';
/* #name always holds what gets saved; the box only shows for a custom name */
function showName(){
  const n=$("name").value;
  $("who").value=CUSTOMERS.includes(n)?n:n?"custom":"";
  $("name").hidden=$("who").value!=="custom";
}
$("who").onchange=()=>{
  const custom=$("who").value==="custom";
  $("name").value=custom?"":$("who").value;$("name").hidden=!custom;
  if(custom)$("name").focus();
};
$("size").innerHTML=SIZES.concat("Custom").map(s=>`<option>${s}</option>`).join("");
$("status").innerHTML=STATUS.map((s,i)=>`<option value="${i}">${s}</option>`).join("");
$("filter").innerHTML='<option value="">All statuses</option>'+STATUS.map((s,i)=>`<option value="${i}">${s}</option>`).join("");

function formatPhone(v){
  if(v.trim().startsWith("+"))return v.replace(/[^\d+ ()-]/g,"").slice(0,22);
  const d=v.replace(/\D/g,"").slice(0,15);
  if(d.length>10)return d;
  if(d.length>7)return `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}`;
  if(d.length>3)return `${d.slice(0,3)}-${d.slice(3)}`;
  return d;
}
function drawZone(k){
  const title=k==="before"?"Unedited photos (before)":"Edited photos (after)",items=pending[k];
  $("dz-"+k).innerHTML=`<label class="drop${items.length?" has":""}" data-zone="${k}"><input type="file" id="file-${k}" accept="image/*" multiple aria-label="${title}"><span><b>${title}</b><br>${items.length?"Add more":"Drop images here or click to choose"}</span></label>
  <div class="picks">${items.map((p,i)=>`<span class="pick"><img src="${esc(p.url||src(p.ref,true))}" alt="${title} ${i+1}"><i>${i+1}</i><button type="button" data-clear="${k}" data-i="${i}" aria-label="Remove ${k} photo ${i+1}">×</button></span>`).join("")}</div>`;
}
const TYPES={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/bmp":"bmp"};
/* the original file is kept at full size; the list uses a small copy */
async function thumbnail(file){
  const img=await createImageBitmap(file),r=Math.min(1,240/Math.max(img.width,img.height));
  const c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.width*r));c.height=Math.max(1,Math.round(img.height*r));
  const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
  return new Promise(ok=>c.toBlob(ok,"image/jpeg",.85));
}
async function takeFiles(k,files){
  const chosen=pending[k];let skipped=0;
  for(const file of [...files]){
    const ext=TYPES[file.type];
    if(!ext){skipped++;continue}
    try{chosen.push({file,ext,thumb:await thumbnail(file),url:URL.createObjectURL(file)})}catch{skipped++}
    if(pending[k]!==chosen)return; /* the form was reopened meanwhile */
    drawZone(k);
  }
  if(k==="after"&&chosen.length&&$("status").value==="0")$("status").value="1";
  if(skipped)toast(`${skipped} file${skipped>1?"s were":" was"} skipped. Use JPEG, PNG, WebP, GIF or BMP images.`);
}
function openForm(id){
  if(!state.ready)return;
  editing=id?state.orders.find(o=>o.id===id):null;
  const o=editing||{name:"",phone:"",service:"Photo Printing",size:"4×6",cw:"",ch:"",cost:"",status:0,received:today(),given:"",notes:""};
  FIELDS.forEach(f=>$(f).value=o[f]);
  showName();
  for(const k of ["before","after"]){pending[k]=(o[k]||[]).map(ref=>({ref}));drawZone(k)}
  $("ftitle").textContent=editing?"Edit order "+editing.id:"New order";
  $("fnum").textContent=editing?"The order number can't be changed.":"The order number is assigned when you save, based on the year received.";
  $("costl").textContent=`Cost (${state.cur})`;$("custom").hidden=o.size!=="Custom";$("ferr").hidden=true;
  $("form").showModal();
  $("form").scrollTop=0;
}
$("phone").oninput=e=>{if(e.inputType!=="deleteContentBackward")e.target.value=formatPhone(e.target.value)};
$("size").onchange=()=>$("custom").hidden=$("size").value!=="Custom";
$("status").onchange=()=>{if($("status").value==="3"){$("given").value||=today()}else $("given").value=""};
$("given").onchange=()=>{if($("given").value)$("status").value="3";else if($("status").value==="3")$("status").value="2"};
$("cancel").onclick=()=>{if(!busy)closeForm()};
$("form").oncancel=e=>{e.preventDefault();if(!busy)closeForm()};
$("f").onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const v=Object.fromEntries(FIELDS.map(f=>[f,$(f).value.trim()]));
  const fail=m=>{$("ferr").textContent=m;$("ferr").hidden=false};
  if($("who").value==="custom"&&!v.name)return fail("Type the customer's name, or pick one from the list.");
  if(v.phone.replace(/\D/g,"").length<7)return fail("Enter a telephone number with at least 7 digits.");
  if(v.size==="Custom"&&!(v.cw>0&&v.ch>0))return fail("Enter both the custom width and height.");
  if(v.cost===""||!(+v.cost>=0))return fail("Enter the cost (0 or more).");
  if(!v.received)return fail("Choose the date received.");
  if(v.given&&v.given<v.received)return fail("Date given can't be earlier than date received.");
  busy=true;$("save").disabled=true;$("save").textContent="Saving…";$("ferr").hidden=true;
  const uploaded=[];
  try{
    const o={...v,cost:Math.round(+v.cost*100)/100,status:+v.status,sample:false,updatedAt:Date.now()};
    for(const k of ["before","after"]){
      o[k]=[];
      for(const p of pending[k]){
        if(p.file){p.ref=await store.upload(p);delete p.file;uploaded.push(p.ref)}
        o[k].push(p.ref);
      }
    }
    const old=editing;let id;
    if(old){id=old.id;await store.update(id,{...o,year:old.year,seq:old.seq})}
    else{
      id=await store.create(o);
    }
    if(old)for(const k of ["before","after"])for(const ref of old[k])if(!o[k].includes(ref))store.drop(ref);
    closeForm();toast(old?`Order ${id} updated`:`Order ${id} saved`);go("order-"+id);
  }catch(err){fail(why(err))}
  finally{busy=false;$("save").disabled=false;$("save").textContent="Save order"}
};

/* ---------- events ---------- */
function confirmBox(text){
  return new Promise(ok=>{const d=$("confirm");$("ctext").textContent=text;d.returnValue="";
    $("cyes").onclick=()=>d.close("y");$("cno").onclick=()=>d.close();d.onclose=()=>ok(d.returnValue==="y");d.showModal()});
}
document.addEventListener("click",async e=>{
  const t=e.target.closest("[data-go],[data-copy],[data-call],[data-sort],[data-filter],[data-edit],[data-del],[data-next],[data-view],[data-clear],[data-shot],[data-folder],tr[data-id]");
  if(!t)return;const d=t.dataset;
  if("go" in d)go(d.go);
  else if("copy" in d){try{await navigator.clipboard.writeText(d.copy);toast("Number copied")}catch{toast("Copy is blocked. Select the number instead.")}}
  else if("call" in d){e.preventDefault();try{await invoke("call",{number:d.call})}catch{toast("No calling app is set up on this PC.")}}
  else if(d.sort){state.dir=state.sort===d.sort?-state.dir:1;state.sort=d.sort;$("sortm").value=state.sort+":"+state.dir;renderList()}
  else if("filter" in d){$("filter").value=d.filter;renderList()}
  else if(d.edit)openForm(d.edit);
  else if(d.view){state.view=d.view;route()}
  else if(d.clear){pending[d.clear].splice(+d.i,1);drawZone(d.clear)}
  else if("shot" in d){shot=+d.shot;route()}
  else if(d.folder){
    const o=state.orders.find(a=>a.id===d.folder);if(!o)return;
    const files=["before","after"].flatMap(k=>o[k].map((name,i)=>({name,label:`${k}-${i+1}`})).filter(f=>!f.name.startsWith("sample:")));
    try{await invoke("order_folder",{id:o.id,files})}catch(err){toast(why(err))}
  }
  else if(d.del){
    const o=state.orders.find(a=>a.id===d.del);
    if(!o||!await confirmBox(`Delete order ${o.id} and its photos? This can't be undone. Its number won't be used again.`))return;
    try{await store.remove(o.id);[...o.before,...o.after].forEach(ref=>store.drop(ref));go("");toast(`Order ${o.id} deleted`)}catch(err){toast(why(err))}
  }else if(d.next){
    const o=state.orders.find(a=>a.id===d.next);if(!o)return;
    const {id,...rest}=o,status=o.status+1;t.disabled=true;
    try{await store.update(id,{...rest,status,given:status===3?today():"",updatedAt:Date.now()});toast(`Order ${id}: ${STATUS[status]}`)}catch(err){t.disabled=false;toast(why(err))}
  }else if(d.id&&!e.target.closest("a,button"))go("order-"+d.id);
});
document.addEventListener("input",e=>{if(e.target.closest(".compare"))e.target.parentNode.style.setProperty("--pos",e.target.value+"%")});
document.addEventListener("change",e=>{const m=e.target.id.match(/^file-(before|after)$/);if(m)takeFiles(m[1],e.target.files)});
for(const ev of ["dragover","dragleave","drop"])document.addEventListener(ev,e=>{
  if(ev!=="dragleave")e.preventDefault();
  const z=e.target.closest?.("[data-zone]");if(!z)return;
  z.classList.toggle("over",ev==="dragover");
  if(ev==="drop")takeFiles(z.dataset.zone,e.dataTransfer.files);
});
$("new").onclick=()=>openForm();
$("q").oninput=$("filter").onchange=()=>renderList();
$("sortm").onchange=()=>{const [s,d]=$("sortm").value.split(":");state.sort=s;state.dir=+d;renderList()};
$("clearSamples").onclick=async()=>{try{for(const s of state.orders.filter(a=>a.sample))await store.remove(s.id);toast("Examples removed")}catch(err){toast(why(err))}};
$("currency").onchange=async()=>{try{await store.currency($("currency").value.trim()||"$");toast("Currency saved")}catch(err){toast(why(err))}};
addEventListener("hashchange",route);

/* ---------- appearance (this device) ---------- */
const look={motion:"full",theme:"auto",accent:"#b3261e",dim:55,bg:null};
const PRESETS={"Safelight red":"#b3261e","Cyan print":"#006d8f","Fixer green":"#1d6f4a","Ink blue":"#2846b5","Plum":"#7b2d7b","Amber":"#c77700","Graphite":"#3d4852"};
let bgURL="";
function applyLook(){
  const r=document.documentElement;
  if(look.theme!=="auto")r.dataset.theme=look.theme;else delete r.dataset.theme;
  const n=parseInt(look.accent.slice(1),16),lum=[n>>16,(n>>8)&255,n&255].map(c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
  r.style.setProperty("--accent",look.accent);
  r.style.setProperty("--on-accent",.2126*lum[0]+.7152*lum[1]+.0722*lum[2]>.18?"#000000":"#ffffff");
  r.style.setProperty("--dim",look.dim/100);
  if(bgURL)URL.revokeObjectURL(bgURL);
  bgURL=look.bg?URL.createObjectURL(look.bg):"";
  $("bgimg").style.backgroundImage=bgURL?`url("${bgURL}")`:"none";
  document.body.classList.toggle("has-bg",!!bgURL);
  $("themes").innerHTML=["auto","light","dark"].map(t=>`<button class="btn small" data-theme-pick="${t}" aria-pressed="${look.theme===t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join("");
  $("swatches").innerHTML=Object.entries(PRESETS).map(([n,c])=>`<button class="sw" data-accent="${c}" style="background:${c}" aria-label="${n}" title="${n}" aria-pressed="${look.accent===c}"></button>`).join("")+`<input type="color" id="pick" value="${look.accent}" aria-label="Custom colour">`;
  r.dataset.motion=look.motion;
  $("motions").innerHTML=[["full","Full"],["calm","Calm"],["off","Off"]].map(([v,l])=>`<button class="btn small" data-motion-pick="${v}" aria-pressed="${look.motion===v}">${l}</button>`).join("");
  $("dim").value=look.dim;$("match").disabled=$("nobg").disabled=!look.bg;
}
async function saveLook(){applyLook();try{await kv("look",{...look})}catch{toast("This browser could not keep that setting.")}}
$("v-appearance").addEventListener("click",e=>{const d=e.target.dataset;if(d.motionPick){look.motion=d.motionPick;saveLook()}if(d.themePick){look.theme=d.themePick;saveLook()}if(d.accent){look.accent=d.accent;saveLook()}});
$("v-appearance").addEventListener("change",e=>{if(e.target.id==="pick"){look.accent=e.target.value;saveLook()}});
$("dim").oninput=()=>{look.dim=+$("dim").value;document.documentElement.style.setProperty("--dim",look.dim/100)};
$("dim").onchange=saveLook;
$("bgfile").onchange=()=>{const f=$("bgfile").files[0];if(!f)return;if(f.size>25e6)return toast("Choose a picture under 25 MB.");look.bg=f;saveLook()};
$("nobg").onclick=()=>{look.bg=null;$("bgfile").value="";saveLook()};
$("match").onclick=async()=>{
  try{const img=await createImageBitmap(look.bg),c=document.createElement("canvas");c.width=c.height=32;const x=c.getContext("2d");x.drawImage(img,0,0,32,32);
    const p=x.getImageData(0,0,32,32).data;let best=0,pick=null;
    for(let i=0;i<p.length;i+=4){const hi=Math.max(p[i],p[i+1],p[i+2]),lo=Math.min(p[i],p[i+1],p[i+2]),score=(hi-lo)*(1-Math.abs(hi-150)/255);if(score>best){best=score;pick=[p[i],p[i+1],p[i+2]]}}
    if(!pick)return toast("That picture has no strong colour to match.");
    look.accent="#"+pick.map(v=>v.toString(16).padStart(2,"0")).join("");saveLook();
  }catch{toast("Could not read colours from that picture.")}
};

/* ---------- export, backup, updates ---------- */
$("csv").onclick=async()=>{
  const cell=v=>{let t=String(v??"");if(/^[=+\-@\t]/.test(t))t="'"+t;return `"${t.replace(/"/g,'""')}"`};
  const rows=[["Order","Name","Phone","Service","Size","Cost","Received","Given","Status","Notes"],...[...state.orders].sort(byNum).map(o=>[o.id,o.name,o.phone,o.service,sizeText(o),o.cost,o.received,o.given,STATUS[o.status],o.notes])];
  try{if(await invoke("export_csv",{name:`orders-${today()}.csv`,text:"\ufeff"+rows.map(r=>r.map(cell).join(",")).join("\r\n")}))toast("CSV saved")}catch(e){toast(why(e))}
};
$("backup").onclick=async()=>{try{const p=await invoke("backup");if(p)toast("Backup saved to "+p)}catch(e){toast(why(e))}};
$("folder").onclick=()=>invoke("open_folder").catch(e=>toast(why(e)));
async function checkUpdate(manual){
  try{
    const up=await window.__TAURI__.updater.check();
    if(!up){if(manual)toast("You have the latest version.");return}
    $("uptext").textContent=`Version ${up.version} is ready.`;$("updatebar").hidden=false;
    $("upnow").onclick=async()=>{
      if($("form").open)return toast("Save or close the open order first.");
      $("upnow").disabled=true;$("uptext").textContent="Downloading the update…";
      try{await up.downloadAndInstall();await window.__TAURI__.process.relaunch()}
      catch(e){$("upnow").disabled=false;$("uptext").textContent="The update failed. Try again later."}
    };
  }catch{if(manual)toast("Could not check for updates. Check the internet connection.")}
}
$("check").onclick=()=>checkUpdate(true);
$("later").onclick=()=>$("updatebar").hidden=true;

/* ---------- start ---------- */
function notice(t){$("notice").textContent=t;$("notice").hidden=!t}
function receive(list,cur){
  state.orders=list.filter(o=>o&&Number.isInteger(o.seq)).map(o=>({...o,phone:String(o.phone??""),name:String(o.name||(o.sample&&SAMPLES[o.seq-1]?.name)||""),before:list_(o.before),after:list_(o.after),notes:String(o.notes??""),size:String(o.size??""),status:[0,1,2,3].includes(o.status)?o.status:0}));
  state.cur=cur;state.ready=true;
  if(document.activeElement!==$("currency"))$("currency").value=cur;
  route();
}
async function start(){
  const saved=await kv("look");if(saved)Object.assign(look,saved);
  applyLook();route();
  try{
    store=await diskStore();store.watch(receive);
    $("version").textContent="Version "+await window.__TAURI__.app.getVersion();
    setTimeout(()=>{$("loader").classList.add("done");lastRoute=null;route()},look.motion==="full"?1800:300);
    checkUpdate();setInterval(checkUpdate,4*3600e3);
  }catch(e){$("loader").classList.add("done");$("new").disabled=true;notice("Your orders could not be opened, so nothing has been changed. "+why(e))}
}
start();
