import {cutLog,stumpFrom,notch,woodChips,firewood} from './timber.js';
import {roadside} from './roadside.js';
export {surface} from './travel.js';
import {smooth,surface} from './travel.js';
import {dressBuildings} from './carpentry.js';
import {batchRigid} from './batch.js';
import {driverView} from './cab.js';
import {guardian} from './bears.js';
import {plantForest} from './forest.js';
import {sunlitValley} from './valley.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import * as T from './vendor/three.module.min.js';
import {tool, vehicle, pet} from './props.js';

const {cos,sin,PI,hypot}=Math;
function block(g,color,x,y,z,w,h,d) {
  const mesh=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.22*Math.min(w,h,d)),new T.MeshLambertMaterial({color}));
  mesh.position.set(x,y,z);g.add(mesh);return mesh;
}
function hero() {
  const g=new T.Group(),shirt=0xe25b30,blue=0x244d69,skin=0xe8a778;
  block(g,shirt,0,1.10,0,.62,.73,.4);
  block(g,blue,0,.77,-.12,.58,.22,.23);
  for (let i of [-1,1]) {
    block(g,blue,i*.17,.42,0,.26,.62,.29);
    block(g,0x46302b,i*.17,.13,.06,.29,.24,.43);
    block(g,shirt,i*.40,1.12,0,.19,.52,.27);
    block(g,skin,i*.40,.82,.04,.18,.19,.22);
    block(g,blue,i*.19,1.17,-.20,.075,.56,.05);
  }
  block(g,skin,0,1.65,0,.54,.52,.52);
  block(g,0x543128,0,1.73,-.18,.58,.39,.24);
  block(g,0x148784,0,1.96,0,.65,.24,.63);
  block(g,0x115d59,0,1.86,.39,.64,.07,.33);
  return g;
}
function label(text,primary) {
  const c=document.createElement('canvas'); c.width=384;c.height=96;
  const ctx=c.getContext('2d');ctx.beginPath();if(ctx.roundRect)ctx.roundRect(6,6,372,84,20);else ctx.rect(6,6,372,84);
  ctx.fillStyle=primary?'#f6af36':'#123c36eb';ctx.fill();
  ctx.fillStyle=primary?'#1e3028':'#fff4db';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold 46px "Microsoft YaHei",sans-serif';ctx.fillText(text,192,48);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  const m=new T.Sprite(new T.SpriteMaterial({map:tex,depthWrite:false,transparent:true}));
  m.scale.set(4.5,1.125,1);return m;
}
export function makeWorld(canvas,layout,model,s){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.04,280);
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
  const cab=driverView(camera);
  const logs=new Map();
  function log(kind='pine'){
    if(!logs.has(kind))logs.set(kind,cutLog(kind));
    return logs.get(kind).clone();
  }
  const people=batchRigid(hero()),held=new T.Group(),ghost=new T.Group();
  scene.add(people,held);camera.add(ghost);ghost.scale.setScalar(.34);ghost.position.set(.38,-.318,-.59);ghost.rotation.y=1.15;
  const base=new T.Group();camera.add(base);
  const spawn=(o,x,y,h=0)=>o.position.set(x-96,g(x,y)+h,y-64);
  const units=s.bears.map(b=>{
    names['Animal_'+b.id].visible=false;
    const obj=new T.Group(),bear=guardian(b.kind);
    // Merge rigid pieces only. Keep each original animated mesh and pivot.
    const moving=new Set([bear.children[1]]);
    for(const joint of bear.children){
      if(joint.isGroup&&joint.children.length===6){
        moving.add(joint.children[0]);moving.add(joint.children[1]);
      }
    }
    obj.add(batchRigid(bear,moving));scene.add(obj);return obj;
  });
  const telegraphs=units.map(()=>{
    const m=new T.Mesh(new T.RingGeometry(.91,1,48),new T.MeshBasicMaterial({color:0xff5430,transparent:true,opacity:.87,depthWrite:false,side:T.DoubleSide}));
    m.rotation.x=-PI/2;scene.add(m);return m;
  });
  const weapon=new T.Group();people.add(weapon);weapon.position.set(-.44,.95,.22);
  const light=sunlitValley(scene,layout,names,g,renderer);
  firewood(scene,names.Home_Firewood,log());
  const updateBuildings=dressBuildings(scene,layout,names);
  const updateRoadside=roadside(scene,layout,names,g);
  const {trees,update,prepareForest}=plantForest(scene,layout,names,g);
  const bees=s.bees.map(b=>names['Bees_'+String(b.index).padStart(3,'0')]);
  const beeHome=bees.map(o=>o.position.clone());
  const coinMat=new T.MeshBasicMaterial({color:0xffcf4d});
  const ring=new T.Mesh(new T.RingGeometry(.69,.74,48),coinMat);ring.rotation.x=-PI/2;scene.add(ring);
  const arrow=new T.Mesh(new T.ConeGeometry(.24,.43,5),coinMat);arrow.rotation.z=PI;scene.add(arrow);
  const shadows=[];
  const shade=document.createElement('canvas');shade.width=shade.height=96;
  const ctx=shade.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'white');gradient.addColorStop(.4,'#ffffffcc');gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const contact=new T.CanvasTexture(shade);
  for (let i=0;i<units.length+2;i++){
    const m=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:contact,color:0x221308,transparent:true,opacity:.62,depthWrite:false}));
    m.rotation.x=-PI/2;m.scale.set(i===0?.65:1.25,i===0?.45:.9,1);scene.add(m);shadows.push(m);
  }
  const cartLabel=label('我的车',true);cartLabel.scale.set(1.78,.45,1);scene.add(cartLabel);
  let cart,partner,oldTool,oldRide,oldPet,phase=0,bag=[],spare=[],far=0;

  const trunks=[],cuts=[],hitCounts=[],chips=woodChips(scene);
  const aim=new T.Vector3(),out=new T.Vector3();
  return function draw(dt,controls,t,preview=false){
    if(oldTool!==s.axe){oldTool=s.axe;weapon.clear();weapon.add(batchRigid(tool(s.axe)));base.clear();base.add(batchRigid(tool(s.axe)));base.scale.setScalar(s.axe===1?.44:.69);
      base.children[0].traverse(o=>{o.castShadow=false});
      const hand=block(base,0xd78350,.018,-.064,.064,.213,.20,.15);hand.rotation.z=-.15;
      block(base,0x255c4d,.035,-.24,.085,.21,.24,.20);
      if(s.axe===1){
        const thumb=block(base,0xf3ac72,.095,.03,.096,.096,.19,.115);thumb.rotation.z=-.5;
        for(let i=0;i<3;i++)block(base,0xe99660,-.072,-.083+.052*i,.111,.133,.055,.077);
      }}
    if(oldRide!==(s.ride||1)){
      oldRide=s.ride||1;if(cart)scene.remove(cart);cart=batchRigid(vehicle(oldRide));if(oldRide===5)cart.scale.setScalar(1.28);bag=[];scene.add(cart);
    }
    if(oldPet!==s.pet){oldPet=s.pet;if(partner)scene.remove(partner);partner=s.pet?pet(s.pet):null;if(partner)scene.add(partner)}
    const speed=hypot(controls.forward||0,controls.right||0),bob=sin(phase)*Math.min(1,speed);
    phase+=dt*10*speed;
    const c=cos(s.yaw),v=sin(s.yaw),truck=s.truck;
    const highlight=s.target??layout.nodes.E;
    spawn(ring,highlight.x,highlight.y,.10);spawn(arrow,highlight.x,highlight.y,2.7+.18*sin(3*t));
    const range=hypot(s.x-highlight.x,s.y-highlight.y);
    arrow.visible=range<34&&range>2.45;ring.visible=range<23&&range>1.8;
    spawn(cart,truck.x,truck.y,-.035);
    const roadPitch=Math.atan2(g(truck.x+cos(truck.yaw),truck.y+sin(truck.yaw))-g(truck.x-cos(truck.yaw),truck.y-sin(truck.yaw)),2);
    cart.rotation.set(0,-truck.yaw,roadPitch,'YXZ');spawn(shadows[1],truck.x,truck.y,.065);
    const toTruck=hypot(truck.x-s.x,truck.y-s.y);
    cartLabel.visible=!s.driving&&toTruck<32&&toTruck>3;
    spawn(cartLabel,truck.x,truck.y,2.74);
    const bed=cart.userData.bed||[-.6,.9,0];
    const rack=(pool,parent,index,kind)=>{
      if(!pool[index]||pool[index].userData.kind!==kind){
        if(pool[index])parent.remove(pool[index]);
        const item=log(kind);item.userData.kind=kind;
        pool[index]=item;parent.add(item);
      }
      return pool[index];
    };
    s.cargo.forEach((log,i)=>{
      const o=rack(bag,cart,i,log.kind);o.position.set(bed[0],bed[1]+.19+.34*Math.floor(i/2),bed[2]+(i%2?.22:-.22));o.scale.setScalar(.8);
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
        if(s.swing&&s.swingTree===i)o.rotation.z=sin(s.swing*24)*.037;
      }
    });
    chips.update(dt);
    units.forEach((o,i)=>{
      const b=s.bears[i],warning=telegraphs[i];
      o.visible=shadows[i+2].visible=b.visible&&hypot(s.x-b.x,s.y-b.y)<64;
      warning.visible=o.visible&&b.windup>0;
      if(!o.visible)return;
      spawn(o,b.x,b.y,-.035);spawn(shadows[i+2],b.x,b.y,.07);
      if(warning.visible){
        spawn(warning,b.x,b.y,.18);warning.scale.setScalar(3.5-.46*b.windup);
      }
      o.children[0].userData.animate(t+i*.67,b.walking,b.stun);
      const rear=b.windup||b.howl;
      o.rotation.set(rear?-.36:b.hit?-.49:0,PI/2-b.yaw,b.stun?.65:b.walking?.09*sin(t*11):.021*sin(t*2+i),'YXZ');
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
    // Calm exploration remains first-person. A bear chase opens a trailing
    // view unless the player chooses the cockpit-only chase setting.
    const striking=s.strikeYaw!==null&&s.swing>0;
    const autoChase=Boolean(s.chase&&!s.firstPersonChase);
    const third=s.repelTime>0||autoChase;
    const cockpit=s.driving&&oldRide>=5;
    const reveal=autoChase?1:third?smooth(s.repelTime/.31)*smooth((.72-s.repelTime)/.17):0;
    cart.visible=!s.driving||reveal>.4;
    cab(cockpit&&reveal<.1,truck,dt);
    far=reveal;
    if(far<.004)far=0;
    const z=g(s.x,s.y),dx=s.x-96,dz=s.y-64;
    people.visible=far>.23&&(!s.driving||oldRide<5);
    people.position.set(dx,z+.05+Math.abs(bob)*.12,dz);people.rotation.y=PI/2-(striking?s.strikeYaw:s.yaw);
    if(s.driving){
      const seat=cart.userData.seat||[0,.9,0];
      people.position.set(...seat);cart.localToWorld(people.position);people.position.y-=.64;
    }
    spawn(shadows[0],s.x,s.y,.057);shadows[0].visible=!s.driving;
    if(s.carrying&&(!ghost.children.length||ghost.userData.kind!==s.carrying.kind)){
      ghost.userData.kind=s.carrying.kind;
      ghost.clear();held.clear();
      const timber=log(s.carrying.kind);held.add(timber);
      const carried=timber.clone();carried.traverse(o=>{o.castShadow=false});ghost.add(carried);
    }
    held.visible=Boolean(s.carrying)&&people.visible;held.position.copy(people.position);held.position.y+=2.2;held.rotation.y=-s.yaw+PI/2;
    ghost.visible=!!s.carrying&&!third&&!s.driving;
    const swing=sin(Math.min(1,(s.swing||0)/.32)*PI);
    if(striking&&s.driving){
      if(weapon.parent!==scene)scene.add(weapon);
      weapon.position.set(dx,z+1.5,dz);
      weapon.rotation.set(.5+swing*.8,PI/2-s.strikeYaw,-.6+swing,'YXZ');
      weapon.translateZ(1.55+1.2*swing);
    }else{
      if(weapon.parent!==people)people.add(weapon);
      weapon.position.set(-.44,.95,.22);
      weapon.rotation.set(.28+1.32*swing,PI-.92*swing,-.5+.95*swing,'XYZ');
    }
    weapon.visible=(!s.driving&&!s.carrying)||striking;
    weapon.scale.setScalar(.9+.36*swing);
    weapon.children[0].userData.swing?.(swing);
    base.children[0].userData.swing?.(swing);
    base.visible=!third&&!s.carrying&&!s.driving;
    base.position.set(Math.min(.49,camera.aspect*.337)-.255*swing,-.343+.126*swing+bob*.016,-.684-.16*swing);
    base.rotation.set(-.39-swing*.87,.08,.19+swing*.87);
    const back=far*(s.driving?(autoChase?12.6:7.3):4.7),lift=far*(s.driving?(autoChase?7.2:3.6):3.15);
    const eye=z+(cockpit?1.96:1.68)+(s.driving?0:bob*.033);
    const pitch=(s.pitch||0)+(s.driving?roadPitch*.53-.09:0);
    camera.position.set(dx-back*c,eye+lift,dz-back*v);
    aim.set(dx+c*4,eye+Math.tan(pitch)*4*(1-far)-far,dz+v*4);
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
      cartLabel.visible=base.visible=arrow.visible=ring.visible=false;
      light(camera,{x:35,y:89,yaw:-.84});
    }else light(camera,s,t);
    updateBuildings(camera);
    updateRoadside(camera);
    prepareForest(camera);
    renderer.render(scene,camera);
  };
}
