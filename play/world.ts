import type {Simulation} from '../packages/simulation/sim.ts';
import type {GameState} from '../packages/simulation/state.ts';
import type {Controls} from '../packages/core/controls.ts';
import type {Point} from '../packages/core/math.ts';
import type {GameAssets} from './data/scene-types.ts';
import type {WorldOptions} from './types.js';
import type {bindCover} from './ui/cover.ts';
import {nodeRenderer,glRenderer,type Renderer} from './runtime/renderer.ts';
import {onSessionEnd} from './runtime/session.ts';
import {worldViewport} from './render/world-viewport.ts';
import {studioPreview} from './render/cabin/studio-preview.ts';
import {characterSkin,surfacePart} from './render/model.ts';
import {ScreenMarkers} from './runtime/screen-markers.ts';
import {requireValley,terrainInput} from './data/valley.ts';
import {bearView} from './render/actors/bear-view.ts';
import {touchScreen} from './runtime/viewport.ts';
import {renderCover,compileCabin,compileView,backgroundDisplays} from './render/world-loading.ts';
import {backgroundJob,buildInBatches,yieldForLoading} from './runtime/loading-steps.ts';
import {openForestMenu} from './render/cover/cover-scene.ts';
import {releaseClone} from './render/release-view.ts';
import {timberViews} from './render/forest/timber-views.ts';
import {motionHistory} from './render/motion.ts';
import {sceneEffects,placeProps} from './render/scene/scenery.ts';
import {healthColor} from '../packages/gameplay/health.ts';
import {gameCamera} from './render/game-camera.ts';
import {leanRoom} from '../packages/gameplay/bear-body.ts';
import {createCable} from './render/landscape/cable.ts';
import {furnishCabin} from './render/cabin/cabin.ts';
import {roofSurfaces} from '../packages/gameplay/roofs.ts';
import {cabinVisibility} from './render/cabin/cabin-visibility.ts';
import {cabinMirror,mirrorEntrance} from '../packages/gameplay/cabin-mirror.ts';
import {dressingMirror} from './render/cabin/dressing-mirror.ts';
import {createPaper} from './render/map/paper.ts';
import {driverView} from './render/cab.ts';
import {createTreeAim} from './render/forest/tree-aim.ts';
import {followCloud} from './render/actors/denim-cloud.ts';
import {denimPose,repelSkill} from '../packages/gameplay/denim-action.ts';
import {logger,poseImpact,poseDefeat,poseRescue} from './render/actors/logger.ts';
import {wakeTiming} from '../packages/gameplay/defeat.ts';
import {fellingView} from './render/forest/felling-view.ts';
import {cutLog,firewood} from './render/forest/timber.ts';
import {roadside} from './render/landscape/roadside.ts';
export {surface} from '../packages/gameplay/travel.ts';
import {smooth,surface} from '../packages/gameplay/travel.ts';
import {truckBase,truckPitch} from '../packages/gameplay/tailgate.ts';
import {dressBuildings} from './render/town/carpentry.ts';
import {weighStation,millBell} from './render/town/mill.ts';
import {fallenTree} from './render/forest/fallen-tree.ts';
import {createArms,seatRider} from './render/actors/arms.ts';
import {groundGuide} from './render/guides/ground-guide.ts';
import {throwGuide} from './render/guides/throw-guide.ts';
import {dressShops} from './render/town/interiors.ts';
import {createPetView} from './render/actors/pet-view.ts';
import {spinSeconds} from '../packages/gameplay/casino.ts';
import {wagerView} from './render/town/wager-view.ts';
import {bearTraces} from './render/actors/bear-traces.ts';
import {guardian} from './render/actors/bears.ts';
import {bearImpact,playerHitEffect} from './render/actors/hit-effects.ts';
import {plantForest} from './render/forest/forest.ts';
import {weathering} from './render/landscape/weather.ts';
import {sunlitValley} from './render/landscape/valley.ts';
import {footShadows} from './render/foot-shadow.ts';
import * as T from './vendor/three.module.min.js';
import {showroom} from '../packages/gameplay/fleet.ts';
import {vehicleModel,displayFleet,riderBoard} from './render/vehicle-models.ts';
import {skateTrails} from './render/actors/skate-trails.ts';
import {copySkin} from './render/actors/copy-skin.ts';

const {cos,sin,PI,hypot}=Math;
const shadowSizes:Record<number,[number,number]>={1:[.55,.17],3:[1.17,.36],4:[1.85,.93],5:[2.75,1.2],6:[4.6,1.62]};

type Director=ReturnType<typeof import('../tools/cg/takes.js').direct>;
type DrawInput=Controls & {compileOnly?:boolean;prepare?:boolean};
export async function makeWorld(renderer:Renderer,{layout,state:s,canWalk}:Simulation,
                                assets:GameAssets,options:WorldOptions){
  const {markers=new ScreenMarkers(),cue=()=>{},faceArt,paperArt,poster,createRemotePlayers}=options;
  const {model,vehicles,bear:bearAsset,doudou:playerAsset,pets,tools:toolModels}=assets;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.04,620);
  const canvas=renderer.domElement;
  if(nodeRenderer(renderer))camera.coordinateSystem=renderer.coordinateSystem;
  const mobile=touchScreen();
  requireValley(layout);
  const grid=backgroundJob({mobile,layout:terrainInput(layout)});
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const viewport=worldViewport(renderer,scene,camera,mobile,()=>draw.paused);
  // A failed startup may never publish draw.dispose to the embedded host.
  onSessionEnd(viewport.dispose);
  scene.add(camera,model);
  const g=(x:number,y:number)=>surface(layout,x,y),names:Record<string,T.Object3D>={};
  model.traverse(o=>{names[o.name]=o;
    if(/^(Cable_Plan|Bridge_FallenCedar|Bell_Ref)/.test(o.name))o.visible=false;
    if(o.name.match(/^Vehicle_(RedLoaded|TealHalf|HandCart)_body$/))o.visible=false;
  });
  await yieldForLoading();
  const furnishings=await furnishCabin.batched(scene,layout,g,await poster);
  await yieldForLoading();
  const reflect=dressingMirror(scene,layout,g,renderer,mobile);
  const mirror=cabinMirror(layout)!;
  const cabin=layout.buildings_minxy_maxxy.cabin;
  const cabinView=cabinVisibility(cabin),roof=roofSurfaces(layout,g);
  const roomBounds=Object.values(layout.buildings_minxy_maxxy);
  const cable=await createCable.batched(scene,layout,g);
  const guide=groundGuide(scene,layout,canWalk,g,reducedMotion);
  const showThrow=throwGuide(scene);
  await yieldForLoading();
  const body=characterSkin(playerAsset.scene);
  const updateInteriors=await dressShops.batched(scene,layout,g,pets,toolModels,body);
  await yieldForLoading();
  const wheel=updateInteriors.wheel;
  let lastRound:GameState['roulette']['round']=null,lastTime=0;
  // Capture an unpatched copy of Doudou before logger() and prepareFaceRoom()
  // attach local denim/face shader patches and accessory meshes.
  const basePlayerAsset={scene:copySkin(playerAsset.scene),animations:playerAsset.animations};
  const baseBodyMaterial=createRemotePlayers&&body.material.clone();
  const player=logger(playerAsset,camera),people=player.root;
  const cloud=followCloud(scene,people);
  const cab=driverView(camera);
  const logs=new Map<string,T.Group>();
  function logModel(kind='pine'){
    if(!logs.has(kind))logs.set(kind,cutLog(kind));
    return logs.get(kind)!;
  }
  const log=(kind='pine')=>logModel(kind).clone();
  function prepareLog(kind='pine'){
    if(logs.has(kind))return;
    const end=surfacePart(logModel(kind),'EndGrain');
    if('map' in end.material&&end.material.map instanceof T.Texture)renderer.initTexture(end.material.map);
  }
  const showWagers=wagerView(scene,canvas,g);
  scene.add(people);
  const arms=createArms(player,toolModels);
  const playerHit=playerHitEffect(scene,people);
  const spawn=(o:T.Object3D,x:number,y:number,h=0)=>o.position.set(x-96,g(x,y)+h,y-64);
  await yieldForLoading();
  const grain=weathering();
  await yieldForLoading();
  const showPaper=createPaper(scene,camera,people,layout,grain,cue,canWalk,paperArt);
  const units=s.bears.map(b=>{
    names['Animal_'+b.id].visible=false;
    const obj=guardian(b.kind,bearAsset);
    scene.add(obj);return obj;
  });
  const impacts=units.map(unit=>bearImpact(scene,unit));
  const bearDisplay=bearView(scene,units,spawn);
  const {telegraphs}=bearDisplay;
  await yieldForLoading();
  const light=await sunlitValley.batched(scene,layout,names,g,renderer,grain,await grid);
  await yieldForLoading();
  firewood(scene,names.Home_Firewood,log());
  if(layout.sceneData)placeProps(scene,layout,'firewood',scene.children.filter(o=>o.name==='SplitFirewood'));
  await yieldForLoading();
  const updateBuildings=dressBuildings(scene,layout,names);
  const station=weighStation(layout);scene.add(station);
  const ringBell=millBell(scene,layout);
  const updateTreeBridge=fallenTree(scene,layout);
  await yieldForLoading();
  const updateRoadside=roadside(scene,layout,names,g);
  await yieldForLoading();
  const {trees,update,prepareForest,cutSource,clearCutPreview}=await plantForest.batched(scene,layout,names,g);
  // Cull against the mirror's small, off-axis frustum as well as the main
  // view. TSL enters the scene again with an orthographic shadow camera.
  // Keep the outer view's caster and visibility lists for that nested pass.
  scene.onBeforeRender=(_renderer,_scene,eye)=>{
    if(!(eye instanceof T.PerspectiveCamera))return;
    const reflection=eye.userData.mirror===true;
    const openings=cabinView(eye);
    prepareForest(eye,reflection,openings,viewport.compact);
    light.prepareView(eye,reflection,openings);
    updateRoadside.prepareView(reflection,openings);
  };
  await yieldForLoading();
  const effects=await sceneEffects.batched(scene,renderer,layout.sceneData);
  const shade=document.createElement('canvas');shade.width=shade.height=96;
  const ctx=shade.getContext('2d')!,gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'white');gradient.addColorStop(.4,'#ffffffcc');gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const contact=new T.CanvasTexture(shade);
  const traces=bearTraces(scene,s,g,log,grain,contact);
  const showDisplay=displayFleet(scene,vehicles,showroom(layout),contact);
  const displays=Object.values(s.displayBeds);
  const showBoard=riderBoard(scene,vehicles,g,contact,roof);
  const trails=skateTrails(scene,camera,reducedMotion);
  const feet=footShadows(names.Terrain_Valley,layout,g,contact);
  const partner=createPetView(scene,pets,feet,canWalk);
  let remotePlayers:ReturnType<NonNullable<WorldOptions['createRemotePlayers']>>|undefined;
  const shadows=[feet.create(.62)];
  scene.add(shadows[0]);
  for (let i=1;i<units.length+2;i++){
    const m=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:contact,color:0x221308,transparent:true,opacity:.62,depthWrite:false}));
    m.rotation.x=-PI/2;m.scale.set(1.25,.9,1);scene.add(m);shadows.push(m);
  }
  const playerCamera=gameCamera(camera,layout,g,mirror,reducedMotion,displays);
  let cart:T.Object3D|undefined,oldRide:number|undefined,phase=0;

  const felling=fellingView(scene,{trees,cutSource,clearCutPreview},prepareLog);
  const out=new T.Vector3();
  const motion=motionHistory(s,g);
  const showTimber=timberViews(scene,logModel,motion.placeLog);
  let firstRender=true;
  function draw(dt:number,controls:Controls,t:number,alpha=1){
    render(motion.frame(alpha),dt,controls,t);
  }
  function render(s:GameState,dt:number,controls:DrawInput,t:number,director?:Director){
    const qualityChanged=viewport.apply(light);
    const photo=!!controls.photo;
    updateTreeBridge(s);
    player.color.set(healthColor(s));
    if(s.truck&&oldRide!==s.truck.ride){
      oldRide=s.truck.ride;
      if(cart)releaseClone(cart);
      cart=vehicleModel(vehicles,oldRide);
      const [length,width]=shadowSizes[oldRide];
      shadows[1].scale.set(length,width,1);
      scene.add(cart);
    }
    const worldDt=s.mapPaused?0:dt;
    const falling=s.defeat&&!s.hp;
    const speed=s.mapPaused||s.rideHome||s.defeat||s.rescue||s.passenger?0:s.autoMoving?1:hypot(controls.forward||0,controls.right||0),bob=s.skating?0:sin(phase)*Math.min(1,speed);
    phase+=dt*(s.running?15:10)*Math.min(1,speed);
    const c=cos(s.yaw),v=sin(s.yaw),truck=s.truck;
    let hit=0;
    guide(s,dt,photo||!!s.throwAim);
    shadows[1].visible=!!truck;
    if(truck&&cart){
      cart.position.set(truck.x-96,truckBase(layout,truck),truck.y-64);
      cart.userData.update(truck,worldDt);
      const bounce=s.driving?(truck.bounce||0):0;
      cart.position.y+=bounce*.14*Math.abs(sin(t*14));
      const bank=s.driving?Math.atan2(g(truck.x+v,truck.y-c)-g(truck.x-v,truck.y+c),2):0;
      cart.rotation.set(bank+(truck.lean||0),-truck.yaw,truckPitch(layout,truck)+.042*bounce*sin(t*16),'YXZ');
      spawn(shadows[1],truck.x,truck.y,.065);
      shadows[1].rotation.set(-PI/2,-truck.yaw,0,'YXZ');
      hit=s.driving?(s.ramShake||0)*2:0;
      if(hit){
        cart.rotation.x+=.15*hit*sin(hit*22);
        cart.rotation.z+=.063*hit*sin(hit*19);
        cart.position.y+=.19*hit*Math.abs(sin(hit*12));
      }
    }
    showDisplay(s,worldDt);
    const {round}=s.roulette;
    if(round&&round!==lastRound)wheel?.begin(round.index,round.offset);
    if(round&&(round.rolling||lastRound!==round||round.elapsed!==lastTime)){
      wheel?.roll(round.elapsed/spinSeconds);
      lastTime=round.elapsed;
    }
    lastRound=round;
    const heldLog=showTimber(s);
    update(s,camera,t);
    felling.update(s,worldDt);
    bearDisplay.update(s,worldDt,photo,falling,motion,shadows,traces);
    // Keep the chosen horizon even while the avatar turns or flips.
    const third=s.thirdPerson;
    const inverted=!third&&s.trick?.id==='backflip';
    const localSeat=s.driving||s.passenger&&s.passenger===s.playerId;
    if(cart)cart.visible=!!truck&&(!localSeat||third);
    const z=g(s.x,s.y)+(s.air||0),dx=s.x-96,dz=s.y-64;
    const aboveRoof=roof.panelAt(s.x,s.y,z);
    const inside=!aboveRoof&&roomBounds.find(([w,n,e,b])=>s.x>w&&s.x<e&&s.y>n&&s.y<b);
    const boardViewer=!photo&&!inside?s:null;
    if(!remotePlayers&&s.remotePeers&&createRemotePlayers){
      remotePlayers=createRemotePlayers({scene,layout,ground:g,playerAsset:basePlayerAsset,vehicles,
        logFactory:log,contact,baseBodyMaterial,faceArt,toolModels,camera,feet,roof,pets,cable,reducedMotion});
    }
    const guestCart=remotePlayers?.update(s.remotePeers,worldDt,s,cart,photo,boardViewer);
    const mounted=localSeat?cart:s.passenger?guestCart:null;
    const wake=s.defeat?.wake;
    cab?.(!!mounted&&!third&&!s.mapOpen&&s.ride>=5,s.passengerTruck??truck,dt,!!s.passenger);
    people.visible=(!mounted||third)&&!inverted&&(third||!s.repelTime&&!s.reaction);
    people.position.set(dx,z-.05,dz);
    people.rotation.set(0,PI/2-s.yaw,0,'YXZ');
    const lunge=sin(PI*s.dodge/.32);
    if(s.dodge>0){
      const tilt=lunge*leanRoom(s,s.dodgeYaw,lunge*.74,.36);
      people.rotation.z+=.48*sin(s.dodgeYaw-s.yaw)*tilt;
      people.rotation.x+=.34*cos(s.dodgeYaw-s.yaw)*tilt;
      people.position.y+=.1*lunge;
    }
    const rider=s;
    const deck=showBoard(rider,people,worldDt,boardViewer);
    const special=rider.repelTime>0&&!rider.flip&&repelSkill(rider)>=2?denimPose(rider):null;
    if(special){
      people.rotation.y=PI/2-special.yaw+PI;
    }else if(rider.repelTime>0&&!rider.flip){
      people.rotation.y=PI/2-rider.repelYaw+PI;
      people.position.y+=.22*sin(PI*(1-rider.repelTime/.72));
    }
    const fall=poseImpact(people,rider.reaction);
    if(rider.rescue)poseRescue(people,rider,g);
    shadows[0].visible=!mounted;
    feet.place(shadows[0],rider,people);
    const settle=falling?poseDefeat(people,shadows[0],s,g):0;
    draw.heading=playerCamera.frame(s,dt,controls,{mounted,inside,aboveRoof:!!aboveRoof,z,bob,lunge,special,fall,settle});
    trails(rider,deck,worldDt);
    playerCamera.shake(s,photo,!!mounted,lunge,hit);
    const airborne=!!s.rideHome;
    partner.update(s,worldDt,undefined);
    if(airborne){
      if(cart)cart.visible=!!truck;
      people.visible=true;
      shadows[0].visible=shadows[1].visible=false;
    }
    cable(s,people,truck?cart??null:null,camera);
    const paper=showPaper(s,dt,t,reducedMotion.matches,speed,bob);
    const shot=director&&{scene,renderer,camera,people,units,shadows,trees,g,cart,telegraphs,
      partner:partner.model,singleLog:showTimber.single,borrowLight:updateInteriors.borrowLight};
    if(shot&&director)director.camera(shot);
    if(s.rideHome)light(camera,{...cable.cablePoint(s.rideHome.progress),yaw:Math.PI},t);
    else light(camera,s,t);
    effects.update(s.dayTime);
    station.visible=camera.position.distanceToSquared(station.position)<155**2;
    ringBell(s.bellTime,station.visible);
    updateBuildings(camera);
    // Drop the indoor batches and their shadows beyond the detailed cabin shell.
    furnishings.visible=camera.position.distanceToSquared(furnishings.position)<64**2;
    updateInteriors(camera,dt,renderer,!!shot);
    updateRoadside(camera,reducedMotion.matches?0:t);
    arms(dt,rider,speed,bob,t,camera.aspect,paper,heldLog);
    // Soft light returned by the dressing mirror. Use the same fill as
    // under the cab roof so even dark skin colours keep their hue indoors.
    if(inside===cabin&&body?.userData.cabFill){
      const distance=hypot(s.x-mirror.x,s.y-mirror.y);
      const lamp=wake!=null?.17*smooth((wakeTiming.ready-wake)/(wakeTiming.ready-wakeTiming.push)):0;
      body.userData.cabFill.value=Math.max(lamp,.22*smooth((3.2-distance)/1.9));
    }
    if(mounted&&third)seatRider(people,mounted,!!s.passenger);
    cloud(rider,dx,z,dz);
    const showHits=!photo&&!reducedMotion.matches;
    for(let i=0;i<impacts.length;i++)impacts[i](s.bears[i],camera,showHits);
    playerHit.show(s,camera,showHits&&!s.mapPaused);
    remotePlayers?.showHits(s.remotePeers,showHits);
    showThrow(photo?null:s.throwAim,camera,renderer.getPixelRatio(),innerHeight);
    showWagers(s,camera);
    if(controls.compileOnly){
      if(shot&&director)director.pose(shot);
      return compileView(renderer,scene,camera);
    }
    if(controls.prepare)return prepareView(inside===cabin);
    if(draw.monitor)viewport.start();
    try{
      const time=photo||controls.reset||qualityChanged?undefined:t;
      if(shot&&director)director.pose(shot);
      // The poster close-up uses this lens even on phones.
      const reflected=reflect(camera,viewport.mirrorFrames,time);
      renderView(time,false,!!reflected,!!shot);
    }finally{
      if(draw.monitor)viewport.finish(draw);
    }
    if(s.rescueTarget)remotePlayers?.projectRescues(s.rescueTargets,markers);
    for(const [i,b] of s.bears.entries()){
      if(!b.visible||!b.heartTime){markers.hide(b);continue}
      out.copy(units[i].position);out.y+=b.rise?2.9:2.32;out.project(camera);
      markers.project(b,out,1.04,1.1);
    }
  }
  // Live playback borrows the viewport without changing the player's settings.
  draw.heading=s.yaw+(s.viewYaw||0);
  draw.paused=false;
  draw.monitor=false;
  draw.calls=0;
  draw.triangles=0;
  draw.gpuMs=viewport.gpuMs;
  draw.take=render;
  draw.prepareTake=(director:Director)=>buildInBatches(director.props({scene,renderer,camera,bear:units[1]}));
  draw.prefetchGround=light.prefetch;
  draw.filmSize=(width:number)=>viewport.filmSize(width,light,felling.clearChips);
  draw.engine='Three.js r'+T.REVISION;
  draw.warmFirstShots=nodeRenderer(renderer);
  draw.compileOpeningShot=glRenderer(renderer);
  draw.prepareLog=prepareLog;
  draw.motion=motion;
  draw.setQuality=viewport.setQuality;
  const pickRay=new T.Raycaster(),bodyBall=new T.Sphere(new T.Vector3(),.87);
  const screen=new T.Vector2();
  draw.bearAt=(pointer:Point)=>{
    pickRay.setFromCamera(screen.set(pointer.x,pointer.y),camera);
    let best=Infinity,chosen=-1;
    units.forEach((unit,i)=>{
      const b=s.bears[i];
      if(!unit.visible||b.hitFlee||hypot(b.x-s.x,b.y-s.y)>2.6)return;
      bodyBall.center.copy(unit.position);bodyBall.center.y+=1.08;
      if(!pickRay.ray.intersectSphere(bodyBall,out))return;
      const d=out.distanceToSquared(camera.position);
      if(d<best){chosen=i;best=d}
    });
    return chosen;
  };
  let menu:Awaited<ReturnType<typeof openForestMenu>>|null=null;
  let warmDisplays:ReturnType<typeof backgroundDisplays>|null;
  function renderView(time?:number,loading=false,reflected=false,isFilm=false){
    if(!isFilm&&firstRender){
      firstRender=false;
      return renderCover(renderer,scene,camera,()=>light.render(camera,time),loading,!!warmDisplays);
    }else light.render(camera,time,reflected);
  }
  // The director may still own the den layer, split lens, lighting and
  // visibility until dispose(). Compile just once, after render() has staged
  // the actual gameplay pose. Keep a stable lens across async GPU work.
  async function prepareView(inCabin:boolean){
    const start=performance.now();
    const eye=new T.PerspectiveCamera().copy(camera,false);
    eye.layers.set(0);
    eye.clearViewOffset();
    eye.updateMatrixWorld();
    if(mirror&&inCabin){
      await reflect(eye,1,undefined,true);
      reflect(camera);
    }
    const release=await compileCabin(renderer,scene,eye);
    try{
      warmDisplays=backgroundDisplays(renderer,scene,eye,mobile,performance.now()-start);
      // Shadow materials must survive until the real sun pass takes a reference.
      await renderView(undefined,true);
    }finally{release?.()}
  }
  draw.warmBackground=()=>{
    if(!warmDisplays)return;
    const run=warmDisplays;
    warmDisplays=null;
    run().catch(error=>console.warn('商店预热失败',error));
  };
  draw.prepareCabin=()=>{
    // Populate both the mirror and the main view while the loading paper
    // or wipe is opaque. A preview pose must never move the player or tick the sim.
    if(mirror)return render({...s,...mirrorEntrance(mirror)},0,{reset:true,prepare:firstRender},0);
  };
  draw.prepareGameplay=()=>render(s,0,{reset:true,prepare:firstRender},0);
  draw.openCover=async(cover:ReturnType<typeof bindCover>)=>{
    const sleeping=[people,...units,...telegraphs,...shadows,partner.shadow,cart,partner.model].filter(o=>o!=null).filter(o=>o.visible);
    for(const actor of sleeping)actor.visible=false;
    viewport.suspend();
    function resume(){
      for(const actor of sleeping)actor.visible=true;
      // The cover can change quality while gameplay is suspended. Restore
      // the chosen buffer and shadow size directly on the handoff.
      viewport.resume(light);
    }
    try{
      menu=await openForestMenu({renderer,scene,layout,player:basePlayerAsset,feet,update,light,cover,
        mobile,reducedMotion,quality:viewport.requested});
    }catch(error){
      resume();
      throw error;
    }
    return ()=>{
      menu?.dispose();
      menu=null;
      resume();
    };
  };
  draw.aim=createTreeAim(camera,trees,s);
  const preview=studioPreview(renderer,camera,viewport,reflect,light,opening=>{
    draw(0,{},0);
    if(opening)draw.paused=true;
  });
  draw.dispose=()=>{
    viewport.dispose();
    menu?.dispose();
    showWagers.dispose();
    preview.dispose();
  };
  draw.playerBody=body;
  draw.openStudio=preview.openStudio;
  draw.studioRenderer=preview.studioRenderer;
  return draw;
}
