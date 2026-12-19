import {carryTarget,logHalf as half} from './carry.js';
import {deckHeight} from './fleet.js';
import {Body,Box,Material,Cylinder,Heightfield,Quaternion,SAPBroadphase,Vec3,World} from './vendor/cannon-es.min.js';
import {stumpHeight} from './harvest.js';
import {surface} from './travel.js';
import {atRear,gates,gateAngle,gateStep,decks,truckDeck,truckPitch,truckBase} from './tailgate.js';

const {sin,cos,PI,abs,hypot}=Math;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const X=new Vec3(1,0,0),Y=new Vec3(0,1,0),Z=new Vec3(0,0,1);
const deckSurface=new Material({friction:0}),slidingWood=new Material({friction:1});
const sideways=new Quaternion().setFromAxisAngle(Z,-PI/2);
const step=1/90,playerGroup=2,playerRadius=.28;
export const fadeSeconds=1.65;

// Same local axes and dimensions as the GLBs in tools/vehicles.
// +X is the front of the truck. The deck, tailgate and rails have open air above them.
function truckBody(id=5){
  const body=new Body({type:Body.KINEMATIC,allowSleep:false});
  body.material=deckSurface;
  function box(x,y,z,w,h,d){
    body.addShape(new Box(new Vec3(w/2,h/2,d/2)),new Vec3(x,y,z));
  }
  const deck=decks[id],gate=gates[id];
  if(id===3){
    // Seat and pillion are separate from the tall handlebar and headlamp.
    box((deck.front+deck.rear)/2,deck.top-.2,0,deck.front-deck.rear,.4,deck.width*2);
    box((deck.front+deck.seatFront)/2,deck.seatTop-.23,0,deck.seatFront-deck.front,.46,deck.width*2);
    box(.51,.65,0,.48,1.18,.42);
    return body;
  }
  if(id===5){
    box(-.62,deck.top-.315,0,2.97,.63,1.81);
    box(1.39,1.07,0,1.08,1.86,1.8);
  }else{
    const first=deck.front,last=gate.x;
    box((first+last)/2,deck.top-.16,0,first-last,.32,gate.width*2);
    if(id===6)box(2.84,1.65,0,2.62,3.1,2.46);
    else box(.43,.52,0,1.06,1,.66);
  }
  const span=deck.front-gate.x,mid=gate.x+span/2,wall=deck.rail-deck.top;
  for(const side of [-1,1])box(mid,deck.top+wall/2,side*gate.width,span+.11,wall,.09);
  box(deck.front+.045,deck.top+wall/2,0,.09,wall,gate.width*2);
  // Always last so the same hinge updates both the shelf and the gate.
  box(0,0,0,.08,gate.length,gate.width*2-.06);
  return body;
}

function pivotGate(truck,progress,id=5){
  const gate=gates[id],deck=decks[id],offset=deck.lip-deck.hinge-.04,mid=gate.length/2;
  const i=truck.shapes.length-1,a=gateAngle(progress),c=cos(a),v=sin(a);
  truck.shapeOrientations[i].setFromAxisAngle(Z,a);
  truck.shapeOffsets[i].set(gate.x+offset*c-mid*v,deck.hinge+offset*v+mid*c,0);
  truck.updateBoundingRadius();
  truck.aabbNeedsUpdate=true;
}

// Measure the cylinder against the rotating inside face, in bed space.
// The gate is one shape of a kinematic truck: changing its angle alone
// neither wakes sleeping logs nor gives them a closing velocity.
function closeGate(truck,bodies,held,progress,id=5){
  let next=gateStep(progress,false,step);
  const gate=gates[id],hinge=gate.x,deck=decks[id],hingeHeight=deck.hinge,gateFace=deck.lip-hingeHeight;
  const inward=truck.quaternion.vmult(X);
  for(const [log,{body}] of bodies){
    if(body.position.distanceSquared(truck.position)>(3-hinge)**2)continue;
    const p=truck.pointToLocalFrame(body.position);
    const axis=truck.vectorToLocalFrame(body.quaternion.vmult(X));
    const support=d=>half*abs(d)+log.radius*Math.sqrt(Math.max(0,1-d*d));
    const length=support(axis.x),exposed=hinge+gateFace-(p.x-length);
    if(exposed<=0||p.x+length<=hinge||abs(p.z)>gate.width||
      p.y<deck.top||p.y-support(axis.y)>deck.rail)continue;
    function clearance(t){
      const a=gateAngle(t),c=cos(a),v=sin(a);
      const x=p.x-hinge,y=p.y-hingeHeight;
      const normal=axis.x*c+axis.y*v,tangent=axis.y*c-axis.x*v;
      // Only the portion over the panel can stop its rotation. A log
      // resting across the lip slopes down onto the lower bed beyond it.
      const along=y*c-x*v,margin=log.radius*Math.sqrt(Math.max(0,1-tangent*tangent));
      let end=normal>0?-half:half;
      if(abs(tangent)>1e-6){
        const lo=(-margin-along)/tangent,hi=(gate.length+margin-along)/tangent;
        end=clamp(end,Math.min(lo,hi),Math.max(lo,hi));
        if(abs(end)>half)return Infinity;
      }else if(along < -margin || along > gate.length+margin)return Infinity;
      return x*c+y*v-gateFace+end*normal-log.radius*Math.sqrt(Math.max(0,1-normal*normal));
    }
    const gap=clearance(next);
    if(gap>.01)continue;
    if(log===held){next=progress;continue}
    // Override static friction only for the sliding wood/deck pair, for
    // this solver step. Without slip the panel flips a long log upright.
    body.wakeUp();body.material=slidingWood;
    // Allow only a small compression per physics step. A blocked log
    // stalls the motor rather than letting the door sweep through it.
    if(gap<-.024){
      const before=clearance(progress);
      next=!Number.isFinite(before)||before<=-.024?progress:progress+(next-progress)*(before+.024)/(before-gap);
    }
    // Keep the panel low under a long overhang, then let the hinge rise
    // as the cut end clears. Only push along the truck's actual heading.
    next=Math.max(next,Math.min(progress,.86*Math.min(1,exposed/.32)));
    const deckVelocity=truck.getVelocityAtWorldPoint(body.position,new Vec3());
    const speed=body.velocity.dot(inward)-deckVelocity.dot(inward);
    const push=clamp(40*(Math.min(2.5,9*(exposed+.01))-speed),0,25);
    body.applyForce(inward.scale(body.mass*push));
  }
  return next;
}

export function logPhysics(layout,s,obstacles,cue){
  const ground=(x,y)=>surface(layout,x,y);
  const bodies=new Map(),tiles=new Set(),solids=new Map();
  let world,truck,player,accumulator=0,grip;
  // Display vehicles stay parked and never contribute to the loan
  // truck's cargo. Their panels share the same solver and render state.
  const displays=Object.values(s.displayBeds??{}).map(stand=>({stand,body:null}));
  function stepDisplays(dt){
    for(const {stand,body} of displays){
      const {id,tailgate}=stand;
      if(!gates[id])continue;
      const open=atRear(s,stand,id);
      if(!open&&!tailgate||open&&tailgate===1)continue;
      stand.tailgate=!open&&body&&bodies.size
        ?closeGate(body,bodies,s.carrying,tailgate,id):gateStep(tailgate,open,dt);
      if(body)pivotGate(body,stand.tailgate,id);
    }
  }
  function truckPose(){
    const {x,y,yaw}=s.truck;
    return {p:new Vec3(x,truckBase(layout,s.truck),y),
      q:new Quaternion().setFromEuler(0,-yaw,truckPitch(layout,s.truck),'YXZ')};
  }
  function syncVehicle(){
    const id=s.truck?.ride??5;
    if(!s.truck||truck?.ride===id)return;
    if(truck)world.removeBody(truck);
    truck=truckBody(id);
    truck.ride=id;
    if(gates[id])pivotGate(truck,s.truck.tailgate||0,id);
    const {p,q}=truckPose();
    truck.position.copy(p);truck.quaternion.copy(q);
    world.addBody(truck);
  }
  function canStow(){
    const t=s.truck;
    if(!grip||!s.carrying||!t||t.ride===5||s.cargo.length>=({3:2,4:3,6:6})[t.ride])return false;
    const behind=t.ride===6?4.6:1;
    return hypot(s.x-t.x+behind*cos(t.yaw),s.y-t.y+behind*sin(t.yaw))<3.7;
  }
  function stow(){
    if(!canStow())return false;
    const log=s.carrying;
    grip=null;s.carrying=null;
    s.cargo.push(log);secure(log,bodies.get(log));cue('load');
    return true;
  }
  function init(){
    world=new World({gravity:new Vec3(0,-9.81,0),allowSleep:true});
    world.solver.iterations=16;
    world.broadphase=new SAPBroadphase(world);
    Object.assign(world.defaultContactMaterial,{friction:.62,restitution:.04,contactEquationStiffness:1e7});
    syncVehicle();
    for(const display of displays){
      const {x,y,base,yaw,id,tailgate}=display.stand;
      const body=display.body=truckBody(id);
      body.position.set(x,base,y);
      body.quaternion.setFromAxisAngle(Y,-yaw);
      if(gates[id])pivotGate(body,tailgate,id);
      world.addBody(body);
    }
    player=new Body({type:Body.KINEMATIC,allowSleep:false,collisionFilterGroup:playerGroup,shape:new Cylinder(playerRadius,playerRadius,1.58,12)});
    player.position.set(s.x,ground(s.x,s.y)+s.air+.81,s.y);
    world.addBody(player);
  }

  // Only build terrain and obstacles in the neighbourhood of moving wood.
  function tile(x,z){
    const id=x+','+z;
    if(tiles.has(id))return;
    tiles.add(id);
    const data=Array.from({length:17},(_,i)=>Array.from({length:17},(_,j)=>ground(x+i,z+16-j)));
    const shape=new Heightfield(data,{elementSize:1});
    const floor=new Body({shape,position:new Vec3(x,0,z+16),quaternion:new Quaternion().setFromAxisAngle(X,-PI/2)});
    world.addBody(floor);
    for(let a=x;a<x+16;a+=4)for(let b=z;b<z+16;b+=4){
      for(const item of obstacles(a,b)){
        if(item.stand||solids.has(item)||item.tree?.cut||item.label==='NoParking')continue;
        const parts=[];
        for(const line of item.edges||[item]){
          const {ax,ay,dx,dy,r}=line;
          const cx=ax+dx/2,cz=ay+dy/2,len=hypot(dx,dy);
          const radius=item.tree?r*.83:Math.max(.07,r);
          const height=item.tree?6:Number.isFinite(item.hop)?item.hop:item.edges?3:1.1;
          const shape=len?new Box(new Vec3(len/2+radius,height/2+.15,radius)):new Cylinder(radius,radius,height+.3,10);
          const body=new Body({shape,position:new Vec3(cx,ground(cx,cz)+height/2-.15,cz),
            quaternion:new Quaternion().setFromAxisAngle(Y,-Math.atan2(dy,dx))});
          parts.push(body);world.addBody(body);
        }
        solids.set(item,parts);
      }
    }
  }
  function terrain(p){
    for(const x of [p.x-2,p.x+2])for(const z of [p.z-2,p.z+2])tile(16*Math.floor(x/16),16*Math.floor(z/16));
  }
  function fell(tree){
    if(!world)init();
    tree.cut=true;tree.hits=tree.wood.hp;
    for(const item of obstacles(tree.x,tree.y))if(item.tree===tree){
      for(const body of solids.get(item)||[])world.removeBody(body);
      solids.delete(item);
    }
    const radius=clamp((tree.scale||1)*tree.wood.radius,.19,.32);
    const log={integrity:100,kind:tree.kind,basePrice:tree.wood.value,radius,falling:true};
    const yaw=Math.atan2(tree.y-s.y,tree.x-s.x),axis=new Vec3(sin(yaw),0,-cos(yaw));
    const body=new Body({mass:14*(radius/.25)**2,linearDamping:.14,angularDamping:.55,
      sleepSpeedLimit:.14,sleepTimeLimit:.6});
    body.addShape(new Cylinder(radius,radius,2*half,14),new Vec3(),sideways);
    // The log starts above the cut. The stump stays put even after delivery.
    const height=stumpHeight(tree),soil=ground(tree.x,tree.y);
    world.addBody(new Body({shape:new Cylinder(radius*1.13,radius*1.35,height,14),
      position:new Vec3(tree.x,soil+height/2,tree.y)}));
    body.position.set(tree.x,soil+height+half+.018,tree.y);
    body.quaternion.setFromAxisAngle(Z,PI/2);
    axis.scale(1.6,body.angularVelocity);
    body.angularVelocity.cross(new Vec3(0,half,0),body.velocity);
    // Slide the cut end over the lip as the trunk tips away.
    body.velocity.x+=.62*cos(yaw);body.velocity.z+=.62*sin(yaw);
    terrain(body.position);
    world.addBody(body);
    const fall={log,age:0,fade:0};
    tree.fall=fall;
    bodies.set(log,{body,tree,fall});
    s.drops.push(log);
    sync(log,body);
  }
  function sync(log,b){
    log.x=b.position.x;log.y=b.position.z;log.height=b.position.y;
    log.rotation=b.quaternion.toArray();
    log.axis=b.quaternion.vmult(X);
  }
  function pick(log){
    const entry=bodies.get(log);
    if(!entry||log.falling)return false;
    const {body}=entry;
    untie(entry);
    // Ignore only the holder while pulling a log around their torso.
    // Other wood, terrain, obstacles and truck contacts stay dynamic.
    body.collisionFilterMask&=~playerGroup;
    body.wakeUp();
    const list=s.cargo.includes(log)?s.cargo:s.drops;
    list.splice(list.indexOf(log),1);
    s.carrying=log;
    // Pick up onto the right shoulder, even when looking down at the ground.
    const lookUp=!s.onBed&&s.pitch>.36;
    // A player already aiming up is placing wood. Preserve its existing
    // alignment (especially when lifting a stacked log from the truck).
    const angle=lookUp?Math.atan2(log.axis.z,log.axis.x)-(s.riderYaw??s.yaw):0;
    // Lift a ground log past the stump before drawing it back to the shoulder.
    // This changes only the force target. The cylinder still collides throughout.
    grip={origin:lookUp?null:body.position.clone(),age:0,angle,reach:0,lift:0,lookUp,auto:lookUp,previous:null,elapsed:0};
    return true;
  }
  function release(){
    if(!s.carrying)return;
    // A shoulder log can overlap the holder when it rolls off the rail.
    // Restore contact only once clear, without changing pose or momentum.
    bodies.get(s.carrying)?.body.wakeUp();
    s.drops.push(s.carrying);
    s.carrying=null;grip=null;
  }

  function holdTarget(log){
    const yaw=s.riderYaw??s.yaw,c=cos(yaw),v=sin(yaw);
    const {front,right,height}=carryTarget(grip,log.radius);
    const target=new Vec3(s.x+c*front-v*right,ground(s.x,s.y)+s.air+height+(s.skating?deckHeight:0),s.y+v*front+c*right);
    if(grip.origin&&grip.age<.26&&!grip.reach){
      const t=clamp((grip.age-.10)/.16,0,1),pull=t*t*(3-2*t);
      target.x=grip.origin.x+(target.x-grip.origin.x)*pull;
      target.z=grip.origin.z+(target.z-grip.origin.z)*pull;
    }
    return target;
  }
  // Getting on or off changes the rider's position in one frame. Move the
  // held body with the shoulder, without turning the step into a throw.
  function moveGrip(){
    const entry=bodies.get(s.carrying);
    if(!entry||!grip)return;
    const {body}=entry;
    grip.origin=null;
    grip.previous=holdTarget(s.carrying);
    grip.elapsed=0;
    body.position.copy(grip.previous);
    body.quaternion.setFromAxisAngle(Y,-(s.riderYaw+grip.angle));
    body.velocity.setZero();body.angularVelocity.setZero();
    body.aabbNeedsUpdate=true;
    body.wakeUp();
    sync(s.carrying,body);
  }
  // Match the moving target's velocity as well as its position. Apply
  // bounded forces. The solver still resolves contacts with the world.
  function pull(b,target,velocity){
    const f=target.vsub(b.position).scale(300);
    f.addScaledVector(31,velocity.vsub(b.velocity),f);
    f.y+=9.81;
    f.scale(b.mass*Math.min(1,95/Math.max(1,f.length())),f);
    b.applyForce(f);
    const angle=(s.riderYaw??s.yaw)+grip.angle;
    const axis=b.quaternion.vmult(X),desired=new Vec3(cos(angle),0,sin(angle));
    // The cylinder has two equivalent ends. Turn via the nearer end even
    // if the original trunk fell directly away from the facing direction.
    const error=axis.cross(desired);
    const torque=error.scale(axis.dot(desired)<0?-185:185);
    torque.addScaledVector(-23,b.angularVelocity,torque);
    // Suppress axial spin without amplifying it through the small axial inertia.
    torque.addScaledVector(-.91*torque.dot(axis),axis,torque);
    torque.scale(.5*b.mass,b.torque);
  }
  function moveTruck(to,n){
    to.p.vsub(truck.position,truck.velocity);
    truck.velocity.scale(1/(n*step),truck.velocity);
    const rotation=to.q.mult(truck.quaternion.conjugate());
    const scale=(rotation.w<0?-2:2)/(n*step);
    truck.angularVelocity.set(rotation.x*scale,rotation.y*scale,rotation.z*scale);
    if(truck.velocity.length()>32){
      truck.position.copy(to.p);truck.quaternion.copy(to.q);
      truck.velocity.setZero();truck.angularVelocity.setZero();
    }
    truck.aabbNeedsUpdate=true;
  }
  function movePlayer(n){
    player.collisionFilterMask=s.driving?0:-1;
    if(s.driving)return;
    const target=new Vec3(s.x,ground(s.x,s.y)+s.air+.81+(s.skating?deckHeight:0),s.y);
    target.vsub(player.position,player.velocity);
    player.velocity.scale(1/(step*n),player.velocity);
    if(player.velocity.length()>12){
      player.position.copy(target);player.velocity.setZero();player.aabbNeedsUpdate=true;
    }
  }
  // Once the log has physically settled in the bed, straps carry it with
  // the chassis. A pickup or a bear impact restores the very same rigid body.
  function untie(entry){
    if(!entry.tied)return;
    const b=entry.body;
    b.type=Body.DYNAMIC;
    b.collisionFilterMask=-1;
    b.updateMassProperties();b.wakeUp();entry.tied=false;
    // A picked-up log gets a fresh physical placement next time.
    delete entry.anchor;
  }
  function secure(log,entry){
    const {body}=entry;
    if(!entry.tied){
      entry.tied=true;
      body.type=Body.KINEMATIC;body.collisionFilterMask=0;
      body.velocity.setZero();body.angularVelocity.setZero();
      body.updateMassProperties();
    }
    // Auto-loaded wood keeps the physical position produced by the tailgate
    // instead of snapping to an artificial centre stack.  It is still
    // kinematic while driving, so ordinary bumps cannot shake it loose.
    if(entry.anchor){
      const {p,q}=truckPose();
      q.vmult(entry.anchor.position,body.position);
      body.position.vadd(p,body.position);
      q.mult(entry.anchor.rotation,body.quaternion);
      body.aabbNeedsUpdate=true;
      sync(log,body);
      return;
    }
    const i=s.cargo.indexOf(log),r=log.radius;
    const [x,h,z]=s.truck.ride===6?[-3.8,1.55+Math.floor(i/3)*.62,(i%3-1)*.66]:
      s.truck.ride===4?[-.73,.79,(i-1)*.56]:
      s.truck.ride===3?[-.68,1.04+i*.57,0]:
      s.truck.ride===1?[-.28,.66,0]:
      [-.62,1.03+(i===2?.57:0),[.38,-.38,0][i]||0];
    const {p,q}=truckPose();
    q.vmult(new Vec3(x,h+r,z),body.position);
    body.position.vadd(p,body.position);body.quaternion.copy(q);
    body.aabbNeedsUpdate=true;
    sync(log,body);
  }
  function nextDay(){
    // Remove old stumps and loose wood but retain unsold cargo and its bodies.
    const held=s.carrying,retained=[...s.cargo,held].filter(Boolean);
    const keep=retained.map(log=>[log,bodies.get(log)]).filter(([,e])=>e);
    const handle=grip;
    s.drops.length=0;
    bodies.clear();tiles.clear();solids.clear();accumulator=0;
    world=truck=player=null;
    for(const tree of s.trees)Object.assign(tree,{cut:false,hits:0,marks:[],fall:null});
    if(!keep.length)return;
    init();
    for(const [log,entry] of keep){
      const {body}=entry;
      entry.fall=null;
      body.world=null;
      world.addBody(body);bodies.set(log,entry);
      if(log===held){
        body.position.set(s.x,ground(s.x,s.y)+1.5,s.y+.45);
        body.velocity.setZero();body.angularVelocity.setZero();
        grip=handle;
        if(grip)Object.assign(grip,{origin:null,feed:null,previous:null});
        sync(log,body);
      }else secure(log,entry);
    }
  }
  function tick(dt,c){
    if(world)syncVehicle();
    const id=s.truck?.ride??5;
    const before=s.truck?.tailgate||0;
    const open=s.truck&&atRear(s,s.truck,s.truck.ride??5);
    if(s.truck)s.truck.tailgate=gates[id]?gateStep(before,open,dt):0;
    const gateChanged=truck&&before!==s.truck.tailgate;
    if(!world||!bodies.size)stepDisplays(dt);
    if(!world)return;
    if(!bodies.size){
      if(gateChanged)pivotGate(truck,s.truck.tailgate,id);
      return;
    }
    for(const log of s.cargo){
      const entry=bodies.get(log);
      if(entry&&(s.driving||entry.tied))secure(log,entry);
    }
    for(const log of s.drops){
      if(!log.ejected)continue;
      log.ejected=false;
      const entry=bodies.get(log);
      if(!entry)continue;
      untie(entry);
      const b=entry.body,{yaw}=s.truck;
      b.position.y+=.7;
      b.velocity.set(-3*cos(yaw),2,-3*sin(yaw));
      b.angularVelocity.set(0,.64,0);
    }
    const closing=!open&&before>0;
    if(closing)s.truck.tailgate=before;
    const picked=bodies.get(s.carrying);
    if(picked&&grip){
      grip.elapsed+=dt;grip.age+=dt;
      // Looking down or leveling the camera after pickup leaves the log
      // on the shoulder. A deliberate look up extends it, even on touch.
      const lookUp=!s.onBed&&s.pitch>.36,manual=c.rotate||c.twist||c.lift||c.reach;
      if(lookUp&&!grip.lookUp&&!manual)grip.auto=true;
      grip.lookUp=lookUp;
      if(manual)grip.auto=false;
      if(grip.auto){
        const aim=clamp((s.pitch-.36)/.39,0,1);
        grip.reach=.75*aim;
        grip.lift=.32*aim;
        if(!lookUp){grip.auto=false;grip.lift=grip.reach=0}
      }
      grip.angle+=(c.twist||0)*dt*1.65+(c.rotate?PI/4:0);
      grip.lift+=(c.lift||0)*dt*.84;
      if(grip.reach>0&&c.reach<=-grip.reach)grip.lift=grip.angle=0;
      grip.reach+=c.reach||0;
    }
    for(const [log,{body}] of bodies){
      if(log!==s.carrying&&!s.drops.includes(log)&&!s.cargo.includes(log)){
        world.removeBody(body);bodies.delete(log);
      }else if(body.sleepState!==Body.SLEEPING)terrain(body.position);
    }
    accumulator+=dt;
    const count=Math.floor(accumulator/step);
    if(!count){
      if(gateChanged)pivotGate(truck,s.truck.tailgate,id);
      return;
    }
    accumulator-=count*step;
    const to=truck&&truckPose();
    let target,velocity,point;
    if(picked&&grip){
      target=holdTarget(s.carrying);
      velocity=target.vsub(grip.previous||target).scale(1/grip.elapsed);
      grip.previous=target;
      grip.elapsed=0;
      const speed=velocity.length();
      const limit=s.skating?14:9;
      if(speed>limit)velocity.scale(limit/speed,velocity);
      point=new Vec3();
    }
    for(let i=0;i<count;i++){
      stepDisplays(step);
      if(truck)moveTruck(to,count-i);
      if(closing){
        if(s.truck.tailgate>0){
          s.truck.tailgate=closeGate(truck,bodies,s.carrying,s.truck.tailgate,id);
          pivotGate(truck,s.truck.tailgate,id);
        }
      }else if(gateChanged)pivotGate(truck,before+(s.truck.tailgate-before)*(i+1)/count,id);
      movePlayer(count-i);
      if(picked&&grip){
        // The player has already stepped to the end of this render frame.
        target.addScaledVector(-((count-i-.5)*step+accumulator),velocity,point);
        pull(picked.body,point,velocity);
      }
      world.step(step);
      // Rolling resistance from rough bark acts only at a supporting contact.
      for(const {body} of bodies.values()){
        if(body.material===slidingWood)body.material=null;
        if(body===picked?.body||body.sleepState===Body.SLEEPING)continue;
        if(!world.contacts.some(pair=>(pair.bi===body||pair.bj===body)&&abs(pair.ni.y)>.5))continue;
        const axis=body.quaternion.vmult(X),spin=axis.dot(body.angularVelocity);
        body.angularVelocity.addScaledVector(-clamp(spin,-step*14,step*14),axis,body.angularVelocity);
      }
    }
    for(const [log,entry] of bodies){
      const {body,fall,tree}=entry;
      sync(log,body);
      if(fall){
        fall.age+=count*step;
        if(log.falling&&fall.age>.28){
          // Test the actual contacts so an uphill trunk can land at an angle.
          const touching=world.contacts.some(pair=>(pair.bi===body||pair.bj===body)&&abs(pair.ni.y)>.4);
          if((touching&&(abs(log.axis.y)<.16||body.angularVelocity.length()<.9))||fall.age>2.4)log.falling=false;
        }
        if(!log.falling){
          fall.pose??={...log};
          fall.fade=clamp(fall.fade+count*step/fadeSeconds,0,1);
        }
        if(fall.fade===1){tree.fall=null;entry.fall=null}
      }
      if(log===s.carrying||log.falling||entry.tied)continue;
      if(!(body.collisionFilterMask&playerGroup)){
        const dx=s.x-log.x,dz=s.y-log.y,{x,z}=log.axis;
        const along=clamp((dx*x+dz*z)/(x*x+z*z||1),-half,half);
        if(s.driving||hypot(dx-x*along,dz-z*along)>playerRadius+log.radius+.08)
          body.collisionFilterMask|=playerGroup;
      }
      if(!truck||id!==5)continue;
      const local=truck.pointToLocalFrame(body.position),loaded=s.cargo.includes(log);
      const inside=abs(local.x+.62)<1.42&&abs(local.z)<.83&&local.y>.78&&local.y<truckDeck.rail+log.radius;
      // The closing tailgate must finish physically pushing a half-loaded
      // log into the bed before it becomes strapped cargo.  Otherwise it
      // snaps to the fixed stack position and can tunnel through a jam.
      if((open||s.truck.tailgate<=.01)&&s.cargo.length<3&&!loaded&&inside&&local.y<truckDeck.rail&&abs(log.axis.y)<.47&&abs(body.velocity.y-truck.velocity.y)<.55&&
        world.contacts.some(pair=>{
          const other=pair.bi===body?pair.bj:pair.bj===body?pair.bi:null;
          // A third log can be supported between two nearly vertical flanks.
          return other===truck?abs(pair.ni.y)>.5:
            abs(pair.ni.y)>.08&&s.cargo.some(d=>bodies.get(d)?.body===other);
        })){
        // Keep the actual resting pose as a vehicle-relative anchor.  The
        // load is secured only after the gate is open or fully closed.
        entry.anchor={position:truck.pointToLocalFrame(body.position),rotation:truck.quaternion.conjugate().mult(body.quaternion)};
        s.drops.splice(s.drops.indexOf(log),1);
        s.cargo.push(log);cue('load');
      }else if(loaded&&!inside){
        secure(log,entry);
      }
    }
  }
  function reset(){
    bodies.clear();tiles.clear();solids.clear();world=truck=player=grip=null;accumulator=0;
    for(const d of displays){d.body=null;d.stand.tailgate=0}
    if(s.truck)s.truck.tailgate=0;
    s.drops.length=s.cargo.length=0;s.carrying=null;
    for(const tree of s.trees)Object.assign(tree,{cut:false,hits:0,marks:[],fall:null});
  }
  return {fell,tick,pick,release,moveGrip,reset,nextDay,canStow,stow};
}
