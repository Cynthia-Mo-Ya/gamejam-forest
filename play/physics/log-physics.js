import {northLimit} from '../rules/north-cave.js';
import {carryTarget,logHalf as half} from '../rules/carry.js';
import {flightLimit,logTarget,throwPreview,throwVelocity} from './log-throw.js';
import {cargoPhysics,woodMass} from './cargo.js';
import {onRug,lockedStake} from '../rules/casino.js';
import {deckHeight} from '../rules/fleet.js';
import {Body,Box,Material,Cylinder,Heightfield,Quaternion,Vec3} from '../vendor/cannon-es.min.js';
import {World} from './cannon-fallback.js';
import {canFell,fellingPreview,stumpTop} from '../rules/harvest.js';
import {occupied,regrowthDelay} from '../rules/regrowth.js';
import {surface,waterLevel} from '../rules/travel.js';
import {atRear,gates,gateAngle,gateStep,decks,scooterRails,truckPitch,truckBase} from '../rules/tailgate.js';

const {sin,cos,PI,abs,hypot}=Math;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const X=new Vec3(1,0,0),Y=new Vec3(0,1,0),Z=new Vec3(0,0,1);
const deckSurface=new Material({friction:0}),slidingWood=new Material({friction:1});
const sideways=new Quaternion().setFromAxisAngle(Z,-PI/2);
const step=1/90,playerGroup=2,playerRadius=.28,edgePadding=.07;
export const fadeSeconds=1.65;

// All ground tiles use unit samples and the same -90° rotation about X.
// A stock Heightfield reports infinite bounds, so every previously visited
// tile used to be tested against every step of a throw, even across the map.
class GroundTile extends Heightfield{
  calculateWorldAABB(p,_rotation,lower,upper){
    // Cover both the Rapier triangles and Cannon's pillars below them.
    // Keep seam points inside both tiles after f32 conversion.
    const pad=.001;
    lower.set(p.x-pad,p.y+Math.min(0,2*this.minValue)-1-pad,p.z-(this.data[0].length-1)-pad);
    upper.set(p.x+this.data.length-1+pad,p.y+this.maxValue+pad,p.z+pad);
  }
}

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
    for(const shape of scooterRails)box(...shape);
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

export function logPhysics(layout,s,obstacles,cue,PhysicsWorld=World,onLogHit,clearForLog=()=>true){
  const ground=(x,y)=>surface(layout,x,y);
  const width=layout.width??192,height=layout.height??128;
  const bodies=new Map(),tiles=new Map(),solids=new Map(),stumps=new Map();
  let deckReady=s.treeBridge?.phase==='open';
  let world,truck,player,accumulator=0,grip,trace;
  const casinoDoor=layout.nodes?.Z;
  const cargo=cargoPhysics(s,bodies,ground,cue);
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
    const q=new Quaternion().setFromEuler(s.truck.lean||0,-yaw,truckPitch(layout,s.truck),'YXZ');
    if(s.truck.ride===6){
      const bend=s.truck.bend||0;
      q.mult(new Quaternion().setFromAxisAngle(Y,bend),q);
      // The cargo deck rotates about the kingpin. Counter-rotate just
      // the tractor collision box so it still follows the driver's cab.
      truck.shapeOrientations[1].setFromAxisAngle(Y,-bend);
      truck.shapeOffsets[1].set(2.84*cos(bend),1.65,2.84*sin(bend));
    }
    return {p:new Vec3(x,truckBase(layout,s.truck),y),q};
  }
  function syncVehicle(){
    const id=s.truck?.ride??5;
    if(truck?.ride===id&&s.truck)return;
    if(truck){world.removeBody(truck);truck=null;cargo.reset()}
    if(!s.truck)return;
    truck=truckBody(id);
    truck.ride=id;
    if(gates[id])pivotGate(truck,s.truck.tailgate||0,id);
    const {p,q}=truckPose();
    truck.position.copy(p);truck.quaternion.copy(q);
    truck.target={p,q};
    world.addBody(truck);
  }
  // Build the compound parking displays without starting simulation. Read
  // their pose and tailgate at activation, even if the player moved meanwhile.
  function prepare(){
    if(world)return;
    for(const d of displays)d.body??=truckBody(d.stand.id);
  }
  function init(){
    world=new PhysicsWorld({gravity:new Vec3(0,-9.81,0),allowSleep:true});
    syncVehicle();
    for(const display of displays){
      const {x,y,base,yaw,id,tailgate}=display.stand;
      const body=display.body??=truckBody(id);
      body.position.set(x,base,y);
      body.quaternion.setFromAxisAngle(Y,-yaw);
      if(gates[id])pivotGate(body,tailgate,id);
      world.addBody(body);
    }
    player=new Body({type:Body.KINEMATIC,allowSleep:false,collisionFilterGroup:playerGroup,shape:new Cylinder(playerRadius,playerRadius,1.58,12)});
    player.position.set(s.x,ground(s.x,s.y)+s.air+.81,s.y);
    world.addBody(player);
    trace=throwPreview(world,terrain,step,findTarget);
  }

  // Only build terrain and obstacles in the neighbourhood of moving wood.
  // During a wind-up these bodies stay outside the world. At impact recheck
  // live obstacles and register them in the usual order (including in LAN).
  const floors=new Map(),partsByItem=new Map(),cutShapes=new Map();
  function shapesFor(tree){
    const radius=clamp((tree.scale||1)*tree.wood.radius,.19,.32),height=stumpTop(tree);
    return {radius,height,log:new Cylinder(radius,radius,2*half,14),
      stump:new Cylinder(radius*1.13,radius*1.35,height,14)};
  }
  const previewTerrain=fellingPreview(tree=>{
    cutShapes.set(tree,shapesFor(tree));
    terrain({x:tree.x,z:tree.y},2,true);
  },()=>{
    floors.clear();partsByItem.clear();cutShapes.clear();
  });
  function floorBody(x,z){
    const data=Array.from({length:17},(_,i)=>Array.from({length:17},(_,j)=>ground(x+i,z+16-j)));
    const shape=new GroundTile(data,{elementSize:1});
    return new Body({shape,position:new Vec3(x,0,z+16),quaternion:new Quaternion().setFromAxisAngle(X,-PI/2)});
  }
  function tile(x,z,preview=false){
    const id=x+','+z;
    if(tiles.has(id)||preview&&floors.has(id))return;
    const floor=floors.get(id)??floorBody(x,z);
    if(preview)floors.set(id,floor);
    else{
      floors.delete(id);
      tiles.set(id,{x,z,floor});
      world.addBody(floor);
    }
    for(let a=x;a<x+16;a+=4)for(let b=z;b<z+16;b+=4){
      for(const item of obstacles(a,b))addSolid(item,preview);
    }
  }
  function addSolid(item,preview=false){
    if(item.stand||solids.has(item)||item.tree?.cut||item.label==='NoParking'||
      item.label==='Standing_Cedar'&&deckReady)return;
    const parts=partsByItem.get(item)??makeParts(item);
    if(preview){partsByItem.set(item,parts);return}
    partsByItem.delete(item);
    for(const body of parts)world.addBody(body);
    solids.set(item,parts);
  }
  function makeParts(item){
    // A timber dropped across a tabletop needs the full top surface, not
    // four narrow strips around the perimeter. These fixtures are axis-aligned.
    if((item.axisAligned||item.cylinder)&&Number.isFinite(item.hop)){
      const {x0,x1,y0,y1,hop}=item,x=(x0+x1)/2,y=(y0+y1)/2;
      const roll=item.cylinder;
      const body=roll?PhysicsWorld.obstacle({
        radius:roll.radius,height:2*roll.length,sides:24,
        position:new Vec3(x,roll.center,y),
        quaternion:new Quaternion().setFromAxisAngle(Y,-roll.yaw).mult(
          new Quaternion().setFromAxisAngle(X,PI/2-Math.atan(roll.rise)))
      }):PhysicsWorld.obstacle({
        box:new Vec3((x1-x0)/2,hop/2,(y1-y0)/2),
        position:new Vec3(x,ground(x,y)+hop/2,y)
      });
      return [body];
    }
    const parts=[];
    for(const line of item.edges||[item]){
      const {ax,ay,dx,dy,r}=line;
      const cx=ax+dx/2,cz=ay+dy/2,len=hypot(dx,dy);
      const radius=item.tree?r*.83:Math.max(edgePadding,r);
      const height=item.tree?6:Number.isFinite(item.hop)?item.hop:(item.edges||item.label==='Wall')?3:1.1;
      const shape=len?{box:new Vec3(len/2+radius,height/2+.15,radius)}:{radius,height:height+.3,sides:10};
      const body=PhysicsWorld.obstacle({...shape,position:new Vec3(cx,ground(cx,cz)+height/2-.15,cz),
        quaternion:new Quaternion().setFromAxisAngle(Y,-Math.atan2(dy,dx))});
      parts.push(body);
    }
    return parts;
  }
  function terrain(p,reach=2,preview=false){
    for(const x of [p.x-reach,p.x+reach])for(const z of [p.z-reach,p.z+reach])tile(16*Math.floor(x/16),16*Math.floor(z/16),preview);
  }
  // Search outwards from the impact, leaving room to walk up to the log
  // and keeping both ends off steep banks. Reuse the same body and ID.
  function recover(entry){
    const {body,tree}=entry,{wood:log,position:p}=body;
    const margin=1+half+log.radius;
    const origin=(v,last,fallback,max)=>clamp(Number.isFinite(v)?v:Number.isFinite(last)?last:fallback,margin,max-margin);
    const cx=origin(p.x,log.x,tree?.x??s.x,width),cy=origin(p.z,log.y,tree?.y??s.y,height);
    function place(x,y){
      if(x<margin||x>width-margin||y<margin||y>height-margin)return false;
      if(!s.passenger&&hypot(x-s.x,y-s.y)<half+log.radius+playerRadius)return false;
      const h=ground(x,y);
      if(h<=waterLevel+.3||!clearForLog(x,y,margin-1))return false;
      for(const d of [-half,half]){
        if(abs(ground(x+d,y)-h)>.24||abs(ground(x,y+d)-h)>.24)return false;
      }
      for(const {body:other} of bodies.values()){
        if(other!==body&&hypot(x-other.position.x,y-other.position.z)<2*half+log.radius)return false;
      }
      p.set(x,h+log.radius+.25,y);
      return true;
    }
    let placed=place(cx,cy);
    for(let r=1;!placed&&r<=24;r++){
      for(let i=0;i<8*r&&!placed;i++){
        const a=i*PI/(4*r);
        placed=place(cx+r*cos(a),cy+r*sin(a));
      }
    }
    // The home clearing is reachable even if the whole landing area is
    // impassable or already packed with logs.
    if(!placed)p.set(18,ground(18,97)+1.5,97);
    body.quaternion.set(0,0,0,1);
    body.velocity.setZero();body.angularVelocity.setZero();
    body.force.setZero();body.torque.setZero();
    body.aabbNeedsUpdate=true;
    body.collisionFilterMask|=playerGroup;
    body.wakeUp();
    entry.flight=null;entry.rugTime=0;entry.checked=false;
    log.falling=log.inFlight=false;
    terrain(p);
    sync(log,body);
  }
  function checkLanding(entry){
    const {body}=entry,{wood:log,position:p}=body;
    // A kinematic log is a remote pose, a hidden shoulder or a live bet.
    if(body.type!==Body.DYNAMIC||log===s.carrying||s.cargo.includes(log))return;
    const h=ground(p.x,p.z);
    if(p.x<1||p.x>width-1||p.z<northLimit(layout,p.x)||p.z>height-1||
       p.y<h-.4||p.y+log.radius<waterLevel||p.y>h+80){
      recover(entry);
      return;
    }
    if(body.sleepState!==Body.SLEEPING||log.falling||log.inFlight){
      entry.checked=false;
    }else if(!entry.checked){
      entry.checked=true;
      // Either end of the cylinder is a valid pickup target. Only free a
      // trapped log if the scenery covers its entire length.
      if(p.y<h||![-half,0,half].some(d=>clearForLog(p.x+d*log.axis.x,p.z+d*log.axis.z,
          .24,p.y+d*log.axis.y-h)))recover(entry);
    }
  }
  function fell(tree,opts={}){
    if(!canFell(tree))return null;
    if(!world)init();
    tree.regrowIn=regrowthDelay(tree.kind);
    tree.cut=true;tree.hits=tree.wood.hp;
    for(const item of obstacles(tree.x,tree.y))if(item.tree===tree){
      for(const body of solids.get(item)||[])world.removeBody(body);
      solids.delete(item);
    }
    const shapes=cutShapes.get(tree)??shapesFor(tree);
    const {radius,height}=shapes;
    const log={kind:tree.kind,basePrice:tree.wood.value,radius,falling:true};
    if(opts.netId)log.netId=opts.netId;
    const from=opts.from||s;
    const yaw=Math.atan2(tree.y-from.y,tree.x-from.x),axis=new Vec3(sin(yaw),0,-cos(yaw));
    const body=new Body({mass:woodMass(radius),linearDamping:.14,angularDamping:.55,
      sleepSpeedLimit:.14,sleepTimeLimit:.6});
    body.wood=log;
    body.addShape(shapes.log,new Vec3(),sideways);
    // The log starts above the cut. The stump stays put even after delivery.
    const soil=ground(tree.x,tree.y);
    const stump=new Body({shape:shapes.stump,position:new Vec3(tree.x,soil+height/2,tree.y)});
    world.addBody(stump);
    stumps.set(tree,stump);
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
    return log;
  }
  function markTreeCut(tree){
    if(!canFell(tree))return;
    if(!world)init();
    tree.regrowIn=regrowthDelay(tree.kind);
    tree.cut=true;tree.hits=tree.wood.hp;tree.fall=null;
    for(const item of obstacles(tree.x,tree.y))if(item.tree===tree){
      for(const body of solids.get(item)||[])world.removeBody(body);
      solids.delete(item);
    }
    const radius=clamp((tree.scale||1)*tree.wood.radius,.19,.32);
    const height=stumpTop(tree),soil=ground(tree.x,tree.y);
    const stump=new Body({shape:new Cylinder(radius*1.13,radius*1.35,height,14),
      position:new Vec3(tree.x,soil+height/2,tree.y)});
    world.addBody(stump);
    stumps.set(tree,stump);
  }
  function regrowTree(tree){
    const stump=stumps.get(tree);
    if(stump&&world){
      world.removeBody(stump);
      stumps.delete(tree);
    }
    Object.assign(tree,{cut:false,hits:0,marks:[],fall:null,regrowIn:0});
    if(world){
      const item=obstacles(tree.x,tree.y).find(o=>o.tree===tree);
      if(item)addSolid(item);
    }
  }
  function spawnRemoteLog(spec,tree=null){
    if(!world)init();
    const radius=spec.radius||.21;
    const log={
      netId:spec.netId,kind:spec.kind||'pine',
      basePrice:spec.basePrice??16,multiplier:spec.multiplier??1,
      radius,falling:!!spec.falling,inFlight:!!spec.inFlight,carrierId:spec.carrierId||null
    };
    const body=new Body({mass:woodMass(radius),linearDamping:.14,angularDamping:.55,
      sleepSpeedLimit:.14,sleepTimeLimit:.6});
    body.wood=log;
    body.addShape(new Cylinder(radius,radius,2*half,14),new Vec3(),sideways);
    body.position.set(spec.x,spec.height,spec.y);
    if(Array.isArray(spec.rotation)&&spec.rotation.length===4){
      body.quaternion.set(spec.rotation[0],spec.rotation[1],spec.rotation[2],spec.rotation[3]);
    }
    if(spec.kinematic)body.type=Body.KINEMATIC;
    terrain(body.position);
    world.addBody(body);
    const fall=tree&&log.falling?(tree.fall={log,age:0,fade:0}):null;
    bodies.set(log,{body,tree,fall});
    s.drops.push(log);
    sync(log,body);
    return log;
  }
  function setLogPose(log,pose,kinematic=true){
    const entry=bodies.get(log);
    if(!entry)return;
    const {body}=entry;
    if(kinematic&&body.type!==Body.KINEMATIC){
      body.type=Body.KINEMATIC;
      body.velocity.setZero();body.angularVelocity.setZero();
    }else if(!kinematic){
      body.type=Body.DYNAMIC;
      body.wakeUp();
    }
    if(pose.x!=null&&pose.height!=null&&pose.y!=null){
      body.position.set(pose.x,pose.height,pose.y);
    }
    if(Array.isArray(pose.rotation)&&pose.rotation.length===4){
      body.quaternion.set(pose.rotation[0],pose.rotation[1],pose.rotation[2],pose.rotation[3]);
    }
    body.aabbNeedsUpdate=true;
    entry.flight=null;entry.checked=false;entry.rugTime=0;
    log.inFlight=!!pose.inFlight;
    log.falling=!!pose.falling;
    if(pose.multiplier!=null)log.multiplier=pose.multiplier;
    if(pose.carrierId!==undefined)log.carrierId=pose.carrierId;
    sync(log,body);
  }
  // A handoff can replace a truck with another of the very same model.
  // Rebuild the chassis at rest, without sweeping between the two parking spots.
  function changeTruck(next,load){
    for(const log of s.cargo){
      cargo.detach(log);
      setLogPose(log,{},true);
      s.drops.push(log);
    }
    s.cargo.length=0;
    cargo.reset();
    if(truck){world.removeBody(truck);truck=null}
    s.truck=next;
    if(world)syncVehicle();
    for(const {log,pose} of load){
      if(log===s.carrying)release();
      const index=s.drops.indexOf(log);
      if(index>=0)s.drops.splice(index,1);
      setLogPose(log,pose,false);
      getLogBody(log).allowSleep=false;
      log.loose=pose.loose;
      s.cargo.push(log);
    }
  }
  function removeLog(log){
    const entry=bodies.get(log);
    if(entry&&world){
      if(entry.fall&&entry.tree?.fall===entry.fall)entry.tree.fall=null;
      cargo.detach(log);
      world.removeBody(entry.body);
      bodies.delete(log);
    }
    const di=s.drops.indexOf(log);if(di!==-1)s.drops.splice(di,1);
    const ci=s.cargo.indexOf(log);if(ci!==-1)s.cargo.splice(ci,1);
    if(s.carrying===log){s.carrying=s.throwAim=null;grip=null;}
  }
  function getLogBody(log){return bodies.get(log)?.body||null}
  function growTrees(dt){
    if(s.serverWorld||!stumps.size||dt<=0)return;
    for(const [tree,stump] of stumps){
      tree.regrowIn-=dt;
      if(tree.regrowIn>0||tree.fall)continue;
      const item=obstacles(tree.x,tree.y).find(o=>o.tree===tree);
      const radius=item?.r??tree.wood.radius;
      if(s.regrowthBlocked?.(tree,radius)||occupied(tree,radius,s,bodies.keys())){
        tree.regrowIn=1;
        continue;
      }
      world.removeBody(stump);
      stumps.delete(tree);
      Object.assign(tree,{cut:false,hits:0,marks:[],fall:null,regrowIn:0});
      // Terrain tiles are cached, so the regenerated trunk needs its
      // collider immediately, even if the last log has already been sold.
      if(item)addSolid(item);
      s.onTreeRegrow?.(tree);
    }
  }
  const projectedRotation=new Quaternion();
  function sync(log,b){
    // The truck is drawn at frame time while rigid bodies finish at the
    // last 90 Hz step. Project the log's own free motion over the remainder.
    // Never move the solver body or borrow velocity from the truck.
    const dt=s.driving&&s.cargo.includes(log)?accumulator:0;
    log.x=b.position.x+dt*b.velocity.x;
    log.y=b.position.z+dt*b.velocity.z;
    log.height=b.position.y+dt*b.velocity.y;
    const q=b.quaternion;
    const pose=dt>0?q.integrate(b.angularVelocity,dt,b.angularFactor,projectedRotation.copy(q)).normalize():q;
    const r=log.rotation??=[0,0,0,1];
    r[0]=pose.x;r[1]=pose.y;r[2]=pose.z;r[3]=pose.w;
    log.axis=pose.vmult(X,log.axis);
  }
  function newGrip(origin=null){
    return {origin,age:0,previous:null,elapsed:0};
  }
  function pick(log){
    if(lockedStake(s.roulette,log))return false;
    const entry=bodies.get(log);
    if(!entry||log.falling||log.inFlight||s.carrying||!(s.cargo.includes(log)||s.drops.includes(log)))return false;
    const {body}=entry;
    if(body.type!==Body.DYNAMIC){
      body.type=Body.DYNAMIC;
      body.mass=woodMass(log.radius);
      body.updateMassProperties();
    }
    cargo.detach(log);entry.rugTime=0;
    // Ignore only the holder while pulling a log around their torso.
    // Other wood, terrain, obstacles and truck contacts stay dynamic.
    body.collisionFilterMask&=~playerGroup;
    body.wakeUp();
    const list=s.cargo.includes(log)?s.cargo:s.drops;
    list.splice(list.indexOf(log),1);
    s.carrying=log;
    // Lift over the stump before drawing the log onto the right shoulder.
    // Camera pitch is independent of the grip, including at pickup.
    grip=newGrip(body.position.clone());
    return true;
  }
  function release(){
    if(!s.carrying)return;
    // A shoulder log can overlap the holder when it rolls off the rail.
    // Restore contact only once clear, without changing pose or momentum.
    bodies.get(s.carrying)?.body.wakeUp();
    s.drops.push(s.carrying);
    s.carrying=s.throwAim=null;grip=null;
  }
  function findTarget(log,p,axis,owner=s.playerId){
    return logTarget(s,ground,p,axis,log.radius,owner);
  }
  function previewThrow(spec){
    const entry=bodies.get(s.carrying);
    return entry?trace(entry.body,spec):null;
  }
  function launchLog(log,spec,owner=s.playerId){
    const entry=bodies.get(log);
    if(!entry||log.falling||!s.drops.includes(log))return false;
    const {body}=entry;
    body.wakeUp();
    // All players use the same hit test, including the host. The host's
    // kinematic walking capsule must not deflect a guest's throw first.
    body.collisionFilterMask&=~playerGroup;
    throwVelocity(spec,body.velocity);
    body.angularVelocity.setZero();
    entry.flight={age:0,owner,yaw:spec.yaw};
    if(world.predictiveContacts){
      entry.flight.free={advance:world.freeFlight(body,step),p:body.position.clone(),v:body.velocity.clone()};
    }
    log.inFlight=true;
    return true;
  }
  const flightAxis=new Vec3();
  function stepFlight(entry){
    const {body,flight}=entry,log=body.wood;
    flight.age+=step;
    let blocked=flight.age>=flightLimit||world.contacts.some(c=>c.bi===body||c.bj===body);
    // Rapier may already have resolved a bounce and separated by the time
    // contact pairs are read. A deflected log must no longer stun anyone.
    if(!blocked&&flight.free){
      const {advance,p,v}=flight.free;
      advance(p,v);
      blocked=p.distanceSquared(body.position)>1e-8;
    }
    const target=!blocked&&findTarget(log,body.position,body.quaternion.vmult(X,flightAxis),flight.owner);
    if(!blocked&&!target)return;
    entry.flight=null;
    log.inFlight=false;
    if(target){
      // Lose forward momentum on the first hit. The same piece of wood
      // then drops, rolls, and can be recovered at its original value.
      body.velocity.scale(-.12,body.velocity);
      body.velocity.y=Math.min(0,body.velocity.y);
      onLogHit?.(log,target,flight.owner,flight.yaw);
    }
  }
  function hitsObstacle(body){
    for(const {bi,bj} of world.contacts){
      const other=bi===body?bj:bj===body?bi:null;
      if(other&&other!==player&&!other.wood&&!(other.shapes[0] instanceof Heightfield))return true;
    }
    return false;
  }

  // Count uninterrupted, quiet, upward support. Cannon stops reporting
  // static contacts for sleeping bodies, so preserve a confirmed landing.
  function trackRug(entry){
    const {body}=entry;
    if(!casinoDoor||body.type!==Body.DYNAMIC)return;
    const {position:p,wood:log}=body;
    if(log===s.carrying||log.falling||!onRug(casinoDoor,p.x,p.z)){
      entry.rugTime=0;return;
    }
    if(body.sleepState===Body.SLEEPING&&entry.rugTime){
      entry.rugTime+=step;return;
    }
    const still=body.velocity.lengthSquared()<.01&&body.angularVelocity.lengthSquared()<.04;
    // A stack must be supported from below by the floor or other wood
    // resting on the rug. Flying past the rug never counts as a deposit.
    const supported=still&&abs(body.quaternion.vmult(X).y)<.1&&world.contacts.some(c=>{
      const lower=c.bj===body&&c.ni.y>.38?c.bi:c.bi===body&&c.ni.y<-.38?c.bj:null;
      return lower&&(lower.shapes[0] instanceof Heightfield||bodies.get(lower.wood)?.rugTime>0);
    });
    entry.rugTime=supported?(entry.rugTime||0)+step:0;
  }
  const isSettledStake=log=>bodies.get(log)?.rugTime>=.24;
  const settledStakes=()=>s.drops.filter(isSettledStake);
  // Lock only during a live spin, at the exact pose reached by the solver.
  function lockStake(log){
    const {body}=bodies.get(log);
    body.velocity.setZero();body.angularVelocity.setZero();
    body.type=Body.KINEMATIC;
  }
  function resolveStake(log,won){
    const entry=bodies.get(log);
    if(!entry)return;
    if(won){
      entry.body.type=Body.DYNAMIC;
      entry.body.wakeUp();
    }else{
      log.wagerLost=true;
      removeLog(log);
    }
  }

  function holdTarget(log){
    const yaw=s.riderYaw??s.yaw,c=cos(yaw),v=sin(yaw);
    const {front,right,height}=carryTarget(log.radius);
    const target=new Vec3(s.x+c*front-v*right,ground(s.x,s.y)+s.air+height+(s.skating?deckHeight:0),s.y+v*front+c*right);
    if(grip.origin&&grip.age<.26){
      const t=clamp((grip.age-.10)/.16,0,1),pull=t*t*(3-2*t);
      target.x=grip.origin.x+(target.x-grip.origin.x)*pull;
      target.z=grip.origin.z+(target.z-grip.origin.z)*pull;
    }
    return target;
  }
  // Getting on or off changes the rider's position in one frame. Move the
  // held body with the shoulder, without turning the step into a throw.
  function moveGrip(position){
    const entry=bodies.get(s.carrying);
    if(!entry||!grip)return;
    const {body}=entry;
    grip.origin=null;
    grip.previous=holdTarget(s.carrying);
    grip.elapsed=0;
    body.position.copy(position??grip.previous);
    body.quaternion.setFromAxisAngle(Y,-(s.riderYaw??s.yaw));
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
    const angle=s.riderYaw??s.yaw;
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
    // Legs straddle the load on a walkable bed. The full-height walking
    // capsule would otherwise pry apart two tightly packed lower logs.
    player.collisionFilterMask=s.driving||s.passenger||s.onBed?0:-1;
    if(s.driving||s.passenger)return;
    const target=new Vec3(s.x,ground(s.x,s.y)+s.air+.81+(s.skating?deckHeight:0),s.y);
    target.vsub(player.position,player.velocity);
    player.velocity.scale(1/(step*n),player.velocity);
    if(player.velocity.length()>12){
      player.position.copy(target);player.velocity.setZero();player.aabbNeedsUpdate=true;
    }
  }
  // The cable transports the entire vehicle. Change frames once during
  // the fade. Keep the real local poses, free rotation and the same bodies.
  // A loose log still in the airborne grace period stays at the terminal.
  function arriveHome(){
    if(!world)return;
    syncVehicle();
    if(truck){
      s.truck.lean=0;
      const {p,q}=truckPose();
      const delta=q.mult(truck.quaternion.conjugate());
      for(const log of [...s.cargo]){
        const e=bodies.get(log);
        if(!e?.supported){
          cargo.detach(log);
          s.cargo.splice(s.cargo.indexOf(log),1);
          s.drops.push(log);
          continue;
        }
        const b=e.body;
        const offset=truck.pointToLocalFrame(b.position);
        q.vmult(offset,b.position);b.position.vadd(p,b.position);
        delta.mult(b.quaternion,b.quaternion);
        b.velocity.setZero();b.angularVelocity.setZero();
        b.aabbNeedsUpdate=true;b.wakeUp();sync(log,b);
        e.still=0;
      }
      truck.position.copy(p);truck.quaternion.copy(q);
      truck.target={p,q};
      truck.velocity.setZero();truck.angularVelocity.setZero();truck.aabbNeedsUpdate=true;
      if(gates[truck.ride])pivotGate(truck,s.truck.tailgate,truck.ride);
    }
    movePlayer(1);
    if(s.carrying)moveGrip();
  }
  function tick(dt){
    if(!deckReady&&s.treeBridge?.phase==='open'){
      previewTerrain(null);
      deckReady=true;
      const m=layout.nodes.M;
      // A log carried to the river may already have cached the bare bed.
      for(const [item,parts] of solids)if(item.label==='Standing_Cedar'){
        for(const body of parts)world.removeBody(body);
        solids.delete(item);
      }
      for(const [id,{x,z,floor}] of [...tiles]){
        if(x>m.x+11||x+16<m.x-11||Math.abs(z+8-m.y)>11)continue;
        world.removeBody(floor);
        tiles.delete(id);
        tile(x,z);
      }
    }
    previewTerrain(s);
    growTrees(dt);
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
      if(truck)truck.target=null;
      return;
    }
    const closing=!!gates[id]&&!open&&before>0;
    if(closing)s.truck.tailgate=before;
    const picked=bodies.get(s.carrying);
    if(picked&&grip){
      grip.elapsed+=dt;grip.age+=dt;
    }
    // Membership describes where the wood is, never whether it was sold.
    // Only an explicit sale, lost bet or authoritative removal retires it.
    if(bodies.size>s.drops.length+s.cargo.length+(s.carrying?1:0)){
      for(const log of bodies.keys()){
        if(log!==s.carrying&&!s.drops.includes(log)&&!s.cargo.includes(log)){
          cargo.detach(log);
          s.drops.push(log);
        }
      }
    }
    for(const entry of bodies.values()){
      const {body}=entry;
      const q=body.quaternion;
      if(body.type===Body.DYNAMIC&&!Number.isFinite(body.position.lengthSquared()+body.velocity.lengthSquared()+
          body.angularVelocity.lengthSquared()+q.x+q.y+q.z+q.w)){
        recover(entry);
      }
      if(body.sleepState!==Body.SLEEPING)terrain(body.position,entry.flight?3.5:2);
    }
    accumulator+=dt;
    // Two 60 Hz frames should consume three 90 Hz steps. Floating-point
    // roundoff would otherwise leave a whole step for the next frame.
    const count=Math.floor(accumulator/step+1e-9);
    if(!count){
      if(truck&&dt>0)truck.target=truckPose();
      if(s.driving&&dt>0)for(const log of s.cargo){
        const entry=bodies.get(log);
        if(entry)sync(log,entry.body);
      }
      if(gateChanged)pivotGate(truck,s.truck.tailgate,id);
      return;
    }
    accumulator=Math.max(0,accumulator-count*step);
    if(truck){
      const t=s.truck;
      const target=s.driving?(t.bias||0)*(id===3?.24:.105):0;
      t.lean=(t.lean||0)+(target-(t.lean||0))*(1-Math.exp(-count*step*5));
    }
    // End at the simulated instant, not at the end of the render frame.
    // At 20 Hz a 90 Hz solver alternates 4 and 5 steps. Using the same
    // travel distance for both would shake the load even on level ground.
    let to;
    if(truck){
      const prev=truck.target;
      to=truck.target=truckPose();
      if(prev&&accumulator>1e-8&&dt>0){
        const ratio=accumulator/dt;
        const p=new Vec3();
        to.p.lerp(prev.p,ratio,p);
        to={p,q:to.q.slerp(prev.q,ratio)};
      }
    }
    let target,velocity,point,scraped=false;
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
      cargo.step(truck,step);
      world.step(step);
      // A tip can glance off a post and separate within one render frame.
      // Release after the impact impulse, before the next shoulder pull.
      if(picked&&grip&&s.skating&&(s.skateSpeed>0||s.dodge>0)&&hitsObstacle(picked.body)){
        scraped=s.carrying;
        release();
      }
      // Rolling resistance from rough bark acts only at a supporting contact.
      for(const entry of bodies.values()){
        const {body}=entry;
        if(entry.flight)stepFlight(entry);
        trackRug(entry);
        if(body.material===slidingWood)body.material=null;
        if(body.wood===s.carrying||body.sleepState===Body.SLEEPING)continue;
        if(!world.contacts.some(pair=>(pair.bi===body||pair.bj===body)&&abs(pair.ni.y)>.5))continue;
        const axis=body.quaternion.vmult(X),spin=axis.dot(body.angularVelocity);
        body.angularVelocity.addScaledVector(-clamp(spin,-step*14,step*14),axis,body.angularVelocity);
      }
    }
    for(const [log,entry] of bodies){
      const {body,fall,tree}=entry;
      // Rapier can still move a sleeping log when its support moves away.
      // A rest check is only valid for the exact pose we checked.
      if(log.x!==body.position.x||log.y!==body.position.z||log.height!==body.position.y)entry.checked=false;
      sync(log,body);
      if(body.sleepState!==Body.SLEEPING||!entry.checked)checkLanding(entry);
      if(fall){
        fall.age+=count*step;
        if(log.falling&&!s.serverWorld&&fall.age>.28){
          // Test the actual contacts so an uphill trunk can land at an angle.
          const touching=world.contacts.some(pair=>(pair.bi===body||pair.bj===body)&&abs(pair.ni.y)>.4);
          if((touching&&(abs(log.axis.y)<.16||body.angularVelocity.length()<.9))||fall.age>2.4)log.falling=false;
        }
        if(!log.falling){
          // The fading crown stays at impact while the log keeps rolling.
          fall.pose??={...log,rotation:log.rotation.slice(),axis:log.axis.clone()};
          fall.fade=clamp(fall.fade+count*step/fadeSeconds,0,1);
        }
        if(fall.fade===1){tree.fall=null;entry.fall=null}
      }
      if(log===s.carrying||log.falling||log.inFlight)continue;
      if(!(body.collisionFilterMask&playerGroup)){
        const dx=s.x-log.x,dz=s.y-log.y,{x,z}=log.axis;
        const along=clamp((dx*x+dz*z)/(x*x+z*z||1),-half,half);
        if(s.driving||hypot(dx-x*along,dz-z*along)>playerRadius+log.radius+.08)
          body.collisionFilterMask|=playerGroup;
      }
    }
    cargo.classify(world,truck,count*step);
    return scraped;
  }
  function reset(){
    previewTerrain(null);
    world?.dispose?.();
    cargo.reset();
    stumps.clear();bodies.clear();tiles.clear();solids.clear();world=truck=player=grip=trace=null;accumulator=0;
    for(const d of displays){d.body=null;d.stand.tailgate=0}
    if(s.truck)s.truck.tailgate=0;
    s.drops.length=s.cargo.length=0;s.carrying=s.throwAim=null;
    for(const tree of s.trees)Object.assign(tree,{cut:false,hits:0,marks:[],fall:null,regrowIn:0});
  }
  const strikeCargo=(bear,kind)=>cargo.strike(world,truck,bear,kind);
  return {prepare,fell,tick,pick,release,previewThrow,launchLog,settledStakes,isSettledStake,lockStake,resolveStake,moveGrip,reset,arriveHome,
    markTreeCut,regrowTree,spawnRemoteLog,setLogPose,changeTruck,removeLog,getLogBody,
    cargoLoad:cargo.cargoLoad,saleCargo:cargo.saleCargo,strikeCargo};
}
