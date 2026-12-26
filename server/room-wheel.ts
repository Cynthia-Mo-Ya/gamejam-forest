import type {WorldEvent} from '../packages/protocol/events.js';
import type {RoomClient, RoomWheelSim, RoomRouletteRound, RouletteTable, RouletteClock, RouletteState, WheelRequestMessage, RoomLog} from './room-types.js';
import {deliver} from './room-delivery.ts';
import {drawSpin,canStakeAll,lockedStake,nearTable,onRug,stepSpin} from '../packages/gameplay/casino.ts';

type LiveRound=Omit<RoomRouletteRound,'logs'> & {logs:RoomLog[]};

// The shared initializer supplies an empty table. From here on all stakes
// have room log IDs, and every round is tagged before it can be published.
function claimTable(table: RouletteTable): asserts table is RouletteTable<LiveRound> {
  if (table.logs.length || table.mine?.length || table.round) throw new Error('新房间的轮盘必须为空');
}

// The room simulates a release by the mat all the way to rest. Only the
// depositor may stake it. A spin owns its logs even if that player leaves.
export function createRoomWheel(sim: RoomWheelSim,players: Map<string, RoomClient>,broadcast: (msg: WorldEvent) => void,remove: (log: RoomLog) => void,random: () => number=Math.random){
  const {state:s,physics}=sim,door=sim.layout.nodes?.Z;
  claimTable(s.roulette);
  const table=s.roulette;
  const deposits=new Map<RoomLog,string>();
  let serial=0,last='';
  let lastTime: number | undefined=0;

  function drop(log: RoomLog,client: RoomClient,motion: number[] | undefined){
    const body=physics.getLogBody(log);
    if(!body)return;
    deposits.set(log,client.id);
    if(Array.isArray(motion)&&motion.length===6&&motion.every(Number.isFinite)&&
      Math.hypot(motion[0],motion[1],motion[2])<=18&&Math.hypot(motion[3],motion[4],motion[5])<=30){
      body.velocity.set(motion[0],motion[1],motion[2]);
      body.angularVelocity.set(motion[3],motion[4],motion[5]);
    }
  }
  function canPick(log: RoomLog,id: string){
    if(lockedStake(table,log))return false;
    return !deposits.has(log)||deposits.get(log)===id||!onRug(door,log.x,log.y);
  }
  function leave(id: string){
    for(const [log,owner] of deposits){
      if(owner===id&&!lockedStake(table,log))deposits.delete(log);
    }
  }
  function inspect(): RouletteState{
    const stakes: Array<[string, string]>=[];
    const waiting: Set<string>=new Set();
    for(const [log,owner] of deposits){
      if(!nearTable(door,log)){deposits.delete(log);continue}
      if(!onRug(door,log.x,log.y))continue;
      if(physics.isSettledStake(log))stakes.push([log.netId,owner]);
      else waiting.add(owner);
    }
    if(!table.round?.rolling&&!stakes.some(([,id])=>id===table.by)){
      table.by=table.bet=null;
    }
    const r=table.round;
    const round=r&&{id:r.id,by:r.by,index:r.index,offset:r.offset,bet:r.bet,elapsed:r.elapsed,
      rolling:r.rolling,ids:r.ids};
    return {stakes,waiting:[...waiting],by:table.by,bet:table.bet,round};
  }
  function pack(full:true, snapshot?:boolean):RouletteState;
  function pack(full?:boolean, snapshot?:boolean):RouletteState | RouletteClock | undefined;
  function pack(full: boolean=false,snapshot: boolean=false): RouletteState | RouletteClock | undefined{
    if(!full&&!deposits.size&&!table.round?.rolling&&!last)return;
    const state=inspect();
    // A round's pocket and log IDs are immutable. While the wheel spins,
    // only send its clock unless another deposit changes the mat.
    const r=state.round;
    const signature=state.stakes.length||state.waiting.length||r?.rolling
      ?JSON.stringify([state.stakes,state.waiting,state.by,state.bet,r?.id,r?.rolling]):'';
    if(!full&&signature===last){
      if(!r?.rolling||r.elapsed===lastTime)return;
      lastTime=r.elapsed;
      return {clock:r.id,elapsed:r.elapsed};
    }
    if(!snapshot){last=signature;lastTime=r?.elapsed}
    return state;
  }
  function request(client: RoomClient,msg: WheelRequestMessage){
    const p=client.lastState;
    const deny=(reason: string)=>deliver(client,{type:'wheel_state',wheel:inspect(),reason});
    if(table.round?.rolling)return deny('等弹珠停稳后再押');
    if(!p?.hp||p.air||p.carryingKind||p.passenger||!nearTable(door,p,true))return deny('请回到抽奖屋再选色');
    const mine: RoomLog[]=[];
    for(const [log,owner] of deposits){
      if(owner!==client.id||!onRug(door,log.x,log.y))continue;
      if(!physics.isSettledStake(log))return deny('等地毯上的原木停稳');
      mine.push(log);
    }
    if(!canStakeAll(mine,msg.bet))return deny('请检查地毯上的原木和倍率');
    if(msg.type==='wheel_spin'){
      const ids=new Set(Array.isArray(msg.logIds)?msg.logIds:[]);
      if(table.by!==client.id||table.bet!==msg.bet||ids.size!==mine.length||mine.some(log=>!ids.has(log.netId))){
        return deny('原木或选色已变化，请重新确认');
      }
      table.logs=mine;
      const round=drawSpin(table,random);
      if(!round)return deny('请重新选色');
      table.round={...round,id:++serial,by:client.id,ids:mine.map(log=>log.netId)};
      for(const log of mine)physics.lockStake(log);
    }else{
      table.by=client.id;
      table.bet=msg.bet;
    }
    broadcast({type:'wheel_state',wheel:pack(true)});
  }
  function tick(dt: number){
    const result=stepSpin(table,dt);
    if(!result)return;
    const r=table.round;
    if(!r)return;
    for(const log of r.logs){
      physics.resolveStake(log,result.won);
      if(!result.won){deposits.delete(log);remove(log)}
      else if(!players.has(r.by))deposits.delete(log);
    }
    if(!result.won){
      table.by=null;
      broadcast({type:'log_wager_lost',logIds:r.ids,by:r.by});
    }
    // Keep the final wheel position for late joiners without retaining
    // the physics objects of sold or lost timber.
    r.logs=table.logs=[];
    return true;
  }
  return {drop,canPick,pick:(log: RoomLog)=>deposits.delete(log),leave,pack,request,tick};
}
