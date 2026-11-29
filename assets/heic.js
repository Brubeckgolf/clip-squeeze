/* Clip Squeeze: HEIC to JPG/PNG/WebP in the browser.
   Uses the browser's own decoder when it can (Safari), otherwise libheif via heic2any. */
{
const $=id=>document.getElementById(id);
let dl=null;try{window.claude&&window.claude.use('downloads').then(d=>{dl=d}).catch(()=>{})}catch(e){}
const store={get(k,d){try{const v=localStorage.getItem('cs_h_'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem('cs_h_'+k,JSON.stringify(v))}catch(e){}}};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtB=b=>b>=1e6?(b/1e6).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
const msg=(t,good)=>{$('msg').textContent=t||'';$('msg').className='msg'+(good?' good':'')};
let fmt=store.get('fmt','jpg'),q=store.get('q',0.9),items=[],lib=null;
$('fmt').value=fmt;$('q').value=q;$('qv').textContent=Math.round(q*100)+'%';
const qRow=()=>{$('qrow').hidden=fmt==='png'};qRow();
$('fmt').addEventListener('change',e=>{fmt=e.target.value;store.set('fmt',fmt);qRow();items.forEach(render)});
$('q').addEventListener('change',e=>{q=+e.target.value;store.set('q',q);items.forEach(render)});
$('q').addEventListener('input',e=>{$('qv').textContent=Math.round(e.target.value*100)+'%'});

function loadLib(){
  if(lib)return lib;
  lib=new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.js';s.onload=()=>window.heic2any?res(window.heic2any):rej(new Error('lib'));s.onerror=()=>rej(new Error('lib'));document.head.appendChild(s)});
  lib.catch(()=>{lib=null});
  return lib;
}
async function decode(file){
  try{const bmp=await createImageBitmap(file);if(bmp.width)return bmp}catch(e){}
  const h=await loadLib();
  let out=await h({blob:file,toType:'image/png'});
  if(Array.isArray(out))out=out[0];
  return await createImageBitmap(out);
}
function render(it){
  const el=it.el;
  if(it.err){el.innerHTML=`<div class="pinfo"><strong>${esc(it.name)}</strong><span class="perr">${esc(it.err)}</span></div>`;return}
  if(!it.canvas)return;
  const type={jpg:'image/jpeg',png:'image/png',webp:'image/webp'}[fmt];
  it.canvas.toBlob(b=>{
    if(!b){it.err='This browser couldn\'t save that format. Try JPG.';render(it);return}
    it.blob=b;it.outName=it.name.replace(/\.(heic|heif|hif|jpe?g|png|webp)$/i,'')+'.'+fmt;
    if(it.url)URL.revokeObjectURL(it.url);it.url=URL.createObjectURL(b);
    el.innerHTML=`<img src="${it.url}" alt=""><div class="pinfo"><strong>${esc(it.outName)}</strong><span>${it.W}×${it.H} · ${fmtB(it.size)} → ${fmtB(b.size)}</span></div><button class="btn primary" type="button">Download</button>`;
    el.querySelector('button').onclick=()=>save(it);
  },type,fmt==='png'?undefined:q);
}
async function save(it){
  if(!it.blob)return;
  if(dl){try{await dl.save({filename:it.outName,data:it.blob});msg('Saved '+it.outName,true)}catch(e){msg(e&&e.code==='declined'?'Download cancelled.':'Download isn\'t available here. Open the page in a browser.')}return}
  const a=document.createElement('a');a.href=it.url;a.download=it.outName;document.body.appendChild(a);a.click();a.remove();
}
async function add(files){
  files=[...files].filter(f=>/\.(heic|heif|hif|jpe?g|png|webp)$/i.test(f.name)||/image\//.test(f.type));
  if(!files.length){msg('Drop a .heic photo.');return}
  $('drop').hidden=true;$('work').hidden=false;msg('');
  for(const f of files){
    const it={name:f.name,size:f.size,el:document.createElement('div')};it.el.className='pitem';
    it.el.innerHTML=`<div class="pinfo"><strong>${esc(f.name)}</strong><span>Converting…</span></div>`;
    $('list').appendChild(it.el);items.push(it);
    try{
      const bmp=await decode(f);
      const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
      const ctx=c.getContext('2d');if(fmt==='jpg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height)}
      ctx.drawImage(bmp,0,0);bmp.close&&bmp.close();
      Object.assign(it,{canvas:c,W:c.width,H:c.height});
    }catch(e){it.err=e&&e.message==='lib'?'Couldn\'t load the HEIC decoder. Check your connection and try again.':'Couldn\'t read this photo. It may not be a HEIC image.'}
    render(it);
  }
  $('all').hidden=items.filter(i=>!i.err).length<2;
}
$('file').addEventListener('change',e=>{add(e.target.files);e.target.value=''});
$('more').addEventListener('change',e=>{add(e.target.files);e.target.value=''});
['dragenter','dragover'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();$('drop').classList.add('over')}));
['dragleave','drop'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();$('drop').classList.remove('over')}));
document.addEventListener('drop',e=>{if(e.dataTransfer)add(e.dataTransfer.files)});
$('all').addEventListener('click',async()=>{for(const it of items)if(it.blob){await save(it);await new Promise(r=>setTimeout(r,400))}});
$('clear').addEventListener('click',()=>{items.forEach(i=>i.url&&URL.revokeObjectURL(i.url));items=[];$('list').innerHTML='';$('work').hidden=true;$('drop').hidden=false;msg('')});
}
