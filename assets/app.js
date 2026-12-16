/* Clip Squeeze shared engine. Page config comes from window.CS. */
{
const C=Object.assign({mode:'size',limits:[{mb:20,s:'Free'}],def:20,factor:0.94,maxShort:2160,key:'d',done:'Saved.',custom:true},window.CS||{});
const $=id=>document.getElementById(id);
const store={get(k,d){try{const v=localStorage.getItem('cs_'+C.key+'_'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem('cs_'+C.key+'_'+k,JSON.stringify(v))}catch(e){}}};
let MB=null;
/* The video engine (~1 MB) loads only when someone is about to add a video, so the page itself opens fast on phones. */
let mbP=null;
const mbReady=()=>mbP||(mbP=import('https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/+esm').then(m=>(MB=m)).catch(()=>{mbP=null;return null}));
['pointerdown','dragenter','keydown','focusin'].forEach(t=>addEventListener(t,()=>{mbReady()},{once:true,passive:true}));
let dl=null;
try{window.claude&&window.claude.use('downloads').then(d=>{dl=d}).catch(()=>{})}catch(e){}

const S={file:null,url:null,dur:0,w:0,h:0,fps:30,audio:true,t0:0,t1:0,
  limit:store.get('limit',C.def),custom:store.get('custom',C.def),res:store.get('res','auto'),fpsSel:store.get('fps','auto'),aud:store.get('aud','128'),
  out:store.get('out','compat'),q:store.get('q','high'),busy:false,conv:null,cancel:false,outBlob:null,outName:''};

const fmtT=s=>{s=Math.max(0,s);const m=Math.floor(s/60),x=s-m*60;return m+':'+(x<10?'0':'')+x.toFixed(x%1&&s<60?1:0)};
const fmtB=b=>b>=1e9?(b/1e9).toFixed(2)+' GB':b>=1e6?(b/1e6).toFixed(b>=1e8?0:1)+' MB':Math.max(1,Math.round(b/1e3))+' KB';
const even=n=>Math.max(2,Math.round(n/2)*2);
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(t,good)=>{$('msg').textContent=t||'';$('msg').className='msg'+(good?' good':'')};
const trimmed=()=>S.t0>0.05||S.t1<S.dur-0.05;

/* controls */
if(C.mode==='size'){
  const drawChips=()=>{
    const c=C.limits.map(l=>`<button class="chip" type="button" data-mb="${l.mb}" aria-pressed="${S.limit===l.mb}">${l.mb} MB<small>${l.s}</small></button>`).join('');
    const isC=!C.limits.some(l=>l.mb===S.limit);
    $('limits').innerHTML=c+(C.custom?`<label class="chip" aria-pressed="${isC}"><input id="cust" type="number" min="1" max="4000" value="${isC?S.limit:S.custom}" aria-label="Custom limit in MB"> MB<small>Custom</small></label>`:'');
  };
  if(!C.custom&&!C.limits.some(l=>l.mb===S.limit))S.limit=C.def;
  $('limits').addEventListener('click',e=>{const b=e.target.closest('button.chip');if(!b)return;S.limit=+b.dataset.mb;store.set('limit',S.limit);drawChips();update()});
  $('limits').addEventListener('input',e=>{if(e.target.id!=='cust')return;const v=+e.target.value;if(v>0){S.limit=v;S.custom=v;store.set('limit',v);store.set('custom',v);for(const ch of $('limits').children)ch.setAttribute('aria-pressed',ch.tagName==='LABEL');update()}});
  drawChips();
}else{
  $('outSel').value=S.out;$('qSel').value=S.q;
  $('outSel').addEventListener('change',e=>{S.out=e.target.value;store.set('out',S.out);update()});
  $('qSel').addEventListener('change',e=>{S.q=e.target.value;store.set('q',S.q);update()});
}
$('res').value=S.res;$('fps').value=S.fpsSel;$('aud').value=S.aud;
for(const [id,k,sk] of [['res','res','res'],['fps','fpsSel','fps'],['aud','aud','aud']])$(id).addEventListener('change',e=>{S[k]=e.target.value;store.set(sk,S[k]);update()});

/* plan */
function dims(ts){const short=Math.min(S.w,S.h)||720;const k=Math.min(1,ts/short);return [even(S.w*k||1280),even(S.h*k||720),Math.min(ts,short)]}
function plan(scale){
  const dur=Math.max(0.1,S.t1-S.t0),srcFps=S.fps||30,short=Math.min(S.w,S.h)||720,ratio=Math.max(S.w,S.h)/(short||1)||16/9;
  let a=S.audio?+S.aud*1000:0;
  const fpsPick=v=>S.fpsSel==='auto'?(srcFps>32&&v<5e6?30:srcFps):Math.min(+S.fpsSel,Math.max(srcFps,24));
  const cap=Math.min(short,C.maxShort);
  if(C.mode==='convert'){
    if(S.out==='copy')return {dur,copy:true,est:S.file.size*dur/(S.dur||dur),q:'Original',ts:short,fps:srcFps,v:0,a:0};
    const bpp={high:0.12,balanced:0.08,small:0.05}[S.q];
    let ts=S.res==='auto'?Math.min(cap,1080):Math.min(+S.res,cap);
    let fps=S.fpsSel==='auto'?srcFps:Math.min(+S.fpsSel,Math.max(srcFps,24));
    const [ow,oh,t]=dims(ts);const v=Math.round(Math.min(ow*oh*fps*bpp,40e6));
    return {dur,v,a,fps,ow,oh,ts:t,q:{high:'High',balanced:'Balanced',small:'Smaller'}[S.q],est:(v+a)*dur/8*1.02};
  }
  const target=S.limit*1e6;
  let budget=target*C.factor*8/dur*(scale||1);
  if(a&&budget-a<300e3&&a>64e3)a=64e3;
  if(a&&budget-a<120e3)a=Math.min(a,48e3);
  let v=Math.max(60e3,budget-a);
  const fps=fpsPick(v);
  let ts;
  if(S.res==='auto'){ts=[1080,720,540,480,360,240].find(s=>s<=cap&&v/(s*s*ratio*fps)>=0.055);if(!ts)ts=Math.min(240,cap)}
  else ts=Math.min(+S.res,cap);
  const [ow,oh,t]=dims(ts);
  v=Math.round(Math.min(v,ow*oh*fps*0.16));
  const bpp=v/(ow*oh*fps);
  const q=bpp>=0.1?'Excellent':bpp>=0.07?'Great':bpp>=0.045?'Good':bpp>=0.03?'OK':'Low';
  return {dur,v,a,fps,ow,oh,ts:t,q,est:(v+a)*dur/8*1.02,target,goal:target*C.factor/0.94};
}

function update(){
  if(!S.file)return;
  const p=plan();
  if(C.mode==='size'){
    const max=Math.max(S.file.size,p.target)*1.08;
    $('gO').style.width=(S.file.size/max*100)+'%';
    $('gE').style.width=(Math.min(p.est,p.goal)/max*100)+'%';
    $('gL').style.left=(p.target/max*100)+'%';
    $('gLt').textContent=S.limit+' MB';
    $('estSize').textContent='≈ '+fmtB(Math.min(p.est,p.goal*0.98));
    $('estQ').textContent=p.q+' quality';
  }else{
    $('estSize').textContent='≈ '+fmtB(p.est);
    $('estQ').textContent=p.copy?'Original quality':p.q+' quality';
  }
  $('estD').textContent=p.copy?`Same video and sound, new MP4 container · ${fmtT(p.dur)} long · takes seconds`:`${p.ts}p · ${p.fps} fps · ${(p.v/1e6).toFixed(2)} Mbps video${p.a?' · '+p.a/1000+' kbps audio':' · no audio'} · ${fmtT(p.dur)} long`;
  for(const id of ['res','fps','aud'])$(id).disabled=!!p.copy;
  if(C.mode==='size'){
    if(S.file.size<=p.goal&&!trimmed())msg('This clip is already small enough at '+S.limit+' MB. You can send it as it is, or squeeze it smaller anyway.',true);
    else if(p.q==='Low')msg('That\'s a lot of video for this limit. Trim it, mute audio or pick a bigger limit for a sharper result.');
    else msg('');
  }else msg('');
}

/* trim */
function setTrim(){$('tsv').textContent=fmtT(S.t0);$('tev').textContent=fmtT(S.t1);$('ts').value=S.t0;$('te').value=S.t1;update()}
$('ts').addEventListener('input',e=>{S.t0=Math.min(+e.target.value,S.t1-0.5);$('pv').currentTime=S.t0;setTrim()});
$('te').addEventListener('input',e=>{S.t1=Math.max(+e.target.value,S.t0+0.5);$('pv').currentTime=S.t1;setTrim()});
$('tsb').addEventListener('click',()=>{S.t0=Math.min($('pv').currentTime,S.t1-0.5);setTrim()});
$('teb').addEventListener('click',()=>{S.t1=Math.max($('pv').currentTime,S.t0+0.5);setTrim()});
$('pv').addEventListener('timeupdate',()=>{const v=$('pv');if(!v.paused&&v.currentTime>=S.t1){v.pause();v.currentTime=S.t0}});

/* load */
const isVid=f=>f&&(f.type.startsWith('video/')||/\.(mkv|mov|mp4|webm|avi|m4v|3gp)$/i.test(f.name));
async function probe(file,url,el){
  const m={dur:0,w:0,h:0,fps:30,audio:true};
  const v=el||document.createElement('video');if(!el){v.muted=true;v.preload='metadata';v.src=url}
  const elMeta=new Promise(r=>{v.onloadedmetadata=()=>r(true);v.onerror=()=>r(false)});
  await Promise.race([mbReady(),new Promise(r=>setTimeout(r,8000))]);
  if(MB){
    try{
      const input=new MB.Input({formats:MB.ALL_FORMATS,source:new MB.BlobSource(file)});
      m.dur=await input.computeDuration();
      const vt=await input.getPrimaryVideoTrack();
      if(vt){m.w=vt.getDisplayWidth?await vt.getDisplayWidth():vt.displayWidth;m.h=vt.getDisplayHeight?await vt.getDisplayHeight():vt.displayHeight;try{const st=await vt.computePacketStats(120);if(st&&st.averagePacketRate)m.fps=Math.round(st.averagePacketRate)}catch(e){}}
      m.audio=!!(await input.getPrimaryAudioTrack());
    }catch(e){}
  }
  if(!m.w||!m.dur){const ok=await elMeta;if(ok){m.w=m.w||v.videoWidth;m.h=m.h||v.videoHeight;if(!m.dur||!isFinite(m.dur))m.dur=v.duration}}
  return (m.dur&&isFinite(m.dur)&&m.w)?m:null;
}
S.queue=[];
async function load(file,rest){
  if(!isVid(file)){msg('That doesn\'t look like a video file.');return}
  if(S.url)URL.revokeObjectURL(S.url);
  Object.assign(S,{file,url:URL.createObjectURL(file),dur:0,w:0,h:0,fps:30,audio:true,outBlob:null});
  S.queue=(rest||[]).filter(isVid);
  $('drop').hidden=true;$('work').hidden=false;$('result').hidden=true;$('prog').hidden=true;$('go').disabled=true;$('qbox').hidden=true;
  $('meta').textContent='Reading '+file.name+'…';msg('');
  const pv=$('pv');pv.src=S.url;
  const m=await probe(file,S.url,pv);
  if(!m){$('meta').textContent='';msg('Sorry, this browser can\'t read that video. Try Chrome or Edge, or a different file.');return}
  Object.assign(S,m);
  S.t0=0;S.t1=S.dur;$('ts').max=$('te').max=S.dur;
  $('meta').textContent=`${file.name} · ${fmtB(file.size)} · ${S.w}×${S.h} · ${S.fps} fps · ${fmtT(S.dur)}${S.audio?'':' · no audio'}`;
  $('go').disabled=false;setTrim();
  if(S.queue.length){
    S.qitems=[file,...S.queue].map(f=>({f,status:'Waiting'}));drawQueue();
    $('qbox').hidden=false;$('go').textContent=`${C.mode==='convert'?'Convert':'Compress'} all ${S.qitems.length} videos`;
    $('trimrow').hidden=true;
  }else{$('go').textContent=C.mode==='convert'?'Convert to MP4':'Compress';$('trimrow').hidden=false}
}
function drawQueue(){
  $('qlist').innerHTML=S.qitems.map((q,i)=>`<li><span class="qn">${esc(q.f.name)}</span><span class="qs">${esc(q.status)}</span>${q.blob?`<button class="btn" type="button" data-q="${i}">Download</button>`:''}</li>`).join('');
  $('qall').hidden=S.qitems.filter(q=>q.blob).length<2;
}
const pick=files=>{files=[...files].filter(isVid);if(!files.length){msg('That doesn\'t look like a video file.');return}load(files[0],files.slice(1,20))};
$('file').addEventListener('change',e=>pick(e.target.files));
const drop=$('drop');
['dragenter','dragover'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();drop.classList.add('over')}));
['dragleave','drop'].forEach(t=>document.addEventListener(t,e=>{e.preventDefault();drop.classList.remove('over')}));
document.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files.length&&!S.busy)pick(e.dataTransfer.files)});
document.addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])].filter(isVid);if(f.length&&!S.busy)pick(f)});
$('reset').addEventListener('click',()=>{if(S.busy)return;$('pv').removeAttribute('src');$('work').hidden=true;$('drop').hidden=false;S.file=null;S.queue=[];S.qitems=null;$('qbox').hidden=true;$('file').value='';msg('')});

let t0=0;
function prog(p,label){
  $('pbar').style.width=(p*100).toFixed(1)+'%';
  $('ptxt').textContent=label+' '+Math.round(p*100)+'%';
  const el=(performance.now()-t0)/1000;
  $('peta').textContent=p>0.03?'about '+fmtT(el/p-el)+' left':'';
}

/* fast path: WebCodecs via Mediabunny */
async function encodeFast(p){
  const input=new MB.Input({formats:MB.ALL_FORMATS,source:new MB.BlobSource(S.file)});
  const trim=trimmed()?{trim:{start:S.t0,end:S.t1}}:{};
  if(p.copy){
    const output=new MB.Output({format:new MB.Mp4OutputFormat({fastStart:'in-memory'}),target:new MB.BufferTarget()});
    const conv=await MB.Conversion.init({input,output,...trim});
    if(conv.isValid===false||(conv.discardedTracks||[]).some(d=>d.reason!=='discarded_by_user'))throw new Error('copyfail');
    S.conv=conv;conv.onProgress=x=>prog(x,'Converting');await conv.execute();S.conv=null;
    return {blob:new Blob([output.target.buffer],{type:'video/mp4'}),ext:'mp4',lostAudio:false};
  }
  const tryV=async c=>{try{return !MB.canEncodeVideo||await MB.canEncodeVideo(c,{width:p.ow,height:p.oh,bitrate:p.v})}catch(e){return false}};
  const tryA=async c=>{try{return !MB.canEncodeAudio||await MB.canEncodeAudio(c,{numberOfChannels:2,sampleRate:48000,bitrate:p.a})}catch(e){return false}};
  let fmt='mp4',vc='avc';
  if(!(await tryV('avc'))){if(C.mode==='convert')throw new Error('noavc');fmt='webm';vc=(await tryV('vp9'))?'vp9':(await tryV('vp8'))?'vp8':null}
  if(!vc)throw new Error('noenc');
  let ac=null;
  if(p.a){ac=fmt==='mp4'?((await tryA('aac'))?'aac':(await tryA('opus'))?'opus':null):((await tryA('opus'))?'opus':null)}
  const output=new MB.Output({format:fmt==='mp4'?new MB.Mp4OutputFormat({fastStart:'in-memory'}):new MB.WebMOutputFormat(),target:new MB.BufferTarget()});
  const conv=await MB.Conversion.init({input,output,...trim,
    video:{width:p.ow,height:p.oh,fit:'fill',codec:vc,bitrate:p.v,forceTranscode:true,...(p.fps<S.fps-1?{frameRate:p.fps}:{})},
    audio:ac?{codec:ac,bitrate:p.a,numberOfChannels:2,forceTranscode:true}:{discard:true}});
  if(conv.isValid===false)throw new Error('invalid');
  S.conv=conv;conv.onProgress=x=>prog(x,C.mode==='convert'?'Converting':'Squeezing');
  await conv.execute();S.conv=null;
  return {blob:new Blob([output.target.buffer],{type:fmt==='mp4'?'video/mp4':'video/webm'}),ext:fmt,lostAudio:p.a&&!ac};
}

/* fallback: real-time recorder */
function encodeSlow(p){
  return new Promise(async(res,rej)=>{
    try{
      if(p.copy)return rej(new Error('nocopy'));
      const list=C.mode==='convert'?['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4']:['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
      const mime=list.find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m));
      if(!mime)return rej(new Error('norec'));
      const v=document.createElement('video');v.src=S.url;v.playsInline=true;v.preload='auto';
      await new Promise((r,j)=>{v.onloadedmetadata=r;v.onerror=j});
      const c=document.createElement('canvas');c.width=p.ow;c.height=p.oh;const ctx=c.getContext('2d');
      const stream=c.captureStream(p.fps);
      let ac=null;
      if(p.a){ac=new AudioContext();const src=ac.createMediaElementSource(v);const d=ac.createMediaStreamDestination();src.connect(d);d.stream.getAudioTracks().forEach(t=>stream.addTrack(t))}else v.muted=true;
      const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:p.v,audioBitsPerSecond:p.a||undefined});
      const parts=[];rec.ondataavailable=e=>e.data.size&&parts.push(e.data);
      rec.onstop=()=>{ac&&ac.close();const type=mime.split(';')[0];res({blob:new Blob(parts,{type}),ext:type==='video/mp4'?'mp4':'webm',lostAudio:false})};
      v.currentTime=S.t0;await new Promise(r=>v.onseeked=r);
      let done=false;const stop=()=>{if(done)return;done=true;v.pause();clearInterval(tick);if(rec.state!=='inactive')rec.stop()};
      v.onended=stop;
      const tick=setInterval(()=>{if(S.cancel||v.ended||v.currentTime>=S.t1-0.02)stop()},200);
      rec.start(1000);await v.play();
      const draw=()=>{
        if(done)return;
        if(S.cancel){stop();return}
        ctx.drawImage(v,0,0,p.ow,p.oh);
        prog(Math.min(1,(v.currentTime-S.t0)/p.dur),'Recording (keep this tab open)');
        if(v.currentTime>=S.t1||v.ended){stop();return}
        v.requestVideoFrameCallback?v.requestVideoFrameCallback(draw):setTimeout(draw,1000/p.fps);
      };
      draw();
    }catch(e){rej(e)}
  });
}

async function encodeOnce(p,first){
  const fast=MB&&'VideoEncoder' in window;
  if(fast){
    try{return await encodeFast(p)}
    catch(e){
      if(S.cancel)throw e;
      if(p.copy){S.out='compat';$('outSel').value='compat';const q=plan();q.copyFell=true;const r=await encodeOnce(q,first);r.copyFell=true;return r}
      if(first&&window.MediaRecorder)return await encodeSlow(p);
      throw e;
    }
  }
  if(p.copy){S.out='compat';$('outSel').value='compat';const r=await encodeSlow(plan());r.copyFell=true;return r}
  return await encodeSlow(p);
}

async function compressCurrent(){
  let scale=1,r=null,p=null;
  for(let i=0;i<4;i++){
    p=plan(scale);
    prog(0,(S.qlabel||'')+(i?'Re-squeezing to fit':C.mode==='convert'?'Converting':'Squeezing'));
    r=await encodeOnce(p,i===0);
    if(S.cancel)throw new Error('cancel');
    if(C.mode!=='size'||r.blob.size<=p.goal)break;
    scale*=p.goal*0.95/r.blob.size;
    t0=performance.now();
  }
  if(C.mode==='size'&&r.blob.size>=S.file.size&&S.file.size<=p.goal&&S.t0<0.05&&S.t1>=S.dur-0.05&&/\.(mp4|webm)$/i.test(S.file.name)){r={...r,blob:S.file,ext:S.file.name.split('.').pop().toLowerCase(),kept:true}}
  const base=S.file.name.replace(/\.[^.]+$/,'').replace(/[^\w\- ]+/g,'').trim().slice(0,60)||'clip';
  const name=C.mode==='size'?`${base}-${S.limit}MB.${r.ext}`:`${base}.${r.ext}`;
  return {r,p,name,fits:C.mode!=='size'||r.blob.size<=p.goal};
}
function showResult(res){
  const {r,p,name,fits}=res;
  S.outBlob=r.blob;S.outName=name;
  const out=$('out');if(out.src)URL.revokeObjectURL(out.src);out.src=URL.createObjectURL(r.blob);
  $('rSize').textContent=fmtB(r.blob.size);
  if(C.mode==='size')$('rFit').textContent=fits?C.fitText.replace('{mb}',S.limit)+' ✓':'Still too big for '+S.limit+' MB';
  else $('rFit').textContent='Ready as MP4 ✓';
  $('rFit').style.color=fits?'var(--ok)':'var(--warn)';
  const pct=Math.round((1-r.blob.size/S.file.size)*100);
  $('rDet').textContent=`${fmtB(S.file.size)} → ${fmtB(r.blob.size)} · ${pct>=0?pct+'% smaller':Math.abs(pct)+'% larger'} · ${p.copy?'original quality':p.ts+'p'} · ${r.ext.toUpperCase()} · ${name}`;
  setupCompare();setupShare();
  if(r.kept)$('rDet').textContent=`Already under ${S.limit} MB, so your original file is ready as-is (re-compressing would only make it bigger) · ${name}`;
  $('result').hidden=false;
  if(!fits)msg('Couldn\'t get this one small enough. Trim it or lower the resolution and try again.');
  else if(r.lostAudio)msg('This browser can\'t encode audio, so the result is silent. Chrome or Edge keep the sound.');
  else if(r.copyFell)msg('This video\'s format can\'t go straight into MP4, so it was re-encoded at high quality instead.',true);
}
$('go').addEventListener('click',async()=>{
  if(S.busy||!S.file)return;
  S.busy=true;S.cancel=false;$('go').disabled=true;$('result').hidden=true;$('prog').hidden=false;msg('');
  t0=performance.now();
  try{
    if(S.qitems&&S.qitems.length>1){
      const first={file:S.file,url:S.url,dur:S.dur,w:S.w,h:S.h,fps:S.fps,audio:S.audio};
      let ok=0;
      for(let i=0;i<S.qitems.length;i++){
        const q=S.qitems[i];if(q.blob)continue;
        q.status='Working…';drawQueue();
        S.qlabel=`Video ${i+1} of ${S.qitems.length}: `;
        if(i===0)Object.assign(S,first);
        else{const url=URL.createObjectURL(q.f);const m=await probe(q.f,url);if(!m){q.status='Can\'t read this file';URL.revokeObjectURL(url);drawQueue();continue}Object.assign(S,{file:q.f,url},m)}
        S.t0=0;S.t1=S.dur;t0=performance.now();
        try{const res=await compressCurrent();q.blob=res.r.blob;q.name=res.name;q.status=`${fmtB(q.f.size)} → ${fmtB(res.r.blob.size)}${res.fits?' ✓':' (still too big)'}`;ok++}
        catch(e){if(S.cancel)throw e;q.status='Couldn\'t compress this one'}
        if(i!==0&&S.url!==first.url)URL.revokeObjectURL(S.url);
        drawQueue();
      }
      Object.assign(S,first);S.t0=0;S.t1=S.dur;S.qlabel='';
      msg(`Done: ${ok} of ${S.qitems.length} videos ready. Download them from the list.`,true);
    }else{
      showResult(await compressCurrent());
    }
  }catch(e){
    if(S.cancel||String(e&&e.message).includes('cancel')||(e&&e.name==='ConversionCanceledError'))msg('Cancelled.');
    else msg('Something went wrong with this video in this browser. Try Chrome or Edge, or a lower resolution.');
  }finally{S.busy=false;S.conv=null;S.qlabel='';$('go').disabled=false;$('prog').hidden=true}
});
/* before/after comparison */
function setupCompare(){
  const A=$('cmpA'),B=$('cmpB');A.src=S.url;B.src=$('out').src;
  const sync=()=>{if(Math.abs(B.currentTime-A.currentTime)>0.15)B.currentTime=A.currentTime};
  A.onloadeddata=()=>{A.currentTime=Math.min(S.t0+(S.t1-S.t0)/2,A.duration||0)};
  B.onloadeddata=()=>{B.currentTime=Math.max(0,(S.t1-S.t0)/2)};
  A.ontimeupdate=()=>{const off=S.t0;if(Math.abs(B.currentTime-(A.currentTime-off))>0.15)B.currentTime=Math.max(0,A.currentTime-off);if(A.currentTime>=S.t1){A.currentTime=S.t0;B.currentTime=0}};
  $('cmpR').value=50;setSplit(50);
}
function setSplit(v){$('cmpB').style.clipPath=`inset(0 0 0 ${v}%)`;$('cmpLine').style.left=v+'%'}
$('cmpR').addEventListener('input',e=>setSplit(e.target.value));
$('cmpPlay').addEventListener('click',()=>{const A=$('cmpA'),B=$('cmpB');if(A.paused){A.play();B.play();$('cmpPlay').textContent='Pause'}else{A.pause();B.pause();$('cmpPlay').textContent='Play both'}});
$('cmpToggle').addEventListener('click',()=>{const h=$('cmp').hidden;$('cmp').hidden=!h;$('cmpToggle').textContent=h?'Hide comparison':'Compare with original'});
/* share (phones) */
function setupShare(){
  const b=$('share');b.hidden=true;
  try{const f=new File([S.outBlob],S.outName,{type:S.outBlob.type});if(navigator.canShare&&navigator.canShare({files:[f]})){b.hidden=false;b.onclick=()=>navigator.share({files:[f],title:S.outName}).catch(()=>{})}}catch(e){}
}
$('qlist').addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(b)saveBlob(S.qitems[+b.dataset.q].blob,S.qitems[+b.dataset.q].name)});
$('qall').addEventListener('click',async()=>{for(const q of S.qitems)if(q.blob){await saveBlob(q.blob,q.name);await new Promise(r=>setTimeout(r,500))}});
async function saveBlob(blob,name){
  if(dl){try{await dl.save({filename:name,data:blob})}catch(e){msg('Download isn\'t available here.')}return}
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);
}
$('cancel').addEventListener('click',()=>{S.cancel=true;try{S.conv&&S.conv.cancel()}catch(e){}});
$('again').addEventListener('click',()=>{$('result').hidden=true;$('go').focus()});

$('dl').addEventListener('click',async()=>{
  if(!S.outBlob)return;
  if(dl){
    try{await dl.save({filename:S.outName,data:S.outBlob});msg('Saved. '+C.done,true)}
    catch(e){const c=e&&e.code;msg(c==='declined'?'Download cancelled.':c==='rate_limited'?'One moment, then try again.':'Download isn\'t available here. Open the page in a browser to save the file.')}
    return;
  }
  const a=document.createElement('a');a.href=$('out').src;a.download=S.outName;document.body.appendChild(a);a.click();a.remove();
  msg('Downloading. '+C.done+' If nothing appears, right-click (or long-press) the video above and save it.',true);
});
}
