import * as T from './vendor/three.module.min.js';
import {batchRigid} from './batch.js';
import {atRear,gateAngle,gateStep} from './tailgate.js';
import {board,deckHeight} from './fleet.js';

const {PI,cos,sin}=Math;
export function vehicleModel(vehicles,id){
  const cart=vehicles[id].clone(true);
  cart.updateMatrixWorld(true);
  const wheels=[];
  cart.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    if(o.name.startsWith('Wheel_'))wheels.push({part:o,radius:o.getWorldPosition(new T.Vector3()).y});
  });
  const anchor=name=>cart.getObjectByName(name)?.getWorldPosition(new T.Vector3()).toArray();
  let bed=anchor('Bed')||anchor('Pillion');
  const seat=anchor('Seat')||anchor('Stand');
  const trailer=cart.getObjectByName('Trailer');
  const gate=cart.getObjectByName('Tailgate');
  if(bed&&trailer)bed[1]-=trailer.position.y;
  if(!bed&&id===1){
    // Skateboard's rear column is a tiny but real tie-down: the normal cargo
    // placement path can therefore carry one log without a missing-anchor
    // exception when this showroom item becomes the active ride.
    const rack=new T.Group();rack.name='Skateboard_Cargo_Post';
    const wood=new T.MeshLambertMaterial({color:0x80502e});
    const post=new T.Mesh(new T.BoxGeometry(.09,.62,.09),wood);post.position.set(-.43,.31,0);rack.add(post);
    const bar=new T.Mesh(new T.BoxGeometry(.36,.08,.12),wood);bar.position.set(-.43,.59,0);rack.add(bar);
    cart.add(rack);bed=[-.28,.67,0];
  }
  bed??=[0,.62,0];
  cart.userData={seat,bed,deck:trailer,
    update(truck,dt){
      for(const wheel of wheels)wheel.part.rotation.z-=truck.speed*dt/wheel.radius;
      if(trailer)trailer.rotation.y=truck.bend||0;
      if(gate)gate.rotation.z=gateAngle(truck.tailgate||0);
    }
  };
  return cart;
}

// The board faces +X, the logger faces +Z. Share a single tilted stance so
// neither foot separates from the grip tape on a slope or during a jump.
export function riderBoard(scene,vehicles,ground){
  const model=vehicleModel(vehicles,board.id),wheelMotion={speed:0};
  // The active cargo board keeps its rear tie-down; the board beneath the
  // rider stays clear so a kickflip has no false collision surface.
  model.getObjectByName('Skateboard_Cargo_Post')?.removeFromParent();
  model.scale.setScalar(board.scale);
  model.visible=false;
  scene.add(model);
  return (s,person,dt)=>{
    model.visible=s.skating&&person.visible;
    if(!model.visible)return;
    const {x,y,riderYaw:yaw}=s,c=cos(yaw)*.34,v=sin(yaw)*.34;
    const slope=(dx,dz)=>s.air?0:T.MathUtils.clamp(
      Math.atan2(ground(x+dx,y+dz)-ground(x-dx,y-dz),.68),-.18,.18);
    model.rotation.set(slope(v,-c),-yaw,slope(c,v),'YXZ');
    person.position.set(x-96,ground(x,y)+s.air+deckHeight,y-64);
    person.quaternion.copy(model.quaternion);
    person.rotateY(PI/2);
    model.position.copy(person.position);
    // Flick the deck only, around its long axis just below the grip tape.
    // The feet clear the rails before the roll and catch them before landing.
    if(s.flip){
      const turn=T.MathUtils.smoothstep(s.flip,.18,.75);
      const gap=.09*sin(PI*T.MathUtils.clamp((s.flip-.1)/.73,0,1));
      model.translateY(-.035-gap);
      model.rotateX(-2*PI*turn);
      model.translateY(.035-deckHeight);
    }else model.translateY(-deckHeight);
    wheelMotion.speed=s.skateSpeed*cos(s.skateYaw-yaw)/board.scale;
    model.userData.update(wheelMotion,dt);
  };
}

// Painted corners mark each parking bay on the showroom floor.
export function displayFleet(scene,vehicles,stands,contact){
  const lot=new T.Group();
  lot.name='Garage_Forecourt';
  scene.add(lot);
  const cube=new T.BoxGeometry(),paint=new T.MeshLambertMaterial({color:0xffe3a0});
  function stripe(parent,x,z,w,d){
    const o=new T.Mesh(cube,paint);o.position.set(x,.003,z);
    o.scale.set(w,.007,d);o.receiveShadow=true;parent.add(o);
  }
  const shade=new T.MeshBasicMaterial({map:contact,color:0x291604,transparent:true,opacity:.69,depthWrite:false});
  const plane=new T.PlaneGeometry(1,1);
  const finishes=new Map(),panels=[];
  for(const stand of stands){
    const {id,x,y,yaw,length,width,offset}=stand;
    const base=new T.Group();lot.add(base);
    base.position.set(x-96,stand.base,y-64);base.rotation.y=-yaw;
    const model=vehicles[id].clone(true);
    // Lift the painted surfaces under the awning without changing the
    // material shared by the road model and the store thumbnails.
    model.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=o.receiveShadow=true;
      if(!finishes.has(o.material)){
        const finish=o.material.clone();
        finish.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .24;');
        };
        finishes.set(o.material,finish);
      }
      o.material=finishes.get(o.material);
    });
    base.add(model);
    const panel=model.getObjectByName('Tailgate');
    if(panel)panels.push({stand,panel,progress:0});
    const shadow=new T.Mesh(plane,shade);shadow.rotation.x=-PI/2;
    shadow.position.set(offset,.005,0);shadow.scale.set(length*1.33,width*1.85,1);base.add(shadow);
    const trim=new T.Group();base.add(trim);
    for(const end of [-1,1])for(const side of [-1,1]){
      const a=offset+end*(length/2+.16),b=side*(width/2+.19);
      stripe(trim,a-end*.20,b,.47,.07);
      stripe(trim,a,b-side*.16,.07,.26);
    }
    batchRigid(trim);
  }
  return (s,dt=0)=>{
    lot.visible=Math.hypot(s.x-stands[0].x,s.y-stands[0].y)<78;
    for(const door of panels){
      const {stand,panel}=door;
      door.progress=s.displayBeds?.[stand.id]?.tailgate??gateStep(door.progress,atRear(s,stand,stand.id),dt);
      panel.rotation.z=gateAngle(door.progress);
    }
  };
}
