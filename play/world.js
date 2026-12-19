import {createTreeAim} from './tree-aim.js';
import {logger} from './logger.js';
import {stumpHeight} from './harvest.js';
import {cutLog,stumpFrom,fallingCrown,notch,woodChips,firewood} from './timber.js';
import {roadside} from './roadside.js';
export {surface} from './travel.js';
import {smooth,surface,onBridge} from './travel.js';
import {dressBuildings} from './carpentry.js';
import {weighStation} from './mill.js';
import {createArms,viewLean} from './arms.js';
import {destinationLight} from './beacon.js';
import {dressShops} from './interiors.js';
import {createRoadshow} from './roadshow.js';
import {guardian} from './bears.js';
import {plantForest} from './forest.js';
import {sunlitValley} from './valley.js';
import * as T from './vendor/three.module.min.js';
import {pet} from './props.js';
import {showroom} from './fleet.js';
import {vehicleModel,vehiclePhotos,displayFleet} from './vehicle-models.js';

const {cos,sin,PI,hypot}=Math;
export function makeWorld(canvas,layout,model,s,vehicles,bearAsset,playerAsset,toolModels){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.04,620);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const mobile=matchMedia('(pointer:coarse)').matches;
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
    if(o.name.match(/^Vehicle_(RedLoaded|TealHalf|HandCart)_body$/))o.visible=false;
  });
  const lightTarget=destinationLight(scene,g);
  const updateInteriors=dressShops(scene,layout,g,toolModels);
  const roadshow=createRoadshow(scene,layout,g);
  const logs=new Map();
  function log(kind='pine'){
    if(!logs.has(kind))logs.set(kind,cutLog(kind));
    return logs.get(kind).clone();
  }
  const player=logger(playerAsset),people=player.root;
  const timberViews=new Map();
  scene.add(people);
  const arms=createArms(player,toolModels);
  const [west,north,east,south]=layout.buildings_minxy_maxxy.cabin;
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
  const bees=s.bees.map(b=>names['Bees_'+String(b.index).padStart(3,'0')]);
  const beeHome=bees.map(o=>o.position.clone());
  const shadows=[];
  const shade=document.createElement('canvas');shade.width=shade.height=96;
  const ctx=shade.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'white');gradient.addColorStop(.4,'#ffffffcc');gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const contact=new T.CanvasTexture(shade);
  const showDisplay=displayFleet(scene,vehicles,showroom(layout),contact);
  for (let i=0;i<units.length+2;i++){
    const m=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:contact,color:0x221308,transparent:true,opacity:.62,depthWrite:false}));
    m.rotation.x=-PI/2;m.scale.set(i===0?.65:1.25,i===0?.45:.9,1);scene.add(m);shadows.push(m);
  }
  let cart,partner,oldRide,oldPet,phase=0,far=0,lookUp=0;

  const stumps=[],crowns=[],cuts=[],hitCounts=[],chips=woodChips(scene);
  const aim=new T.Vector3(),out=new T.Vector3();
  function draw(dt,controls,t,preview=false){
    player.color.set(s.characterColor);
    if(oldRide!==(s.ride||1)){
      oldRide=s.ride||1;
      if(cart)scene.remove(cart);
      cart=vehicleModel(vehicles,oldRide);
      const [length,width]=({1:[.55,.17],3:[1.17,.36],4:[1.85,.93],5:[2.75,1.2],6:[4.6,1.62]})[oldRide];
      shadows[1].scale.set(length,width,1);
      scene.add(cart);
    }
    if(oldPet!==s.pet){oldPet=s.pet;if(partner)scene.remove(partner);partner=s.pet?pet(s.pet):null;if(partner)scene.add(partner)}
    const speed=s.autoMoving?1:hypot(controls.forward||0,controls.right||0),bob=sin(phase)*Math.min(1,speed);
    phase+=dt*(s.running?15:10)*Math.min(1,speed);
    const c=cos(s.yaw),v=sin(s.yaw),truck=s.truck;
    lightTarget(s,t);
    roadshow.update(s,dt);
    const height=onBridge(truck.x,truck.y,layout)||truck.x>=220?0:-.035;
    spawn(cart,truck.x,truck.y,height);
    cart.userData.update(truck,dt);
    const roadPitch=Math.atan2(g(truck.x+cos(truck.yaw),truck.y+sin(truck.yaw))-g(truck.x-cos(truck.yaw),truck.y-sin(truck.yaw)),2);
    cart.rotation.set(0,-truck.yaw,roadPitch,'YXZ');spawn(shadows[1],truck.x,truck.y,.065);
    shadows[1].rotation.set(-PI/2,-truck.yaw,0,'YXZ');
    showDisplay(s,dt);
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
    chips.update(dt);
    units.forEach((o,i)=>{
      const b=s.bears[i],warning=telegraphs[i];
      o.visible=shadows[i+2].visible=b.visible&&hypot(s.x-b.x,s.y-b.y)<64;
      warning.visible=o.visible&&b.windup>0;
      if(!o.visible)return;
      spawn(o,b.x,b.y,-.005);spawn(shadows[i+2],b.x,b.y,.07);
      if(warning.visible){
        spawn(warning,b.x,b.y,.18);warning.scale.setScalar(3.5-.46*b.windup);
      }
      o.userData.animate(dt,b);
      o.rotation.y=PI/2-b.yaw;
    });
    bees.forEach((o,i)=>{
      const b=s.bees[i];o.visible=b.active||!s.trees[b.index].cut;
      if(b.active)spawn(o,b.x,b.y,1.45);else o.position.copy(beeHome[i]);
      o.position.y+=.17*sin(t*4+i);o.rotation.y=t*(b.active?4:1.15);
    });
    if(partner){
      spawn(partner,s.x-v*1.2+c*.75,s.y+c*1.2+v*.75,Math.abs(bob)*.14);
      partner.rotation.y=PI/2-s.yaw;
    }
    // Driving always keeps the load and both verges in sight.
    const striking=s.strikeYaw!==null&&s.swing>0;
    const autoChase=s.driving||s.thirdPerson;
    const third=s.repelTime>0||autoChase;
    const reveal=autoChase?1:third?smooth(s.repelTime/.31)*smooth((.72-s.repelTime)/.17):0;
    cart.visible=!s.driving||reveal>.4;

    far=reveal;
    if(far<.004)far=0;
    const z=g(s.x,s.y)+(s.air||0),dx=s.x-96,dz=s.y-64;
    people.visible=!preview&&(!s.driving||oldRide<5||striking);
    people.position.set(dx,z-.05,dz);people.rotation.y=PI/2-(striking?s.strikeYaw:s.yaw);
    if(s.driving){
      const seat=cart.userData.seat||[0,.9,0];
      people.position.set(...seat);cart.localToWorld(people.position);if(oldRide!==1)people.position.y-=.64;
    }
    spawn(shadows[0],s.x,s.y,-.042);shadows[0].visible=!s.driving;
    arms(dt,s,speed,bob,t,camera.aspect);
    // A higher angle lets the driver see past the near sidewall while placing logs.
    const loading=s.driving||!s.thirdPerson?0:smooth((5-hypot(s.x-truck.x,s.y-truck.y))/2);
    const back=far*(s.driving?12.6:4.7-2*loading),lift=far*(s.driving?7.2:3.15+3.05*loading);
    const eye=z+(s.driving?1.96:1.31+.37*far+bob*(s.running?.061:.033));
    const pitch=(s.pitch||0)+(s.driving?roadPitch*.53-.09:0);
    const lean=s.driving?0:(1-far)*viewLean(pitch);
    camera.position.set(dx+(lean-back)*c,eye+lift,dz+(lean-back)*v);
    if(s.driving){
      // Raise the boom when the player backs up a slope.
      camera.position.y=Math.max(camera.position.y,g(s.x-back*c,s.y-back*v)+4.5);
    }
    aim.set(dx+c*(lean+4),eye+Math.tan(pitch)*4*(1-far)-far,dz+v*(lean+4));
    if(loading)aim.addScaledVector(out.set(c,0,v),-2.5*loading);
    // Open the horizon a little while looking for a distant column. Do
    // not turn toward it: steering and route choice stay with the player.
    const checking=s.driving&&s.beacon&&hypot(s.beacon.x-s.x,s.beacon.y-s.y)>30;
    lookUp+=((checking?1:0)-lookUp)*(1-Math.exp(-dt*7));
    aim.y+=4.1*lookUp;
    // Show the right wrist beside the body when walking. Keep the overhead
    // view for chases, vehicle handling and loading, and stay below the roof.
    if(far&&!s.driving){
      const inside=s.x>west&&s.x<east&&s.y>north&&s.y<south;
      if(third&&!s.chase&&!s.repelTime){
        const distance=inside?2.36:3.15;
        camera.position.lerp(out.set(dx-distance*c-1.35*v,eye+1.32,dz-distance*v+1.35*c),1-loading);
        aim.lerp(out.set(dx+c*1.6,eye-.52,dz+v*1.6),1-loading);
      }
      if(inside){
        camera.position.x=T.MathUtils.clamp(camera.position.x,west+.4-96,east-.4-96);
        camera.position.z=T.MathUtils.clamp(camera.position.z,north+.4-64,south-.4-64);
        camera.position.y=Math.min(camera.position.y,eye+.56*far,g(s.x,s.y)+2.6);
      }
    }
    camera.lookAt(aim);
    if(far>.01){
      // Fade nearby trees out of the tilted tracking camera's sight line.
      trees.forEach((o,i)=>{
        if(!o||s.trees[i].cut)return;
        const q=out.copy(o.position).sub(people.position),along=-q.x*c-q.z*v;
        if(along>0&&along<back+2&&Math.abs(q.x*v-q.z*c)<2.15)o.visible=false;
      });
    }
    if(preview){
      camera.position.set(34-96,g(34,88)+1.55,88-64);
      camera.lookAt(37.2-96,1.5,83-64);
      light(camera,{x:35,y:89,yaw:-.84});
    }else light(camera,s,t);
    station.visible=camera.position.distanceToSquared(station.position)<155**2;
    updateBuildings(camera);
    updateInteriors(camera);
    updateRoadside(camera);
    prepareForest(camera);
    renderer.render(scene,camera);
  }
  draw.aim=createTreeAim(camera,trees,s);
  draw.photo=vehiclePhotos(renderer,vehicles);
  return draw;
}
