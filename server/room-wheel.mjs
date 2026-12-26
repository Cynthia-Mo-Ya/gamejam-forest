import {beginSpin,canStakeAll,lockedStake,nearTable,onRug,stepSpin} from '../play/rules/casino.js';

// The room simulates a release by the mat all the way to rest. Only the
// depositor may stake it. A spin owns its logs even if that player leaves.
/**
 * @param {import('../play/types.js').RoomWheelSim} sim
 * @param {Map<string, import('../play/types.js').RoomClient>} players
 * @param {(msg: Record<string, unknown>) => void} broadcast
 * @param {(log: import('../play/types.js').WorldLog) => void} remove
 * @param {() => number} [random]
 */
export function createRoomWheel(sim,players,broadcast,remove,random=Math.random){
  const {state:s,physics}=sim,door=sim.layout.nodes?.Z,table=s.roulette;
  /** @type {Map<import('../play/types.js').WorldLog, string>} */
  const deposits=new Map();
  let serial=0,last='';
  /** @type {number | undefined} */
  let lastTime=0;

  /**
   * @param {import('../play/types.js').WorldLog} log
   * @param {import('../play/types.js').RoomClient} client
   * @param {number[] | undefined} motion
   */
  function drop(log,client,motion){
    deposits.set(log,client.id);
    const body=physics.getLogBody(log);
    if(Array.isArray(motion)&&motion.length===6&&motion.every(Number.isFinite)&&
      Math.hypot(motion[0],motion[1],motion[2])<=18&&Math.hypot(motion[3],motion[4],motion[5])<=30){
      body.velocity.set(motion[0],motion[1],motion[2]);
      body.angularVelocity.set(motion[3],motion[4],motion[5]);
    }
  }
  /**
   * @param {import('../play/types.js').WorldLog} log
   * @param {string} id
   */
  function canPick(log,id){
    if(lockedStake(table,log))return false;
    return !deposits.has(log)||deposits.get(log)===id||!onRug(door,log.x,log.y);
  }
  /** @param {string} id */
  function leave(id){
    for(const [log,owner] of deposits){
      if(owner===id&&!lockedStake(table,log))deposits.delete(log);
    }
  }
  /** @returns {import('../play/types.js').RouletteState} */
  function inspect(){
    /** @type {Array<[string, string]>} */
    const stakes=[];
    /** @type {Set<string>} */
    const waiting=new Set();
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
  /**
   * @param {boolean} [full]
   * @param {boolean} [snapshot]
   * @returns {import('../play/types.js').RouletteState | import('../play/types.js').RouletteClock | undefined}
   */
  function pack(full=false,snapshot=false){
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
  /**
   * @param {import('../play/types.js').RoomClient} client
   * @param {import('../play/types.js').WheelRequestMessage} msg
   */
  function request(client,msg){
    const p=client.lastState;
    /** @param {string} reason */
    const deny=reason=>client.send({type:'wheel_state',wheel:inspect(),reason});
    if(table.round?.rolling)return deny('等弹珠停稳后再押');
    if(!p?.hp||p.air||p.carryingKind||p.passenger||!nearTable(door,p,true))return deny('请回到抽奖屋再选色');
    /** @type {import('../play/types.js').WorldLog[]} */
    const mine=[];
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
      if(!beginSpin(table,random))return deny('请重新选色');
      if(table.round)Object.assign(table.round,{id:++serial,by:client.id,ids:mine.map(log=>log.netId)});
      for(const log of mine)physics.lockStake(log);
    }else{
      table.by=client.id;
      table.bet=msg.bet;
    }
    broadcast({type:'wheel_state',wheel:pack(true)});
  }
  /** @param {number} dt */
  function tick(dt){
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
  return {drop,canPick,pick:/** @param {import('../play/types.js').WorldLog} log */log=>deposits.delete(log),leave,pack,request,tick};
}
