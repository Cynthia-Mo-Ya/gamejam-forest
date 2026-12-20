import layout from '../design/layout.json' with { type: 'json' };
import {createSim} from '../play/sim.js';
import {gameClock} from '../play/game-clock.js';
import {packBear,packLog,sameLog,validThrow} from '../play/world-sync.js';
import {damageByTool} from '../play/harvest.js';
import {workers} from '../play/pet-catalog.mjs';
import {logPrice,onRug} from '../play/casino.js';
import {glove} from '../play/snap.js';
import {stepTreeBridge} from '../play/commute.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const position=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<1000&&Math.abs(p.y)<1000;
const pose=p=>position(p)&&Number.isFinite(p.height)&&Math.abs(p.height)<200&&
  Array.isArray(p.rotation)&&p.rotation.length===4&&p.rotation.every(Number.isFinite)&&
  Math.abs(Math.hypot(...p.rotation)-1)<.01;
const noop=()=>{};

// One fixed-step simulation per room. Never run a player's input, shop,
// tutorial or pause loop here. Only the public world advances on this clock.
export function createRoomWorld(players,broadcast){
  const sim=createSim({...layout,tutorial:false});
  const {state:s,physics,pursuit}=sim;
  const logs=new Map(),sent=new Map();
  let serial=0,frame=0,target=null;
  const peers=new Map();
  // Use the same peer targets and projectile contacts as the LAN simulation.
  // No local avatar participates in the room's collision detection.
  sim.setNet({peers,onLogHit(id,by,yaw){
    const victim=players.get(id);
    if(!victim||Date.now()-victim.lastImpact<200)return;
    victim.lastImpact=Date.now();
    victim.send({type:'log_hit',by,yaw});
  }});
  s.skateboard=null;
  s.strikeCargo=(bear,kind)=>{
    target?.send({type:'bear_vehicle',index:s.bears.indexOf(bear),kind});
    return true;
  };
  s.onTreeRegrow=tree=>broadcast({type:'tree_regrow',index:tree.index});
  s.regrowthBlocked=(tree,radius)=>{
    for(const {lastState:p} of players.values()){
      if(!p)continue;
      if(distance(tree,p)<radius+.4||p.truck&&distance(tree,p.truck)<radius+1.4||
        p.skateboard&&distance(tree,p.skateboard)<radius+.5)return true;
    }
    return false;
  };

  function snapshot(client){
    client.send({type:'world_snapshot',trees:s.trees.filter(t=>t.hits||t.cut)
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
      bridge:s.treeBridge});
  }

  function refreshPlayers(){
    peers.clear();
    const now=Date.now(),time=performance.now();
    let driver=null;
    for(const client of players.values()){
      const p=client.lastState,age=now-client.lastUpdate;
      if(!position(p)||!p.hp||age>1200)continue;
      // Only the active delivery uses the full vehicle pursuit. The other
      // bears track their own players by id, including the room creator.
      if(p.driving&&position(p.truck)&&p.loaded&&(!driver||client===target))driver=client;
      if(!p.driving)peers.set(client.id,{id:client.id,target:p,lastSeen:time-age});
    }
    target=driver;
    const p=target?.lastState;
    Object.assign(s,{x:p?.x??18,y:p?.y??97,yaw:p?.yaw||0,passenger:!p,
      deliveryChase:!!p?.deliveryChase,deliveryPace:p?.deliveryPace||0});
  }
  function tick(dt){
    refreshPlayers();
    const truck=target?.lastState?.truck;
    if(target?.lastState?.driving&&position(truck)&&[3,4,5,6].includes(truck.ride)){
      s.driving=true;
      s.truck={...truck};
      s.cargo=Array.from(logs.values()).filter(log=>log.ownerId===target.id);
    }
    if(s.deliveryChase&&!s.chase)pursuit.alarm(true);
    pursuit.tick(dt);
    pursuit.status();
    // A sampled target is not a physical avatar or a gripped log.
    s.carrying=null;
    s.passenger=true;
    s.driving=false;
    s.truck=null;
    s.cargo.length=0;
    physics.tick(dt);
    if(s.treeBridge.phase==='standing'){
      for(const {lastState:p} of players.values()){
        if(!position(p))continue;
        stepTreeBridge(sim.layout,{...p,treeBridge:s.treeBridge},dt,noop,noop);
        if(s.treeBridge.phase!=='standing')break;
      }
    }else stepTreeBridge(sim.layout,s,dt,noop,noop);
    if(++ticks%4===0)publish();
  }
  let ticks=0,last=performance.now();
  const clock=gameClock(tick);
  function advance(now){
    clock.advance((now-last)/1000);
    last=now;
  }

  function setHealth(index,value){
    const tree=Number.isInteger(index)&&s.trees[index];
    if(!tree||tree.cut||!Number.isInteger(value)||value<1||value>tree.wood.hp)return;
    tree.hits=tree.wood.hp-value;
    tree.marks.length=0;
    broadcast({type:'tree_state',index,hits:tree.hits,cut:false,clearMarks:true});
  }
  function announce(tree,log,client,mark=null,pet=false){
    if(log){
      log.netId='wood_'+(++serial);
      logs.set(log.netId,log);
    }
    broadcast({type:'tree_state',index:tree.index,hits:tree.hits,cut:tree.cut,
      by:client.id,pet,mark,log:log?packLog(log):null});
  }
  function strike(client,msg){
    const p=client.lastState;
    if(!position(p)||!p.hp||p.passenger||p.driving)return;
    const source={...p,playerId:client.id};
    peers.set(client.id,{id:client.id,target:p,lastSeen:performance.now()});
    if(msg.type==='snap_trees'){
      if(p.axe!==glove.level||!Array.isArray(msg.indices)||Date.now()<client.snapReady)return;
      const indices=msg.indices.filter(i=>Number.isInteger(i)&&s.trees[i]&&distance(p,s.trees[i])<=glove.radius+.5);
      for(const {tree,log} of sim.applyRemoteSnap(indices,source))announce(tree,log,client);
      client.snapReady=Date.now()+glove.cooldown*1000;
      return;
    }
    const tree=Number.isInteger(msg.index)&&s.trees[msg.index];
    const pet=msg.pet===true;
    const power=pet?workers[p.pet]?.damage:damageByTool[p.axe];
    if(!tree||tree.cut||!Number.isFinite(power)||distance(p,tree)>(pet?15.5:5.5))return;
    const damage=Math.min(power,tree.wood.hp-tree.hits);
    const m=msg.mark;
    const mark=m&&[m.x,m.y,m.z].every(Number.isFinite)?{x:m.x,y:m.y,z:m.z,damage}:null;
    const chasing=()=>s.bears.some(b=>b.chasing&&b.targetId===client.id);
    const wasChased=chasing();
    const result=sim.applyRemoteTreeHit(tree.index,damage,mark,source);
    if(msg.loud&&!chasing())pursuit.alarm(false,tree,{targetId:client.id});
    announce(tree,result.log,client,mark,pet);
    if(!wasChased&&chasing())client.send({type:'tree_alarm'});
  }
  function release(log,p){
    log.ownerId=null;
    physics.setLogPose(log,{x:p.x,y:p.y,height:p.height,rotation:p.rotation,carrierId:null,falling:false},false);
    sent.delete(log.netId);
  }
  // A carried log is hidden at y=-50 on the authoritative simulation.  Do
  // not reuse that pose if a client sends a stale/invalid release or leaves.
  function playerDrop(client,log){
    const p=position(client.lastState)?client.lastState:log;
    return {x:p.x,y:p.y,height:sim.ground(p.x,p.y)+1,rotation:log.rotation};
  }
  function validRelease(client,log,msg){
    const p=client.lastState;
    if(!pose(msg))return false;
    if(msg.throwSpec)return log.carrierId===client.id&&position(p)&&Date.now()-client.lastUpdate<=1000&&
      validThrow(p,msg,sim.ground);
    // The owner can walk away from a parked truck or a rug deposit.
    if(Math.abs(msg.height-sim.ground(msg.x,msg.y))>9)return false;
    if(log.ownerId===client.id&&distance(log,msg)<=7)return true;
    if(!position(p))return false;
    const truck=position(p.truck)?p.truck:null;
    return distance(p,msg)<=7||(truck&&distance(truck,msg)<=11);
  }
  function leave(client){
    for(const log of logs.values()){
      if(log.ownerId===client.id){release(log,log);continue}
      if(log.carrierId!==client.id)continue;
      release(log,playerDrop(client,log));
    }
    if(target===client)target=null;
  }
  function sell(client,ids){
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
    if(sold.length)broadcast({type:'log_sold',logIds:sold,by:client.id});
    return {delta,baseValue};
  }
  function handle(client,msg){
    const p=client.lastState;
    switch(msg.type){
      case 'tree_hit':case 'snap_trees':
        strike(client,msg);
        break;
      case 'bear_repel':
        if(position(p)&&Number.isInteger(msg.bearIndex)&&Date.now()-client.lastUpdate<1000){
          sim.applyRemoteBearRepel(msg.bearIndex,msg.mode,{...p,playerId:client.id});
        }
        break;
      case 'log_pick': {
        const log=logs.get(msg.logId);
        if(!log)return;
        if(!log.carrierId&&(!log.ownerId||log.ownerId===client.id)&&!log.falling&&!log.inFlight&&position(p)&&distance(p,log)<4.5){
          log.ownerId=null;
          log.carrierId=client.id;
          physics.setLogPose(log,{height:-50,x:log.x,y:log.y},true);
          broadcast({type:'log_claimed',logId:log.netId,carrierId:client.id});
        }else client.send({type:'log_denied',log:packLog(log)});
        break;
      }
      case 'log_drop': {
        const log=logs.get(msg.logId);
        if(!log||log.carrierId!==client.id&&log.ownerId!==client.id)break;
        if(!validRelease(client,log,msg)){
          release(log,playerDrop(client,log));
          client.send({type:'log_denied',log:packLog(log)});
        }else if(msg.throwSpec){
          release(log,msg);
          physics.launchLog(log,msg.throwSpec,client.id);
        }else if(msg.local){
          log.ownerId=client.id;
          if(Number.isSafeInteger(msg.multiplier)&&msg.multiplier>0&&Number.isSafeInteger(msg.multiplier*log.basePrice))
            log.multiplier=msg.multiplier;
          physics.setLogPose(log,{x:msg.x,y:msg.y,height:msg.height,rotation:msg.rotation,carrierId:null},true);
        }else release(log,msg);
        break;
      }
      // Only the roulette settlement may consume a log without paying coins.
      // A missing local body is a recovery request, never a sale.
      case 'log_wager_lost': {
        const log=logs.get(msg.logId);
        if(log?.ownerId===client.id&&onRug(layout.nodes?.Z,log.x,log.y)){
          logs.delete(log.netId);sent.delete(log.netId);physics.removeLog(log);
          broadcast({type:'log_wager_lost',logIds:[log.netId],by:client.id});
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
  return {advance,snapshot,handle,leave,sell,setHealth,dispose:()=>physics.reset()};
}
