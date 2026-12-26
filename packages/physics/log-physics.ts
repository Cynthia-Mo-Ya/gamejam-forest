import type {Cue} from '../core/sound-events.ts';
import type {Point} from '../core/math.ts';
import type {BridgeState,Geography} from '../core/geography.ts';
import type {RouletteTable} from '../core/state.js';
import type {BearBody} from '../gameplay/bear-body.ts';
import type {DisplayBed} from '../gameplay/tailgate.ts';
import type {PreviewState} from '../gameplay/harvest.ts';
import type {Solver,Tree,Log,Entry,Truck,TruckBody,CargoState,Carrier,Throw} from './timber-types.ts';
import type {Targets} from './log-throw.ts';
import type {Shape} from './contact-shapes.ts';
import type {XYZ} from './vectors.ts';
import {clamp} from '../core/math.ts';
import {logTerrain,type Obstacles} from './log-terrain.ts';
import {truckBody,closeGate,pivotGate,slidingWood,physicsStep as step} from './truck-body.ts';
import {createForest} from '../world/forest.ts';
import {northLimit} from '../gameplay/north-cave.ts';
import {shoulderGrip} from './log-grip.ts';
import {logHalf as half} from '../gameplay/carry.ts';
import {flightLimit,logTarget,throwPreview,throwVelocity} from './log-throw.ts';
import {cargoPhysics,woodMass} from './cargo.ts';
import {onRug,lockedStake} from '../gameplay/casino.ts';
import {deckHeight} from '../gameplay/fleet.ts';
import {Body,Cylinder,Heightfield,Quaternion,Vec3} from './bodies.ts';
import {World} from './solver.ts';
import {canFell} from '../gameplay/harvest.ts';
import {occupied,regrowthDelay} from '../gameplay/regrowth.ts';
import {surface,waterLevel} from '../gameplay/travel.ts';
import {atRear,gates,gateStep,truckPitch,truckBase} from '../gameplay/tailgate.ts';

const {sin,cos,PI,abs,hypot}=Math;
const X=new Vec3(1,0,0),Y=new Vec3(0,1,0),Z=new Vec3(0,0,1);
const sideways=new Quaternion().setFromAxisAngle(Z,-PI/2);
const playerGroup=2,playerRadius=.28;
export const fadeSeconds=1.65;

type PhysicsState<B extends BearBody>=Targets<B> & CargoState & PreviewState<Tree> & {
  air:number;yaw:number;riderYaw?:number;skateSpeed:number;dodge:number;onBed?:boolean;
  treeBridge?:BridgeState;displayBeds?:Record<number,DisplayBed>;serverWorld?:boolean;
  roulette?:RouletteTable;throwAim?:unknown;
  regrowthBlocked?:(tree:Tree,radius:number)=>boolean;
  onTreeRegrow?:(tree:Tree)=>void;
};
type ClearForLog=(x:number,y:number,radius:number,height?:number)=>boolean;
type OnHit<B extends BearBody>=(log:Log,target:NonNullable<ReturnType<typeof logTarget<B>>>,owner:Carrier,yaw:number)=>void;
type Lifecycle=ReturnType<typeof createForest<Tree>>['lifecycle'];
type RemoteLog=Partial<Log> & Point & {height:number;kinematic?:boolean};
type Grip=ReturnType<typeof shoulderGrip>;

export function logPhysics<B extends BearBody>(
  layout:Geography,s:PhysicsState<B>,obstacles:Obstacles,cue:Cue,
  PhysicsWorld=World,onLogHit?:OnHit<B>,clearForLog:ClearForLog=()=>true,hooks?:Lifecycle
){
  const ground=(x:number,y:number)=>surface(layout,x,y);
  const width=layout.width??192,height=layout.height??128;
  const bodies=new Map<Log,Entry>();
  // Standalone physics fixtures use the same component lifecycle as a game.
  const lifecycle=hooks??createForest(s.trees??[],s.bears??[]).lifecycle;
  let world:Solver|undefined,truck:TruckBody|null=null,player:Body|null=null;
  let accumulator=0,grip:Grip|null=null;
  let trace:ReturnType<typeof throwPreview<ReturnType<typeof findTarget>>>|undefined;
  const casinoDoor=layout.nodes?.Z;
  const cargo=cargoPhysics(s,bodies,ground,cue);
  // Display vehicles stay parked and never contribute to the loan
  // truck's cargo. Their panels share the same solver and render state.
  const displays:{stand:DisplayBed;body:Body|null}[]=Object.values(s.displayBeds??{}).map(stand=>({stand,body:null}));
  function stepDisplays(dt:number){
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
  function truckPose(vehicle:Truck,body:Body){
    const {x,y,yaw}=vehicle;
    const q=new Quaternion().setFromEuler(vehicle.lean||0,-yaw,truckPitch(layout,vehicle),'YXZ');
    if(vehicle.ride===6){
      const bend=vehicle.bend||0;
      q.mult(new Quaternion().setFromAxisAngle(Y,bend),q);
      // The cargo deck rotates about the kingpin. Counter-rotate just
      // the tractor collision box so it still follows the driver's cab.
      body.shapeOrientations[1].setFromAxisAngle(Y,-bend);
      body.shapeOffsets[1].set(2.84*cos(bend),1.65,2.84*sin(bend));
    }
    return {p:new Vec3(x,truckBase(layout,vehicle),y),q};
  }
  function syncVehicle(world:Solver){
    const id=s.truck?.ride??5;
    if(truck?.ride===id&&s.truck)return;
    if(truck){world.removeBody(truck);truck=null;cargo.reset()}
    if(!s.truck)return;
    const body=truckBody(id);
    if(gates[id])pivotGate(body,s.truck.tailgate||0,id);
    const {p,q}=truckPose(s.truck,body);
    truck=Object.assign(body,{ride:id,target:{p,q}});
    truck.position.copy(p);truck.quaternion.copy(q);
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
    syncVehicle(world);
    for(const display of displays){
      const {x,y,base,yaw,id,tailgate}=display.stand;
      const body=display.body??=truckBody(id);
      body.position.set(x,base,y);
      body.quaternion.setFromAxisAngle(Y,-yaw);
      if(gates[id])pivotGate(body,tailgate,id);
      world.addBody(body);
    }
    if(!s.worldOnly){
      player=new Body({type:Body.KINEMATIC,allowSleep:false,collisionFilterGroup:playerGroup,
        shape:new Cylinder(playerRadius,playerRadius,1.58,12)});
      player.position.set(s.x,ground(s.x,s.y)+s.air+.81,s.y);
      world.addBody(player);
    }
    trace=throwPreview(world,terrain,step,findTarget);
    return world;
  }

  const field=logTerrain(layout,ground,obstacles,PhysicsWorld,()=>{
    if(!world)throw new Error('地形接入前需要启动物理世界');
    return world;
  });
  const {terrain}=field;
  // Search outwards from the impact, leaving room to walk up to the log
  // and keeping both ends off steep banks. Reuse the same body and ID.
  function recover(entry:Entry){
    const {body,tree}=entry,{wood:log,position:p}=body;
    const margin=1+half+log.radius;
    const origin=(v:number,last:number,fallback:number,max:number)=>clamp(Number.isFinite(v)?v:Number.isFinite(last)?last:fallback,margin,max-margin);
    const cx=origin(p.x,log.x,tree?.x??s.x,width),cy=origin(p.z,log.y,tree?.y??s.y,height);
    function place(x:number,y:number){
      if(x<margin||x>width-margin||y<margin||y>height-margin)return false;
      if(!s.worldOnly&&!s.passenger&&hypot(x-s.x,y-s.y)<half+log.radius+playerRadius)return false;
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
  function checkLanding(entry:Entry){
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
  function cutTree(tree:Tree){
    const active=world??init();
    tree.regrowIn=regrowthDelay(tree.kind);
    tree.cut=true;
    tree.hits=tree.wood.hp;
    tree.fall=null;
    const shapes=field.cut(tree);
    const soil=ground(tree.x,tree.y);
    const stump=new Body({shape:shapes.stump,position:new Vec3(tree.x,soil+shapes.height/2,tree.y)});
    active.addBody(stump);
    lifecycle.stump(tree,stump);
    return {shapes,soil,active};
  }
  function fell(tree:Tree,opts:{netId?:string;from?:Point}={}){
    if(!canFell(tree))return null;
    const {shapes,soil,active}=cutTree(tree);
    const {radius,height}=shapes;
    const log:Log={x:tree.x,y:tree.y,height:soil,axis:new Vec3(),rotation:[0,0,0,1],
      kind:tree.kind,basePrice:tree.wood.value,radius,falling:true};
    if(opts.netId)log.netId=opts.netId;
    const from=opts.from||s;
    const yaw=Math.atan2(tree.y-from.y,tree.x-from.x),axis=new Vec3(sin(yaw),0,-cos(yaw));
    const body=Object.assign(new Body({mass:woodMass(radius),linearDamping:.14,angularDamping:.55,
      sleepSpeedLimit:.14,sleepTimeLimit:.6}),{wood:log});
    body.addShape(shapes.log,new Vec3(),sideways);
    body.position.set(tree.x,soil+height+half+.018,tree.y);
    body.quaternion.setFromAxisAngle(Z,PI/2);
    axis.scale(1.6,body.angularVelocity);
    body.angularVelocity.cross(new Vec3(0,half,0),body.velocity);
    // Slide the cut end over the lip as the trunk tips away.
    body.velocity.x+=.62*cos(yaw);body.velocity.z+=.62*sin(yaw);
    terrain(body.position);
    active.addBody(body);
    const fall={log,age:0,fade:0};
    tree.fall=fall;
    bodies.set(log,{body,tree,fall});
    lifecycle.added(log,body);
    s.drops.push(log);
    sync(log,body);
    return log;
  }
  function markTreeCut(tree:Tree){
    if(canFell(tree))cutTree(tree);
  }
  function regrowTree(tree:Tree,item?:Shape){
    const stump=lifecycle.releaseStump(tree);
    if(stump instanceof Body&&world)world.removeBody(stump);
    Object.assign(tree,{cut:false,hits:0,marks:[],fall:null,regrowIn:0});
    // Terrain tiles are cached, so the regenerated trunk needs its
    // collider immediately even if the last log has already been sold.
    if(world){
      item??=obstacles(tree.x,tree.y).find(o=>o.tree===tree);
      if(item)field.addSolid(item);
    }
  }
  function spawnRemoteLog(spec:RemoteLog,tree:Tree|null=null){
    const active=world??init();
    const radius=spec.radius||.21;
    const log:Log={
      axis:new Vec3(),netId:spec.netId,kind:spec.kind||'pine',
      x:spec.x,y:spec.y,height:spec.height,rotation:[0,0,0,1],
      basePrice:spec.basePrice??16,multiplier:spec.multiplier??1,
      radius,falling:!!spec.falling,inFlight:!!spec.inFlight,carrierId:spec.carrierId||null
    };
    const body=Object.assign(new Body({mass:woodMass(radius),linearDamping:.14,angularDamping:.55,
      sleepSpeedLimit:.14,sleepTimeLimit:.6}),{wood:log});
    body.addShape(new Cylinder(radius,radius,2*half,14),new Vec3(),sideways);
    body.position.set(spec.x,spec.height,spec.y);
    if(Array.isArray(spec.rotation)&&spec.rotation.length===4){
      body.quaternion.set(spec.rotation[0],spec.rotation[1],spec.rotation[2],spec.rotation[3]);
    }
    if(spec.kinematic)body.type=Body.KINEMATIC;
    terrain(body.position);
    active.addBody(body);
    const fall=tree&&log.falling?(tree.fall={log,age:0,fade:0}):null;
    bodies.set(log,{body,tree,fall});
    lifecycle.added(log,body);
    s.drops.push(log);
    sync(log,body);
    return log;
  }
  function setLogPose(log:Log,pose:Partial<Log>,kinematic=true){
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
  function changeTruck(next:Truck|null,load:{log:Log;pose:Partial<Log>}[]){
    for(const log of s.cargo){
      cargo.detach(log);
      setLogPose(log,{},true);
      s.drops.push(log);
    }
    s.cargo.length=0;
    cargo.reset();
    if(truck&&world){world.removeBody(truck);truck=null}
    s.truck=next;
    if(world)syncVehicle(world);
    for(const {log,pose} of load){
      const body=getLogBody(log);
      if(!body||s.cargo.includes(log))continue;
      if(log===s.carrying)release();
      const index=s.drops.indexOf(log);
      if(index>=0)s.drops.splice(index,1);
      setLogPose(log,pose,false);
      body.allowSleep=false;
      log.loose=pose.loose;
      s.cargo.push(log);
    }
  }
  function removeLog(log:Log){
    const entry=bodies.get(log);
    if(entry&&world){
      if(entry.fall&&entry.tree?.fall===entry.fall)entry.tree.fall=null;
      cargo.detach(log);
      world.removeBody(entry.body);
      bodies.delete(log);
      lifecycle.removed(log);
    }
    const di=s.drops.indexOf(log);if(di!==-1)s.drops.splice(di,1);
    const ci=s.cargo.indexOf(log);if(ci!==-1)s.cargo.splice(ci,1);
    if(s.carrying===log){s.carrying=s.throwAim=null;grip=null;}
  }
  function getLogBody(log:Log){return bodies.get(log)?.body||null}
  function growTrees(dt:number){
    if(s.serverWorld||!lifecycle.growing||dt<=0)return;
    lifecycle.eachStump(({tree})=>{
      tree.regrowIn=(tree.regrowIn??0)-dt;
      if(tree.regrowIn>0||tree.fall)return;
      const item=obstacles(tree.x,tree.y).find(o=>o.tree===tree);
      const radius=item?.r??tree.wood.radius;
      if(s.regrowthBlocked?.(tree,radius)||occupied(tree,radius,s,bodies.keys())){
        tree.regrowIn=1;
        return;
      }
      regrowTree(tree,item);
      s.onTreeRegrow?.(tree);
    });
  }
  const projectedRotation=new Quaternion();
  function sync(log:Log,b:Body){
    // The truck is drawn at frame time while rigid bodies finish at the
    // last 90 Hz step. Project the log's own free motion over the remainder.
    // Never move the solver body or borrow velocity from the truck.
    const dt=s.driving&&s.cargo.includes(log)?accumulator:0;
    log.x=b.position.x+dt*b.velocity.x;
    log.y=b.position.z+dt*b.velocity.z;
    log.height=b.position.y+dt*b.velocity.y;
    const q=b.quaternion;
    const pose=dt>0?q.integrate(b.angularVelocity,dt,b.angularFactor,projectedRotation.copy(q)).normalize():q;
    const r=log.rotation;
    r[0]=pose.x;r[1]=pose.y;r[2]=pose.z;r[3]=pose.w;
    log.axis=pose.vmult(X,log.axis);
  }
  function pick(log:Log){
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
    grip=shoulderGrip(s,ground,body);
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
  function findTarget(log:Log,p:Vec3,axis:Vec3,owner:Carrier=s.playerId){
    return logTarget(s,ground,p,axis,log.radius,owner);
  }
  function previewThrow(spec:Throw){
    const entry=s.carrying&&bodies.get(s.carrying);
    return entry&&trace?trace(entry.body,spec):null;
  }
  function launchLog(log:Log,spec:Throw,owner:Carrier=s.playerId){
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
    if(world?.predictiveContacts){
      entry.flight.free={advance:world.freeFlight(body,step),p:body.position.clone(),v:body.velocity.clone()};
    }
    log.inFlight=true;
    return true;
  }
  const flightAxis=new Vec3();
  function stepFlight(entry:Entry,world:Solver){
    const {body,flight}=entry,log=body.wood;
    if(!flight)return;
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
  function hitsObstacle(body:Body,world:Solver){
    for(const {bi,bj} of world.contacts){
      const other=bi===body?bj:bj===body?bi:null;
      if(other&&other!==player&&!other.wood&&!(other.shapes[0] instanceof Heightfield))return true;
    }
    return false;
  }

  // Sleeping bodies may no longer report floor contacts. Preserve a
  // confirmed landing but never count a log that merely crosses the rug.
  function trackRug(entry:Entry,world:Solver){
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
      return lower&&(lower.shapes[0] instanceof Heightfield||lower.wood&&(bodies.get(lower.wood)?.rugTime??0)>0);
    });
    entry.rugTime=supported?(entry.rugTime||0)+step:0;
  }
  const isSettledStake=(log:Log)=>(bodies.get(log)?.rugTime??0)>=.24;
  const settledStakes=()=>s.drops.filter(isSettledStake);
  // Lock only during a live spin, at the exact pose reached by the solver.
  function lockStake(log:Log){
    const body=getLogBody(log);
    if(!body)return;
    body.velocity.setZero();body.angularVelocity.setZero();
    body.type=Body.KINEMATIC;
  }
  function resolveStake(log:Log,won:boolean){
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

  function moveGrip(position?:XYZ){
    if(!s.carrying||!grip)return;
    const entry=bodies.get(s.carrying);
    if(!entry)return;
    grip.move(position);
    sync(s.carrying,entry.body);
  }
  function moveTruck(truck:TruckBody,to:NonNullable<TruckBody["target"]>,n:number){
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
  function movePlayer(n:number){
    if(!player)return;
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
    syncVehicle(world);
    if(truck&&s.truck){
      s.truck.lean=0;
      const {p,q}=truckPose(s.truck,truck);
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
  function tick(dt:number){
    field.tick(s);
    growTrees(dt);
    if(world)syncVehicle(world);
    const id=s.truck?.ride??5;
    const before=s.truck?.tailgate||0;
    const open=!!s.truck&&atRear(s,s.truck,s.truck.ride??5);
    if(s.truck)s.truck.tailgate=gates[id]?gateStep(before,open,dt):0;
    const gateChanged=truck&&s.truck&&before!==s.truck.tailgate;
    if(!world||!bodies.size)stepDisplays(dt);
    if(!world)return;
    if(!bodies.size){
      if(gateChanged&&truck&&s.truck)pivotGate(truck,s.truck.tailgate,id);
      if(truck)truck.target=null;
      return;
    }
    const closing=!!gates[id]&&!open&&before>0;
    if(closing&&s.truck)s.truck.tailgate=before;
    const picked=s.carrying&&bodies.get(s.carrying);
    if(picked)grip?.advance(dt);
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
      if(truck&&s.truck&&dt>0)truck.target=truckPose(s.truck,truck);
      if(s.driving&&dt>0)for(const log of s.cargo){
        const entry=bodies.get(log);
        if(entry)sync(log,entry.body);
      }
      if(gateChanged&&truck&&s.truck)pivotGate(truck,s.truck.tailgate,id);
      return;
    }
    accumulator=Math.max(0,accumulator-count*step);
    if(truck&&s.truck){
      const t=s.truck;
      const target=s.driving?(t.bias||0)*(id===3?.24:.105):0;
      t.lean=(t.lean||0)+(target-(t.lean||0))*(1-Math.exp(-count*step*5));
    }
    // End at the simulated instant, not at the end of the render frame.
    // At 20 Hz a 90 Hz solver alternates 4 and 5 steps. Using the same
    // travel distance for both would shake the load even on level ground.
    let to:TruckBody['target']=null;
    if(truck&&s.truck){
      const prev=truck.target;
      to=truck.target=truckPose(s.truck,truck);
      if(prev&&accumulator>1e-8&&dt>0){
        const ratio=accumulator/dt;
        const p=new Vec3();
        to.p.lerp(prev.p,ratio,p);
        to={p,q:to.q.slerp(prev.q,ratio)};
      }
    }
    let scraped:false|Log=false;
    if(picked)grip?.sample();
    for(let i=0;i<count;i++){
      stepDisplays(step);
      if(truck&&to)moveTruck(truck,to,count-i);
      if(closing&&s.truck&&truck){
        if(s.truck.tailgate>0){
          s.truck.tailgate=closeGate(truck,bodies,s.carrying,s.truck.tailgate,id);
          pivotGate(truck,s.truck.tailgate,id);
        }
      }else if(gateChanged&&truck&&s.truck)pivotGate(truck,before+(s.truck.tailgate-before)*(i+1)/count,id);
      movePlayer(count-i);
      if(picked)grip?.pull((count-i-.5)*step+accumulator);
      cargo.step(truck,step);
      world.step(step);
      // A tip can glance off a post and separate within one render frame.
      // Release after the impact impulse, before the next shoulder pull.
      if(picked&&grip&&s.skating&&(s.skateSpeed>0||s.dodge>0)&&hitsObstacle(picked.body,world)){
        scraped=picked.body.wood;
        release();
      }
      // Rolling resistance from rough bark acts only at a supporting contact.
      for(const entry of bodies.values()){
        const {body}=entry;
        if(entry.flight)stepFlight(entry,world);
        trackRug(entry,world);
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
      if(fall&&tree){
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
    field.clear();
    world?.dispose?.();
    cargo.reset();
    lifecycle.clear();
    bodies.clear();world=trace=undefined;truck=player=grip=null;accumulator=0;
    for(const d of displays){d.body=null;d.stand.tailgate=0}
    if(s.truck)s.truck.tailgate=0;
    s.drops.length=s.cargo.length=0;s.carrying=s.throwAim=null;
    for(const tree of s.trees)Object.assign(tree,{cut:false,hits:0,marks:[],fall:null,regrowIn:0});
  }
  const strikeCargo=(bear:Point,kind:string)=>cargo.strike(world,truck,bear,kind);
  return {prepare,fell,tick,pick,release,previewThrow,launchLog,settledStakes,isSettledStake,lockStake,resolveStake,moveGrip,reset,arriveHome,
    markTreeCut,regrowTree,spawnRemoteLog,setLogPose,changeTruck,removeLog,getLogBody,
    cargoLoad:cargo.cargoLoad,saleCargo:cargo.saleCargo,strikeCargo};
}
