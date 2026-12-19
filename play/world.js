import {supplyCrates} from './supply-crates.js';
import {createCable} from './cable.js';
import {furnishCabin} from './cabin.js';
import {createPaper} from './paper.js';
import {driverView} from './cab.js';
import {createTreeAim} from './tree-aim.js';
import {logger} from './logger.js';
import {stumpHeight} from './harvest.js';
import {cutLog,stumpFrom,fallingCrown,notch,woodChips,firewood} from './timber.js';
import {roadside} from './roadside.js';
export {surface} from './travel.js';
import {smooth,surface} from './travel.js';
import {displayDistance,truckBase,truckPitch} from './tailgate.js';
import {dressBuildings} from './carpentry.js';
import {weighStation} from './mill.js';
import {createArms,viewLean} from './arms.js';
import {destinationLight} from './beacon.js';
import {dressShops} from './interiors.js';
import {priceCards,companion} from './stock-view.js';
import {guardian} from './bears.js';
import {plantForest} from './forest.js';
import {sunlitValley} from './valley.js';
import * as T from './vendor/three.module.min.js';
import {deckHeight,showroom} from './fleet.js';
import {vehicleModel,displayFleet,riderBoard} from './vehicle-models.js';
import {skateTrails} from './skate-trails.js';

const {cos,sin,PI,hypot}=Math;
export function makeWorld(canvas,layout,model,s,vehicles,bearAsset,playerAsset,pets,toolModels){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.04,620);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const mobile=matchMedia('(pointer:coarse)').matches;
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const resize=()=>{
    const w=innerWidth,h=innerHeight;
    const pixels=mobile?1180000:8400000;
    renderer.setPixelRatio(Math.min(mobile?1.45:2,devicePixelRatio,Math.sqrt(pixels/(w*h))));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  };
  resize();window.addEventListener('resize',resize);
  scene.add(camera,model);
  const g=(x,y)=>surface(layout,x,y), names={};
  model.traverse(o=>{names[o.name]=o;
    if(o.name.startsWith('Cable_Plan'))o.visible=false;
    if(o.name.match(/^Vehicle_(RedLoaded|TealHalf|HandCart)_body$/))o.visible=false;
    // The authored valley may temporarily retain source decoration until the
    // next Blender bake. Remove only former wild encounters, not the pet-shop
    // displays or the Ranger bear placeholders.
    if(/^(Hive_|Bees_|Animal_(?:Deer|Fox|Hare|Owl)(?:_|$))/.test(o.name))o.visible=false;
  });
  furnishCabin(scene,layout,g);
  const [west,north,east,south]=layout.buildings_minxy_maxxy.cabin;
  const roomBounds=Object.values(layout.buildings_minxy_maxxy);
  const cable=createCable(scene,layout,g);
  const lightTarget=destinationLight(scene,g);
  const updateInteriors=dressShops(scene,layout,g,pets,toolModels,playerAsset.scene.getObjectByName('DoudouBody'));
  const showCrates=supplyCrates(scene,s.encounters,g);
  const showPrices=priceCards(scene,s.offers??[],g);
  const player=logger(playerAsset),people=player.root;
  const showPaper=createPaper(camera,layout,layout.paperArt);
  const cab=driverView(camera);
  const logs=new Map();
  function log(kind='pine'){
    if(!logs.has(kind))logs.set(kind,cutLog(kind));
    return logs.get(kind).clone();
  }
  const timberViews=new Map();
  scene.add(people);
  const arms=createArms(player,toolModels);
  const spawn=(o,x,y,h=0)=>o.position.set(x-96,g(x,y)+h,y-64);
  const units=s.bears.map(b=>{
    names['Animal_'+b.id].visible=false;
    const obj=guardian(b.kind,bearAsset);
    scene.add(obj);return obj;
  });
  const telegraphs=units.map(()=>{
    const m=new T.Mesh(new T.RingGeometry(.91,1,48),new T.MeshBasicMaterial({color:0xff5430,transparent:true,opacity:.87,depthWrite:false,side:T.DoubleSide}));
    m.rotation.x=-PI/2;scene.add(m);return m;
  });
  const light=sunlitValley(scene,layout,names,g,renderer);
  firewood(scene,names.Home_Firewood,log());
  const updateBuildings=dressBuildings(scene,layout,names);
  const station=weighStation(layout);scene.add(station);
  const updateRoadside=roadside(scene,layout,names,g);
  const {trees,update,prepareForest}=plantForest(scene,layout,names,g);
  const shadows=[];
  const shade=document.createElement('canvas');shade.width=shade.height=96;
  const ctx=shade.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'white');gradient.addColorStop(.4,'#ffffffcc');gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const contact=new T.CanvasTexture(shade);
  const showDisplay=displayFleet(scene,vehicles,showroom(layout),contact);
  const displays=Object.values(s.displayBeds);
  const showBoard=riderBoard(scene,vehicles,g,contact);
  const trails=skateTrails(scene,camera,reducedMotion);
  for (let i=0;i<units.length+2;i++){
    const m=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:contact,color:0x221308,transparent:true,opacity:.62,depthWrite:false}));
    m.rotation.x=-PI/2;m.scale.set(i===0?.65:1.25,i===0?.45:.9,1);scene.add(m);shadows.push(m);
  }
  // The title is a separate pose. Never inherit the live rider's mount
  // status or move the real parked board while framing the cover.
  const cover={...s,x:36.55,y:86.15,yaw:1.52,riderYaw:1.52,toolIdle:3,
    skating:false,skateboard:{x:35.64,y:86.02,yaw:1.12}};
  let cart,partner,oldRide,oldPet,phase=0,far=0,lookUp=0;

  const stumps=[],crowns=[],cuts=[],hitCounts=[],chips=woodChips(scene);
  const aim=new T.Vector3(),out=new T.Vector3();
  function draw(dt,controls,t,preview=false){
    player.color.set(s.characterColor);
    if(s.truck&&oldRide!==s.truck.ride){
      oldRide=s.truck.ride;
      if(cart)scene.remove(cart);
      cart=vehicleModel(vehicles,oldRide);
      const [length,width]=({1:[.55,.17],3:[1.17,.36],4:[1.85,.93],5:[2.75,1.2],6:[4.6,1.62]})[oldRide];
      shadows[1].scale.set(length,width,1);
      scene.add(cart);
    }
    if(oldPet!==s.pet){oldPet=s.pet;if(partner)scene.remove(partner);partner=s.pet?companion(s.pet,pets):null;if(partner)scene.add(partner)}
    const speed=s.mapOpen||s.rideHome?0:s.autoMoving?1:hypot(controls.forward||0,controls.right||0),bob=s.skating?0:sin(phase)*Math.min(1,speed);
    phase+=dt*(s.running?15:10)*Math.min(1,speed);
    const c=cos(s.yaw),v=sin(s.yaw),truck=s.truck;
    let hit=0;
    lightTarget(s,t);
    const roadPitch=truck?truckPitch(layout,truck):0;
    shadows[1].visible=!!truck;
    if(truck){
      cart.position.set(truck.x-96,truckBase(layout,truck),truck.y-64);
      cart.userData.update(truck,s.mapOpen?0:dt);
      const bounce=s.driving?(truck.bounce||0):0;
      cart.position.y+=bounce*.14*Math.abs(sin(t*14));
      const bank=s.driving?Math.atan2(g(truck.x+v,truck.y-c)-g(truck.x-v,truck.y+c),2):0;
      cart.rotation.set(bank,-truck.yaw,roadPitch+.042*bounce*sin(t*16),'YXZ');
      spawn(shadows[1],truck.x,truck.y,.065);
      shadows[1].rotation.set(-PI/2,-truck.yaw,0,'YXZ');
      hit=s.driving?(s.ramShake||0)*2:0;
      if(hit){
        cart.rotation.x+=.15*hit*sin(hit*22);
        cart.rotation.z+=.063*hit*sin(hit*19);
        cart.position.y+=.19*hit*Math.abs(sin(hit*12));
      }
    }
    showDisplay(s,s.mapOpen?0:dt);
    const live=new Set([...s.drops,...s.cargo]);
    if(s.carrying)live.add(s.carrying);
    for(const [d,o] of timberViews)if(!live.has(d)){
      o.removeFromParent();timberViews.delete(d);
    }
    for(const d of live){
      if(!d.rotation)continue;
      let o=timberViews.get(d);
      if(!o){
        o=log(d.kind);o.scale.set(1,d.radius/.205,d.radius/.205);
        timberViews.set(d,o);scene.add(o);
      }
      o.position.set(d.x-96,d.height,d.y-64);
      o.quaternion.fromArray(d.rotation);
    }
    update(preview?{x:34,y:88,trees:s.trees}:s,camera,t);
    trees.forEach((o,i)=>{
      if(!o)return;
      const tree=s.trees[i];
      if(!tree.hits&&!tree.cut&&!stumps[i]&&!crowns[i]&&!hitCounts[i])return;
      if(tree.hits!==(hitCounts[i]||0)){
        const mark=tree.marks.at(-1);
        if(mark&&s.swingTree===i){
          const hit=new T.Vector3(mark.x,mark.y,mark.z);
          chips.trigger(o.userData.near.children[0].localToWorld(hit),tree,s);
        }
        hitCounts[i]=tree.hits;
        if(mark&&!tree.cut){
          cuts[i]??=notch(o.userData.near);
          cuts[i].update(tree);
        }else if(cuts[i]){
          cuts[i].remove();cuts[i]=null;
        }
      }
      if(tree.cut){
        o.visible=false;
        if(!stumps[i]){
          stumps[i]=stumpFrom(tree,o.userData.near);
          scene.add(stumps[i]);
        }
      }else if(stumps[i]){
        stumps[i].removeFromParent();
        for(const part of stumps[i].children)part.geometry.dispose();
        stumps[i]=null;
      }
      if(tree.fall){
        if(!crowns[i]){
          crowns[i]=fallingCrown(o.userData.near,stumpHeight(tree));
          scene.add(crowns[i].group);
        }
        crowns[i].update(tree.fall);
      }else if(crowns[i]){
        crowns[i].dispose();crowns[i]=null;
      }
      if(!tree.cut&&s.swing&&s.swingTree===i&&(!s.stroke||s.stroke.landed))o.rotation.z=sin(s.swing*24)*.019;
    });
    chips.update(s.mapOpen?0:dt);
    units.forEach((o,i)=>{
      const b=s.bears[i],warning=telegraphs[i];
      o.visible=shadows[i+2].visible=b.visible&&hypot(s.x-b.x,s.y-b.y)<64;
      warning.visible=o.visible&&b.windup>0;
      if(!o.visible)return;
      spawn(o,b.x,b.y,-.005+(b.launchHeight||0));spawn(shadows[i+2],b.x,b.y,.07);
      if(warning.visible){
        spawn(warning,b.x,b.y,.18);warning.scale.setScalar(3.5-.46*b.windup);
      }
      o.userData.animate(s.mapOpen?0:dt,b);
      o.rotation.y=PI/2-b.yaw;
    });
    if(partner){
      spawn(partner,s.x-v*1.2+c*.75,s.y+c*1.2+v*.75,Math.abs(bob)*.14);
      partner.rotation.y=PI/2-s.yaw;partner.userData.tick?.(dt);
    }
    // C overrides the current mode. A new chase or boarding starts elevated.
    const third=!!s.thirdPerson;
    // Keep the horizon level when a first-person rider goes upside down.
    // Ease back just for the flip, leaving the manual camera choice intact.
    const inverted=!third&&s.trick?.id==='backflip';
    const flipView=inverted&&!reducedMotion.matches;
    const reveal=third?1:flipView?smooth(s.flip/.24)*smooth((1-s.flip)/.24):
      s.repelTime>0?smooth(s.repelTime/.17)*smooth((.72-s.repelTime)/.12):0;
    if(cart)cart.visible=!!truck&&(!s.driving||third);
    cab?.(s.driving&&!third&&!s.mapOpen&&oldRide>=5,truck,dt);
    far=reveal;
    if(far<.004)far=0;
    const z=g(s.x,s.y)+(s.air||0),dx=s.x-96,dz=s.y-64;
    people.visible=(!s.driving||oldRide<5)&&!(inverted&&far<.12);
    people.position.set(dx,z-.05,dz);
    people.rotation.set(0,PI/2-s.yaw,0,'YXZ');
    const lunge=sin(PI*s.dodge/.32);
    if(s.dodge>0){
      people.rotation.z+=.48*sin(s.dodgeYaw-s.yaw)*lunge;
      people.rotation.x+=.34*cos(s.dodgeYaw-s.yaw)*lunge;
      people.position.y+=.1*lunge;
    }
    if(s.driving){
      const seat=cart.userData.seat||[0,.9,0];
      people.position.set(...seat);cart.localToWorld(people.position);if(oldRide!==1)people.position.y-=.64;
    }
    const rider=preview?cover:s;
    if(preview){
      spawn(people,cover.x,cover.y,-.05);
      people.rotation.set(0,PI/2-cover.yaw,0,'YXZ');
    }
    const inside=roomBounds.find(([w,n,e,b])=>s.x>w&&s.x<e&&s.y>n&&s.y<b);
    const deck=showBoard(rider,people,s.mapOpen?0:dt,!preview&&!inside);
    if(rider.repelTime>0&&!rider.flip){
      const a=1-rider.repelTime/.72,force=sin(PI*a);
      people.rotation.y=PI/2-rider.repelYaw+PI+(rider.jeans===3?2*PI*a:0);
      people.rotation.x+=rider.jeans===1?0:force*.45;
      people.position.y+=.22*force;
    }
    spawn(shadows[0],rider.x,rider.y,s.onBed?s.air+.01:-.042);shadows[0].visible=!s.driving;
    shadows[0].rotation.set(-PI/2,-(rider.riderYaw??rider.yaw),0,'YXZ');
    const lookYaw=s.yaw+(s.driving?s.viewYaw||0:0),vx=cos(lookYaw),vz=sin(lookYaw);
    const orbitPitch=third?(s.pitch||0):0;
    // A higher angle lets the driver see past the near sidewall while placing logs.
    let loading=0;
    if(s.thirdPerson&&!s.driving&&!s.shop){
      if(truck)loading=smooth((5-hypot(s.x-truck.x,s.y-truck.y))/2);
      for(const stand of displays)loading=Math.max(loading,smooth((3.5-displayDistance(s,stand))/2));
    }
    const back=far*(s.driving?12.6:4.7-2*loading)*(1+.47*orbitPitch);
    const lift=far*(s.driving?7.2:3.15+3.05*loading)*(1-.87*orbitPitch);
    // Leave some of the jump in frame instead of lifting the camera the
    // full distance with the board. First-person eyes stay on the rider.
    const follow=s.skating?deckHeight-(s.flip ? .35*s.air*far : 0):0;
    const eye=z+follow+(s.driving?1.96:1.31+.37*far+bob*(s.running?.061:.033)-.22*lunge);
    const pitch=(s.pitch||0)+(s.driving?roadPitch*.53-.09:0);
    const lean=s.driving?0:(1-far)*viewLean(pitch);
    camera.position.set(dx+(lean-back)*vx,eye+lift,dz+(lean-back)*vz);
    if(s.driving&&third){
      // Raise the boom when the player backs up a slope.
      camera.position.y=Math.max(camera.position.y,g(s.x-back*vx,s.y-back*vz)+4.5);
    }
    aim.set(dx+vx*(lean+4),eye+Math.tan(pitch)*4*(1-far)-far+orbitPitch*1.3,dz+vz*(lean+4));
    if(loading)aim.addScaledVector(out.set(c,0,v),-2.5*loading);
    // Open the horizon a little while looking for a distant column. Do
    // not turn toward it: steering and route choice stay with the player.
    const checking=s.driving&&third&&s.beacon&&hypot(s.beacon.x-s.x,s.beacon.y-s.y)>30;
    lookUp+=((checking?1:0)-lookUp)*(1-Math.exp(-dt*7));
    aim.y+=4.1*lookUp;
    // Show the right wrist beside the body when walking. Keep the overhead
    // view for chases, vehicle handling and loading, and stay below the roof.
    if(far&&!s.driving){
      if(third&&!s.chase&&!s.repelTime){
        // Follow on the free side so the log doesn't hide the feet or board.
        const distance=(inside?2.36:s.skating?2.82:3.15)*(1+.34*orbitPitch);
        const side=s.skating||s.carrying?-1.55:1.35;
        camera.position.lerp(out.set(dx-distance*c-side*v,eye+(s.skating?.98:1.32)-1.15*orbitPitch,dz-distance*v+side*c),1-loading);
        aim.lerp(out.set(dx+c*1.6,eye-(s.skating?.82:.52)+orbitPitch,dz+v*1.6),1-loading);
      }
      if(inside){
        const [west,north,east,south]=inside;
        camera.position.x=T.MathUtils.clamp(camera.position.x,west+.4-96,east-.4-96);
        camera.position.z=T.MathUtils.clamp(camera.position.z,north+.4-64,south-.4-64);
        camera.position.y=Math.min(camera.position.y,eye+.56*far,g(s.x,s.y)+2.6);
      }
      // The third-person camera crosses the doorway several steps after
      // the logger does. Keep it between the jambs and under the porch.
      const cx=camera.position.x+96,door=layout.nodes.H.y;
      if(third&&s.x>east-3&&cx<east+3.4&&s.y>north&&s.y<south&&c>0){
        const passage=smooth((s.x-east+3)/2.5)*smooth((east+3.4-cx)/1.3);
        if(Math.abs(s.y-door)<2){
          camera.position.z=T.MathUtils.lerp(camera.position.z,door-64,passage);
        }else if(!inside){
          camera.position.x=Math.max(camera.position.x,east+.85-96);
        }
        camera.position.y=T.MathUtils.lerp(camera.position.y,Math.min(2.12,camera.position.y),passage);
      }
    }
    camera.lookAt(aim);
    trails(rider,deck,s.mapOpen?0:dt);
    if(!third&&!s.driving)camera.rotateZ(-.11*lunge*sin(s.dodgeYaw-s.yaw));
    // Move the boom in front of an intervening trunk. Never switch the
    // whole tree off, especially when the player is aiming at it up close.
    if(far>.01&&!s.rideHome){
      let distance=back;
      for(let i=0;i<trees.length;i++){
        if(!trees[i]||s.trees[i].cut)continue;
        const q=out.copy(trees[i].position).sub(people.position);
        const along=-q.x*vx-q.z*vz;
        if(along>.65&&along<distance+1&&Math.abs(q.x*vz-q.z*vx)<.91)distance=Math.max(.58,along-.92);
      }
      if(distance<back){
        const k=distance/back;
        camera.position.x=dx-distance*vx;camera.position.z=dz-distance*vz;
        camera.position.y=eye+(camera.position.y-eye)*Math.max(.22,k);
        camera.lookAt(aim);
      }
    }
    if(hit){
      camera.position.y+=.13*hit*sin(hit*31);
      camera.rotateZ(.026*hit*sin(hit*27));
    }
    const airborne=s.rideHome&&!s.rideHome.arrived;
    if(partner)partner.visible=!airborne&&!s.shop&&!s.driving;
    if(airborne){
      if(cart)cart.visible=true;
      people.visible=true;
      shadows[0].visible=shadows[1].visible=false;
    }else shadows[1].visible=!!cart;
    cable(s,people,cart,camera);
    if(preview){
      camera.position.set(34-96,g(34,88)+1.32,88-64);
      // Leave the left side for the title at both wide and narrow aspect ratios.
      const frame=Math.atan2(cover.y-88,cover.x-34)-Math.atan(.31*camera.aspect);
      camera.lookAt(34-96+3*cos(frame),g(cover.x,cover.y)+.83,88-64+3*sin(frame));
      light(camera,{x:35,y:89,yaw:-.84});
    }else if(airborne)light(camera,{...cable.cablePoint(s.rideHome.progress),yaw:Math.PI},t);
    else light(camera,s,t);
    station.visible=camera.position.distanceToSquared(station.position)<155**2;
    updateBuildings(camera);
    updateInteriors(camera,dt);
    showPrices(s,camera);
    showCrates(s);
    updateRoadside(camera);
    prepareForest(camera);
    const paper=showPaper(s.mapOpen,dt,t,camera.aspect);
    arms(dt,rider,speed,bob,t,camera.aspect,s.mapOpen&&!far&&!s.driving?paper:null);
    renderer.render(scene,camera);
  }
  draw.aim=createTreeAim(camera,trees,s);
  return draw;
}
