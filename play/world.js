import {touchScreen,renderScale} from './viewport.js';
import {renderCover,compileCabin,backgroundDisplays} from './world-loading.js';
import {backgroundJob,buildInBatches,yieldForLoading} from './loading-steps.js';
import {openForestMenu} from './cover-scene.js';
import {gpuTimer} from './performance.js';
import {releaseClone} from './release-view.js';
import {timberViews} from './timber-views.js';
import {motionHistory} from './motion.js';
import {sceneEffects,placeProps} from './editor/runtime.js';
import {healthColor} from './health.js';
import {cameraFollow,cameraZoom,jumpView,trickLift,fallCamera,wakeCamera,clearSlope} from './follow-camera.js';
import {qualityLevels} from './quality.js';
import {leanRoom} from './bear-body.js';
import {createCable} from './cable.js';
import {furnishCabin} from './cabin.js';
import {roofSurfaces} from './roofs.js';
import {cabinVisibility} from './cabin-visibility.js';
import {cabinMirror,frameMirror,mirrorEntrance} from './cabin-mirror.js';
import {dressingMirror} from './dressing-mirror.js';
import {createPaper} from './paper.js';
import {driverView} from './cab.js';
import {createTreeAim} from './tree-aim.js';
import {followCloud} from './denim-effects.js';
import {denimPose,repelSkill} from './denim-action.js';
import {logger,poseImpact,poseDefeat,poseRescue} from './logger.js';
import {wakeTiming} from './defeat.js';
import {rescueApex,rescueImpact} from './rescue.js';
import {fellingPreview,stumpHeight} from './harvest.js';
import {cutLog,prepareCut,stumpFrom,fallingCrown,notch,woodChips,firewood} from './timber.js';
import {roadside} from './roadside.js';
export {surface} from './travel.js';
import {smooth,surface} from './travel.js';
import {displayDistance,truckBase,truckPitch} from './tailgate.js';
import {dressBuildings} from './carpentry.js';
import {weighStation,millBell} from './mill.js';
import {fallenTree} from './fallen-tree.js';
import {createArms,viewLean,seatRider} from './arms.js';
import {groundGuide} from './ground-guide.js';
import {throwGuide} from './throw-guide.js';
import {dressShops} from './interiors.js';
import {createPetView} from './stock-view.js';
import {spinSeconds} from './casino.js';
import {wagerView} from './wager-view.js';
import {shopCamera} from './shop-camera.js';
import {bearTraces} from './bear-traces.js';
import {guardian} from './bears.js';
import {bearImpact,playerHitEffect} from './hit-effects.js';
import {plantForest} from './forest.js';
import {weathering} from './weather.js';
import {sunlitValley} from './valley.js';
import {footShadows} from './foot-shadow.js';
import * as T from './vendor/three.module.min.js';
import {deckHeight,showroom} from './fleet.js';
import {vehicleModel,displayFleet,riderBoard} from './vehicle-models.js';
import {skateTrails} from './skate-trails.js';
import {copySkin} from './copy-skin.js';

const {cos,sin,PI,hypot}=Math;

export async function makeWorld(renderer,{layout,state:s,canWalk},assets,
  {cue=()=>{},faceArt,poster,createRemotePlayers}={}){
  const {model,vehicles,bear:bearAsset,doudou:playerAsset,pets,tools:toolModels}=assets;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.04,620);
  const canvas=renderer.domElement;
  let timer=gpuTimer(renderer);
  // A restored WebGL context needs a fresh timer extension and query.
  if(renderer.isWebGLRenderer)canvas.addEventListener('webglcontextrestored',()=>{
    timer=gpuTimer(renderer);
  });
  if(renderer.isWebGPURenderer)camera.coordinateSystem=renderer.coordinateSystem;
  const mobile=touchScreen();
  // Only transfer terrain inputs. The rest of the layout includes DOM
  // textures and physics state that cannot be cloned into a worker.
  const {width,height,trees:plants,nodes,edges,buildings_minxy_maxxy,river_axis,cable:route,
    crossings_width_length_name,treeBridge}=layout;
  const grid=backgroundJob({mobile,layout:{width,height,trees:plants,nodes,edges,
    buildings_minxy_maxxy,river_axis,cable:route,crossings_width_length_name,treeBridge}});
  const levels=qualityLevels(mobile);
  let quality=levels.high;
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let filmWidth=0;
  const bufferSize=new T.Vector2();
  const resize=()=>{
    if(filmWidth){
      // The film keeps a fixed drawing buffer. Assigning even the same
      // dimensions clears a paused frame behind the transparent captions.
      renderer.getSize(bufferSize);
      const height=filmWidth*9/16;
      if(bufferSize.x!==filmWidth||bufferSize.y!==height||renderer.getPixelRatio()!==1)
        renderer.setDrawingBufferSize(filmWidth,height,1);
      camera.aspect=16/9;
      camera.updateProjectionMatrix();
      return;
    }
    const w=innerWidth,h=innerHeight;
    if(!w||!h)return;
    const ratio=renderScale(w,h,devicePixelRatio,mobile,quality.pixels);
    renderer.getSize(bufferSize);
    if(bufferSize.x!==w||bufferSize.y!==h||renderer.getPixelRatio()!==ratio)
      renderer.setDrawingBufferSize(w,h,ratio);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    // Rotation clears the canvas. Repaint the frozen view behind the menu
    // without advancing the simulation or the character animations.
    if(draw.paused)renderer.render(scene,camera);
  };
  resize();window.addEventListener('resize',resize);
  scene.add(camera,model);
  const g=(x,y)=>surface(layout,x,y), names={};
  model.traverse(o=>{names[o.name]=o;
    if(/^(Cable_Plan|Bridge_FallenCedar|Bell_Ref)/.test(o.name))o.visible=false;
    if(o.name.match(/^Vehicle_(RedLoaded|TealHalf|HandCart)_body$/))o.visible=false;
  });
  await yieldForLoading();
  const furnishings=await furnishCabin.batched(scene,layout,g,await poster);
  await yieldForLoading();
  const reflect=dressingMirror(scene,layout,g,renderer,mobile);
  const mirror=cabinMirror(layout);
  const cabin=layout.buildings_minxy_maxxy.cabin;
  const cabinView=cabinVisibility(cabin),roof=roofSurfaces(layout,g);
  const [,north,east,south]=cabin;
  const roomBounds=Object.values(layout.buildings_minxy_maxxy);
  const cable=await createCable.batched(scene,layout,g);
  const guide=groundGuide(scene,layout,canWalk,g,reducedMotion);
  const showThrow=throwGuide(scene);
  await yieldForLoading();
  const updateInteriors=await dressShops.batched(scene,layout,g,pets,toolModels,playerAsset.scene.getObjectByName('DoudouBody'));
  await yieldForLoading();
  const wheel=updateInteriors.wheel;
  let lastRound=null,lastTime=0;
  const frameShop=shopCamera(layout,g);
  // Capture an unpatched copy of Doudou before logger() and prepareFaceRoom()
  // attach local denim/face shader patches and accessory meshes.
  const basePlayerAsset={scene:copySkin(playerAsset.scene),animations:playerAsset.animations};
  const body=playerAsset.scene.getObjectByName('DoudouBody');
  const baseBodyMaterial=createRemotePlayers && body?.material?.clone();
  const player=logger(playerAsset,camera),people=player.root;
  const cloud=followCloud(scene,people);
  const cab=driverView(camera);
  const logs=new Map();
  function logModel(kind='pine'){
    if(!logs.has(kind))logs.set(kind,cutLog(kind));
    return logs.get(kind);
  }
  const log=kind=>logModel(kind).clone();
  function prepareLog(kind){
    if(logs.has(kind))return;
    const end=logModel(kind).getObjectByName('EndGrain');
    renderer.initTexture(end.material.map);
  }
  const showWagers=wagerView(scene,canvas,g);
  scene.add(people);
  const arms=createArms(player,toolModels);
  const playerHit=playerHitEffect(scene,people);
  const spawn=(o,x,y,h=0)=>o.position.set(x-96,g(x,y)+h,y-64);
  await yieldForLoading();
  const grain=weathering();
  await yieldForLoading();
  const showPaper=createPaper(scene,camera,people,layout,grain,cue,canWalk);
  const units=s.bears.map(b=>{
    names['Animal_'+b.id].visible=false;
    const obj=guardian(b.kind,bearAsset);
    scene.add(obj);return obj;
  });
  const impacts=units.map(unit=>bearImpact(scene,unit));
  const cargoRing=new T.RingGeometry(.91,1,48);
  const lane=new T.BufferGeometry();
  const arrows=[];
  for(const y of [-1.85,-2.62])for(const side of [-1,1]){
    const x=.71*side;
    arrows.push(x,y,0, 0,y-.4,0, x,y-.19,0, 0,y-.4,0, 0,y-.59,0, x,y-.19,0);
  }
  lane.setAttribute('position',new T.Float32BufferAttribute(arrows,3));
  // The hook ring and bow arrows alternate on the same mesh. Match the ring's
  // normal attribute so both use the same precompiled WebGL program.
  lane.computeVertexNormals();
  const telegraphs=units.map(()=>{
    const m=new T.Mesh(cargoRing,new T.MeshBasicMaterial({color:0xffb32e,transparent:true,opacity:.87,depthWrite:false,side:T.DoubleSide}));
    m.name='BearTelegraph';
    m.rotation.x=-PI/2;scene.add(m);return m;
  });
  await yieldForLoading();
  const light=await sunlitValley.batched(scene,layout,names,g,renderer,grain,await grid);
  await yieldForLoading();
  firewood(scene,names.Home_Firewood,log());
  if(layout.sceneDraft)placeProps(scene,layout,'firewood',scene.children.filter(o=>o.name==='SplitFirewood'));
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
    if(!eye.isPerspectiveCamera)return;
    const reflection=eye.userData.mirror===true;
    const openings=cabinView(eye);
    prepareForest(eye,reflection,openings,mobile&&!!filmWidth);
    light.prepareView(eye,reflection,openings);
    updateRoadside.prepareView(reflection,openings);
  };
  await yieldForLoading();
  const effects=await sceneEffects.batched(scene,renderer,layout.sceneDraft,layout.playtest);
  const shade=document.createElement('canvas');shade.width=shade.height=96;
  const ctx=shade.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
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
  let remotePlayers;
  const shadows=[feet.create(.62)];
  scene.add(shadows[0]);
  for (let i=1;i<units.length+2;i++){
    const m=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:contact,color:0x221308,transparent:true,opacity:.62,depthWrite:false}));
    m.rotation.x=-PI/2;m.scale.set(1.25,.9,1);scene.add(m);shadows.push(m);
  }
  const followFrame=cameraFollow(),zoomFrame=cameraZoom(camera),frameWake=wakeCamera();
  let cart,oldRide,phase=0,rescueFocus=0;

  const stumps=[],crowns=[],cuts=[],hitCounts=[],chips=woodChips(scene);
  const pendingCuts=new Map();
  const previewCut=fellingPreview(tree=>{
    prepareLog(tree.kind);
    pendingCuts.set(tree,prepareCut(tree,cutSource(tree.index,true)));
  },()=>{
    pendingCuts.clear();
    clearCutPreview();
  });
  const aim=new T.Vector3(),out=new T.Vector3();
  const motion=motionHistory(s,g);
  const showTimber=timberViews(scene,logModel,motion.placeLog);
  let firstRender=true;
  function draw(dt,controls,t,alpha=1){
    render(motion.frame(alpha),dt,controls,t);
  }
  function render(s,dt,controls,t,director){
    const compact=mobile&&!!filmWidth;
    const qualityChanged=nextQuality!==quality;
    if(qualityChanged){
      quality=nextQuality;
      if(!compact)light.setQuality(quality);
      resize();
    }
    const photo=!!controls.photo;
    updateTreeBridge(s,dt);
    player.color.set(healthColor(s));
    if(s.truck&&oldRide!==s.truck.ride){
      oldRide=s.truck.ride;
      if(cart)releaseClone(cart);
      cart=vehicleModel(vehicles,oldRide);
      const [length,width]=({1:[.55,.17],3:[1.17,.36],4:[1.85,.93],5:[2.75,1.2],6:[4.6,1.62]})[oldRide];
      shadows[1].scale.set(length,width,1);
      scene.add(cart);
    }
    const worldDt=s.mapPaused?0:dt;
    const falling=s.defeat&&!s.hp;
    const speed=s.mapPaused||s.rideHome||s.defeat||s.rescue||s.passenger?0:s.autoMoving?1:hypot(controls.forward||0,controls.right||0),bob=s.skating?0:sin(phase)*Math.min(1,speed);
    phase+=dt*(s.running?15:10)*Math.min(1,speed);
    const c=cos(s.yaw),v=sin(s.yaw),truck=s.truck;
    let hit=0;
    guide(s,dt,photo||layout.playtest||!!s.throwAim);
    shadows[1].visible=!!truck;
    if(truck){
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
    if(round&&round!==lastRound)wheel.begin(round.index,round.offset);
    if(round&&(round.rolling||lastRound!==round||round.elapsed!==lastTime)){
      wheel.roll(round.elapsed/spinSeconds);
      lastTime=round.elapsed;
    }
    lastRound=round;
    const heldLog=showTimber(s);
    update(s,camera,t);
    trees.forEach((o,i)=>{
      if(!o)return;
      const tree=s.trees[i];
      if(!tree.hits&&!tree.cut&&!stumps[i]&&!crowns[i]&&!hitCounts[i])return;
      // The film can fell a tree without another impact, or hand off to
      // a different tree with identical damage. Only impacts emit chips.
      const changed=tree.hits!==(hitCounts[i]||0);
      if(changed||!!stumps[i]!==!!tree.cut||cuts[i]&&cuts[i].owner!==tree){
        const mark=tree.marks.at(-1);
        if(mark&&changed){
          const hit=new T.Vector3(mark.x,mark.y,mark.z);
          chips.trigger(o.userData.near.children[0].localToWorld(hit),tree,s);
        }
        hitCounts[i]=tree.hits;
        if(mark&&!tree.cut){
          cuts[i]??=notch(o.userData.near);
          cuts[i].owner=tree;
          cuts[i].update(tree);
        }else if(cuts[i]){
          cuts[i].remove();cuts[i]=null;
        }
      }
      if(tree.cut){
        o.visible=false;
        if(!stumps[i]){
          stumps[i]=stumpFrom(tree,o.userData.near,pendingCuts.get(tree));
          scene.add(stumps[i]);
        }
      }else if(stumps[i]){
        releaseClone(stumps[i]);
        for(const part of stumps[i].children)part.geometry.dispose();
        stumps[i]=null;
      }
      if(tree.fall){
        if(!crowns[i]){
          crowns[i]=fallingCrown(o.userData.near,stumpHeight(tree),pendingCuts.get(tree));
          scene.add(crowns[i].group);
        }
        crowns[i].update(tree.fall);
      }else if(crowns[i]){
        crowns[i].dispose();crowns[i]=null;
      }
      if(!tree.cut&&s.swing&&s.swingTree===i&&(!s.stroke||s.stroke.landed))o.rotation.z=sin(s.swing*24)*.019;
    });
    previewCut(s);
    chips.update(worldDt);
    traces.update();
    units.forEach((o,i)=>{
      const b=motion.sample(s.bears[i]),warning=telegraphs[i];
      o.visible=shadows[i+2].visible=b.visible;
      const bow=b.attack==='bow',hook=b.attack==='cargo'&&!b.rage;
      warning.visible=!photo&&o.visible&&!falling&&!b.rise&&b.windup>0&&(bow||hook);
      if(!o.visible)return;
      spawn(o,b.x,b.y,-.005+(b.launchHeight||0));spawn(shadows[i+2],b.x,b.y,.07);
      if(warning.visible){
        warning.geometry=bow?lane:cargoRing;
        warning.rotation.z=bow?PI/2-b.yaw:0;
        spawn(warning,b.x,b.y,.13);
        warning.scale.setScalar(bow?1:3.18-.5*b.windup);
        warning.material.color.setHex(hook?0xffb32e:b.rage?0xff2916:0xff643a);
      }
      o.rotation.y=PI/2-b.yaw;
      const obstacle=b.drag&&b.plan?.obstacle;
      const toothY=traces.tooth.get(obstacle);
      o.userData.animate(worldDt,b,toothY==null?undefined:toothY-o.position.y);
    });
    // Keep the chosen horizon even while the avatar turns or flips.
    const third=s.thirdPerson,far=third?1:0;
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
    const roadPitch=mounted?.rotation.z??0;
    const freeView=!s.defeat&&!s.rescue&&!s.rideHome;
    const waking=s.defeat?.wake!=null;
    // Layer photo framing over the existing walk, vehicle and first-person
    // zoom settings without writing to any of those saved distances.
    const lens=photo?Math.tan(70*PI/360)/Math.tan(controls.fov*PI/360):1;
    if(camera.zoom!==lens){camera.zoom=lens;camera.updateProjectionMatrix()}
    const zoom=zoomFrame(dt,third,!!mounted,s.ride,s.mapOpen||waking?0:controls.zoom,waking||freeView&&(third||!s.mapOpen));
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
    const lookYaw=s.yaw+(s.viewYaw||0),vx=cos(lookYaw),vz=sin(lookYaw);
    const orbitPitch=third?(s.pitch||0):0;
    // A higher angle lets the driver see past the near sidewall while placing logs.
    const jumping=jumpView(s);
    let loading=0;
    if(!jumping&&s.thirdPerson&&!mounted&&(!s.shop||s.shop==='V')){
      if(truck)loading=smooth((5-hypot(s.x-truck.x,s.y-truck.y))/2);
      for(const stand of displays)loading=Math.max(loading,smooth((3.5-displayDistance(s,stand))/2));
    }
    const back=far*(mounted?12.6:4.7-2*loading)*(1+.47*orbitPitch);
    const lift=far*(mounted?7.2:3.15+3.05*loading)*(1-.87*orbitPitch);
    // Leave some of the jump in frame instead of lifting the camera the
    // full distance with the board. First-person eyes stay on the rider.
    const follow=s.skating?deckHeight-trickLift(s):0;
    const eye=z+follow+(mounted?1.96:1.31+.37*far+bob*(s.running?.061:.033)-.22*lunge)-fall*(third?.25:.79);
    const pitch=(s.pitch||0)+(mounted?roadPitch*.53-.09:0);
    const lean=mounted||far?0:viewLean(pitch,s);
    camera.position.set(dx+(lean-back)*vx,eye+lift,dz+(lean-back)*vz);
    aim.set(dx+vx*(lean+4),eye+Math.tan(pitch)*4*(1-far)-far+orbitPitch*1.3,dz+vz*(lean+4));
    if(loading)aim.addScaledVector(out.set(vx,0,vz),-2.5*loading);
    // Use the same forward axis on foot, on the board and with a log.
    let windshield=0;
    if(third&&mounted&&mounted.userData.passengerSeat){
      // Orbiting around the front brings the windscreen into view. Keep
      // the wide chase framing behind the truck, especially with a trailer.
      windshield=smooth((.55-cos(s.viewYaw))/1.1);
      const [front,height]=mounted.userData.seat;
      const distance=(s.ride===6?4.1:s.ride===5?3.25:2.85)*Math.max(1,.88/camera.aspect);
      mounted.localToWorld(out.set(front,height+.39,0));
      aim.lerp(out,windshield);
      out.x-=distance*vx;out.z-=distance*vz;
      out.y=Math.max(out.y+.48-orbitPitch*1.65,g(out.x+96,out.z+64)+.55);
      camera.position.lerp(out,windshield);
    }
    if(third&&!mounted&&!s.chase){
      const distance=3.35*(1+.34*orbitPitch);
      camera.position.lerp(out.set(dx-distance*vx,eye+1.32-1.15*orbitPitch,dz-distance*vz),1-loading);
      aim.lerp(out.set(dx+vx*1.6,eye-.47+orbitPitch,dz+vz*1.6),1-loading);
    }
    if(zoom!==1){
      // Move both endpoints about the subject to preserve framing, including
      // the close view of the occupants when looking through the windshield.
      out.set(dx,z+(mounted?1.25:1),dz).lerp(aim,windshield);
      const amount=1-Math.max(zoom,.68*windshield);
      camera.position.lerp(out,amount);
      aim.lerp(out,amount);
    }
    if(third&&fall){
      aim.lerp(out.set(dx,z+.45,dz),fall*.72);
    }
    if(special&&third&&!inside&&repelSkill(rider)!==4){
      const frame=special.bend*(repelSkill(rider)===3?1:.45);
      camera.position.addScaledVector(out.set(-vx*2.4,2.2,-vz*2.4),frame);
      aim.lerp(out.set(dx,eye-.88,dz),frame*.78);
    }
    if(inside===cabin){
      const gap=s.y-mirror.y,side=s.x-mirror.x;
      if(third&&!mounted){
        // Move straight in above the head to keep both the player and
        // the reflected face centred as the gap closes.
        const blend=smooth((3.6-gap)/1.65)*smooth((2.25-Math.abs(side))/.98)*smooth((-vz-.56)/.36);
        const close=smooth((1.45-gap)/.95);
        const distance=1.48+.42*gap-.48*close;
        camera.position.lerp(out.set(dx-vx*distance,eye+.9,dz-vz*distance),blend);
        aim.lerp(out.set(dx+vx*gap,eye-.60+orbitPitch,dz+vz*gap),blend);
      }else if(Math.abs(side)<mirror.width/2+.2){
        camera.position.z=Math.max(camera.position.z,mirror.y-64+.21);
      }
    }
    // Leave headroom for the hang, then follow the seat down to contact.
    // With reduced motion use one wider framing throughout the rescue.
    const rescue=s.rescue??s.defeat?.rescuer;
    const impact=rescue?.elapsed-rescueImpact;
    const high=!rescue?0:reducedMotion.matches?1:
      smooth(rescue.elapsed/rescueApex)*smooth((.06-impact)/.25);
    if(s.rescue){
      // Frame both players in profile, including the top of the jump.
      const r=s.rescue,side=sin(lookYaw-r.yaw)<0?-1:1;
      const close=reducedMotion.matches?0:smooth((impact+.26)/.29)*smooth((.84-impact)/.44);
      const angle=r.yaw+side*1.87,dist=(3.55-.92*close)*Math.max(1,1.08/camera.aspect);
      aim.set(r.x-96-1.04*cos(r.yaw),g(r.x,r.y)+(r.air||0)+1.1+.38*high-.18*close,r.y-64-1.04*sin(r.yaw));
      camera.position.set(aim.x-dist*cos(angle),aim.y+1.5-.25*close,aim.z-dist*sin(angle));
    }
    if(falling){
      // Follow the shoulders down. Match the slope under the length of
      // the body, keeping the contact shadow beneath the reclining torso.
      const settle=poseDefeat(people,shadows[0],s,g);
      rescueFocus+=((s.defeat.rescuer?1:0)-rescueFocus)*(1-Math.exp(-dt*12));
      const focus=reducedMotion.matches?.55:settle;
      // Leave space beyond the crown for the soul's upward arc on phones.
      const narrow=Math.max(1,(.74+.1*rescueFocus)/camera.aspect);
      const close=reducedMotion.matches?0:smooth((s.defeat.elapsed-.16)/.55)*(1-rescueFocus);
      const radius=(2.65-.47*focus-.65*close+.46*rescueFocus+.5*high)*narrow;
      const shift=(camera.aspect<1?.63:.48)*focus+.17*close;
      const height=2.12+.36*focus-.23*close-(reducedMotion.matches?0:.22*rescueFocus)+.48*high;
      camera.position.set(dx-vx*radius-1.8*shift*c,z+height*narrow,dz-vz*radius-1.8*shift*v);
      const centre=T.MathUtils.lerp(shift,1.02,rescueFocus);
      aim.set(dx-centre*c,z+.85-.51*focus+.56*rescueFocus+.58*high,dz-centre*v);
      const slope=s.onBed||s.onRock?0:g(s.x-1.4*c,s.y-1.4*v)-g(s.x,s.y);
      fallCamera(s,camera.position,aim,camera.aspect,z,slope,reducedMotion.matches);
    }else rescueFocus=0;
    followFrame(s,dt,camera.position,aim,dx,z,dz,vx,vz,eye,!!s.rideHome||!!s.defeat||!!controls.reset);
    frameWake(s,dt,camera.position,aim,camera.aspect,z-(s.air||0),reducedMotion.matches);
    if(third&&freeView&&!inside&&!jumping&&s.x>=218)clearSlope(camera.position,dx,z,dz,s.x,s.y,g);
    // Shorten the smoothed camera boom along the sight line. Clamping
    // each axis separately would swivel the view near a wall or doorway.
    if(far&&!mounted){
      const cx=camera.position.x+96,cy=camera.position.z+64;
      let reach=1;
      // Shop portals and furniture have dedicated boom limits below.
      if(inside===cabin){
        const [w,n,,b]=cabin;
        // The west wall is .55 m thick, including the boards behind the bed.
        if(cx<s.x)reach=Math.min(reach,(s.x-w-.76)/(s.x-cx));
        if(cy<s.y)reach=Math.min(reach,(s.y-n-.4)/(s.y-cy));
        if(cy>s.y)reach=Math.min(reach,(b-.4-s.y)/(cy-s.y));
        camera.position.y=Math.min(camera.position.y,g(s.x,s.y)+2.6);
      }
      // Let the boom go through the cabin door in either direction.
      if(!aboveRoof&&(!jumping||inside===cabin)&&s.y>north&&s.y<south&&Math.max(s.x,cx)>east-3&&Math.min(s.x,cx)<east+3.4){
        if((inside===cabin&&cx>s.x)||(s.x>=east&&cx<s.x)){
          const crossing=s.y+(east-s.x)*(cy-s.y)/(cx-s.x);
          const open=smooth((.96-Math.abs(crossing-layout.nodes.H.y))/.22);
          const wall=inside===cabin?east-.4:east+.48;
          const limit=T.MathUtils.clamp((wall-s.x)/(cx-s.x),0,1);
          reach=Math.min(reach,T.MathUtils.lerp(limit,1,open));
        }
        // The wide attack shot can back into the open door beside the skateboard.
        // Keep it in front of the porch once the player has stepped clear.
        const porch=east+2.2;
        if(s.repelTime>0&&s.x>porch&&cx<porch){
          const limit=(s.x-porch)/(s.x-cx);
          const gap=Math.abs(s.y+(cy-s.y)*limit-layout.nodes.H.y);
          const avoid=smooth((s.x-porch)/1.2)*smooth((3-gap)/.5);
          reach=Math.min(reach,T.MathUtils.lerp(1,limit,avoid));
        }
        const passage=smooth((Math.max(s.x,cx)-east+3)/2.5)*smooth((east+3.4-cx)/1.3);
        camera.position.y=T.MathUtils.lerp(camera.position.y,Math.min(2.48,camera.position.y),passage);
      }
      if(reach<1){
        camera.position.x=dx+Math.max(0,reach)*(cx-s.x);
        camera.position.z=dz+Math.max(0,reach)*(cy-s.y);
      }
      if(inside===cabin&&Math.abs(camera.position.x+96-mirror.x)<mirror.width/2+.14){
        camera.position.z=Math.max(camera.position.z,mirror.y-64+mirror.depth/2+.10);
      }
      frameShop(camera.position,aim,s);
    }
    camera.lookAt(aim);
    camera.getWorldDirection(out);
    draw.heading=Math.atan2(out.z,out.x);
    trails(rider,deck,worldDt);
    if(!third&&!mounted)camera.rotateZ(-.11*lunge*sin(s.dodgeYaw-s.yaw));
    const recoil=s.bearRecoil;
    if(recoil&&freeView&&!photo&&!mounted&&!reducedMotion.matches){
      const age=1-recoil.left/recoil.duration;
      const kick=sin(PI*Math.min(1,age*1.8))*(1-age)**2;
      camera.rotateX((third?.017:.084)*kick);
      if(!third)camera.rotateZ(.052*sin(recoil.yaw-lookYaw)*kick);
    }
    if(hit){
      camera.position.y+=.13*hit*sin(hit*31);
      camera.rotateZ(.026*hit*sin(hit*27));
    }
    if(!reducedMotion.matches&&impact>0&&impact<.25){
      camera.position.y-=.12*sin(impact*PI*8)*(1-impact/.25)**2;
    }
    const airborne=!!s.rideHome;
    partner.update(s,worldDt);
    if(airborne){
      if(cart)cart.visible=!!truck;
      people.visible=true;
      shadows[0].visible=shadows[1].visible=false;
    }
    cable(s,people,truck?cart:null,camera);
    const paper=showPaper(s,dt,t,reducedMotion.matches,speed,bob);
    const shot=director&&{scene,renderer,camera,people,units,shadows,trees,g,cart,telegraphs,
      partner:partner.model,singleLog:showTimber.single,borrowLight:updateInteriors.borrowLight};
    if(shot)director.camera(shot);
    if(airborne)light(camera,{...cable.cablePoint(s.rideHome.progress),yaw:Math.PI},t);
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
      const lamp=waking?.17*smooth((wakeTiming.ready-s.defeat.wake)/(wakeTiming.ready-wakeTiming.push)):0;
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
    if(controls.prepare)return prepareView();
    if(draw.monitor){
      renderer.info.autoReset=false;
      renderer.info.reset();
      timer?.start();
    }
    const time=photo||controls.reset||qualityChanged?undefined:t;
    if(shot)director.pose(shot);
    // The poster close-up can see the glass on phones too. Its image
    // depends on this lens, not on the cached loading-screen camera.
    const reflected=reflect(camera,quality.mirrorFrames,time);
    renderView(time,false,reflected);
    if(draw.monitor){
      timer?.end();
      draw.gpuMs=timer?.ms;
      draw.calls=renderer.info.render.drawCalls??renderer.info.render.calls;
      draw.triangles=renderer.info.render.triangles;
      renderer.info.autoReset=true;
    }
    if(s.rescueTarget)remotePlayers?.projectRescues(s.rescueTargets);
    for(const [i,b] of s.bears.entries()){
      b.heartScreen=null;
      if(!b.visible||!b.heartTime)continue;
      out.copy(units[i].position);out.y+=b.rise?2.9:2.32;out.project(camera);
      if(out.z>-1&&out.z<1&&Math.abs(out.x)<1.04&&Math.abs(out.y)<1.1)
        b.heartScreen={x:.5+.5*out.x,y:.5-.5*out.y};
    }
  }
  // Resizing clears the canvas. Apply a menu change on the next rendered frame.
  let nextQuality=quality;
  // Live playback borrows the viewport without changing the player's settings.
  draw.take=render;
  draw.prepareTake=director=>buildInBatches(director.props({scene,renderer,camera,bear:units[1]}));
  draw.prefetchGround=light.prefetch;
  draw.filmSize=width=>{
    if(mobile&&!!width!==!!filmWidth)light.setQuality(width?levels.low:quality,!!width);
    filmWidth=width;
    if(!width){
      light.finishPrefetch();
      camera.clearViewOffset();
      camera.fov=70;
      chips.update(1);
    }
    resize();
  };
  draw.engine='Three.js r'+T.REVISION;
  draw.prepareLog=prepareLog;
  draw.motion=motion;
  draw.setQuality=level=>{nextQuality=levels[level]};
  const pickRay=new T.Raycaster(),bodyBall=new T.Sphere(new T.Vector3(),.87);
  draw.bearAt=pointer=>{
    pickRay.setFromCamera(pointer,camera);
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
  let menu,warmDisplays;
  function renderView(time,loading=false,reflected=false){
    if(firstRender){
      firstRender=false;
      return renderCover(renderer,scene,camera,()=>light.render(camera,time),loading,!!warmDisplays);
    }else light.render(camera,time,reflected);
  }
  async function prepareView(){
    // Only compile after the daylight, height fog, character and camera
    // are final. The mirror and canvas use different output colour spaces.
    await yieldForLoading();
    if(renderer.backend?.isWebGPUBackend)draw.warmFirstShots=true;
    const start=performance.now();
    await reflect(camera,1,undefined,true);
    await yieldForLoading();
    reflect(camera);
    await yieldForLoading();
    const release=await compileCabin(renderer,scene,camera);
    try{
      // Some WebKit drivers advertise parallel compilation but block
      // audio and the next GL draw while polling a link. If the cabin
      // already takes longer than the board transition, finish the shops
      // in the same batch under the loading paper.
      if(mobile&&renderer.isWebGLRenderer){
        if(performance.now()-start<600)warmDisplays=backgroundDisplays(renderer,scene,camera);
        else draw.warmFirstShots=true;
      }
      await yieldForLoading();
      await renderView(undefined,true);
    }finally{release?.()}
  }
  draw.prepareCabin=()=>{
    // Populate both the mirror and the main view while the loading paper
    // is opaque. A preview pose must never move the player or tick the sim.
    if(mirror)return render({...s,...mirrorEntrance(mirror)},0,{reset:true,prepare:firstRender},0);
  };
  draw.openCover=async cover=>{
    const sleeping=[people,...units,...telegraphs,...shadows,partner.shadow,cart,partner.model].filter(o=>o?.visible);
    for(const actor of sleeping)actor.visible=false;
    window.removeEventListener('resize',resize);
    menu=await openForestMenu({renderer,scene,layout,player:basePlayerAsset,feet,update,light,cover,
      mobile,reducedMotion,quality:()=>nextQuality});
    if(warmDisplays){
      warmDisplays().catch(error=>console.warn('商店预热失败',error));
      warmDisplays=null;
    }
    return ()=>{
      menu.dispose();
      for(const actor of sleeping)actor.visible=true;
      menu=null;
      // The cover can change quality while gameplay is suspended. Restore
      // the chosen buffer and shadow size directly on the handoff.
      quality=nextQuality;
      light.setQuality(quality);
      resize();
      window.addEventListener('resize',resize);
    };
  };
  draw.previewScene=live=>{
    effects.preview(live);
    reflect(camera);
    light.render(camera);
  };
  draw.aim=createTreeAim(camera,trees,s);
  let handheld;
  draw.studioRenderer=()=>{
    if(!renderer.isWebGPURenderer)return renderer;
    if(!handheld){
      handheld=new T.WebGLRenderer({alpha:true,antialias:true});
      handheld.domElement.className='fs-screen';
    }
    return handheld;
  };
  draw.openStudio=fromMirror=>{
    window.removeEventListener('resize',resize);
    const opening=!fromMirror&&!!mirror;
    const view=camera.clone(false);
    const backdrop=document.createElement('canvas');
    const ctx=backdrop.getContext('2d',{alpha:false});
    function refresh(){
      const scale=Math.min(renderer.getPixelRatio(),1600/Math.max(innerWidth,innerHeight));
      const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale);
      if(backdrop.width!==w||backdrop.height!==h){backdrop.width=w;backdrop.height=h}
      frameMirror(view,camera,innerWidth,innerHeight);
      reflect(view);
      light.render(view);
      ctx.drawImage(canvas,0,0,w,h);
    }
    // The first pass established the indoor shadow map. Capture its lit
    // reflection now, before the handheld takes over the drawing buffer.
    refresh();
    return {backdrop,refresh:opening?refresh:null,width:innerWidth,height:innerHeight,restore(){
      resize();
      window.addEventListener('resize',resize);
      // A single world draw supplies the mirror, shadows and playable view.
      draw(0,{},0);
      if(opening)draw.paused=true;
    }};
  };
  return draw;
}
