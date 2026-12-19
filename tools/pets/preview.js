import * as T from '../../play/vendor/three.module.min.js';
import { GLTFLoader } from '../../play/vendor/GLTFLoader.js';
import { stage } from './stage.js';
const $=s=>document.querySelector(s), canvas=$('#stage'), loading=$('#loading');
const press=(el,v)=>el.setAttribute('aria-pressed',String(v));
const {sin,cos,min,max}=Math, {clamp,degToRad}=T.MathUtils;
const settings={
  Woodpecker:{az:-50, log:1.17, fly:true, h:1.51, w:1.93, y:.63, z:.39, thumbSize:1.03},
  Maodie:{az:-67, log:1.13, h:1.48, w:1.87, y:.592, z:.30,thumbSize:.62},
  Raccoon:{az:-68, log:.86, h:1.16,w:1.78,y:.45,z:.14,thumbSize:1.04},
  Naiwa:{az:-70,log:.815,h:1.075,w:1.42,y:.417,z:.337,thumbSize:.93},
};
async function main(){
 const payload=$('#models'), config=JSON.parse(payload.textContent);payload.remove();
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
 const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,100);
 const key=new T.DirectionalLight(0xfff1df,1.72), rim=new T.DirectionalLight(0xfff6dc,1.35);
 key.position.set(-3,6,5);rim.position.set(4,4,-5);
 scene.add(key,rim,new T.HemisphereLight(0xfffdf6,0xede3d8,2.13));
 const loader=new GLTFLoader(), pets=[];
 for(const [id,d] of Object.entries(config.pets)){
    const b=atob(d.data),bytes=new Uint8Array(b.length); delete d.data;
    for(let i=0;i<b.length;i++)bytes[i]=b.charCodeAt(i);
    const {scene:root,animations}=await loader.parseAsync(bytes.buffer,'');
    let count=0;
    root.traverse(o=>{if(o.isBone)count++;if(o.isSkinnedMesh)o.frustumCulled=false});
    const mixer=new T.AnimationMixer(root);
    const center=root.getObjectByName(d.name==='啄木鸟'?'Hover':'Pelvis');
    const helper=new T.SkeletonHelper(root);
    Object.assign(helper.material,{depthTest:false,depthWrite:false,vertexColors:false,color:new T.Color(0x02d8e1),transparent:true,opacity:.95,toneMapped:false});
    helper.renderOrder=20;
    const dots=new T.Points(helper.geometry,new T.PointsMaterial({color:0x0f4c46,size:5*min(devicePixelRatio,2),sizeAttenuation:false,depthTest:false,depthWrite:false,transparent:true}));
    dots.renderOrder=21;dots.frustumCulled=false;helper.add(dots);
    scene.add(root,helper);helper.visible=root.visible=false;
    const button=document.createElement('button'),thumb=document.createElement('canvas');
    thumb.width=thumb.height=224;thumb.setAttribute('aria-hidden','true');
    button.append(thumb,d.name);$('nav').append(button);
    pets.push({...d,...settings[id],id,root,center,count,helper,mixer,animations,button,thumb});
 }
 function pose(p,clip,t) {
    if(p.clip!==clip){
       p.clip=clip;p.mixer.stopAllAction();
       p.action=p.mixer.clipAction(p.animations.find(a=>a.name===clip));
       p.action.setLoop(T.LoopOnce,1);p.action.clampWhenFinished=true;
       p.action.reset().play();p.duration=p.action.getClip().duration;
    }
    p.action.paused=false;p.mixer.setTime(t);p.root.updateMatrixWorld(true);
 }
 function cameraAt(az,el,cy,cz,w,h,dx=0,dy=0){
   const center=new T.Vector3(0,cy,cz);
   camera.position.set(sin(az)*cos(el),sin(el),cos(az)*cos(el)).multiplyScalar(4).add(center);
   camera.lookAt(center);
   Object.assign(camera,{top:h*(.5+dy),bottom:h*(-.5+dy),left:w*(-.5-dx),right:w*(.5-dx)});
   camera.updateProjectionMatrix();
 }
 renderer.setSize(224,224,false);
 for(const p of pets){
   pose(p,'Idle',0);
   p.base=p.center.getWorldPosition(new T.Vector3()).y;
   const box=new T.Box3().setFromObject(p.root,true),v=box.getCenter(new T.Vector3());
   cameraAt(-.38,.115,v.y,p.id==='Maodie'?.14:v.z,p.thumbSize,p.thumbSize);
   p.root.visible=true;renderer.render(scene,camera);p.root.visible=false;
   p.thumb.getContext('2d').drawImage(canvas,0,0,224,224);
 }
 const place=stage(scene,config.trunkRadius);
 function draw(p,clip,t,az,el,tree,bones,aspect,zoom=1,inset=0,dx=0,dy=0){
    pose(p,clip,t);
    p.root.visible=true;p.helper.visible=bones;
    place(p,t,clip==='Work',tree);
    const catIdle=p.id==='Maodie'&&clip==='Idle'&&!tree;
    const cy=catIdle?.236:p.y,cz=tree?p.z:(p.fly?.15:p.id==='Raccoon'?-.115:.04);
    const h=max((catIdle?.82:p.h)/(1-inset), (tree?p.w:p.fly?1.26:p.id==='Raccoon'?1.29:1.16)/aspect)/zoom;
    cameraAt(az,el,cy,cz,aspect*h,h,dx,dy+inset/2);
    renderer.render(scene,camera);
    p.root.visible=p.helper.visible=false;
 }
 if(location.search==='?reel'){
   // A deterministic export path, identical skinning and stage to the viewer.
   renderer.setSize(800,528,false);
   window.renderPet=(i,t,a)=>{
      const p=pets[i];
      draw(p,'Work',t,degToRad(a??p.az),.15,true,false,800/528);
      return canvas;
   };
   return;
 }
 let index=0,az=0,el=.15,zoom=1,shiftX=0,shiftY=0;
 let clip='Work',time=0,playing=true,rate=1,tree=true,bones=false,frame=0,previous=0;
 const timebar=$('#time'),toggle=$('#toggle'),buttons=[...document.querySelectorAll('[data-clip]')];
 renderer.setPixelRatio(min(devicePixelRatio,2));
 function redraw(){if(!frame)frame=requestAnimationFrame(tick)}
 function tick(now){
   frame=0;
   if(document.hidden)return;
   const pet=pets[index],w=canvas.clientWidth,h=canvas.clientHeight;
   if(!w||!h)return;
   if(playing){
      if(previous)time=(time+min(.1,(now-previous)/1000)*rate)%pet.duration;
      previous=now;redraw();
   }
   const inset=w<600&&h>270?min(100/h,.26):w/h<1.68?.082:0;
   draw(pet,clip,time,az,el,tree,bones,w/h,zoom,inset,shiftX,shiftY);
   timebar.value=time;timebar.style.setProperty('--pct',(100*time/pet.duration)+'%');
   $('output').textContent=time.toFixed(2)+' / '+pet.duration.toFixed(2);
 }
 function play(v){
   playing=v;previous=0;
   toggle.title=v?'暂停':'播放';toggle.setAttribute('aria-label',toggle.title);
   toggle.firstElementChild.innerHTML=v?'<path d="M8 5v14M16 5v14" stroke-width="4"/>':'<path d="M6 4 20 12 6 20Z" fill="currentColor"/>';
   redraw();
 }
 function seek(t){play(false);time=clamp(t,0,pets[index].duration);redraw()}
 function reset(){az=degToRad(pets[index].az);el=.15;zoom=1;shiftX=shiftY=0;redraw()}
 function choose(c){
   clip=c;time=0;previous=0;
   const p=pets[index];pose(p,c,0);
   $('#facts').textContent=(c==='Work'?p.work:p.idle)+'　·　'+p.count+' 根骨骼';
   buttons.forEach(b=>press(b,b.dataset.clip===c));
   timebar.max=p.duration;$('#hits').replaceChildren();
   if(c==='Work')p.hits.forEach(({time:t},i)=>{
      const m=document.createElement('button');
      m.title='第 '+(i+1)+' 击 · '+t.toFixed(3)+' 秒';
      m.setAttribute('aria-label',m.title);m.style.left=t/p.duration*100+'%';
      m.onclick=()=>seek(t);$('#hits').append(m);
   });
   redraw();
 }
 function select(n){
    index=(n+pets.length)%pets.length;
    pets.forEach((p,i)=>press(p.button,index===i));
    $('h1').textContent=pets[index].name;$('#index').textContent=String(index+1).padStart(2,'0');
    choose(clip);reset();
 }
 function resize(){renderer.setSize(max(1,canvas.clientWidth),max(1,canvas.clientHeight),false);redraw()}
 pets.forEach((p,i)=>p.button.onclick=()=>select(i));
 buttons.forEach(b=>b.onclick=()=>{choose(b.dataset.clip);play(true)});
 $('#prev').onclick=()=>select(index-1);$('#next').onclick=()=>select(index+1);
 $('#tree').onclick=()=>{tree=!tree;press($('#tree'),tree);redraw()};
 $('#bones').onclick=()=>{bones=!bones;press($('#bones'),bones);redraw()};
 $('#reset').onclick=canvas.ondblclick=reset;
 toggle.onclick=()=>play(!playing);
 $('#speed').onclick=()=>{rate=rate===1?.5:rate===.5?.25:1;$('#speed').textContent=rate+'×'};
 timebar.oninput=()=>seek(+timebar.value);
 function move(dx,dy){
    const limit=max(0,(zoom-1)*.49);
    shiftX=clamp(shiftX+dx,-limit,limit);
    shiftY=clamp(shiftY+dy,-limit,limit);
    redraw();
 }
 function zoomAt(v,x,y){
    const box=canvas.getBoundingClientRect(),ratio=clamp(v,.5,4)/zoom;
    zoom*=ratio;
    move((shiftX+.5-(x-box.left)/box.width)*(ratio-1),(shiftY+.5-(y-box.top)/box.height)*(ratio-1));
 }
 const ptr=new Map();
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);ptr.set(e.pointerId,e)};
 canvas.onpointermove=e=>{
   const old=ptr.get(e.pointerId);if(!old)return;ptr.set(e.pointerId,e);
   if(ptr.size===1){
     if(e.shiftKey){move((e.clientX-old.clientX)/canvas.clientWidth,(e.clientY-old.clientY)/canvas.clientHeight);return}
     az-=(e.clientX-old.clientX)*.009;
     el=clamp(el+(e.clientY-old.clientY)*.008,-1.565,1.565);
     redraw();
   }else if(ptr.size===2){
     const other=Array.from(ptr.values()).find(o=>o.pointerId!==e.pointerId);
     const length=a=>Math.hypot(a.clientX-other.clientX,a.clientY-other.clientY);
     zoomAt(zoom*max(1,length(e))/max(1,length(old)),(old.clientX+other.clientX)/2,(old.clientY+other.clientY)/2);
     move((e.clientX-old.clientX)/(2*canvas.clientWidth),(e.clientY-old.clientY)/(2*canvas.clientHeight));
   }
 };
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>ptr.delete(e.pointerId);
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoomAt(zoom*Math.exp(-e.deltaY*(e.deltaMode===1?.03:.0018)),e.clientX,e.clientY)},{passive:false});
 document.addEventListener('visibilitychange',()=>{previous=0;redraw()});
 document.addEventListener('keydown',e=>{
   if(e.altKey||e.metaKey||e.ctrlKey)return;
   if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();play(!playing)}
   if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();seek(time+(e.key==='ArrowLeft'?-1:1)/60)}
   if(/^[1-4]$/.test(e.key))select(Number(e.key)-1);
   if(e.key==='0')reset();
 });
 loading.hidden=true;$('#caption').hidden=false;
 select(0);resize();new ResizeObserver(resize).observe(canvas);
}
main().catch(error=>{console.error(error);loading.hidden=false;loading.textContent='无法载入模型 · '+error.message;});
