import type {WorldBroadcast} from '../packages/protocol/events.js';
import type {Peer,PeerPose} from '../packages/simulation/state.ts';
import type {RoomClient, PoseState, WorldLog, RoomLog as Log, ThrowSpec, WheelRequestMessage} from './room-types.js';
import type {Log as TimberLog,Tree} from '../packages/physics/timber-types.ts';
import type {Point} from '../packages/core/math.ts';
import type {WorldConstructor} from '../packages/physics/rapier.ts';
import {deliver} from './room-delivery.ts';
import layout from '../design/layout.json' with { type: 'json' };
import {gameLayout} from '../packages/world/game-layout.ts';
import {createSession} from '../packages/simulation/sim-session.ts';
import {gameClock} from '../packages/core/game-clock.ts';
import {packBear,packLog,sameLog,validThrow,maxLogBatch} from '../packages/protocol/world-sync.ts';
import {displayDistance,gates} from '../packages/gameplay/tailgate.ts';
import {canFell,damageByTool} from '../packages/gameplay/harvest.ts';
import {workers} from '../packages/gameplay/pet-catalog.ts';
import {logPrice,nearTable} from '../packages/gameplay/casino.ts';
import {createRoomWheel} from './room-wheel.ts';
import {createForestWorldState} from '../packages/gameplay/forest-sync.ts';
import {freight} from '../packages/gameplay/routes.ts';
import {glove} from '../packages/gameplay/snap.ts';
import {approachesBridge,stepTreeBridge} from '../packages/gameplay/commute.ts';

export const published=gameLayout({...layout,tutorial:false});
type Players = Map<string,RoomClient>;
type Publish = (packet: WorldBroadcast)=>void;
type Mark = Point & {z:number;damage:number};
interface LogPose extends Point {
  height:number;
  rotation:number[];
  load?:string|null;
  loose?:boolean;
}
interface Drop extends LogPose {
  logId:string;
  local?:boolean;
  motion?:number[];
  throwSpec?:ThrowSpec;
}
type Strike = {type:'tree_hit';index:number;pet?:boolean;mark?:Mark;loud?:boolean}
  | {type:'snap_trees';indices:number[]};
type WorldAction = Strike
  | {type:'forest_bell'}
  | (WheelRequestMessage & {type:'wheel_spin'|'wheel_choose'})
  | {type:'bear_repel';bearIndex:number;mode:number}
  | {type:'log_pick'|'log_recover';logId:string}
  | ({type:'log_drop'} & Drop)
  | {type:'log_batch';logs:Drop[]};

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
function position(p:Partial<Point>|null|undefined):p is Point {
  return !!p && typeof p.x==='number' && typeof p.y==='number' && Math.abs(p.x)<1000 && Math.abs(p.y)<1000;
}
const positioned=(p:PoseState & Point):p is PeerPose=>p.air!=null&&p.yaw!=null;
const pose=(p:LogPose)=>position(p)&&Number.isFinite(p.height)&&Math.abs(p.height)<200&&
  Array.isArray(p.rotation)&&p.rotation.length===4&&p.rotation.every(Number.isFinite)&&
  Math.abs(Math.hypot(...p.rotation)-1)<.01;
const noop=()=>{};
const validLoad=(p:LogPose)=>['cargo','near','rug'].includes(p.load??'')&&typeof p.loose==='boolean';

// Allow the ends to overhang a rail, including during the brief airborne
// grace period. The semi's trailer follows its own yaw around bends.
function collectCargo(out:TimberLog[],logs:Iterable<Log>,driver:RoomClient){
  const truck=driver.lastState?.truck;
  if(!truck)return;
  const yaw=(truck.yaw||0)-(truck.ride===6?truck.bend||0:0);
  const bed={id:truck.ride,x:truck.x,y:truck.y,c:Math.cos(yaw),v:Math.sin(yaw)};
  const reach=(gates[truck.ride]?.width??.9)+1.7;
  for(const log of logs){
    if(log.ownerId!==driver.id)continue;
    if(!driver.logBatch||(log.load==='cargo'&&displayDistance(log,bed)<=reach))out.push(log);
  }
}

// One WASM module per process, one simulation and disposable world per room.
export function publishedRooms(PhysicsWorld:WorldConstructor){
  return (players:Players,broadcast:Publish)=>createRoomWorld(players,broadcast,
    createSession(published,{PhysicsWorld}));
}

// One fixed-step simulation per room. Never run a player's input, shop,
// tutorial or pause loop here. Only the public world advances on this clock.
export function createRoomWorld(players:Players,broadcast:Publish,sim=createSession(published),random=Math.random){
  const {physics,pursuit}=sim;
  // A public world has no local avatar. A sampled driver can guide the
  // pursuit, but can never leave a second invisible body at the cabin.
  const s=sim.state;
  s.worldOnly=true;
  const forest=createForestWorldState(s),{safe}=freight(sim.layout);
  const logs=new Map<string,Log>();
  let serial=0;
  function register(wood:TimberLog){
    let id=wood.netId;
    if(!id||logs.has(id)){
      do{id='wood_'+(++serial)}while(logs.has(id));
    }
    const log=Object.assign(wood,{netId:id});
    logs.set(id,log);
    return log;
  }
  // Preserve supplied IDs before numbering an unlabelled or duplicate
  // drop, even when the unlabelled one appears first in a test map.
  if(s.drops.length){
    const pending:TimberLog[]=[];
    for(const wood of s.drops){
      if(wood.netId&&!logs.has(wood.netId))register(wood);
      else pending.push(wood);
    }
    for(const wood of pending)register(wood);
  }
  const sent=new Map<string,WorldLog>();
  const wheel=createRoomWheel(sim,players,broadcast,log=>{
    logs.delete(log.netId);sent.delete(log.netId);
  },random);
  let frame=0;
  let target:RoomClient|null=null;
  const peers=new Map<string,Peer>();
  const contacts=new WeakMap<RoomClient,Peer>();
  function recordPeer(client:RoomClient,pose:PoseState & Point,lastSeen:number){
    // The room uses the last accepted pose directly. Smoothing is exclusive
    // to the screen. Replay fixtures can omit the vertical view fields.
    const target=positioned(pose)?pose:{...pose,yaw:pose.yaw??0,air:pose.air??0};
    let peer=contacts.get(client);
    if(!peer){
      peer={id:client.id,name:client.name,boardSlot:client.boardSlot,target,current:target,lastSeen};
      contacts.set(client,peer);
    }else{
      peer.current=peer.target=target;
      peer.lastSeen=lastSeen;
    }
    peers.set(client.id,peer);
  }
  const drivers:RoomClient[]=[];
  const previousPositions=new WeakMap<RoomClient,Point>();
  function approachingBridge(){
    for(const player of players.values()){
      const p=player.lastState;
      if(!position(p))continue;
      let previous=previousPositions.get(player);
      if(!previous)previousPositions.set(player,previous={x:p.x,y:p.y});
      if(approachesBridge(sim.layout,p,previous))return true;
    }
    return false;
  }
  // Use the same peer targets and projectile contacts as the LAN simulation.
  // No local avatar participates in the room's collision detection.
  sim.setNet({peers,onLogHit(id:string,by:string,yaw:number){
    const victim=players.get(id);
    if(!victim||Date.now()-victim.lastImpact<200)return;
    victim.lastImpact=Date.now();
    deliver(victim,{type:'log_hit',by,yaw});
  }});
  s.skateboard=null;
  s.strikeCargo=(bear,kind)=>{
    deliver(target??undefined,{type:'bear_vehicle',index:s.bears.indexOf(bear),kind});
    return true;
  };
  s.onTreeRegrow=tree=>broadcast({type:'tree_regrow',index:tree.index});
  s.regrowthBlocked=(tree,radius)=>{
    for(const {lastState:p} of players.values()){
      if(!position(p))continue;
      if(distance(tree,p)<radius+.4||p.truck&&distance(tree,p.truck)<radius+1.4||
        p.skateboard&&distance(tree,p.skateboard)<radius+.5)return true;
    }
    return false;
  };

  function snapshot(client:RoomClient){
    deliver(client,{type:'world_snapshot',forest:forest.pack(true),wheel:wheel.pack(true,true),trees:s.trees.filter(t=>t.hits||t.cut)
      .map(({index,hits,cut,marks})=>({index,hits,cut,marks})),
      logs:Array.from(logs.values(),packLog),bears:s.bears.map(b=>packBear(b,target?.id)),bridge:s.treeBridge});
  }
  function publish(){
    const full=frame++%30===0,changed=[];
    for(const [id,log] of logs){
      if(!full&&sameLog(log,sent.get(id)))continue;
      const spec=packLog(log);
      changed.push(spec);
      sent.set(id,spec);
    }
    broadcast({type:full?'world_tick':'world_delta',logs:changed,bears:s.bears.map(b=>packBear(b,target?.id)),
      bridge:s.treeBridge,wheel:wheel.pack(full),forest:forest.pack()});
  }

  function refreshPlayers(){
    peers.clear();
    const now=Date.now(),time=performance.now();
    drivers.length=0;
    for(const client of players.values()){
      const p=client.lastState,age=now-(client.lastUpdate??-Infinity);
      if(!position(p)||!p.hp||age>1200)continue;
      // Only the active delivery uses the full vehicle pursuit. The other
      // bears track their own players by id, including the room creator.
      if(p.driving&&p.loaded&&position(p.truck)&&[3,4,5,6].includes(p.truck.ride)){
        if(client===target)drivers.unshift(client);
        else drivers.push(client);
      }
      if(!p.driving)recordPeer(client,p,time-age);
    }
    // A player pose can arrive just before an unload or a batch. Keep the
    // current target while it has real cargo, then try the other drivers.
    target=null;
    for(const driver of drivers){
      collectCargo(s.cargo,logs.values(),driver);
      if(s.cargo.length){target=driver;break}
    }
    const p=target?.lastState;
    Object.assign(s,{x:p?.x??18,y:p?.y??97,yaw:p?.yaw||0,
      deliveryChase:!!p?.deliveryChase,deliveryPace:p?.deliveryPace||0});
  }
  function tick(dt:number){
    forest.tick(dt);
    refreshPlayers();
    const truck=target?.lastState?.truck;
    if(truck){
      s.driving=true;
      s.truck={...truck};
    }
    if(s.deliveryChase&&!s.chase)pursuit.alarm(true);
    pursuit.tick(dt);
    pursuit.status();
    // A sampled target is not a physical avatar or a gripped log.
    s.carrying=null;
    s.driving=false;
    s.truck=null;
    s.cargo.length=0;
    physics.tick(dt);
    const trigger=s.treeBridge.phase==='standing'&&approachingBridge();
    stepTreeBridge(s.treeBridge,dt,trigger,noop,noop);
    const settled=wheel.tick(dt);
    if(++ticks%4===0||settled)publish();
  }
  let ticks=0,last=performance.now();
  const clock=gameClock(tick);
  function advance(now:number){
    clock.advance((now-last)/1000);
    last=now;
  }

  function setHealth(index:number,value:number){
    const tree=Number.isInteger(index)?s.trees[index]:undefined;
    if(!tree||!canFell(tree)||!Number.isInteger(value)||value<1||value>tree.wood.hp)return;
    tree.hits=tree.wood.hp-value;
    tree.marks.length=0;
    broadcast({type:'tree_state',index,hits:tree.hits,cut:false,clearMarks:true});
  }
  function announce(tree:Tree,wood:TimberLog|null,client:RoomClient,mark:Mark|null=null,pet=false){
    const log=wood&&register(wood);
    broadcast({type:'tree_state',index:tree.index,hits:tree.hits,cut:tree.cut,
      by:client.id,pet,mark,log:log?packLog(log):null});
  }
  function strike(client:RoomClient,msg:Strike){
    const p=client.lastState;
    if(!position(p)||!p.hp||p.passenger||p.driving)return;
    const source={...p,playerId:client.id};
    recordPeer(client,p,performance.now());
    if(msg.type==='snap_trees'){
      if(p.axe!==glove.level||!Array.isArray(msg.indices)||Date.now()<(client.snapReady??0))return;
      const indices=msg.indices.filter(i=>Number.isInteger(i)&&s.trees[i]&&distance(p,s.trees[i])<=glove.radius+.5);
      for(const {tree,log} of sim.applyRemoteSnap(indices,source))announce(tree,log,client);
      client.snapReady=Date.now()+glove.cooldown*1000;
      return;
    }
    const tree=Number.isInteger(msg.index)?s.trees[msg.index]:undefined;
    const pet=msg.pet===true;
    const power=pet?(typeof p.pet==='string'?workers[p.pet]?.damage:undefined)
      :(typeof p.axe==='number'?damageByTool[p.axe]:undefined);
    if(!tree||!canFell(tree)||power==null||!Number.isFinite(power)||distance(p,tree)>(pet?15.5:5.5))return;
    const damage=Math.min(power,tree.wood.hp-tree.hits);
    const m=msg.mark;
    const mark=m&&[m.x,m.y,m.z].every(Number.isFinite)?{x:m.x,y:m.y,z:m.z,damage}:null;
    const chasing=()=>s.bears.some(b=>b.chasing&&b.targetId===client.id);
    const wasChased=chasing();
    const result=sim.applyRemoteTreeHit(tree.index,damage,mark,source);
    if(msg.loud&&!chasing())pursuit.alarm(false,tree,{targetId:client.id});
    if(result)announce(tree,result.log,client,mark,pet);
    if(!wasChased&&chasing())deliver(client,{type:'tree_alarm'});
  }
  function clearOwner(log:Log){
    log.ownerId=null;
    log.load=null;
    log.loose=false;
  }
  function release(log:Log,p:LogPose){
    clearOwner(log);
    physics.setLogPose(log,{x:p.x,y:p.y,height:p.height,rotation:p.rotation,carrierId:null,falling:false},false);
    sent.delete(log.netId);
  }
  function attach(log:Log,client:RoomClient,p:LogPose){
    log.ownerId=client.id;
    log.load=client.logBatch?p.load:null;
    log.loose=log.load==='cargo'&&p.loose===true;
    physics.setLogPose(log,{x:p.x,y:p.y,height:p.height,rotation:p.rotation,carrierId:null},true);
  }
  // A carried log is hidden at y=-50 on the authoritative simulation.  Do
  // not reuse that pose if a client sends a stale/invalid release or leaves.
  function playerDrop(client:RoomClient,log:Log){
    const p=position(client.lastState)?client.lastState:log;
    return {x:p.x,y:p.y,height:sim.ground(p.x,p.y)+1,rotation:log.rotation};
  }
  function validRelease(client:RoomClient,log:Log,msg:Drop){
    const p=client.lastState;
    if(!pose(msg))return false;
    if(msg.throwSpec)return log.carrierId===client.id&&position(p)&&Date.now()-(client.lastUpdate??-Infinity)<=1000&&
      typeof p.air==='number'&&validThrow({...p,air:p.air},{...msg,throwSpec:msg.throwSpec},sim.ground);
    // The owner can walk away from a parked truck or a rug deposit.
    if(Math.abs(msg.height-sim.ground(msg.x,msg.y))>9)return false;
    if(log.ownerId===client.id&&distance(log,msg)<=7)return true;
    if(!position(p))return false;
    const truck=position(p.truck)?p.truck:null;
    return distance(p,msg)<=7||(truck&&distance(truck,msg)<=11);
  }
  function swapCargo(a:RoomClient,b:RoomClient){
    const cargo:Record<string,WorldLog[]>={[a.id]:[],[b.id]:[]};
    for(const log of logs.values()){
      if(log.load!=='cargo')continue;
      const next=log.ownerId===a.id?b:log.ownerId===b.id?a:null;
      if(!next)continue;
      log.ownerId=next.id;
      cargo[next.id].push({...packLog(log),loose:log.loose});
    }
    return cargo;
  }
  function leave(client:RoomClient){
    wheel.leave(client.id);
    for(const log of logs.values()){
      if(log.ownerId===client.id){release(log,log);continue}
      if(log.carrierId!==client.id)continue;
      release(log,playerDrop(client,log));
    }
    if(target===client)target=null;
  }
  function sell(client:RoomClient,ids:string[]){
    const sold=[];
    let delta=0,baseValue=0;
    for(const id of ids){
      const log=logs.get(id);
      if(!log||log.carrierId!==client.id&&log.ownerId!==client.id)continue;
      delta+=logPrice(log);
      baseValue+=log.basePrice;
      logs.delete(id);sent.delete(id);
      physics.removeLog(log);
      sold.push(id);
    }
    if(sold.length){
      forest.delivery();
      broadcast({type:'log_sold',logIds:sold,by:client.id});
    }
    return {delta,baseValue,trips:s.trips};
  }
  function handle(client:RoomClient,packet:object){
    // These are internal simulation events. Live connections can enqueue only
    // controls. Old pose replays additionally run the checks in each branch.
    const msg=packet as WorldAction;
    const p=client.lastState;
    switch(msg.type){
      case 'forest_bell':
        if(!s.bellTime&&position(p)&&p.hp&&safe(p)&&
          (p.deliveryChase||s.bears.some(b=>b.chasing&&b.targetId===client.id))){
          forest.ring();
          publish();
        }
        break;
      case 'wheel_choose':case 'wheel_spin':
        if(client.roomWheel)wheel.request(client,msg);
        break;
      case 'tree_hit':case 'snap_trees':
        strike(client,msg);
        break;
      case 'bear_repel':
        if(position(p)&&Number.isInteger(msg.bearIndex)&&Date.now()-(client.lastUpdate??-Infinity)<1000){
          sim.applyRemoteBearRepel(msg.bearIndex,msg.mode,{...p,playerId:client.id});
        }
        break;
      case 'log_pick': {
        const log=logs.get(msg.logId);
        if(!log)break;
        if(wheel.canPick(log,client.id)&&!log.carrierId&&(!log.ownerId||log.ownerId===client.id)&&!log.falling&&!log.inFlight&&position(p)&&distance(p,log)<4.5){
          wheel.pick(log);
          clearOwner(log);
          log.carrierId=client.id;
          physics.setLogPose(log,{height:-50,x:log.x,y:log.y},true);
          broadcast({type:'log_claimed',logId:log.netId,carrierId:client.id});
        }else deliver(client,{type:'log_denied',log:packLog(log)});
        break;
      }
      case 'log_drop': {
        const log=logs.get(msg.logId);
        if(!log||log.carrierId!==client.id&&log.ownerId!==client.id)break;
        if(!validRelease(client,log,msg)||(msg.local&&client.logBatch&&!validLoad(msg))){
          release(log,playerDrop(client,log));
          deliver(client,{type:'log_denied',log:packLog(log)});
        }else if(msg.throwSpec){
          release(log,msg);
          physics.launchLog(log,msg.throwSpec,client.id);
        }else if(log.carrierId===client.id&&nearTable(sim.layout.nodes?.Z,msg)){
          release(log,msg);
          // Older pages would run a second draw locally. Return the log
          // to the shared floor and revoke their predicted attachment.
          if(client.roomWheel===false){
            if(msg.local)deliver(client,{type:'log_denied',log:packLog(log)});
          }else wheel.drop(log,client,msg.motion);
        }else if(msg.local)attach(log,client,msg);
        else release(log,msg);
        break;
      }
      case 'log_batch': {
        if(!client.logBatch||!Array.isArray(msg.logs)||msg.logs.length>maxLogBatch)break;
        for(const item of msg.logs){
          // Batches can only move logs already assigned by log_drop.
          const log=logs.get(item?.logId);
          if(!log||log.ownerId!==client.id||item.throwSpec||!validLoad(item)||!validRelease(client,log,item))continue;
          attach(log,client,item);
        }
        break;
      }
      case 'log_recover': {
        const log=logs.get(msg.logId);
        if(log?.ownerId===client.id)release(log,log);
        else if(log?.carrierId===client.id)release(log,playerDrop(client,log));
        // release invalidates the cached pose, so the next world delta
        // also restores the owner who lost their local body.
        break;
      }
      // In particular, no player may replace the room snapshot, tick,
      // tree state or ownership by publishing a former host packet.
      default:return false;
    }
    return true;
  }
  return {advance,publish,snapshot,handle,swapCargo,leave,sell,setHealth,dispose:()=>physics.reset()};
}
