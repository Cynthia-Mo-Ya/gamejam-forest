import {furnishCabin} from './cabin.js';
import {wildlife} from './wildlife.js';
import {createPaper} from './paper.js';
import {driverView} from './cab.js';
import {logger} from './logger.js';
import {cutLog,stumpFrom,notch,woodChips,firewood} from './timber.js';
import {roadside} from './roadside.js';
export {surface} from './travel.js';
import {smooth,surface,onBridge} from './travel.js';
import {dressBuildings} from './carpentry.js';
import {weighStation} from './mill.js';
import {batchRigid} from './batch.js';
import {destinationLight} from './beacon.js';
import {dressShops} from './interiors.js';
import {createRoadshow} from './roadshow.js';
import {guardian} from './bears.js';
import {plantForest} from './forest.js';
import {sunlitValley} from './valley.js';
import * as T from './vendor/three.module.min.js';
import {tool,pet} from './props.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {showroom} from './fleet.js';
import {shopPhotos} from './shop-photos.js';
import {vehicleModel,placeCargo,displayFleet} from './vehicle-models.js';

const {cos,sin,PI,hypot}=Math;
function block(g,color,x,y,z,w,h,d) {
  const mesh=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.22*Math.min(w,h,d)),new T.MeshLambertMaterial({color}));
  mesh.position.set(x,y,z);g.add(mesh);return mesh;
}
export function makeWorld(canvas,layout,model,s,vehicles,bearAsset,playerAsset,pets){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.06,620);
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
  furnishCabin(scene,layout,g);
  const [west,north,east,south]=layout.buildings_minxy_maxxy.cabin;
  const lightTarget=destinationLight(scene,g);
  const updateInteriors=dressShops(scene,layout,g,pets);
  const roadshow=createRoadshow(scene,layout,g);
  const showAnimals=wildlife(scene,s,g);
  const player=logger(playerAsset),people=player.root;
  const showPaper=createPaper(camera,layout,layout.paperArt,player.color);
  const cab=driverView(camera);
  const logs=new Map();
  function log(kind='pine'){
    if(!logs.has(kind))logs.set(kind,cutLog(kind));
    return logs.get(kind).clone();
  }
  const held=new T.Group(),ghost=new T.Group();
  scene.add(people,held);camera.add(ghost);ghost.scale.setScalar(.34);ghost.position.set(.38,-.318,-.59);ghost.rotation.y=1.15;
  const base=new T.Group();camera.add(base);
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
  const weapon=new T.Group();player.grip.add(weapon);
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
  let toolLift=0,cart,partner,oldTool,oldRide,oldPet,phase=0,bag=[],spare=[],far=0,lookUp=0;

  const trunks=[],cuts=[],hitCounts=[],chips=woodChips(scene);
  const aim=new T.Vector3(),out=new T.Vector3();
  function draw(dt,controls,t,preview=false){
    if(oldTool!==s.axe){oldTool=s.axe;weapon.clear();weapon.add(batchRigid(tool(s.axe)));base.clear();base.add(batchRigid(tool(s.axe)));base.scale.setScalar(s.axe===1?.44:.69);
      base.children[0].traverse(o=>{o.castShadow=false});
      const hand=block(base,player.color,.018,-.064,.064,.213,.20,.15);hand.rotation.z=-.15;
      block(base,0x255c4d,.035,-.24,.085,.21,.24,.20);
      if(s.axe===1){
        const thumb=block(base,player.color,.095,.03,.096,.096,.19,.115);thumb.rotation.z=-.5;
        for(let i=0;i<3;i++)block(base,player.color,-.072,-.083+.052*i,.111,.133,.055,.077);
      }}
    if(oldRide!==(s.ride||1)){
      oldRide=s.ride||1;
      if(cart)scene.remove(cart);
      cart=vehicleModel(vehicles,oldRide);
      const [length,width]=({1:[.55,.17],3:[1.17,.36],4:[1.85,.93],5:[2.75,1.2],6:[4.6,1.62]})[oldRide];
      shadows[1].scale.set(length,width,1);
      bag=[];scene.add(cart);
    }
    if(oldPet!==s.pet){oldPet=s.pet;if(partner)scene.remove(partner);partner=s.pet?pet(s.pet):null;if(partner)scene.add(partner)}
    const speed=s.mapOpen?0:hypot(controls.forward||0,controls.right||0),bob=sin(phase)*Math.min(1,speed);
    phase+=dt*(s.running?15:10)*Math.min(1,speed);
    const c=cos(s.yaw),v=sin(s.yaw),truck=s.truck;
    lightTarget(s,t);
    roadshow.update(s,s.mapOpen?0:dt);showAnimals(t);
    const height=onBridge(truck.x,truck.y,layout)||truck.x>=220?0:-.035;
    spawn(cart,truck.x,truck.y,height);
    cart.userData.update(truck,s.mapOpen?0:dt,s.cargo.length);
    const roadPitch=Math.atan2(g(truck.x+cos(truck.yaw),truck.y+sin(truck.yaw))-g(truck.x-cos(truck.yaw),truck.y-sin(truck.yaw)),2);
    const bounce=s.driving?(truck.bounce||0):0;
    cart.position.y+=bounce*.14*Math.abs(sin(t*14));
    const bank=Math.atan2(g(truck.x+v,truck.y-c)-g(truck.x-v,truck.y+c),2);
    cart.rotation.set(bank,-truck.yaw,roadPitch+.042*bounce*sin(t*16),'YXZ');spawn(shadows[1],truck.x,truck.y,.065);
    shadows[1].rotation.set(-PI/2,-truck.yaw,0,'YXZ');
    showDisplay(s);
    const rack=(pool,parent,index,kind)=>{
      if(!pool[index]||pool[index].userData.kind!==kind){
        if(pool[index])parent.remove(pool[index]);
        const item=log(kind);item.userData.kind=kind;
        pool[index]=item;parent.add(item);
      }
      return pool[index];
    };
    s.cargo.forEach((log,i)=>{
      placeCargo(rack(bag,cart.userData.deck||cart,i,log.kind),cart,oldRide,i);
    });
    bag.forEach((m,i)=>m.visible=i<s.cargo.length);
    s.drops.forEach((d,i)=>{const o=rack(spare,scene,i,d.kind);spawn(o,d.x,d.y,.26);o.rotation.y=.5;});
    spare.forEach((m,i)=>m.visible=i<s.drops.length);
    update(preview?{x:34,y:88,trees:s.trees}:s,camera,t);
    trees.forEach((o,i)=>{
      if(!o)return;
      const tree=s.trees[i];
      if(!tree.hits&&!tree.cut&&!trunks[i]&&!hitCounts[i])return;
      if(tree.hits!==(hitCounts[i]||0)){
        if(tree.hits)chips.trigger(o.position,tree,s);
        hitCounts[i]=tree.hits;
        if(tree.hits&&!tree.cut){
          cuts[i]??=notch(tree,o.userData.near,s);
          cuts[i].amount.value=tree.hits;
        }else if(cuts[i]){
          cuts[i].remove();cuts[i]=null;
        }
      }
      if(tree.cut){
        if(!trunks[i]){trunks[i]=stumpFrom(tree,o.userData.near);spawn(trunks[i],tree.x,tree.y);scene.add(trunks[i]);tree.fall=0}
        tree.fall=Math.min(1,tree.fall+dt*1.6);
        const tilt=tree.fall**2*1.5;
        o.rotation.z=tilt;o.visible=tree.fall<1;
        const pivot=(.48+.088*sin(i*13))*o.userData.near.scale.y;
        o.position.copy(trunks[i].position);
        o.position.x+=pivot*sin(tilt);o.position.y+=pivot*(1-cos(tilt));
        trunks[i].visible=hypot(s.x-tree.x,s.y-tree.y)<58;
      }else{
        if(trunks[i]){o.position.copy(trunks[i].position);scene.remove(trunks[i]);trunks[i]=null}
        o.rotation.z=s.swing&&s.swingTree===i?sin(s.swing*24)*.037:0;
      }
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
      o.userData.animate(s.mapOpen?0:dt,b);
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
    // C overrides the current mode. A new chase or boarding starts elevated.
    const third=!!s.thirdPerson;
    const reveal=third?1:s.repelTime>0?smooth(s.repelTime/.17)*smooth((.72-s.repelTime)/.12):0;
    cart.visible=!s.driving||third;
    cab(s.driving&&!third&&!s.mapOpen&&oldRide>=5,truck,dt);
    far=reveal;
    if(far<.004)far=0;
    const z=g(s.x,s.y)+(s.air||0),dx=s.x-96,dz=s.y-64;
    people.visible=far>.23&&(!s.driving||oldRide<5);
    people.position.set(dx,z-.05,dz);
    people.rotation.set(0,PI/2-s.yaw,0,'YXZ');
    if(!s.mapOpen)player.animate(dt,s,speed);
    const lunge=sin(PI*s.dodge/.32);
    if(s.dodge>0){
      people.rotation.z+=.48*sin(s.dodgeYaw-s.yaw)*lunge;
      people.rotation.x+=.34*cos(s.dodgeYaw-s.yaw)*lunge;
      people.position.y+=.1*lunge;
    }
    if(s.repelTime>0){
      const a=1-s.repelTime/.72,force=sin(PI*a);
      people.rotation.y=PI/2-s.repelYaw+PI+(s.jeans===3?2*PI*a:0);
      people.rotation.x+=force*.45;
      people.position.y+=.22*force;
    }
    if(s.driving){
      const seat=cart.userData.seat||[0,.9,0];
      people.position.set(...seat);cart.localToWorld(people.position);if(oldRide!==1)people.position.y-=.64;
    }
    spawn(shadows[0],s.x,s.y,-.042);shadows[0].visible=!s.driving;
    if(s.carrying&&(!ghost.children.length||ghost.userData.kind!==s.carrying.kind)){
      ghost.userData.kind=s.carrying.kind;
      ghost.clear();held.clear();
      const timber=log(s.carrying.kind);held.add(timber);
      const carried=timber.clone();carried.traverse(o=>{o.castShadow=false});ghost.add(carried);
    }
    const carryingPose=!!s.carrying&&!s.swing;
    held.visible=carryingPose&&people.visible;
    if(held.visible){
      player.grip.getWorldPosition(held.position);
      held.position.y+=.19;
    }
    held.rotation.set(0,-s.yaw,.085+bob*.025,"YXZ");
    ghost.visible=carryingPose&&!third&&!s.driving&&!s.mapOpen;
    // Simulation owns the timer. Render the same normalized timeline for every
    // tool so slow tools visibly prepare before the .45 contact and fast ones
    // keep their compact, punchy motion.
    const swingDuration=Math.max(.01,Number(s.swingDuration)||.32);
    const cutPhase=s.swing>0?Math.max(0,Math.min(1,1-s.swing/swingDuration)):0;
    const swing=sin(Math.PI*cutPhase);
    const contact=Math.exp(-Math.pow((cutPhase-.45)/.13,2));
    const level=Math.max(1,Math.min(6,s.axe||1));
    const usingTool=s.toolTime>0||s.canCut&&!s.chase;
    toolLift+=((usingTool?1:0)-toolLift)*(1-Math.exp(-dt*(usingTool?21:7)));
    const side=[0,.018,.012,.015,-.018,.025,-.012][level];
    const reach=[0,.02,.11,.06,.13,.19,.17][level];
    // Keep every grip attached to Doudou's animated RightGrip socket.
    const wrist=[0,1.38,1.68,.86+.22*sin(cutPhase*PI*3),.96+.1*sin(cutPhase*PI*16),1.08,.85][level];
    weapon.position.set(0,0,0);
    weapon.rotation.set(-1.16-wrist*swing,.26+.16*swing,.22,'YXZ');
    weapon.visible=!s.driving&&!carryingPose&&toolLift>.28&&!s.repelTime;
    weapon.scale.setScalar(.69);
    weapon.children[0].userData.pose(cutPhase);
    if(!s.driving&&level===1){
      const angle=-(.35-.62*sin(PI*Math.min(1,cutPhase/.9)));
      weapon.position.set(-.083*cos(angle)+.153*sin(angle),.19-.083*sin(angle)-.153*cos(angle),-.026)
        .multiplyScalar(-weapon.scale.x).applyQuaternion(weapon.quaternion);
    }
    base.children[0].userData.pose(cutPhase);
    base.visible=!third&&!s.repelTime&&!carryingPose&&!s.driving&&!s.mapOpen&&toolLift>.015;
    base.position.set(Math.min(.49,camera.aspect*.337)-.255*swing+side,-.343+.126*swing+bob*.016-.78*(1-toolLift),-.684-.16*swing-reach*contact);
    if(level===2)base.rotation.set(-.82+1.44*contact-.14*s.air,.08,.33-.31*swing);
    else if(level===3)base.rotation.set(-.25-.25*swing-.14*s.air,.08,.30+.18*sin(cutPhase*PI*3.15));
    else if(level===4)base.rotation.set(-.30-.32*swing-.14*s.air,.08,.24+.09*sin(cutPhase*PI*16));
    else if(level===5)base.rotation.set(-.20-.45*swing-.14*s.air,.08,.16+.23*swing);
    else if(level===6)base.rotation.set(-.15-.36*swing-.14*s.air,.08,.10+.28*swing);
    else base.rotation.set(-.39-swing*.72-.14*s.air,.08,.19+swing*.58);
    if(s.running){base.position.x+=.043*bob;base.position.y-=.045; base.rotation.z+=.11*bob}
    if(s.air)base.position.y-=.007*s.vertical;
    const lookYaw=s.yaw+(s.driving?s.viewYaw||0:0),vx=cos(lookYaw),vz=sin(lookYaw);
    const orbitPitch=third?(s.pitch||0):0;
    const back=far*(s.driving?12.6:4.7)*(1+.47*orbitPitch);
    const lift=far*(s.driving?7.2:3.15)*(1-.87*orbitPitch);
    const eye=z+(s.driving?1.96:1.68+bob*(s.running?.061:.033)-.22*lunge);
    const pitch=(s.pitch||0)+(s.driving?roadPitch*.53-.09:0);
    camera.position.set(dx-back*vx,eye+lift,dz-back*vz);
    if(s.driving&&third){
      // Raise the boom when the player backs up a slope.
      camera.position.y=Math.max(camera.position.y,g(s.x-back*vx,s.y-back*vz)+4.5);
    }
    aim.set(dx+vx*4,eye+Math.tan(pitch)*4*(1-far)-far+orbitPitch*1.3,dz+vz*4);
    // Open the horizon a little while looking for a distant column. Do
    // not turn toward it: steering and route choice stay with the player.
    const checking=s.driving&&third&&s.beacon&&hypot(s.beacon.x-s.x,s.beacon.y-s.y)>30;
    lookUp+=((checking?1:0)-lookUp)*(1-Math.exp(-dt*7));
    aim.y+=4.1*lookUp;
    // Keep the third-person view below the cabin roof at spawn.
    if(far&&!s.driving&&s.x>west&&s.x<east&&s.y>north&&s.y<south){
      const boom=2.9*far,clamp=T.MathUtils.clamp;
      camera.position.set(clamp(s.x-boom*c,west+.4,east-.4)-96,
        Math.min(eye+.62*far,g(s.x,s.y)+2.6),clamp(s.y-boom*v,north+.4,south-.4)-64);
      aim.set(dx+c*(1-far),eye-.77*far+orbitPitch,dz+v*(1-far));
    }
    camera.lookAt(aim);
    if(!third&&!s.driving)camera.rotateZ(-.11*lunge*sin(s.dodgeYaw-s.yaw));
    if(far>.01){
      // Fade nearby trees out of the tilted tracking camera's sight line.
      trees.forEach((o,i)=>{
        if(!o||s.trees[i].cut)return;
        const q=out.copy(o.position).sub(people.position),along=-q.x*vx-q.z*vz;
        if(along>0&&along<back+2&&Math.abs(q.x*vz-q.z*vx)<2.15)o.visible=false;
      });
    }
    if(preview){
      camera.position.set(34-96,g(34,88)+1.55,88-64);
      camera.lookAt(37.2-96,1.5,83-64);
      base.visible=false;
      light(camera,{x:35,y:89,yaw:-.84});
    }else light(camera,s,t);
    station.visible=camera.position.distanceToSquared(station.position)<155**2;
    updateBuildings(camera);
    updateInteriors(camera,dt);
    updateRoadside(camera);
    prepareForest(camera);
    if(showPaper(s.mapOpen,dt,t,camera.aspect)){base.visible=false;ghost.visible=false}
    renderer.render(scene,camera);
  }
  draw.photo=shopPhotos(renderer,vehicles,pets);
  return draw;
}
