import {effects} from '../gpu/effects.js';
import * as T from '../vendor/three.module.min.js';
import {batchRigid} from './batch.js';
import {atRear,gateAngle,gateStep,gates} from '../../packages/gameplay/tailgate.js';
import {scooterCarrier} from './town/scooter-rack.js';
import {board,deckHeight} from '../../packages/gameplay/fleet.ts';

const {PI,cos,sin}=Math;
const smooth=T.MathUtils.smoothstep;

// Angles are in the deck's local axes. Keep the rider upright on a board
// trick, with a separate pivot near the hips for a full-body rotation.
function flipDeck(model,id,t){
  const turn=smooth(t,.18,.75),angle=2*PI*turn;
  const lift=sin(PI*T.MathUtils.clamp((t-.1)/.73,0,1));
  const flick=sin(PI*turn);
  model.translateY(-.035-.09*lift);
  switch(id){
    case 'heel':
      model.translateZ(.095*flick);
      model.translateY(-.055*lift);
      model.rotateZ(.115*sin(angle));
      model.rotateX(2*angle);
      break;
    case 'shove':
      model.translateZ(-.16*flick);
      model.rotateY(-angle);
      model.rotateZ(.24*sin(angle));
      break;
    case 'tre':
      model.translateY(-.095*lift);
      model.rotateY(-angle);
      model.rotateZ(.16*flick);
      model.rotateX(-2*PI*smooth(t,.21,.72));
      break;
    case 'dolphin':
      // The nose sweeps forward, then down. Open up enough space for
      // the full length of the board to pass beneath the tucked feet.
      model.translateX(.28*flick);
      model.translateY(-.29*lift);
      model.rotateZ(-angle);
      break;
    case 'casper':
      // Stall upside down, then scoop the tail and flick back to grip.
      model.translateY(-.07*lift);
      model.rotateY(2*PI*smooth(t,.35,.75));
      model.rotateZ(-.18*flick);
      model.rotateX(-PI*(smooth(t,.18,.39)-smooth(t,.49,.75)));
      break;
    default:
      model.rotateX(-angle);
  }
  model.translateY(.035-deckHeight);
}
const cube=new T.BoxGeometry();
const steel=new T.MeshLambertMaterial({color:0x355761});
const timber=new T.MeshLambertMaterial({color:0xba7641});
const yellow=new T.MeshLambertMaterial({color:0xffb342});
const trikes=new WeakMap();
function carrier(vehicles,id){
  // Widen and batch the rack once. Only the pivots move per vehicle.
  if(id===4&&trikes.has(vehicles[id]))return trikes.get(vehicles[id]).clone();
  const cart=vehicles[id].clone(true);
  if(id===3)return cart.add(scooterCarrier());
  if(id!==4)return cart;
  const rack=new T.Group();
  rack.name='TimberRack';
  function beam(x,y,z,length,height,width,mat){
    const o=new T.Mesh(cube,mat);
    o.scale.set(length,height,width);o.position.set(x,y,z);rack.add(o);
  }
  // Widen only the stock box, leaving the front fork and wheel spacing
  // alone. Extend the floor back to the relocated hinge on steel skids.
  const gate=cart.getObjectByName('Tailgate'),panel=gates[4];
  const old=gate.position.x,start=(panel.x+old)/2,span=old-panel.x;
  const body=cart.getObjectByName('Trike');
  body.geometry=body.geometry.clone();
  const a=body.geometry.getAttribute('position');
  for(let i=0;i<a.count;i++){
    if(a.getX(i)<-.10&&a.getY(i)>.45&&Math.abs(a.getZ(i))<.66){
      a.setZ(i,a.getZ(i)*panel.width/.54);
    }
  }
  body.geometry.computeBoundingBox();body.geometry.computeBoundingSphere();
  gate.position.x=panel.x;gate.scale.z*=panel.width/.54;
  beam(start,.496,0,span,.08,2*panel.width,timber);
  for(const sign of [-1,1]){
    const side=sign*panel.width;
    beam(-1.51,.407,.44*sign,2.69,.11,.105,steel);
    for(const y of [.642,.835,1.073])beam(start,y,side,span,.155,.065,timber);
    for(const x of [panel.x+.045,start,old]){
      beam(x,.795,side,.072,.735,.09,steel);
      beam(x,.852,side*1.069,.052,.13,.012,yellow);
    }
  }
  batchRigid(rack);cart.add(rack);
  trikes.set(vehicles[id],cart);
  return cart.clone();
}

// Visible webbing follows the spring's live truck-space endpoints.
function webbing(cart){
  const band=new T.Group();
  band.name='CargoStrap';band.visible=false;
  cart.add(band);
  const up=new T.Vector3(0,1,0),p=new T.Vector3(),q=new T.Vector3();
  return points=>{
    band.visible=!!points;
    if(!points)return;
    for(let i=1;i<points.length;i++){
      let link=band.children[i-1];
      if(!link){link=new T.Mesh(cube,yellow);band.add(link)}
      p.copy(points[i-1]);q.copy(points[i]);
      link.position.addVectors(p,q).multiplyScalar(.5);
      link.scale.set(.08,p.distanceTo(q)+.015,.032);
      link.quaternion.setFromUnitVectors(up,q.sub(p).normalize());
    }
  };
}

export function vehicleModel(vehicles,id){
  const cart=carrier(vehicles,id);
  // Showroom bikes are parked with their bars turned. Line up the grips with
  // the seated rider's hands once the bike leaves the showroom.
  const handlebar=cart.getObjectByName('Handlebar');
  if(handlebar)handlebar.rotation.y=(id===3?34:24)*PI/180;
  cart.updateMatrixWorld(true);
  const wheels=[];
  cart.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=!o.material.transparent;
    if(o.name.startsWith('Wheel_'))wheels.push({part:o,radius:o.getWorldPosition(new T.Vector3()).y});
  });
  const anchor=name=>cart.getObjectByName(name)?.getWorldPosition(new T.Vector3()).toArray();
  const passengerSeat=anchor('PassengerSeat')||anchor('Pillion');
  let bed=anchor('Bed')||passengerSeat;
  const seat=anchor('Seat')||anchor('Stand');
  const trailer=cart.getObjectByName('Trailer');
  const gate=cart.getObjectByName('Tailgate');
  const strap=id===1?null:webbing(cart);
  if(bed&&trailer)bed[1]-=trailer.position.y;
  bed??=[0,.62,0];
  cart.userData={ride:id,seat,passengerSeat,bed,deck:trailer,
    update(truck,dt){
      for(const wheel of wheels)wheel.part.rotation.z-=truck.speed*dt/wheel.radius;
      if(trailer)trailer.rotation.y=truck.bend||0;
      if(gate)gate.rotation.z=gateAngle(truck.tailgate||0);
      strap?.(truck.strap);
    }
  };
  return cart;
}

// The board faces +X, the logger faces +Z. Share a single tilted stance so
// neither foot separates from the grip tape on a slope or during a jump.
export function riderBoard(scene,vehicles,ground,contact=null,roof=null){
  const model=vehicleModel(vehicles,board.id),wheelMotion={speed:0};
  model.scale.setScalar(board.scale);
  const shadow=new T.Mesh(new T.PlaneGeometry(1.46,.6),new T.MeshBasicMaterial({
    map:contact,color:0x271608,transparent:true,opacity:.72,depthWrite:false,
  }));
  shadow.name='Skateboard_Shadow';
  // A depth-tested marker disappears behind trees and buildings.
  const marker=new T.Mesh(new T.ConeGeometry(.19,.24,4),new T.MeshBasicMaterial({color:0x84f8e8}));
  const rim=new T.Mesh(marker.geometry,new T.MeshBasicMaterial({color:0x185c52,side:T.BackSide}));
  rim.scale.setScalar(1.32);
  marker.add(rim);
  marker.name='Skateboard_Marker';
  marker.rotation.x=PI;
  model.visible=shadow.visible=marker.visible=false;
  scene.add(model,shadow,marker);
  let phase=0;
  return (s,person,dt,viewer=s,instances=null)=>{
    const mounted=!!s.skating;
    const onboard=!!s.rideHome;
    shadow.visible=!onboard&&!mounted&&!!s.skateboard;
    marker.visible=false;
    model.visible=!onboard&&(mounted?person.visible:shadow.visible);
    if(!model.visible)return;
    const {x,y}=mounted?s:s.skateboard;
    const yaw=mounted?s.riderYaw:s.skateboard.yaw,c=cos(yaw)*.34,v=sin(yaw)*.34;
    const h=ground(x,y)+(mounted?s.air:0);
    const panel=mounted&&s.onRock&&roof?.panelAt(x,y,h);
    // Sample the same plane under both axles, including at the eaves.
    const slope=(dx,dz)=>{
      if(panel&&Math.abs(h-panel.top(x,y))<.1)
        return Math.atan2(panel.top(x+dx,y+dz)-panel.top(x-dx,y-dz),.68);
      if(mounted&&s.air)return 0;
      return T.MathUtils.clamp(Math.atan2(ground(x+dx,y+dz)-ground(x-dx,y-dz),.68),-.18,.18);
    };
    model.rotation.set(slope(v,-c),-yaw,slope(c,v),'YXZ');
    if(!mounted){
      // The rendered road sits 5.5 cm below the walking surface. A parked
      // board rests on its wheels, independently of the player's pose.
      model.position.set(x-96,h-.055,y-64);
      instances?.add(model);
      shadow.position.copy(model.position);
      shadow.position.y+=.012;
      shadow.quaternion.copy(model.quaternion);
      shadow.rotateX(-PI/2);
      const distance=viewer?Math.hypot(viewer.x-x,viewer.y-y):0;
      if(viewer&&!viewer.mapOpen&&distance>2.6&&distance<22){
        phase+=dt*3;
        marker.visible=true;
        marker.position.copy(model.position);
        marker.position.y+=.95+.055*sin(phase);
        marker.scale.setScalar(T.MathUtils.smoothstep(distance,2.6,3.5)*
          (1-T.MathUtils.smoothstep(distance,17,22))*(.7+.045*distance));
      }
      return;
    }
    model.position.set(x-96,h+deckHeight,y-64);
    const backflip=s.trick?.id==='backflip';
    if(backflip){
      model.translateY(.78);
      model.rotateZ(2*PI*smooth(s.flip,.055,.91));
      model.translateY(-.78);
    }
    person.position.copy(model.position);
    person.quaternion.copy(model.quaternion);
    person.rotateY(PI/2);
    if(s.flip&&!backflip)flipDeck(model,s.trick?.id,s.flip);
    else model.translateY(-deckHeight);
    wheelMotion.speed=s.skateSpeed*cos(s.skateYaw-yaw)/board.scale;
    model.userData.update(wheelMotion,dt);
    instances?.add(model);
    return model;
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
    const model=carrier(vehicles,id);
    // Lift the painted surfaces under the awning without changing the
    // material shared by the road model and the store thumbnails.
    model.traverse(o=>{
      if(!o.isMesh)return;
      if(o.material.transparent)return;
      o.castShadow=o.receiveShadow=true;
      if(!finishes.has(o.material)){
        const finish=o.material.clone();
        finish.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .24;');
        };
        finishes.set(o.material,effects?effects.showroom(finish):finish);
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
