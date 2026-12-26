import {renderScale} from '../../runtime/viewport.ts';
import {compileView} from '../world-loading.js';
import {yieldForLoading} from '../../runtime/loading-steps.ts';
import {canopyLight} from './cover-light.js';
import {coverLens} from './cover-lens.js';
import * as T from '../../vendor/three.module.min.js';
import {coverBeans} from './cover-beans.js';
import {coverSign} from './cover-sign.js';
import {coverFrames} from './cover-frames.ts';
import {releaseClone,releaseModel} from '../release-view.ts';

const {sin,cos,PI,min,max}=Math;

// Borrow the game's trees without adding harvestable nodes to the simulation.
function scenery(scene,stage,ground){
  // Keep the foreground out of the sun pass. The static trees of each
  // species share a trunk batch and a crown batch, including their shadows.
  function grove(kind,cast,trees){
    const matrices=trees.map(([x,z,width,height,lean,angle])=>{
      const tree=new T.Object3D();
      tree.scale.set(width,height,width);
      tree.rotation.set(0,angle,lean,'ZXY');
      tree.position.set(x,ground(x,z)-.08,z);
      tree.updateMatrix();
      return tree.matrix;
    });
    return ['wood','leaves'].map(part=>{
      const source=scene.getObjectByName('Woodland_'+kind+'_'+part);
      const mesh=new T.InstancedMesh(source.geometry,source.material,trees.length);
      matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
      mesh.receiveShadow=true;
      mesh.castShadow=cast;
      stage.add(mesh);
      return mesh;
    });
  }
  const maple=grove('maple',false,[[0,0,1.01,.77,-.16,1]]);
  grove('oak',false,[[-8,1.8,1.13,1.01,-.22,2],[7.8,1.5,1.14,1.06,.22,-1]]);
  grove('pine',true,[
    [-8,-4,1.05,.88,-.09,2],[1.8,-8,1.15,1.07,.04,3],
    [-2.1,-8.5,1,.96,-.03,2],[14.4,-10,1.4,.87,.13,2]
  ]);
  grove('oak',true,[[5.9,-4,1.05,.88,.12,1],[-12,-10,1.05,.85,-.11,2]]);
  grove('maple',true,[[9,-7,1.25,.98,.12,1.4],[19.8,-13,1.48,1.06,.16,1.4]]);
  return ({leftX,leftY,leftZ})=>{
    for(const mesh of maple)mesh.position.set(leftX,leftY,leftZ);
  };
}

function autumn(parent){
  const texture=new T.Texture(document.querySelector('.rg-maple'));
  texture.colorSpace=T.SRGBColorSpace;
  texture.needsUpdate=true;
  const material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,alphaTest:.35});
  const leaves=new T.InstancedMesh(new T.PlaneGeometry(.36,.32),material,32);
  leaves.frustumCulled=false;
  parent.add(leaves);
  const leaf=new T.Object3D();
  return time=>{
    for(let i=0;i<leaves.count;i++){
      const phase=i*3.7+time, y=8-(i*5.16+time*(.49+i%5*.062))%8.5;
      const side=i%2?1:-1;
      leaf.position.set(side*(3.65+i*1.83%6)+.76*sin(phase),y,2.5-i*3.41%9);
      leaf.rotation.set(sin(phase*2),.9*cos(phase*1.7),phase*1.4);
      leaf.scale.setScalar(.56+i*.61%1);
      leaf.updateMatrix();
      leaves.setMatrixAt(i,leaf.matrix);
    }
    leaves.instanceMatrix.needsUpdate=true;
  };
}

// All props are temporary. The source skin and the valley keep their shared buffers.
function resources(group){
  const items=new Set();
  group.traverse(o=>{
    if(o.geometry)items.add(o.geometry);
    if(!o.material)return;
    for(const material of [o.material].flat()){
      items.add(material);
      for(const value of Object.values(material))if(value?.isTexture)items.add(value);
    }
  });
  return items;
}

export async function openForestMenu({renderer,scene,layout,player,feet,update,light,mobile,reducedMotion,quality,cover}){
  const camera=new T.PerspectiveCamera(55,1,.08,97);
  if(renderer.isWebGPURenderer)camera.coordinateSystem=renderer.coordinateSystem;
  const lens=coverLens(renderer,camera);
  const stage=new T.Group(),props=new T.Group();
  const {x,y}=layout.nodes.P, angle=-.65;
  stage.name='ForestMenu';
  stage.position.set(x-96,feet.height(x,y),y-64);
  stage.rotation.y=angle;
  scene.add(stage);
  stage.add(props);
  stage.updateMatrixWorld();
  const ground=(a,b)=>feet.height(x+a*cos(angle)+b*sin(angle),y-a*sin(angle)+b*cos(angle))-stage.position.y;
  const focus={x:x+7*sin(angle),y:y+7*cos(angle),yaw:-PI/2-angle};
  const {buttons,hits}=cover;
  const sign=coverSign(props);
  const pose=coverBeans(props,player);
  const drift=autumn(props);
  const placeTree=scenery(scene,stage,ground);
  const contacts=[.54,.18,.18,.18,.17,.24,.39,.39].map(radius=>feet.create(.76,radius));
  scene.add(...contacts);
  function contact(i,a,b){
    feet.place(contacts[i],{x:x+a*cos(angle)+b*sin(angle),y:y-a*sin(angle)+b*cos(angle)});
  }
  const sky=scene.getObjectByName('SummerSky'),skyScale=sky.scale.clone();
  sky.scale.setScalar(.37);
  const sun=scene.children.find(o=>o.isDirectionalLight&&o.castShadow);
  const shadow=sun.shadow.camera, normalSize=shadow.right;
  function shadowRange(r){
    Object.assign(shadow,{left:-r,right:r,top:r,bottom:-r});
    shadow.updateProjectionMatrix();
  }
  shadowRange(13);
  const density=scene.fog.density,haze=scene.fog.color.clone(),skyTurn=sky.rotation.y;
  const back=scene.children.find(o=>o.isDirectionalLight&&!o.castShadow);
  const ambient=scene.children.find(o=>o.isHemisphereLight);
  const original=[sun,back,ambient].map(lamp=>({
    lamp,color:lamp.color.clone(),intensity:lamp.intensity,position:lamp.position.clone()
  }));
  const bounce=ambient.groundColor.clone(),radius=sun.shadow.radius,strength=sun.shadow.intensity;
  const direction=new T.Vector3(-.79,.84,-1).normalize();
  const shafts=canopyLight(props,direction);
  const key=direction.clone().multiplyScalar(76).applyQuaternion(stage.quaternion);
  const rim=new T.DirectionalLight(0xffefcc,1.4);
  rim.position.set(-.4,.31,-1).applyQuaternion(stage.quaternion);
  scene.add(rim);
  sky.rotation.y=Math.atan2(key.x,key.z)-Math.atan2(-41,32);
  sun.color.set(0xffdb93);sun.intensity=7.8;
  sun.shadow.radius=3;sun.shadow.intensity=.89;
  back.position.set(.62,.70,.85).applyQuaternion(stage.quaternion);
  back.color.set(0xffefde);back.intensity=1.84;
  ambient.color.set(0xbdd9ff);ambient.groundColor.set(0xffcd8d);
  ambient.intensity=.87;
  scene.fog.color.set(0xffdfb1);
  scene.fog.density=renderer.isWebGPURenderer ? .021 : .016;
  let menuLighting=true;
  function resetLighting(){
    if(!menuLighting)return;
    menuLighting=false;
    shafts.hide();
    rim.removeFromParent();
    rim.dispose();
    sky.rotation.y=skyTurn;
    scene.fog.color.copy(haze);
    scene.fog.density=density;
    sun.shadow.radius=radius;sun.shadow.intensity=strength;
    ambient.groundColor.copy(bounce);
    for(const {lamp,color,intensity,position} of original){
      lamp.color.copy(color);lamp.intensity=intensity;lamp.position.copy(position);
    }
    // WebGL runs its shadow pass before refreshing the light list. Drop
    // the menu's third light now to avoid linking one-frame variants.
    if(renderer.isWebGLRenderer&&renderer.compile)renderer.compile(new T.Group(),camera,scene);
  }

  const target=new T.Vector3(),point=new T.Vector3();
  const lerp=T.MathUtils.lerp;
  let distance,eye,pitch,spots,level,closeDistance;
  const wide=55,close=43;
  function frame(yaw,zoom){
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
  function project(a,b){
    return point.set(a,b,.24).applyMatrix4(stage.matrixWorld).project(camera);
  }
  let projectedZoom,w,h;
  function projectPlanks(zoom){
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
    light.setQuality(renderer.isWebGPURenderer?level:{...level,shadow:min(level.shadow,2048)});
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
  function move(e){
    if(e.pointerType==='mouse')pointer=e.clientX/w-.5;
  }
  function render(dt,prepare=false){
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
    shafts.move(time);
    update(null,camera,time);
    light(camera,focus,time);
    if(menuLighting)sun.position.copy(sun.target.position).add(key);
    const focusLens=lens&&menuLighting&&level.grass>.4;
    if(prepare){
      const world=compileView(renderer,scene,camera,focusLens?lens.resize():null);
      if(!focusLens||!renderer.isWebGLRenderer)return world;
      return Promise.all([world,lens.prepare()]).then(([release])=>release);
    }
    if(focusLens)lens.render(scene,lerp(distance,closeDistance,zoom),key);
    else renderer.render(scene,camera);
  }
  let lastMotion=reducedMotion.matches,lastAction=buttons[0].dataset.action;
  function animateCover(dt,resized){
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
  function refresh(){
    resize();
    render(0);
  }
  // Size the attachment before compiling the world. Only the separate
  // fullscreen pass samples it, after compileView restores the framebuffer.
  resize();
  let release;
  if(renderer.compileAsync){
    await yieldForLoading();
    release=await render(0,true);
    await yieldForLoading();
  }
  try{
    if(w!==innerWidth||h!==innerHeight)resize();
    render(0);
  }finally{release?.()}
  // The composited frame survives the offscreen target. Free its colour
  // pyramid and depth buffer before the browser allocates video surfaces.
  cover.attach(coverFrames(reducedMotion,animateCover,move,lens?.dispose,renderer.domElement));
  let disposed=false;
  function dispose(){
    if(disposed)return;
    disposed=true;
    cover.suspend();
    // Borrowed tree materials stay alive. Release their temporary render
    // records too, along with instance buffers and copySkin's skeletons.
    releaseClone(stage);
    camera.dispose();
    resetLighting();
    for(const patch of contacts)releaseModel(patch);
    sky.scale.copy(skyScale);
    shadowRange(normalSize);
    const shared=resources(player.scene);
    for(const item of resources(props))if(!shared.has(item))item.dispose();
  }
  return {dispose,refresh,resetLighting};
}
