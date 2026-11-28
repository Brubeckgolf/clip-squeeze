/* Clip Squeeze: video to GIF, all in the browser. Own GIF encoder (median-cut palette, optional dithering, frame-difference transparency, LZW). */
{
const C=Object.assign({presets:[]},window.CS||{});
const $=id=>document.getElementById(id);
const store={get(k,d){try{const v=localStorage.getItem('cs_g_'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem('cs_g_'+k,JSON.stringify(v))}catch(e){}}};
let dl=null;try{window.claude&&window.claude.use('downloads').then(d=>{dl=d}).catch(()=>{})}catch(e){}
const S={file:null,url:null,dur:0,w:0,h:0,t0:0,t1:0,busy:false,cancel:false,out:null,outName:'',
  preset:store.get('preset','chat'),width:store.get('width',480),fps:store.get('fps',15),colors:store.get('colors',256),dither:store.get('dither',true),loop:store.get('loop',true)};
const fmtT=s=>{s=Math.max(0,s);const m=Math.floor(s/60),x=s-m*60;return m+':'+(x<10?'0':'')+x.toFixed(x%1&&s<60?1:0)};
const fmtB=b=>b>=1e6?(b/1e6).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
const msg=(t,good)=>{$('msg').textContent=t||'';$('msg').className='msg'+(good?' good':'')};
const P=()=>C.presets.find(p=>p.id===S.preset)||C.presets[0];

/* ---------- controls ---------- */
function drawChips(){$('limits').innerHTML=C.presets.map(p=>`<button class="chip" type="button" data-id="${p.id}" aria-pressed="${S.preset===p.id}">${p.label}<small>${p.sub}</small></button>`).join('')}
$('limits').addEventListener('click',e=>{const b=e.target.closest('button.chip');if(!b)return;S.preset=b.dataset.id;store.set('preset',S.preset);const p=P();if(p.width){S.width=p.width;$('gw').value=p.width}if(p.fps){S.fps=p.fps;$('gf').value=p.fps}if(p.colors){S.colors=p.colors;$('gc').value=p.colors}if(p.square&&S.file&&S.t1-S.t0>3){S.t1=S.t0+3;setTrim()}drawChips();update()});
drawChips();
$('gw').value=S.width;$('gf').value=S.fps;$('gc').value=S.colors;$('gd').checked=S.dither;$('gl').checked=S.loop;
for(const [id,k] of [['gw','width'],['gf','fps'],['gc','colors']])$(id).addEventListener('change',e=>{S[k]=+e.target.value;store.set(k,S[k]);update()});
$('gd').addEventListener('change',e=>{S.dither=e.target.checked;store.set('dither',S.dither)});
$('gl').addEventListener('change',e=>{S.loop=e.target.checked;store.set('loop',S.loop)});

function geom(width){
  const p=P();
  if(p.square){const s=Math.min(width,p.width||128);return {w:s,h:s,square:true}}
  const w=Math.min(width,S.w)||width;const h=Math.max(2,Math.round(w*S.h/S.w/2)*2);return {w:Math.round(w/2)*2,h,square:false};
}
function update(){
  if(!S.file)return;
  const p=P(),g=geom(S.width),dur=S.t1-S.t0,n=Math.max(1,Math.round(dur*S.fps));
  $('estSize').textContent=`${g.w}×${g.h}`;
  $('estQ').textContent=`${n} frames`;
  $('estD').textContent=`${fmtT(dur)} at ${S.fps} fps · ${S.colors} colours · target under ${p.limit>=1e6?(p.limit/1e6)+' MB':Math.round(p.limit/1024)+' KB'}${p.square?' · centre-cropped to a square':''}`;
  if(n>900)msg('That\'s a long GIF. Trim it to a shorter moment for a smaller, smoother result.');
  else if(p.square&&dur>4)msg('Emoji GIFs work best under 3 seconds. Trim to the key moment to stay under 256 KB.');
  else msg('');
}

/* ---------- trim + load ---------- */
function setTrim(){$('tsv').textContent=fmtT(S.t0);$('tev').textContent=fmtT(S.t1);$('ts').value=S.t0;$('te').value=S.t1;update()}
$('ts').addEventListener('input',e=>{cache={key:'',frames:null};S.t0=Math.min(+e.target.value,S.t1-0.2);$('pv').currentTime=S.t0;setTrim()});
$('te').addEventListener('input',e=>{S.t1=Math.max(+e.target.value,S.t0+0.2);$('pv').currentTime=S.t1;setTrim()});
$('tsb').addEventListener('click',()=>{S.t0=Math.min($('pv').currentTime,S.t1-0.2);setTrim()});
$('teb').addEventListener('click',()=>{S.t1=Math.max($('pv').currentTime,S.t0+0.2);setTrim()});
$('pv').addEventListener('timeupdate',()=>{const v=$('pv');if(!v.paused&&v.currentTime>=S.t1){v.pause();v.currentTime=S.t0}});
async function load(file){
  if(!file||!(file.type.startsWith('video/')||/\.(mkv|mov|mp4|webm|avi|m4v)$/i.test(file.name))){msg('That doesn\'t look like a video file.');return}
  if(S.url)URL.revokeObjectURL(S.url);
  Object.assign(S,{file,url:URL.createObjectURL(file),out:null});
  $('drop').hidden=true;$('work').hidden=false;$('result').hidden=true;$('go').disabled=true;msg('');
  const pv=$('pv');pv.src=S.url;
  const ok=await new Promise(r=>{pv.onloadedmetadata=()=>r(true);pv.onerror=()=>r(false)});
  if(!ok||!pv.videoWidth){msg('Sorry, this browser can\'t play that video. Try an MP4 or WebM, or Chrome.');return}
  S.dur=pv.duration;S.w=pv.videoWidth;S.h=pv.videoHeight;
  S.t0=0;S.t1=Math.min(S.dur,P().square?3:10);$('ts').max=$('te').max=S.dur;
  $('meta').textContent=`${file.name} · ${fmtB(file.size)} · ${S.w}×${S.h} · ${fmtT(S.dur)}${S.t1<S.dur?' · first '+fmtT(S.t1)+' selected':''}`;
  $('go').disabled=false;setTrim();
}
$('file').addEventListener('change',e=>load(e.target.files[0]));
['dragenter','dragover'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();$('drop').classList.add('over')}));
['dragleave','drop'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();$('drop').classList.remove('over')}));
document.addEventListener('drop',e=>{const f=e.dataTransfer&&e.dataTransfer.files[0];if(f&&!S.busy)load(f)});
$('reset').addEventListener('click',()=>{if(S.busy)return;$('pv').removeAttribute('src');$('work').hidden=true;$('drop').hidden=false;S.file=null;$('file').value='';msg('')});

/* ---------- frame grabbing ---------- */
const tick=()=>new Promise(r=>setTimeout(r,0));
let cache={key:'',frames:null};
async function setup(g){
  const v=document.createElement('video');v.src=S.url;v.muted=true;v.playsInline=true;v.preload='auto';
  await new Promise((r,j)=>{v.onloadeddata=r;v.onerror=j});
  const c=document.createElement('canvas');c.width=g.w;c.height=g.h;const ctx=c.getContext('2d',{willReadFrequently:true});
  let sx=0,sy=0,sw=S.w,sh=S.h;
  if(g.square){const m=Math.min(S.w,S.h);sx=(S.w-m)/2;sy=(S.h-m)/2;sw=sh=m}
  const snap=()=>{ctx.drawImage(v,sx,sy,sw,sh,0,0,g.w,g.h);return ctx.getImageData(0,0,g.w,g.h).data};
  return {v,snap};
}
/* fast: play the clip once and grab frames as they are shown */
async function capturePlay(g,fps,n,onProg){
  const {v,snap}=await setup(g);
  await new Promise(r=>{v.onseeked=r;v.currentTime=S.t0});
  const frames=[];let next=S.t0;
  await new Promise((res,rej)=>{
    let done=false;
    const finish=()=>{if(done)return;done=true;v.pause();while(frames.length<n&&frames.length)frames.push(frames[frames.length-1]);res()};
    const guard=setTimeout(()=>{if(!frames.length){done=true;v.pause();rej(new Error('noplay'))}},4000);
    const cb=(now,meta)=>{
      if(done)return;
      if(S.cancel){done=true;v.pause();rej(new Error('cancel'));return}
      const t=meta.mediaTime;
      if(frames.length===0||t+0.5/fps>=next){let f=null;while(frames.length<n&&t+0.5/fps>=next){f=f||snap();frames.push(f);next=S.t0+frames.length/fps}if(frames.length)clearTimeout(guard)}
      onProg(0.6*frames.length/n,'Capturing frames');
      if(frames.length>=n||t>=S.t1-0.001){finish();return}
      v.requestVideoFrameCallback(cb);
    };
    v.onended=()=>finish();
    v.requestVideoFrameCallback(cb);
    v.play().catch(rej);
  });
  return frames;
}
/* fallback: seek to each frame */
async function captureSeek(g,fps,n,onProg){
  const {v,snap}=await setup(g);const frames=[];
  for(let f=0;f<n;f++){
    if(S.cancel)throw new Error('cancel');
    await new Promise(r=>{v.onseeked=r;v.currentTime=Math.min(S.t0+f/fps,S.dur-0.001)});
    frames.push(snap());onProg(0.6*(f+1)/n,'Capturing frames');
  }
  return frames;
}
async function capture(g,fps,onProg){
  const n=Math.max(1,Math.round((S.t1-S.t0)*fps)),key=[g.w,g.h,g.square,fps,S.t0,S.t1,S.url].join('|');
  if(cache.key===key)return cache.frames;
  cache={key:'',frames:null};
  let frames=null;
  if('requestVideoFrameCallback' in HTMLVideoElement.prototype){try{frames=await capturePlay(g,fps,n,onProg)}catch(e){if(String(e&&e.message)==='cancel')throw e}}
  if(!frames||frames.length<n)frames=await captureSeek(g,fps,n,onProg);
  cache={key,frames};return frames;
}

/* ---------- palette: median cut ---------- */
function medianCut(px,n){
  let boxes=[{a:px}];
  const range=a=>{let mn=[255,255,255],mx=[0,0,0];for(let i=0;i<a.length;i+=3)for(let k=0;k<3;k++){const v=a[i+k];if(v<mn[k])mn[k]=v;if(v>mx[k])mx[k]=v}return mx.map((x,k)=>x-mn[k])};
  while(boxes.length<n){
    let bi=-1,bs=-1,bc=0;
    for(let i=0;i<boxes.length;i++){const b=boxes[i];if(b.a.length<6)continue;const r=b.r||(b.r=range(b.a));const c=r.indexOf(Math.max(...r));const s=r[c]*Math.sqrt(b.a.length);if(s>bs){bs=s;bi=i;bc=c}}
    if(bi<0||bs<=0)break;
    const a=boxes[bi].a,cnt=a.length/3,idx=new Uint32Array(cnt);for(let i=0;i<cnt;i++)idx[i]=i;
    idx.sort((x,y)=>a[x*3+bc]-a[y*3+bc]);
    const h=cnt>>1,A=new Uint8Array(h*3),B=new Uint8Array((cnt-h)*3);
    for(let i=0;i<cnt;i++){const s=idx[i]*3,d=i<h?A:B,o=(i<h?i:i-h)*3;d[o]=a[s];d[o+1]=a[s+1];d[o+2]=a[s+2]}
    boxes.splice(bi,1,{a:A},{a:B});
  }
  return boxes.map(b=>{let r=0,g=0,bl=0;const c=b.a.length/3;for(let i=0;i<b.a.length;i+=3){r+=b.a[i];g+=b.a[i+1];bl+=b.a[i+2]}return [Math.round(r/c),Math.round(g/c),Math.round(bl/c)]});
}
function lookupTable(pal){
  const t=new Uint8Array(32768);
  for(let i=0;i<32768;i++){const r=(i>>10)<<3|4,g=((i>>5)&31)<<3|4,b=(i&31)<<3|4;let best=0,bd=1e9;for(let k=0;k<pal.length;k++){const p=pal[k],d=(p[0]-r)**2*2+(p[1]-g)**2*4+(p[2]-b)**2*3;if(d<bd){bd=d;best=k}}t[i]=best}
  return t;
}

/* ---------- LZW ---------- */
function lzw(ix,minCode,out){
  out.push(minCode);
  const clear=1<<minCode,eoi=clear+1;let size=minCode+1,next=eoi+1;
  let buf=[],acc=0,bits=0;
  const emit=c=>{acc|=c<<bits;bits+=size;while(bits>=8){buf.push(acc&255);acc>>=8;bits-=8;if(buf.length===255){out.push(255,...buf);buf=[]}}};
  let dict=new Map();emit(clear);
  let prefix=ix[0];
  for(let i=1;i<ix.length;i++){
    const k=ix[i],key=prefix*4096+k,f=dict.get(key);
    if(f!==undefined){prefix=f;continue}
    emit(prefix);
    if(next<4096){dict.set(key,next++);if(next>(1<<size)&&size<12)size++}
    else{emit(clear);dict=new Map();size=minCode+1;next=eoi+1}
    prefix=k;
  }
  emit(prefix);emit(eoi);
  if(bits>0)buf.push(acc&255);
  if(buf.length){for(let i=0;i<buf.length;i+=255){const ch=buf.slice(i,i+255);out.push(ch.length,...ch)}}
  out.push(0);
}

/* ---------- encode ---------- */
async function makeGif(g,fps,colors,onProg){
  const frames=await capture(g,fps,onProg),n=frames.length;
  const sampleN=Math.min(16,n),per=Math.ceil(60000/sampleN),samples=[];
  for(let i=0;i<sampleN;i++){
    const d=frames[Math.floor((i+0.5)*n/sampleN)];
    const step=Math.max(1,Math.floor(d.length/4/per));
    for(let p=0;p<d.length;p+=4*step)samples.push(d[p],d[p+1],d[p+2]);
  }
  onProg(0.62,'Picking colours');await tick();
  const pal=medianCut(new Uint8Array(samples),Math.min(colors,255));
  while(pal.length<255)pal.push([0,0,0]);
  const TR=255,lut=lookupTable(pal.slice(0,Math.min(colors,255)));
  const out=[];
  const head=(s)=>{for(const ch of s)out.push(ch.charCodeAt(0))},u16=v=>out.push(v&255,v>>8&255);
  head('GIF89a');u16(g.w);u16(g.h);out.push(0xF7,0,0);
  for(const p of pal)out.push(p[0],p[1],p[2]);out.push(0,0,0);
  if(S.loop){out.push(0x21,0xFF,11);head('NETSCAPE2.0');out.push(3,1,0,0,0)}
  const N=g.w*g.h,prev=new Int16Array(N).fill(-1),idx=new Uint8Array(N);
  const er=new Float32Array(N*3);
  for(let f=0;f<n;f++){
    if(S.cancel)throw new Error('cancel');
    const d=frames[f];
    // map with optional Floyd-Steinberg
    if(S.dither)er.fill(0);
    let minX=g.w,minY=g.h,maxX=-1,maxY=-1;
    for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++){
      const i=y*g.w+x,p=i*4;
      let r=d[p],gg=d[p+1],b=d[p+2];
      if(S.dither){r=Math.max(0,Math.min(255,r+er[i*3]));gg=Math.max(0,Math.min(255,gg+er[i*3+1]));b=Math.max(0,Math.min(255,b+er[i*3+2]))}
      const k=lut[(r>>3)<<10|(gg>>3)<<5|(b>>3)];
      if(S.dither){const c=pal[k],e0=r-c[0],e1=gg-c[1],e2=b-c[2];
        const add=(j,w)=>{er[j*3]+=e0*w;er[j*3+1]+=e1*w;er[j*3+2]+=e2*w};
        if(x+1<g.w)add(i+1,7/16);if(y+1<g.h){if(x>0)add(i+g.w-1,3/16);add(i+g.w,5/16);if(x+1<g.w)add(i+g.w+1,1/16)}}
      if(prev[i]===k){idx[i]=TR}else{idx[i]=k;prev[i]=k;if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}
    }
    if(maxX<0){minX=minY=0;maxX=maxY=0}
    const fw=maxX-minX+1,fh=maxY-minY+1,sub=new Uint8Array(fw*fh);
    for(let y=0;y<fh;y++)sub.set(idx.subarray((y+minY)*g.w+minX,(y+minY)*g.w+minX+fw),y*fw);
    const delay=Math.round((f+1)*100/fps)-Math.round(f*100/fps);
    out.push(0x21,0xF9,4,(1<<2)|1);u16(delay);out.push(TR,0);
    out.push(0x2C);u16(minX);u16(minY);u16(fw);u16(fh);out.push(0);
    lzw(sub,8,out);
    onProg(0.62+0.38*(f+1)/n,'Making GIF');
    if(f%2===0)await tick();
  }
  out.push(0x3B);
  return new Blob([new Uint8Array(out)],{type:'image/gif'});
}

/* ---------- run with fit-to-limit ---------- */
let t0=0;
function prog(p,label){$('pbar').style.width=(p*100).toFixed(1)+'%';$('ptxt').textContent=label+' '+Math.round(p*100)+'%';const el=(performance.now()-t0)/1000;$('peta').textContent=p>0.05?'about '+fmtT(el/p-el)+' left':''}
$('go').addEventListener('click',async()=>{
  if(S.busy||!S.file)return;
  S.busy=true;S.cancel=false;$('go').disabled=true;$('result').hidden=true;$('prog').hidden=false;msg('');
  const p=P();let width=S.width,fps=S.fps,colors=S.colors,blob=null,g=null;
  try{
    for(let i=0;i<5;i++){
      t0=performance.now();g=geom(width);
      blob=await makeGif(g,fps,colors,(x,l)=>prog(x,i?l+' (smaller)':l));
      if(blob.size<=p.limit)break;
      const r=p.limit*0.92/blob.size;
      if(p.square){if(fps>10)fps=Math.max(8,Math.round(fps*Math.max(0.6,r)));else if(colors>32)colors=Math.max(32,colors>>1);else width=Math.max(64,Math.round(width*Math.sqrt(r)))}
      else{width=Math.max(120,Math.round(width*Math.sqrt(r)/2)*2);if(width<=160&&fps>10)fps=10}
    }
    S.out=blob;
    S.outName=(S.file.name.replace(/\.[^.]+$/,'').replace(/[^\w\- ]+/g,'').trim().slice(0,60)||'clip')+(p.square?'-emoji':'')+'.gif';
    const img=$('outImg');if(img.src)URL.revokeObjectURL(img.src);img.src=URL.createObjectURL(blob);
    const fits=blob.size<=p.limit;
    $('rSize').textContent=fmtB(blob.size);
    $('rFit').textContent=fits?p.fit+' ✓':'Still over the limit';
    $('rFit').style.color=fits?'var(--ok)':'var(--warn)';
    $('rDet').textContent=`${g.w}×${g.h} · ${fps} fps · ${colors} colours · ${S.outName}`;
    $('result').hidden=false;
    if(!fits)msg('Couldn\'t get it under the limit. Trim it shorter and try again.');
    else if(fps!==S.fps||colors!==S.colors||width!==S.width)msg('It was adjusted automatically to fit the limit.',true);
  }catch(e){msg(String(e&&e.message)==='cancel'?'Cancelled.':'Something went wrong making this GIF. Try a shorter clip or Chrome.')}
  finally{S.busy=false;$('go').disabled=false;$('prog').hidden=true}
});
$('cancel').addEventListener('click',()=>{S.cancel=true});
$('file').addEventListener('change',()=>{cache={key:'',frames:null}});
$('again').addEventListener('click',()=>{$('result').hidden=true;$('go').focus()});
$('dl').addEventListener('click',async()=>{
  if(!S.out)return;
  if(dl){try{await dl.save({filename:S.outName,data:S.out});msg('Saved.',true)}catch(e){msg(e&&e.code==='declined'?'Download cancelled.':'Download isn\'t available here. Open the page in a browser.')}return}
  const a=document.createElement('a');a.href=$('outImg').src;a.download=S.outName;document.body.appendChild(a);a.click();a.remove();
  msg('Downloading. If nothing appears, right-click (or long-press) the GIF and save it.',true);
});
}
