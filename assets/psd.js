/* Clip Squeeze: PSD to PNG/JPG/WebP in the browser. Reads the PSD's flattened composite image. */
{
const $=id=>document.getElementById(id);
let dl=null;try{window.claude&&window.claude.use('downloads').then(d=>{dl=d}).catch(()=>{})}catch(e){}
const store={get(k,d){try{const v=localStorage.getItem('cs_p_'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem('cs_p_'+k,JSON.stringify(v))}catch(e){}}};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtB=b=>b>=1e6?(b/1e6).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
const msg=(t,good)=>{$('msg').textContent=t||'';$('msg').className='msg'+(good?' good':'')};
let fmt=store.get('fmt','png'),items=[];
$('fmt').value=fmt;$('fmt').addEventListener('change',e=>{fmt=e.target.value;store.set('fmt',fmt);items.forEach(render)});

function parsePSD(buf){
  const v=new DataView(buf),u8=new Uint8Array(buf);let o=0;
  const u16=()=>{const x=v.getUint16(o);o+=2;return x},u32=()=>{const x=v.getUint32(o);o+=4;return x};
  if(v.getUint32(0)!==0x38425053)throw new Error('This isn\'t a PSD file.');
  o=4;const ver=u16();if(ver!==1&&ver!==2)throw new Error('Unsupported PSD version.');
  const big=ver===2;o=12;
  const ch=u16(),H=u32(),W=u32(),depth=u16(),mode=u16();
  const cmLen=u32(),cmStart=o;o+=cmLen;
  const irLen=u32();o+=irLen;
  if(big){const hi=u32(),lo=u32();o+=hi*4294967296+lo}else{const lmLen=u32();o+=lmLen}
  const comp=u16(),bpc=depth===16?2:depth===32?4:1;
  if(depth===1)throw new Error('1-bit bitmap PSDs aren\'t supported.');
  const nCh=Math.min(ch,mode===4?5:mode===3?4:2);
  const plane=W*H,planes=[];
  if(comp===0){
    for(let c=0;c<nCh;c++){planes.push(u8.subarray(o,o+plane*bpc));o+=plane*bpc}
  }else if(comp===1){
    const counts=[];for(let i=0;i<ch*H;i++)counts.push(big?u32():u16());
    let ci=0;
    for(let c=0;c<ch;c++){
      const out=c<nCh?new Uint8Array(plane*bpc):null;
      for(let y=0;y<H;y++){
        const len=counts[ci++],end=o+len;
        if(out){let p=y*W*bpc;const rowEnd=p+W*bpc;
          while(o<end&&p<rowEnd){let n=u8[o++];if(n>127)n-=256;
            if(n>=0){out.set(u8.subarray(o,o+n+1),p);o+=n+1;p+=n+1}
            else if(n>-128){out.fill(u8[o++],p,p+1-n);p+=1-n}}}
        o=end;
      }
      if(out)planes.push(out);
    }
  }else throw new Error('This PSD uses a compression this tool can\'t read.');
  const px=new Uint8ClampedArray(plane*4),g=(c,i)=>planes[c]?(bpc===4?Math.round(Math.min(1,Math.max(0,new DataView(planes[c].buffer,planes[c].byteOffset).getFloat32(i*4)))*255):planes[c][i*bpc]):255;
  const pal=mode===2?u8.subarray(cmStart,cmStart+768):null;
  for(let i=0;i<plane;i++){
    let r,gg,b,a=255;
    if(mode===3){r=g(0,i);gg=g(1,i);b=g(2,i);if(nCh>3)a=g(3,i)}
    else if(mode===1||mode===8){r=gg=b=g(0,i);if(nCh>1)a=g(1,i)}
    else if(mode===4){const k=g(3,i);r=g(0,i)*k/255;gg=g(1,i)*k/255;b=g(2,i)*k/255;if(nCh>4)a=g(4,i)}
    else if(mode===2){const x=planes[0][i];r=pal[x];gg=pal[256+x];b=pal[512+x]}
    else throw new Error('This colour mode isn\'t supported. Save it as RGB.');
    px[i*4]=r;px[i*4+1]=gg;px[i*4+2]=b;px[i*4+3]=a;
  }
  return {W,H,px,depth,mode:{1:'Grayscale',2:'Indexed',3:'RGB',4:'CMYK',8:'Duotone'}[mode]||'Other'};
}

function render(it){
  const el=it.el;
  if(it.err){el.innerHTML=`<div class="pinfo"><strong>${esc(it.name)}</strong><span class="perr">${esc(it.err)}</span></div>`;return}
  if(!it.canvas)return;
  const type={png:'image/png',jpg:'image/jpeg',webp:'image/webp'}[fmt];
  it.canvas.toBlob(b=>{
    it.blob=b;it.outName=it.name.replace(/\.(psd|psb)$/i,'')+'.'+fmt;
    if(it.url)URL.revokeObjectURL(it.url);it.url=URL.createObjectURL(b);
    el.innerHTML=`<img src="${it.url}" alt=""><div class="pinfo"><strong>${esc(it.outName)}</strong><span>${it.W}×${it.H} · ${esc(it.mode)} ${it.depth}-bit · ${fmtB(b.size)}</span></div><button class="btn primary" type="button">Download</button>`;
    el.querySelector('button').onclick=()=>save(it);
  },type,0.92);
}
async function save(it){
  if(!it.blob)return;
  if(dl){try{await dl.save({filename:it.outName,data:it.blob});msg('Saved '+it.outName,true)}catch(e){msg(e&&e.code==='declined'?'Download cancelled.':'Download isn\'t available here. Open the page in a browser.')}return}
  const a=document.createElement('a');a.href=it.url;a.download=it.outName;document.body.appendChild(a);a.click();a.remove();
}
async function add(files){
  files=[...files].filter(f=>/\.(psd|psb)$/i.test(f.name)||f.type==='image/vnd.adobe.photoshop');
  if(!files.length){msg('Drop a .psd file.');return}
  $('drop').hidden=true;$('work').hidden=false;msg('');
  for(const f of files){
    const it={name:f.name,el:document.createElement('div')};it.el.className='pitem';it.el.innerHTML=`<div class="pinfo"><strong>${esc(f.name)}</strong><span>Reading…</span></div>`;
    $('list').appendChild(it.el);items.push(it);
    await new Promise(r=>setTimeout(r,0));
    try{
      const r=parsePSD(await f.arrayBuffer());
      const c=document.createElement('canvas');c.width=r.W;c.height=r.H;c.getContext('2d').putImageData(new ImageData(r.px,r.W,r.H),0,0);
      Object.assign(it,{canvas:c,W:r.W,H:r.H,mode:r.mode,depth:r.depth});
    }catch(e){it.err=e&&e.message||'Couldn\'t read this file.'}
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
