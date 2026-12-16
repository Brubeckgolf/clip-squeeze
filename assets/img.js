/* Clip Squeeze: compress images to a target size, in the browser.
   Binary-searches JPG/WebP quality, then scales down only if it has to. */
{
const $=id=>document.getElementById(id);
const C=window.CS||{};
let dl=null;try{window.claude&&window.claude.use('downloads').then(d=>{dl=d}).catch(()=>{})}catch(e){}
const KEY='cs_i_'+(C.key||'i')+'_';
const store={get(k,d){try{const v=localStorage.getItem(KEY+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(KEY+k,JSON.stringify(v))}catch(e){}}};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtB=b=>b>=1e6?(b/1e6).toFixed(b>=1e7?0:1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
const msg=(t,good)=>{$('msg').textContent=t||'';$('msg').className='msg'+(good?' good':'')};
const TARGETS=C.targets||[[100,'100 KB','Forms'],[500,'500 KB','Web'],[1024,'1 MB','Email'],[10240,'10 MB','Discord avatar'],[20480,'20 MB','Discord chat']];
let target=store.get('t',C.def||1024),fmt=C.fmt||store.get('f','auto'),maxDim=store.get('m',0),sq=0,items=[],busy=null,cmpIt=null;

/* settings UI */
function drawTargets(){
  const known=TARGETS.some(t=>t[0]===target);
  $('targets').innerHTML=TARGETS.map(t=>`<button class="chip" type="button" data-t="${t[0]}" aria-pressed="${t[0]===target}">${t[1]}<small>${esc(t[2])}</small></button>`).join('')+
    `<label class="chip" aria-pressed="${!known}">Custom<small><input id="ct" type="number" min="5" max="500000" inputmode="numeric" value="${known?'':target}" placeholder="300" aria-label="Custom size in KB"> KB</small></label>`;
}
drawTargets();
function applyPreset(){const p=TARGETS.find(t=>t[0]===target);sq=p&&p[3]&&p[3].sq||0;if(p&&p[3]&&p[3].fmt){fmt=p[3].fmt;$('fmt').value=fmt}$('mdim').disabled=!!sq;}
$('targets').addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(!b)return;target=+b.dataset.t;store.set('t',target);drawTargets();applyPreset();rerun()});
$('targets').addEventListener('change',e=>{if(e.target.id!=='ct')return;const v=Math.round(+e.target.value);if(v>=5){target=v;store.set('t',target);drawTargets();rerun()}});
$('fmt').value=fmt;$('mdim').value=String(maxDim);applyPreset();
$('fmt').addEventListener('change',e=>{fmt=e.target.value;store.set('f',fmt);rerun()});
$('mdim').addEventListener('change',e=>{maxDim=+e.target.value;store.set('m',maxDim);rerun()});

/* encoding */
const webpOK=(()=>{try{const c=document.createElement('canvas');c.width=c.height=1;return c.toDataURL('image/webp').startsWith('data:image/webp')}catch(e){return false}})();
const toBlob=(c,type,q)=>new Promise(r=>c.toBlob(r,type,q));
function hasAlpha(bmp){
  const w=Math.min(bmp.width,256),h=Math.max(1,Math.round(bmp.height*w/bmp.width));
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.drawImage(bmp,0,0,w,h);
  const d=x.getImageData(0,0,w,h).data;for(let i=3;i<d.length;i+=16)if(d[i]<250)return true;return false;
}
function outType(it){
  if(fmt==='jpg')return['image/jpeg','jpg'];
  if(fmt==='webp'&&webpOK)return['image/webp','webp'];
  if(fmt==='png')return['image/png','png'];
  if(it.alpha)return webpOK?['image/webp','webp']:['image/png','png'];
  if(/webp/.test(it.type)&&webpOK)return['image/webp','webp'];
  return['image/jpeg','jpg'];
}
function draw(it,scale,type){
  if(sq){const c=document.createElement('canvas');c.width=c.height=sq;const x=c.getContext('2d');x.imageSmoothingQuality='high';
    if(type==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,sq,sq)}
    const k=Math.min(sq/it.W,sq/it.H),w=Math.round(it.W*k),h=Math.round(it.H*k);
    let src=it.bmp,sw=it.W,sh=it.H;while(sw/2>w*1.0001&&sh/2>h){const t=document.createElement('canvas');t.width=Math.round(sw/2);t.height=Math.round(sh/2);const tx=t.getContext('2d');tx.imageSmoothingQuality='high';tx.drawImage(src,0,0,t.width,t.height);src=t;sw=t.width;sh=t.height}
    x.drawImage(src,Math.round((sq-w)/2),Math.round((sq-h)/2),w,h);return c}
  const W=Math.max(1,Math.round(it.W*scale)),H=Math.max(1,Math.round(it.H*scale));
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d');x.imageSmoothingQuality='high';
  if(type==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,W,H)}
  // step down in halves for sharper big reductions
  let src=it.bmp,sw=it.W,sh=it.H;
  while(sw/2>W*1.0001&&sh/2>H){const t=document.createElement('canvas');t.width=Math.round(sw/2);t.height=Math.round(sh/2);const tx=t.getContext('2d');tx.imageSmoothingQuality='high';tx.drawImage(src,0,0,t.width,t.height);src=t;sw=t.width;sh=t.height}
  x.drawImage(src,0,0,W,H);return c;
}
async function squeeze(it,job){
  const goal=target*1024*0.985,[type,ext]=outType(it);
  let scale=maxDim?Math.min(1,maxDim/Math.max(it.W,it.H)):1;
  const lossy=type!=='image/png';
  const base=it.name.replace(/\.[^.]+$/,'').replace(/[^\w\- ]+/g,'').trim().slice(0,60)||'image';
  // already small enough and no resize/format change asked for: keep the original
  if(!sq&&it.size<=goal&&scale===1&&(fmt==='auto'||ext===it.ext.replace('jpeg','jpg'))&&!/heic|heif|bmp|tiff?/.test(it.ext))
    return{blob:it.file,ext:it.ext,W:it.W,H:it.H,q:null,kept:true,name:it.name};
  let best=null;
  for(let round=0;round<12;round++){
    if(job!==busy)return null;
    const c=draw(it,scale,type);
    if(lossy){
      let lo=0.62,hi=0.95,ok=null;
      const top=await toBlob(c,type,hi);
      if(top&&top.size<=goal)ok={blob:top,q:hi};
      else{
        for(let i=0;i<7;i++){const m=(lo+hi)/2,b=await toBlob(c,type,m);if(!b)break;if(b.size<=goal){ok={blob:b,q:m};lo=m}else hi=m}
        if(!ok){const b=await toBlob(c,type,0.62);if(b&&b.size<=goal)ok={blob:b,q:0.62};else best={blob:b,size:b?b.size:Infinity}}
      }
      if(ok)return{blob:ok.blob,ext,W:c.width,H:c.height,q:ok.q,name:sq?`${base}-${sq}x${sq}.${ext}`:`${base}-compressed.${ext}`};
    }else{
      const b=await toBlob(c,type);
      if(b&&b.size<=goal)return{blob:b,ext,W:c.width,H:c.height,q:null,name:sq?`${base}-${sq}x${sq}.${ext}`:`${base}-compressed.${ext}`};
      best={blob:b,size:b?b.size:Infinity};
    }
    if(sq||!best||!isFinite(best.size))return null;
    // shrink dimensions roughly in proportion to how far over we are
    scale*=Math.max(0.5,Math.min(0.92,Math.sqrt(goal/best.size)*(lossy?1.15:0.95)));
    if(it.W*scale<16||it.H*scale<16)return null;
  }
  return null;
}

/* list */
function render(it){
  const el=it.el;
  if(it.err){el.innerHTML=`<div class="pinfo"><strong>${esc(it.name)}</strong><span class="perr">${esc(it.err)}</span></div>`;return}
  if(!it.out){el.innerHTML=`<div class="pinfo"><strong>${esc(it.name)}</strong><span>Compressing…</span></div>`;return}
  const o=it.out,pct=Math.min(99,Math.round((1-o.blob.size/it.size)*100));
  const note=o.kept?'Already under the size, original kept':`${pct}% smaller · ${o.W}×${o.H}${o.q?` · quality ${Math.round(o.q*100)}`:''}`;
  el.innerHTML=`<img src="${it.url}" alt=""><div class="pinfo"><strong>${esc(o.name)}</strong><span>${fmtB(it.size)} → <b class="okc">${fmtB(o.blob.size)}</b> · ${note}</span></div><div class="pbtns">${o.kept?'':'<button class="btn" type="button" data-a="cmp">Compare</button>'}<button class="btn primary" type="button" data-a="dl">Download</button></div>`;
}
async function process(it,job){
  it.out=null;render(it);
  try{
    const o=await squeeze(it,job);if(job!==busy)return;
    if(!o){it.err=`Couldn't get this image under ${fmtB(target*1024)}. Try a bigger size.`;render(it);return}
    it.err=null;it.out=o;if(it.url)URL.revokeObjectURL(it.url);it.url=URL.createObjectURL(o.blob);render(it);
  }catch(e){it.err='Something went wrong compressing this image.';render(it)}
}
async function rerun(){
  const job=busy={};$('all').hidden=true;
  for(const it of items){if(it.bmp){it.err=null;await process(it,job)}if(job!==busy)return}
  finish();
}
function finish(){
  const done=items.filter(i=>i.out);
  $('all').hidden=done.length<2;
  if(done.length){const a=done.reduce((s,i)=>s+i.size,0),b=done.reduce((s,i)=>s+i.out.blob.size,0);msg(`${done.length} image${done.length>1?'s':''} ready · ${fmtB(a)} → ${fmtB(b)} in total`,true)}
}
async function decode(f){
  try{const b=await createImageBitmap(f,{imageOrientation:'from-image'});if(b.width)return b}catch(e){}
  return await new Promise((res,rej)=>{const u=URL.createObjectURL(f),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);res(im)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('decode'))};im.src=u});
}
const isImg=f=>/^image\//.test(f.type)||/\.(jpe?g|png|webp|avif|bmp|gif|tiff?|heic|heif)$/i.test(f.name);
async function add(files){
  files=[...files].filter(isImg);
  if(!files.length){msg('Drop a JPG, PNG or WebP image.');return}
  $('drop').hidden=true;$('work').hidden=false;msg('');
  const job=busy={};const fresh=[];
  for(const f of files){
    const it={file:f,name:f.name,size:f.size,type:f.type,ext:(f.name.split('.').pop()||'').toLowerCase(),el:document.createElement('div')};
    it.el.className='pitem';it.el._it=it;$('list').appendChild(it.el);items.push(it);fresh.push(it);render(it);
  }
  for(const it of fresh){
    if(job!==busy)break;
    try{
      if(/heic|heif/.test(it.ext)&&!/image\/(heic|heif)/.test(it.type)){}
      const bmp=await decode(it.file);
      it.bmp=bmp;it.W=bmp.width||bmp.naturalWidth;it.H=bmp.height||bmp.naturalHeight;it.alpha=hasAlpha(bmp);
      if(it.ext==='gif')it.note=true;
      await process(it,job);
    }catch(e){it.err=/heic|heif/.test(it.ext)?'This browser can\'t open HEIC. Convert it with the HEIC to JPG tool first.':'Couldn\'t read this image.';render(it)}
  }
  if(job===busy){finish();if(fresh.some(i=>i.note))msg('Animated GIFs become a still image here. For moving GIFs, use the Video to GIF tool.')}
}
async function save(it){
  if(!it.out)return;
  if(dl){try{await dl.save({filename:it.out.name,data:it.out.blob});msg('Saved '+it.out.name,true)}catch(e){msg(e&&e.code==='declined'?'Download cancelled.':'Download isn\'t available here. Open the page in a browser.')}return}
  const a=document.createElement('a');a.href=it.url;a.download=it.out.name;document.body.appendChild(a);a.click();a.remove();
}
/* compare */
function openCmp(it){
  cmpIt=it;const A=$('icA'),B=$('icB');
  if(A.dataset.u)URL.revokeObjectURL(A.dataset.u);A.dataset.u=URL.createObjectURL(it.file);A.src=A.dataset.u;B.src=it.url;
  $('icName').textContent=`${it.name}: ${fmtB(it.size)} → ${fmtB(it.out.blob.size)}`;
  $('icmp').hidden=false;$('icR').value=50;split(50);$('icmp').scrollIntoView({behavior:'smooth',block:'nearest'});
}
function split(v){$('icB').style.clipPath=`inset(0 0 0 ${v}%)`;$('icLine').style.left=v+'%'}
$('icR').addEventListener('input',e=>split(e.target.value));
$('icClose').addEventListener('click',()=>{$('icmp').hidden=true});
$('icZoom').addEventListener('click',()=>{const z=$('icbox').classList.toggle('zoom');$('icZoom').textContent=z?'Fit to box':'Zoom to 100%'});

$('list').addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const it=b.closest('.pitem')._it;if(b.dataset.a==='dl')save(it);else openCmp(it)});
$('file').addEventListener('change',e=>{add(e.target.files);e.target.value=''});
$('more').addEventListener('change',e=>{add(e.target.files);e.target.value=''});
['dragenter','dragover'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();$('drop').classList.add('over')}));
['dragleave','drop'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();$('drop').classList.remove('over')}));
document.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files.length)add(e.dataTransfer.files)});
document.addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])].filter(isImg);if(f.length)add(f)});
$('all').addEventListener('click',async()=>{for(const it of items)if(it.out){await save(it);await new Promise(r=>setTimeout(r,400))}});
$('clear').addEventListener('click',()=>{busy=null;items.forEach(i=>{i.url&&URL.revokeObjectURL(i.url);i.bmp&&i.bmp.close&&i.bmp.close()});items=[];$('list').innerHTML='';$('icmp').hidden=true;$('work').hidden=true;$('drop').hidden=false;msg('')});
}
