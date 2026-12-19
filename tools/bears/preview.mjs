/** node tools/bears/preview.mjs • Offline Three.js model and animation inspector. */
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import esbuild from '../../.work/packdeps/node_modules/esbuild/lib/main.js';
import {coats} from '../../play/bear-palette.mjs';
import {clips,sampleRate} from '../../play/sound-bank.js';

const root=fileURLToPath(new URL('../../',import.meta.url));
const palette={ranger:['栗棕','#944f30'],heavy:['炭黑','#383839'],brush:['蜜金','#d69343'],river:['银灰','#a7b7c6']};
// Embed only the calls used here. Keep the rest of the game's bank out.
const calls={};
for(const id of Object.keys(palette)){
  for(const type of ['Roar','Warn','Hit']){
    const key='bear'+type+'_'+id;
    if(!clips[key])throw new Error('Missing bear call in play/sound-bank.js: '+key);
    calls[key]=clips[key];
  }
}
const entries=Object.entries(coats).map(([key,{name}])=>{
  const file=resolve(root,'assets/bears/'+key+'.glb');
  const bytes=readFileSync(file);
  if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)
    throw new Error('Invalid GLB: '+file);
  const header=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  for(const part of [...header.buffers,...(header.images||[])]){
    if(part.uri&&!part.uri.startsWith('data:'))throw new Error('Requires an external resource: '+part.uri);
  }
  const [coat,color]=palette[key];
  return {key,name,coat,color,data:bytes.toString('base64')};
});

const html=`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>响木谷 · 护林熊图鉴</title>
<style>
*{box-sizing:border-box}
:root{color-scheme:light;--ink:#183c31;--soft:#5d7168;--paper:#fffcf4;--line:#d8dacd;--gold:#e38e38;font:14px/1.45 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:var(--ink);background:#f4f2e9}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;padding:clamp(14px,2.1vw,42px);gap:clamp(12px,1.45vw,25px)}
button,select,input{font:inherit;color:inherit;cursor:pointer;min-width:0;touch-action:manipulation}
button,select{height:40px;padding:0 15px;border-radius:11px;background:var(--paper);border:1px solid var(--line);font-size:14px;font-weight:600;white-space:nowrap}
button{display:inline-flex;gap:8px;align-items:center;justify-content:center;transition:color .14s,background .14s}
button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
button:hover,select:hover{border-color:#6e8678}
button[aria-pressed=true],#play{background:var(--ink);border-color:var(--ink);color:var(--paper)}
button:disabled,input:disabled,select:disabled{opacity:.44;cursor:default}
svg{width:17px;height:17px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
[hidden]{display:none!important}
header,nav,.brand,#tools,footer,.transport{display:flex;align-items:center}
header{justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{gap:12px}
#voices{display:flex;align-items:center;gap:3px;border:1px solid var(--line);border-radius:12px;padding:3px;background:var(--paper)}
#voices button{height:32px;gap:5px;background:none;padding:0 10px;border:0;border-radius:8px;font-size:13px}
#voices button:hover{background:#eeeade}
#voices button[aria-pressed=true]{background:var(--ink)}
#voices button[data-call].heard{background:#ffdfa9;color:#754018}
#auto[aria-pressed=false] .wave,#auto[aria-pressed=true] .mute{display:none}
#crest{width:49px;height:52px;fill:var(--ink);stroke:none}
h1{font-size:clamp(23px,2vw,34px);font-weight:780;line-height:1.15;margin:3px 0 0;letter-spacing:.05em}
.brand span{font-size:11px;letter-spacing:.16em;color:#7f5435;font-weight:690}
nav{gap:6px}
nav button{border-color:transparent;background:transparent}
nav button:last-child{border-color:#bec9b9}
.swatch{width:15px;height:15px;display:inline-block;background:var(--coat);border-radius:50%;box-shadow:inset 0 0 0 1px #31241925,0 0 0 1.5px #fff9}
#stage{isolation:isolate;position:relative;flex:1;min-height:358px;overflow:hidden;border-radius:22px;background:radial-gradient(ellipse at 50% 46%,#fffdf6 0%,#edece1 68%,#e5e4d9);border:1px solid #d7d9cb}
#stage:before{content:'';position:absolute;inset:0;background-image:linear-gradient(to right,#687f700c 1px,transparent 1px),linear-gradient(to bottom,#687f700c 1px,transparent 1px);background-size:40px 40px;mask-image:radial-gradient(ellipse,#0000 36%,#000 100%);pointer-events:none}
#stage canvas{width:100%;height:100%;position:absolute;inset:0;cursor:grab;touch-action:none;display:block}
#stage canvas:active{cursor:grabbing}
#caption{position:absolute;top:24px;left:26px;pointer-events:none}
#caption small{text-transform:uppercase;font:600 11px/1.4 ui-monospace,monospace;letter-spacing:.16em;color:#8b6b4d}
#caption h2{font-size:clamp(28px,3.3vw,64px);margin:4px 0 7px;font-weight:820;letter-spacing:.065em;line-height:1.2}
#coat{display:flex;align-items:center;gap:8px;color:#536056;font-size:13px;font-weight:550}
#tools{position:absolute;top:20px;right:20px;gap:5px}
#tools button{background:#fffdf7c9;height:36px;font-size:13px;padding:0 11px;gap:6px}
#tools button[aria-pressed=true]{background:var(--ink)}
#tips{pointer-events:none;position:absolute;bottom:17px;left:0;right:0;text-align:center;color:var(--soft);font-size:12px;letter-spacing:.04em}
#grid{pointer-events:none;display:grid;position:absolute;inset:0}
.tile{position:relative;box-shadow:inset -1px -1px 0 #687e691f}
.tile span{display:flex;align-items:center;justify-content:center;gap:8px;position:absolute;inset:auto 0 3%;font-size:14px;font-weight:650}
#status{position:absolute;inset:0;display:grid;place-content:center;text-align:center;padding:22px}
footer{border-radius:16px;padding:14px 18px;gap:20px;background:var(--paper);border:1px solid var(--line)}
.transport{gap:9px}
#play{width:43px;height:43px;border-radius:50%;padding:0}
#play svg{width:20px;height:20px;fill:currentColor;stroke:none}
#clip{min-width:145px;max-width:min(28vw,350px)}
#rate{padding:0 8px}
#time{flex:1;min-width:80px;width:100%;height:25px;accent-color:var(--ink);margin:0}
#readout{font:500 13px ui-monospace,SFMono-Regular,monospace;letter-spacing:-.01em;color:#546459;white-space:nowrap}
#readout b{color:var(--ink)}
#facts{border-left:1px solid var(--line);padding-left:22px;white-space:nowrap;font-size:13px;color:var(--soft)}
@media(max-width:1050px){#facts{display:none}footer{gap:12px}nav button{padding:0 11px}}
@media(max-width:820px){body{padding:12px;gap:10px}header{gap:9px}.brand{gap:9px}.brand span{font-size:10px}#crest{width:37px;height:42px}nav{width:100%;gap:1px;justify-content:space-between}nav button{padding:0 9px;gap:6px;height:38px}#stage{border-radius:16px}#caption{left:16px;top:16px}#tools{right:12px;top:12px}#tools button{padding:0 9px}#tips{bottom:11px}}
@media(max-width:610px){body{padding:10px}#stage{min-height:340px}nav button{font-size:13px;padding:0 6px;height:36px}nav .swatch{width:12px;height:12px}#tools{gap:4px}#tools button{padding:0 8px;font-size:12px;height:34px}#tools button svg{display:none}#caption small{display:none}#caption h2{margin:0 0 5px}footer{display:grid;grid-template-columns:1fr auto;gap:7px 12px;padding:10px 13px}#clip{min-width:0;flex:1;max-width:none;width:100%}.transport{min-width:0}#rate{grid-area:1 / 2}#time{grid-area:2 / 1;min-width:0}#readout{grid-area:2 / 2;font-size:11px}.tile span{font-size:12px}#play{width:39px;height:39px;flex:none}}
@media(max-width:380px){.swatch{display:none}nav button{padding:0 9px}#caption{left:12px}#tools button{padding:0 6px}}
@media(orientation:landscape) and (max-height:570px){
 body{padding:6px 10px;gap:5px}header{gap:4px;flex-wrap:nowrap}#crest{width:30px;height:32px}.brand{gap:5px}.brand span,#tips,#caption small,#facts,#tools svg{display:none}h1{font-size:17px;margin:0}nav{width:auto;gap:2px}nav button{font-size:12px;padding:0 8px;height:32px}
 #stage{min-height:200px;border-radius:12px}#tools{top:8px;right:9px}#tools button{padding:0 9px;height:30px;font-size:12px}#caption{top:9px;left:13px}#caption h2{font-size:23px;margin:0 0 3px}#coat{font-size:11px}
 footer{display:flex;gap:10px;padding:5px 10px}#play{width:34px;height:34px}select{height:34px;font-size:12px}#clip{min-width:112px;max-width:25vw}#readout{font-size:11px}.tile span{font-size:12px}
}
@media(max-width:1000px){
 nav{width:100%;justify-content:space-between}
 #voices button{padding:0 8px}
}
@media(max-width:540px), (orientation:landscape) and (max-height:570px){
 #auto span{display:none}#auto svg{display:block}
 #voices button{font-size:12px;padding:0 7px;height:30px}#voices{gap:0}
}
@media(max-width:370px){.brand span{display:none}.brand{gap:4px}h1{font-size:19px}#crest{width:27px}}
@media(orientation:landscape) and (max-height:570px){
 nav{width:auto}#voices{padding:2px}#voices button{height:26px}
}
@media(orientation:landscape) and (max-height:570px) and (max-width:735px){
 nav .swatch,.brand span{display:none}nav button{padding:0 6px}
}
@media(orientation:landscape) and (max-height:570px) and (max-width:565px){
 header{flex-wrap:wrap}nav{width:100%}
}
</style>
</head>
<body>
<header>
<div class="brand">
<svg viewBox="0 0 52 56" id="crest" aria-hidden="true">
<path d="M26 1 50 9V28Q50 44 26 55 2 44 2 28V9Z"/>
<g fill="#fff5d9" transform="translate(0 1)"><ellipse cx="13.8" cy="23" rx="3.5" ry="5" transform="rotate(-19 14 23)"/><ellipse cx="21.6" cy="17" rx="3.65" ry="5.5"/><ellipse cx="30.5" cy="17" rx="3.65" ry="5.5"/><ellipse cx="38.5" cy="23" rx="3.5" ry="5" transform="rotate(19 39 23)"/><path d="M14 35Q14 32 19 29C22 23 30 23 33 29Q42 37 34 39L26 37 18 39Q14 39 14 35"/></g></svg>
<div><span>响木谷　/　角色图鉴</span><h1>护林熊</h1></div>
</div>
<div id="voices" role="group" aria-label="护林熊叫声">
<button id="auto" aria-label="跟随动作播放声音" aria-pressed="false" title="跟随动作播放声音">
<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3Z"/><path class="wave" d="M16 8q4 4 0 8m3-11q6 7 0 14"/><path class="mute" d="m16 9 6 6m0-6-6 6"/></svg><span>动作音</span></button>
<button data-call="Roar">出场吼</button><button data-call="Warn">蓄力</button><button data-call="Hit">受击</button>
</div>
<nav aria-label="选择护林熊"></nav>
</header>
<main id="stage">
<canvas aria-label="护林熊三维模型。拖动旋转，滚轮或双指缩放"></canvas>
<div id="grid" hidden></div>
<div id="caption" hidden><small></small><h2></h2><div id="coat"></div></div>
<div id="tools">
<button id="bones" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="6" cy="17" r="3"/><circle cx="18" cy="7" r="3"/><path d="m8 15 8-6m-7 9 9-8"/></svg>骨骼</button>
<button id="wire" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="m12 2 9 5v10l-9 5-9-5V7Zm0 0v11m9-6-9 6-9-6m9 6v9M3 17l9-4 9 4"/></svg>线框</button>
<button id="reset"><svg viewBox="0 0 24 24"><path d="M4 11a8 8 0 1 1 2.5 7M4 5v6h6"/></svg>复位</button>
</div>
<div id="tips">拖动旋转　·　滚轮或双指缩放</div>
<div id="status" role="status">正在载入模型…</div>
</main>
<footer>
<div class="transport">
<button id="play" aria-label="暂停">
<svg id="pauseIcon" viewBox="0 0 24 24"><path d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg>
<svg id="playIcon" viewBox="0 0 24 24" hidden><path d="m6 3 15 9-15 9z"/></svg>
</button>
<select id="clip" aria-label="切换动作"></select>
</div>
<input type="range" min="0" max="1" step="0.0001" value="0" id="time" aria-label="动作进度">
<div id="readout"><b>0.00</b> / <span>0.00</span> s</div>
<select id="rate" aria-label="播放速度"><option value=".25">0.25 ×</option><option value=".5">0.5 ×</option><option value="1" selected>1 ×</option><option value="1.5">1.5 ×</option><option value="2">2 ×</option></select>
<span id="facts"></span>
</footer>
</body>
</html>`;

// Bundled as browser code by esbuild below. No module imports on file://.
async function inspect(T,GLTFLoader,entries,{calls,sampleRate}){
  const $=s=>document.querySelector(s);
  const mark=(el,value)=>el.setAttribute('aria-pressed',String(value));
  const canvas=$('canvas'),stage=$('#stage'),grid=$('#grid');
  const {sin,cos,PI}=Math,clamp=T.MathUtils.clamp;
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.autoClear=false;
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,120);
  const key=new T.DirectionalLight(0xffeee0,2.4);
  key.position.set(5,9,-4);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias=.014;key.shadow.bias=-.00025;key.shadow.radius=4;
  Object.assign(key.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:.1,far:30});
  key.shadow.camera.updateProjectionMatrix();
  const rim=new T.DirectionalLight(0xe1eaff,1.85);
  rim.position.set(-4,6,3);
  const fill=new T.DirectionalLight(0xfff5e7,.8);
  fill.position.set(3,2,5);
  scene.add(new T.HemisphereLight(0xfffaf4,0xe5d7bc,1.69),key,rim,fill);
  const floor=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({color:0x33271c,opacity:.125}));
  floor.rotation.x=-PI/2;floor.receiveShadow=true;floor.position.y=-.006;
  const spot=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 st;void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 st;void main(){float k=max(0.,1.-dot(st,st));gl_FragColor=vec4(.08,.06,.04,.26*k*k);}'
  }));
  spot.rotation.x=-PI/2;
  scene.add(floor,spot);
  const loader=new GLTFLoader();
  const parse=async d=>{
    const text=atob(d.data),bytes=new Uint8Array(text.length);
    for(let j=0;j<bytes.length;j++)bytes[j]=text.charCodeAt(j);
    d.data=null;
    const {scene:root,animations}=await loader.parseAsync(bytes.buffer,'');
    const mixer=new T.AnimationMixer(root),parts=[],joints=new Set(),materials=new Set();
    let faces=0;
    root.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=o.receiveShadow=true;
      o.frustumCulled=false;
      for(const m of [o.material].flat())materials.add(m);
      const n=o.geometry.attributes.position.count;
      faces+=(o.geometry.index?.count??n)/3;
      if(o.isSkinnedMesh)o.skeleton.bones.forEach(j=>joints.add(j));
      // Track the silhouette with vertices sampled across the mesh, including
      // its extremities. This follows the rising shoulders and moving paws.
      const picks=new Set(),lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
      const extreme=[],p=new T.Vector3();
      for(let i=0;i<n;i++){
        p.fromBufferAttribute(o.geometry.attributes.position,i);
        for(let k=0;k<3;k++){
          const v=p.getComponent(k);
          if(v<lo[k]){lo[k]=v;extreme[2*k]=i}
          if(v>hi[k]){hi[k]=v;extreme[2*k+1]=i}
        }
      }
      for(let i=0;i<n;i+=Math.max(1,Math.floor(n/1600)))picks.add(i);
      extreme.forEach(i=>picks.add(i));
      parts.push({mesh:o,picks:Array.from(picks)});
    });
    if(!parts.length)throw Error(d.name+' 缺少可见网格');
    const helper=new T.SkeletonHelper(root);
    helper.visible=false;helper.renderOrder=20;
    helper.material.depthTest=false;helper.material.depthWrite=false;helper.material.toneMapped=false;
    helper.setColors?.(new T.Color(0xffee70),new T.Color(0x3affda));
    const dots=new T.Points(helper.geometry,new T.PointsMaterial({color:0xffcf40,size:5,
      sizeAttenuation:false,depthTest:false,depthWrite:false,toneMapped:false}));
    dots.renderOrder=21;dots.frustumCulled=helper.frustumCulled=false;
    helper.add(dots);
    scene.add(root,helper);
    const clips=new Map();
    for(const [i,clip] of animations.entries()){
      const base=clip.name||'动作 '+(i+1);
      let name=base,count=2;
      while(clips.has(name))name=base+' ('+(count++)+')';
      if(clip.tracks.length)clips.set(name,clip);
    }
    return {...d,root,mixer,clips,helper,materials,parts,faces,joints:joints.size,frame:null};
  };
  const all=await Promise.all(entries.map(parse));
  const tabs=$('nav'),menu=$('#clip'),play=$('#play'),slider=$('#time');
  const pose='原始站姿',angles=[.91,.207];
  let chosen=0,active=[],duration=0,time=0,playing=true,clipName='';
  let az,el,zoom,wire=false,bones=false,dirty=true,snap=true;
  // A manual audition plays once without enabling automatic sound on loops.
  const auto=$('#auto'),buttons=[...document.querySelectorAll('[data-call]')];
  const soundFor={RearUp:'Roar',Swipe:'Warn',Stagger:'Hit'};
  const decoded=new Map();
  let ctx,voice,enabled=false;
  function stopVoice(){
    if(!voice)return;
    voice.button.classList.remove('heard');
    const {source,gain}=voice;
    gain.gain.setTargetAtTime(0,ctx.currentTime,.006);
    source.stop(ctx.currentTime+.03);
    voice=null;
  }
  function call(type,manual=false){
    if(!type||document.hidden||(!manual&&(!enabled||voice)))return;
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    // Only a button gesture can create the context and enable playback.
    if(!ctx)ctx=new Audio();
    if(ctx.state!=='running')ctx.resume().catch(()=>{});
    stopVoice();
    const id='bear'+type+'_'+active[0].key;
    if(!decoded.has(id)){
      const bytes=atob(calls[id]);
      const buffer=ctx.createBuffer(1,bytes.length,sampleRate),samples=buffer.getChannelData(0);
      for(let j=0;j<bytes.length;j++){
        const v=(bytes.charCodeAt(j)-128)/127;
        samples[j]=v*Math.abs(v);
      }
      decoded.set(id,buffer);
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    const button=buttons.find(b=>b.dataset.call===type);
    source.buffer=decoded.get(id);
    gain.gain.value=.68;
    source.connect(gain);gain.connect(ctx.destination);
    voice={source,gain,button};
    button.classList.add('heard');
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(voice?.source===source){button.classList.remove('heard');voice=null}
    };
    source.start();
  }
  buttons.forEach(b=>b.onclick=()=>call(b.dataset.call,true));
  auto.onclick=()=>{
    enabled=!enabled;mark(auto,enabled);stopVoice();
    if(enabled)call(soundFor[clipName]||'Roar');
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopVoice()});
  window.addEventListener('pagehide',stopVoice);
  function swatch(d){
    const s=document.createElement('i');s.className='swatch';
    s.style.setProperty('--coat',d.color);
    return s;
  }
  function home(){
    [az,el]=angles;zoom=1;
    snap=dirty=true;
  }
  function syncButtons(){
    const running=playing&&duration>0;
    $('#pauseIcon').toggleAttribute('hidden',!running);
    $('#playIcon').toggleAttribute('hidden',running);
    play.setAttribute('aria-label',running?'暂停':'播放');
    play.disabled=slider.disabled=$('#rate').disabled=!duration;
  }
  function selectClip(next,reset=true){
    stopVoice();
    clipName=next;menu.value=next;
    const t=reset||!duration?0:time/duration;
    duration=0;
    for(const a of active){
      a.mixer.stopAllAction();a.action=null;
      const clip=a.clips.get(next);
      if(clip){
        a.action=a.mixer.clipAction(clip);
        a.action.reset().setLoop(T.LoopOnce,1).play();
        a.action.clampWhenFinished=true;
        duration=Math.max(duration,clip.duration);
      }
    }
    time=duration*t;
    if(playing)call(soundFor[next]);
    $('#readout span').textContent=duration.toFixed(2);
    syncButtons();snap=dirty=true;
  }
  function select(i){
    chosen=i;active=i===4?all:[all[i]];
    grid.hidden=i!==4;$('#caption').hidden=$('#tips').hidden=i===4;
    for(const [j,b] of Array.from(tabs.children).entries())mark(b,j===i);
    const d=active[0];
    for(const b of buttons)b.title='试听'+d.name+'的'+b.textContent;
    $('#caption small').textContent='0'+(i+1)+'  /  '+d.key;
    $('#caption h2').textContent=d.name;
    $('#coat').replaceChildren(swatch(d),d.coat+'色');
    const tris=active.reduce((s,a)=>s+a.faces,0);
    const bones=active.reduce((s,a)=>s+a.joints,0);
    $('#facts').textContent=Math.round(tris).toLocaleString('zh-CN')+' 面　'+bones+' 骨骼';
    $('#bones').disabled=!bones;
    const names=[...new Set(active.flatMap(a=>[...a.clips.keys()]))];
    menu.replaceChildren();
    for(const id of [...names,'']){
      const label=({Idle:'四足待机',Run:'追击奔跑',RearUp:'起身咆哮',Swipe:'直立挥掌',Stagger:'受击眩晕'})[id]||id||pose;
      menu.append(new Option(label,id));
    }
    menu.disabled=!names.length;
    const preserve=names.includes(clipName)||(!clipName&&menu.dataset.picked);
    selectClip(preserve?clipName:(names.find(x=>/idle|待机/i.test(x))||names[0]||''),false);
  }
  for(const [i,d] of all.entries()){
    const b=document.createElement('button');
    b.append(swatch(d),d.name);b.onclick=()=>select(i);tabs.append(b);
    const tile=document.createElement('div'),label=document.createElement('span');
    tile.className='tile';label.append(swatch(d),d.name);tile.append(label);grid.append(tile);
  }
  const group=document.createElement('button');group.textContent='四熊同框';group.onclick=()=>select(4);tabs.append(group);
  menu.onchange=()=>{menu.dataset.picked='1';selectClip(menu.value)};
  play.onclick=()=>{
    playing=!playing;syncButtons();dirty=true;
    if(!playing)stopVoice();
    else if(time<.2)call(soundFor[clipName]);
  };
  slider.oninput=()=>{time=duration*Number(slider.value);playing=false;stopVoice();syncButtons();snap=dirty=true};
  $('#reset').onclick=home;
  $('#wire').onclick=()=>{
    wire=!wire;mark($('#wire'),wire);
    for(const a of all)for(const mat of a.materials)mat.wireframe=wire;
    dirty=true;
  };
  $('#bones').onclick=()=>{bones=!bones;mark($('#bones'),bones);dirty=true};
  const p=new T.Vector3(),worldPoint=new T.Vector3(),mv=new T.Matrix4();
  const box=new T.Box3(),world=new T.Box3();
  function frame(a,w,h,dt){
    if(a.action){
      a.action.paused=true;
      const length=a.action.getClip().duration;
      a.action.time=duration?time/duration*length:0;
      a.mixer.update(0);
    }
    a.root.updateMatrixWorld(true);
    box.makeEmpty();world.makeEmpty();
    for(const {mesh,picks} of a.parts){
      mv.multiplyMatrices(cam.matrixWorldInverse,mesh.matrixWorld);
      for(const i of picks){
        mesh.getVertexPosition(i,p);
        world.expandByPoint(worldPoint.copy(p).applyMatrix4(mesh.matrixWorld));
        box.expandByPoint(p.applyMatrix4(mv));
      }
    }
    const aspect=w/h;
    const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    const height=Math.max(.1,size.y/.80,size.x/(aspect*.86));
    const fit={x:center.x,y:center.y,h:height};
    if(!snap&&a.frame){
      const t=1-Math.exp(-dt*8);
      fit.x=a.frame.x+(fit.x-a.frame.x)*t;
      fit.y=a.frame.y+(fit.y-a.frame.y)*t;
      fit.h=a.frame.h+(height-a.frame.h)*t;
      // Take up slack slowly, but never cut off a fast claw or a raised head.
      fit.h=Math.max(fit.h,(size.y+2*Math.abs(fit.y-center.y))/.91,
        (size.x+2*Math.abs(fit.x-center.x))/(aspect*.95));
    }
    a.frame=fit;
    const half=fit.h/(2*zoom);
    const dy=chosen===4?half*.04:0;
    Object.assign(cam,{left:fit.x-half*aspect,right:fit.x+half*aspect,top:fit.y+half+dy,bottom:fit.y-half+dy});
    cam.updateProjectionMatrix();
    world.getCenter(p);spot.position.set(p.x,.001,p.z);
    world.getSize(p);spot.scale.set(p.x*1.48,p.z*1.65,1);
  }
  function render(dt){
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    const cols=chosen===4?(w/h>2.25?4:2):1;
    const rows=active.length/cols;
    const gap=chosen===4?Math.min(48,h*.14):0;
    grid.style.top=gap+'px';grid.style.gridTemplateColumns='repeat('+cols+',1fr)';
    const cw=w/cols,ch=(h-gap)/rows;
    cam.position.set(15*sin(az)*cos(el),15*sin(el),-15*cos(az)*cos(el));
    cam.lookAt(0,0,0);cam.updateMatrixWorld();
    floor.visible=spot.visible=el>.025;
    renderer.setScissorTest(false);renderer.clear();
    renderer.setScissorTest(true);
    for(const d of all)d.root.visible=d.helper.visible=false;
    for(const [i,a] of active.entries()){
      a.root.visible=true;a.helper.visible=bones&&!!a.joints;
      const bottom=(rows-1-Math.floor(i/cols))*ch;
      const pad=chosen===4?Math.min(ch*.13,34):0;
      renderer.setViewport(i%cols*cw,bottom+pad,cw,ch-pad);
      renderer.setScissor(i%cols*cw,bottom+pad,cw,ch-pad);
      frame(a,cw,ch-pad,dt);
      renderer.render(scene,cam);
      a.root.visible=a.helper.visible=false;
    }
    renderer.setScissorTest(false);
    slider.value=duration?time/duration:0;
    $('#readout b').textContent=time.toFixed(2);
    snap=dirty=false;
  }
  const pointers=new Map();
  const magnify=f=>{zoom=clamp(zoom*f,.52,3.5);dirty=true};
  canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0017))};
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)};
  canvas.onpointermove=e=>{
    const old=pointers.get(e.pointerId);if(!old)return;
    pointers.set(e.pointerId,e);
    if(pointers.size===1){
      az-=(e.clientX-old.clientX)*.008;
      el=clamp(el+(e.clientY-old.clientY)*.007,-.75,1.56);
      snap=dirty=true;
    }else if(pointers.size===2){
      const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId);
      const span=p=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
      magnify(span(e)/Math.max(1,span(old)));
    }
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
  canvas.ondblclick=home;
  window.addEventListener('keydown',e=>{
    if(e.target.matches('select,button,input')||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.code==='Space'&&!play.disabled){e.preventDefault();play.click()}
    if(e.key==='0')home();
    if(/^[1-5]$/.test(e.key))select(Number(e.key)-1);
  });
  const resize=()=>{
    renderer.setSize(stage.clientWidth,stage.clientHeight,false);
    snap=dirty=true;
  };
  home();select(0);resize();
  new ResizeObserver(resize).observe(stage);
  $('#status').hidden=true;
  let last=performance.now();
  const loop=now=>{
    const dt=clamp((now-last)/1000,0,.08);last=now;
    if(playing&&duration&&!document.hidden){
      const next=time+dt*Number($('#rate').value);
      if(next>=duration)call(soundFor[clipName]);
      time=next%duration;
      dirty=true;
    }
    if(dirty)render(dt);
    requestAnimationFrame(loop);
  };
  loop(last);
}

const source=`import * as THREE from './play/vendor/three.module.min.js';
import {GLTFLoader} from './play/vendor/GLTFLoader.js';
const inspect=${inspect.toString()};
inspect(THREE,GLTFLoader,window.bears,window.bearSounds).catch(error=>{
 const status=document.getElementById('status');
 status.hidden=false;status.textContent='模型载入失败 · '+error.message;
 console.error(error);
});`;
const packed=esbuild.buildSync({stdin:{contents:source,resolveDir:root},bundle:true,format:'iife',
  minify:true,write:false,charset:'utf8',legalComments:'none',target:['chrome110','safari16']});
const output=resolve(root,'design/护林熊设定/护林熊预览.html');
const license=readFileSync(resolve(root,'play/vendor/LICENSE'),'utf8');
const script=packed.outputFiles[0].text.replaceAll('</script','<\\/script');
const result=html.replace('</body>',()=>`<details hidden><summary>Three.js</summary><pre>${license}</pre></details>
<script>window.bears=${JSON.stringify(entries)};window.bearSounds=${JSON.stringify({calls,sampleRate})};</script><script>${script}</script>
</body>`);
mkdirSync(resolve(root,'design/护林熊设定'),{recursive:true});
writeFileSync(output,result);
console.log(output,(Buffer.byteLength(result)/1048576).toFixed(2)+' MiB');
