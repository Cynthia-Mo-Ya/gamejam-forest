import type {Valley} from '../../data/valley.ts';
import type {Rig} from '../../data/scene-types.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import {glRenderer,nodeRenderer,type Renderer} from '../../runtime/renderer.ts';
import type {qualityLevels,Quality} from '../../runtime/quality.ts';
import type {bindCover} from '../../ui/cover.ts';
import type {footShadows} from '../foot-shadow.ts';
import type {plantForest} from '../forest/forest.ts';
import type {sunlitValley} from '../landscape/valley.ts';
import {scenery,autumn} from './cover-backdrop.ts';
import {renderScale} from '../../runtime/viewport.ts';
import {compileView} from '../world-loading.ts';
import {yieldForLoading} from '../../runtime/loading-steps.ts';
import {menuLighting} from './cover-light.ts';
import {coverLens} from './cover-lens.ts';
import * as T from '../../vendor/three.module.min.js';
import {coverBeans,type Spots} from './cover-beans.ts';
import {coverSign} from './cover-sign.ts';
import {coverFrames} from './cover-frames.ts';
import {releaseClone,releaseModel} from '../release-view.ts';

const {sin,cos,PI,min,max}=Math;

// All props are temporary. The source skin and the valley keep their shared buffers.
function resources(group:T.Object3D){
  const items=new Set<T.BufferGeometry|T.Material|T.Texture>();
  group.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    items.add(o.geometry);
    const materials:T.Material[]=Array.isArray(o.material)?o.material:[o.material];
    for(const material of materials){
      items.add(material);
      for(const value of Object.values(material))if(value instanceof T.Texture)items.add(value);
    }
  });
  return items;
}

interface MenuOptions {
  renderer:Renderer;
  scene:T.Scene;
  layout:Valley;
  player:Rig;
  feet:ReturnType<typeof footShadows>;
  update:ReturnType<typeof plantForest>['update'];
  light:ReturnType<typeof sunlitValley>;
  mobile:boolean;
  reducedMotion:MediaQueryList;
  quality():ReturnType<typeof qualityLevels>[Quality];
  cover:ReturnType<typeof bindCover>;
}

export async function openForestMenu({renderer,scene,layout,player,feet,update,light,mobile,reducedMotion,quality,cover}:MenuOptions){
  const camera=new T.PerspectiveCamera(55,1,.08,97);
  if(nodeRenderer(renderer))camera.coordinateSystem=renderer.coordinateSystem;
  const stage=new T.Group(),props=new T.Group();
  const {x,y}=layout.nodes.P, angle=-.65;
  stage.name='ForestMenu';
  stage.position.set(x-96,feet.height(x,y),y-64);
  stage.rotation.y=angle;
  stage.add(props);
  stage.updateMatrixWorld();
  const ground:Ground=(a,b)=>feet.height(x+a*cos(angle)+b*sin(angle),y-a*sin(angle)+b*cos(angle))-stage.position.y;
  const focus={x:x+7*sin(angle),y:y+7*cos(angle),yaw:-PI/2-angle};
  const {buttons,hits}=cover;
  const sign=coverSign(props);
  const pose=coverBeans(props,player);
  const drift=autumn(props);
  const placeTree=scenery(scene,stage,ground);
  const contacts=[.54,.18,.18,.18,.17,.24,.39,.39].map(radius=>feet.create(.76,radius));
  function contact(i:number,a:number,b:number){
    feet.place(contacts[i],{x:x+a*cos(angle)+b*sin(angle),y:y-a*sin(angle)+b*cos(angle),yaw:0},stage);
  }
  const lens=coverLens(renderer,camera);
  const lighting=menuLighting(scene,renderer,camera,stage,props);
  scene.add(stage,...contacts);
  const target=new T.Vector3(),point=new T.Vector3();
  const lerp=T.MathUtils.lerp;
  let distance:number,eye:number,pitch:number,spots:Spots,closeDistance:number;
  let level:ReturnType<MenuOptions['quality']>;
  const wide=55,close=43;
  function frame(yaw:number,zoom:number){
    const fov=lerp(wide,close,zoom);
    if(camera.fov!==fov){
      camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    const x=1.07,y=1.56;
    camera.position.set(lerp(distance*sin(yaw),x,zoom),lerp(eye,y-.28,zoom),
      lerp(distance*cos(yaw),closeDistance+.16,zoom)).applyMatrix4(stage.matrixWorld);
    camera.lookAt(target.set(lerp(.08,x,zoom),lerp(eye+distance*Math.tan(pitch),y,zoom),0).applyMatrix4(stage.matrixWorld));
    camera.updateMatrixWorld();
  }
  // Ignore hover travel, but follow the moving camera so even an early click
  // on the darker plank switches modes before the speech bubbles finish.
  function project(a:number,b:number){
    return point.set(a,b,.24).applyMatrix4(stage.matrixWorld).project(camera);
  }
  let projectedZoom:number|undefined,w=0,h=0;
  function projectPlanks(zoom:number){
    if(projectedZoom===zoom)return;
    projectedZoom=zoom;
    cover.planks.forEach((plank,i)=>{
      const y=sign.boards[i].position.y;
      const left=(1+project(-1.79,y).x)*w/2;
      const right=(1+project(1.79,y).x)*w/2;
      const top=(1-project(0,sign.top-i*sign.height).y)*h/2;
      const bottom=(1-project(0,sign.top-(i+1)*sign.height).y)*h/2;
      Object.assign(plank.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
    });
  }
  function resize(){
    projectedZoom=undefined;
    w=Math.max(1,innerWidth);h=Math.max(1,innerHeight);
    level=quality();
    if(level.grass<=.4)lens?.releaseTarget();
    const ratio=renderScale(w,h,devicePixelRatio,mobile,level.pixels,true);
    renderer.setDrawingBufferSize(w,h,ratio);
    // Changing the shadow size disposes WebGPU's sun and invalidates all
    // the cabin and mirror bind groups we just prepared.
    light.setQuality(nodeRenderer(renderer)?level:{...level,shadow:min(level.shadow,2048)});
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    const view=max(5.26,min(h/72,8.90),10.6/camera.aspect);
    const span=view*camera.aspect, half=Math.tan(wide*PI/360);
    distance=view/(2*half);
    const closeView=max(4.18,8.25/camera.aspect);
    closeDistance=closeView/(2*Math.tan(close*PI/360));
    eye=min(1.36,view*.18);
    const horizon=min(.925,max(.74,.507+2.9/view));
    pitch=Math.atan((horizon-.5)*2*half)-Math.atan2(eye,distance);
    const leftX=-min(4.55,max(2.72,.265*span)),leftZ=0;
    const rightZ=min(1.2,(view-5)*.41+.26);
    // Keep the seated bean clear of the right edge in both framings.
    const edge=1.07+.5*camera.aspect*closeView*(1+(.16-rightZ)/closeDistance);
    const rightX=span>=14.7?edge+.76:min(max(3.36,.303*span),edge-.98);
    spots={leftX,leftZ,leftY:ground(leftX,leftZ),rightX,rightZ,rightY:ground(rightX,rightZ)};
    placeTree(spots);
    contact(0,rightX,rightZ);
    contact(1,-1.84,1.02);
    contact(2,-2.29,.82);
    contact(3,rightX-.55,rightZ+.27);
    contact(4,rightX-.16,rightZ+.48);
    contact(5,leftX-.34,leftZ-.09);
    contact(6,-1.3,0);
    contact(7,1.3,0);
    frame(0,0);
    const rows=Array.from({length:3},(_,i)=>Math.round((1-project(0,sign.top-i*sign.height).y)*h/2));
    const touch=min(44,Math.round(h*.12));
    rows[0]=min(rows[0],rows[1]-touch);
    rows[2]=max(rows[2],rows[1]+touch);
    buttons.forEach((button,i)=>{
      const cy=sign.boards[i].position.y;
      const left=Math.round((1+project(-1.76,cy).x)*w/2);
      const right=Math.round((1+project(1.76,cy).x)*w/2);
      button.style.setProperty('--x',left+'px');
      button.style.setProperty('--y',rows[i]+'px');
      button.style.setProperty('--w',right-left+'px');
      button.style.setProperty('--h',rows[i+1]-rows[i]+'px');
    });
    // Keep each caption steady while the matching hit target swings in 3D.
    frame(0,1);
    const unit=h/closeView;
    buttons.forEach((button,i)=>{
      const p=project(i?2.94:2.54,i?1.41:2.49);
      const size=1.87*unit;
      button.style.setProperty('--label-x',Math.round((1+p.x)*w/2)+'px');
      button.style.setProperty('--label-y',Math.round((1-p.y)*h/2-.18*size)+'px');
      button.style.setProperty('--label-w',Math.round(size)+'px');
      hits[i].style.width=max(44,.57*unit)+'px';
      hits[i].style.height=max(44,.84*unit)+'px';
    });
  }
  let elapsed=0,pointer=0,turn=0,hover=-1,plankHover=-1,pressed=false;
  function move(e:PointerEvent){
    if(e.pointerType==='mouse')pointer=e.clientX/w-.5;
  }
  function render(dt:number,prepare=false){
    if(level!==quality())resize();
    const still=reducedMotion.matches;
    const time=still?0:elapsed;
    turn+=(pointer-turn)*(1-Math.exp(-dt*3.8));
    const zoom=cover.advance(dt,still);
    frame(still?0:.025*sin(time*.42)+.105*turn,zoom);
    projectPlanks(zoom);
    sign.update(elapsed,zoom===0?hover:plankHover,pressed,still,cover.selected,zoom);
    const speakers=pose(time,spots,sign.boards[0].position.z,zoom,hover);
    if(zoom>0)speakers.forEach((speaker,i)=>{
      point.copy(speaker).applyMatrix4(stage.matrixWorld).project(camera);
      const x=(1+point.x)*w/2,y=(1-point.y)*h/2;
      hits[i].style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
    });
    drift(time);
    lighting.move(time);
    update(null,camera,time);
    light(camera,focus,time);
    lighting.aim();
    const focusLens=lens&&level.grass>.4;
    if(prepare){
      const world=compileView(renderer,scene,camera,focusLens?lens.resize():null);
      if(!focusLens||!glRenderer(renderer))return world;
      return Promise.all([world,lens.prepare()]).then(([release])=>release);
    }
    if(focusLens)lens.render(scene,lerp(distance,closeDistance,zoom),lighting.key);
    else renderer.render(scene,camera);
  }
  let lastMotion=reducedMotion.matches,lastAction=buttons[0].dataset.action;
  function animateCover(dt:number,resized:boolean){
    const active=buttons.findIndex(b=>!b.disabled&&b.matches(':hover,:focus-visible'));
    const plank=cover.planks.findIndex(b=>!b.hidden&&b.matches(':hover,:focus-visible'));
    const down=(active>=0&&buttons[active].matches(':active'))||(plank>=0&&cover.planks[plank].matches(':active'));
    const action=buttons[0].dataset.action;
    if(!resized&&!cover.moving&&reducedMotion.matches&&lastMotion&&level===quality()&&hover===active&&plank===plankHover&&down===pressed&&action===lastAction)return;
    if(resized)resize();
    lastAction=action;
    lastMotion=reducedMotion.matches;
    elapsed+=dt;
    hover=active;plankHover=plank;pressed=down;
    render(dt);
  }
  // Size the attachment before compiling the world. Only the separate
  // fullscreen pass samples it, after compileView restores the framebuffer.
  let disposed=false,attached=false;
  try{
    resize();
    let release;
    try{
      if(typeof renderer.compileAsync==='function'){
        await yieldForLoading();
        release=await render(0,true);
        await yieldForLoading();
      }
      if(w!==innerWidth||h!==innerHeight)resize();
      render(0);
    }finally{release?.()}
    // The loop takes ownership of the lens after the first successful frame.
    // Suspending it before video playback releases the large offscreen targets.
    cover.attach(coverFrames(reducedMotion,animateCover,move,lens?.dispose,renderer.domElement));
    attached=true;
  }catch(error){
    dispose();
    throw error;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    cover.suspend();
    if(!attached)lens?.dispose();
    // Borrowed tree materials stay alive. Release their temporary render
    // records too, along with instance buffers and copySkin's skeletons.
    releaseClone(stage);

    for(const patch of contacts)releaseModel(patch);
    const shared=resources(player.scene);
    for(const item of resources(props))if(!shared.has(item))item.dispose();
    try{lighting.restore(attached)}finally{camera.dispose()}
  }
  return {dispose};
}
