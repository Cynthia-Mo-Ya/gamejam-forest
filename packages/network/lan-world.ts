import type {TruckInfo,WorldLog} from '../core/state.js';
import type {Log,Tree,Throw} from '../physics/timber-types.ts';
import type {Simulation} from '../simulation/sim.ts';
import type {GameState,Peer} from '../simulation/state.ts';
import type {Snapshot,Welcome,WorldEvent,WorldBroadcast} from '../protocol/events.js';
import type {OwnerLogPose,LogBatchRow} from '../protocol/types.js';
import type {syncBears} from './bear-sync.ts';
import {keyframeInterval} from './lan-pose.ts';
import {worldVersion,ownerPose} from '../protocol/world-wire.ts';
import {sameLog,packLog,withinThrowReach,maxLogBatch} from '../protocol/world-sync.ts';
import {nearTable} from '../gameplay/casino.ts';
import {addMark} from '../gameplay/harvest.ts';
import {confirmPetWork} from '../simulation/pet-work.ts';

type KnownLog=Log & {netId:string};
type Attachment={until:number;last?:WorldLog & {load:string;loose:boolean}};
type WorldSample=Snapshot|Extract<WorldBroadcast,{type:'world_tick'|'world_delta'}>;
export type TreeHit=(state:GameState,tree:Tree,peer:Peer,pet?:boolean)=>void;

const identified=(log:Log):log is KnownLog=>!!log.netId;
// Each connection has a single log index. Predicted pickups, server poses,
// tree spawns and truck exchanges must agree on object identity.
export function createWorldReplica(sim:Simulation,peers:ReadonlyMap<string,Peer>,bears:ReturnType<typeof syncBears>,
  send:(event:{type:string;[key:string]:unknown})=>void,sendPose:()=>void,onPeerTreeHit?:TreeHit){
  const {state:s,physics}=sim;
  let playerId:string|undefined;
  // 全局原木索引: netId -> log object
  const logsById = new Map<string,Log>();
  const lastPose = new WeakMap<Log,WorldLog>();
  // Only the owner's solver has their moving truck.
  const attached = new Map<Log,Attachment>();
  let logBatch = false, compactWorld = false, refreshIn = 0;
  function attachment(log:Log) {
    if (s.cargo.includes(log)) return 'cargo';
    return 'near';
  }

  function syncAttachments(now:number, congested:boolean) {
    const full = refreshIn === 0;
    refreshIn = full ? keyframeInterval - 1 : refreshIn - 1;
    const logs:(LogBatchRow|OwnerLogPose)[] = [];
    for (const [log, entry] of attached) {
      if (!identified(log) || log === s.carrying) { attached.delete(log); continue; }
      const load = attachment(log);
      if (load !== 'cargo' && !s.drops.includes(log)) {
        // Keep live bodies indexed so the next world update reuses them.
        if (!physics.getLogBody(log)) logsById.delete(log.netId);
        send({type:'log_recover',logId:log.netId});
        attached.delete(log);
        continue;
      }
      const local = load !== 'near' || now < entry.until;
      // Ownership changes always use the reliable, standalone event.
      if (!local || !logBatch) {
        send({type:'log_drop',logId:log.netId,...packLog(log),local});
        if (!local) attached.delete(log);
        continue;
      }
      const loose = load === 'cargo' && !!log.loose;
      const prev = entry.last;
      if (!full && prev?.load === load && prev.loose === loose && (congested || sameLog(log, prev))) continue;
      const pose = entry.last = Object.assign(packLog(log), {load,loose});
      // Absolute transforms let the room apply each item independently.
      const {netId:logId,x,y,height,rotation} = pose;
      logs.push(compactWorld?ownerPose(pose):{logId,x,y,height,rotation,load,loose});
      if (logs.length === maxLogBatch) {
        send({type:'log_batch',logs,wire:compactWorld?worldVersion:undefined});
        logs.length = 0;
      }
    }
    if (logs.length) send({type:'log_batch',logs,wire:compactWorld?worldVersion:undefined});
  }
  const seen = new Set<string>();
  function reset(welcome?:Welcome){
    playerId=welcome?.playerId;
    logBatch=welcome?.logBatch===true;
    compactWorld=welcome?.worldVersion===worldVersion;
    refreshIn=0;
    logsById.clear();
    attached.clear();
    seen.clear();
  }

  function applyWorldSnapshot(msg:Snapshot) {
    for (const item of msg.trees || []) {
      const tree = s.trees[item.index];
      if (!tree || tree.protected) continue;
      if (item.marks) tree.marks = item.marks;
      if (item.cut) {
        physics.markTreeCut(tree);
      } else {
        tree.hits = item.hits;
      }
    }
    applyWorldTick(msg, true);
  }

  function applyWorldTick(msg:WorldSample, snapshot = false) {
    if (msg.bridge) Object.assign(s.treeBridge, msg.bridge);
    const delta = msg.type === 'world_delta';
    if (!delta) seen.clear();
    for (const spec of msg.logs || []) {
      if (!spec.netId) continue;
      if (!delta) seen.add(spec.netId);
      let log = logsById.get(spec.netId);
      // A stake may receive a multiplier-only patch. It cannot spawn,
      // reposition or clear ownership of a body on its own.
      if (delta && spec.x===undefined) {
        if (log && spec.multiplier>(log.multiplier??1)) log.multiplier=spec.multiplier;
        continue;
      }
      if(log && s.carrying===log)lastPose.set(log,spec);
      // A delayed acknowledgment of our pickup must not pull the predicted
      // throw back underground before the server processes its release.
      if (log?.inFlight && spec.carrierId === playerId) continue;
      // Keep the predicted pose through pickup and drop. A surviving stake
      // can only gain value, even when an older sample arrives after pickup.
      if (log && (attached.has(log) || log === s.carrying || s.cargo.includes(log))) {
        if (spec.multiplier > (log.multiplier ?? 1)) log.multiplier = spec.multiplier;
        continue;
      }
      if (!log) {
        log = physics.spawnRemoteLog({ ...spec, kinematic: true });
        logsById.set(spec.netId, log);
      } else {
        // 如果被远程队友扛着，移到地下隐藏避免地面出现幽灵原木（队友模型右肩会单独渲染）
        if (spec.carrierId && spec.carrierId !== playerId) {
          physics.setLogPose(log, { ...spec, height: -50 }, true);
        } else {
          physics.setLogPose(log, spec, true);
        }
      }
    }
    if (!delta) for (const [id, log] of logsById) {
      if (seen.has(id)) continue;
      if (log === s.carrying || s.cargo.includes(log)) continue;
      physics.removeLog(log);
      logsById.delete(id);
    }
    if (Array.isArray(msg.bears)) msg.bears.forEach((b, i) => bears.receive(b, i, snapshot));
    if (msg.wheel) sim.receiveWheel(msg.wheel,logsById,snapshot);
    if (msg.forest) sim.receiveForest(msg.forest,snapshot);
  }

  function receive(msg:WorldEvent){
    switch(msg.type){
      case 'tree_state': {
        const tree = s.trees[msg.index];
        if (!tree || tree.protected) return;
        const source = msg.by && peers.get(msg.by);
        const damage = msg.hits - tree.hits;
        const contact = source && !tree.cut && damage > 0;
        if (msg.clearMarks) tree.marks.length = 0;
        addMark(tree, msg.mark??null, damage);
        tree.hits = msg.hits;
        if (msg.cut && !tree.cut) {
          physics.markTreeCut(tree);
        }
        confirmPetWork(s, tree, msg.by === playerId && msg.pet ? damage : 0);
        sim.treeHealth(tree, msg.by === playerId && !msg.pet);
        if (contact) onPeerTreeHit?.(s, tree, source, msg.pet);
        if (msg.log && msg.log.netId && !logsById.has(msg.log.netId)) {
          const log = physics.spawnRemoteLog({ ...msg.log, kinematic: true }, tree);
          logsById.set(msg.log.netId, log);
        }
        break;
      }
      case 'tree_regrow': {
        const tree = s.trees[msg.index];
        if (tree) physics.regrowTree(tree);
        break;
      }
      case 'log_denied': {
        const log = logsById.get(msg.log.netId);
        if (!log) break;
        attached.delete(log);
        if (s.carrying === log) physics.release();
        physics.setLogPose(log, msg.log, true);
        sim.say('这根木头暂时无法抬起');
        break;
      }
      case 'log_claimed': {
        const log = logsById.get(msg.logId);
        if (!log || ((log.inFlight || attached.has(log)) && msg.carrierId === playerId)) return;
        attached.delete(log);
        log.carrierId = msg.carrierId;
        if (msg.carrierId !== playerId && log !== s.carrying) {
          physics.setLogPose(log, { x: log.x, y: log.y, height: -50, rotation: log.rotation }, true);
        }
        break;
      }
      case 'wheel_state':
        sim.receiveWheel(msg.wheel,logsById,false);
        if (msg.reason) sim.say(msg.reason);
        break;
      case 'log_wager_lost':
      case 'log_sold': {
        for (const id of msg.logIds || []) {
          const log = logsById.get(id);
          if (log) {
            attached.delete(log);
            physics.removeLog(log);
            logsById.delete(id);
          }
        }
        break;
      }
    }
  }

  function reconcileCarry(id:string|null) {
    const current=s.carrying;
    if(current?.netId===id)return;
    if(current) {
      physics.release();
      attached.delete(current);
      // Restore the latest room sample, including a teammate's claim.
      const pose=lastPose.get(current);
      const carrierId=pose?.carrierId===playerId?null:pose?.carrierId??null;
      physics.setLogPose(current,{...pose,carrierId},true);
    }
    const next=id&&logsById.get(id);
    if(!next)return;
    attached.delete(next);
    // The room accepted the pickup, so a visual fall/throw may have ended
    // one tick later here. Reuse the same log and its rigid body.
    physics.setLogPose(next,{carrierId:playerId,falling:false,inFlight:false},true);
    physics.pick(next);
  }

  function changeTruck(truck:TruckInfo|null|undefined,cargo:WorldLog[]){
    for (const log of s.cargo) attached.delete(log);
    const load = cargo.map(pose => {
      let log = logsById.get(pose.netId);
      if (!log) {
        log = physics.spawnRemoteLog(pose);
        logsById.set(pose.netId, log);
      }
      attached.set(log, {until:performance.now()+2000});
      return {log, pose};
    });
    physics.changeTruck(truck??null, load);
  }

  function flush(now:number,congested=false){
    if(attached.size)syncAttachments(now,congested);
  }
  return {
    reset,changeTruck,reconcileCarry,flush,receive,applyWorldSnapshot,applyWorldTick,
    onLogPick(log:Log) {
      sendPose();
      if (!identified(log)) return;
      const id = log.netId;
      logsById.set(id, log);
      attached.delete(log);
      lastPose.set(log,packLog(log));
      log.carrierId = playerId;
      send({ type: 'log_pick', logId: id });
    },
    onLogDrop(log:Log, throwSpec?:Throw) {
      if (!identified(log)) return;
      const id = log.netId;
      logsById.set(id, log);
      log.carrierId = null;
      // A grip snagged far behind the player can still be released normally.
      if (throwSpec && !withinThrowReach(s, log, sim.ground)) throwSpec = undefined;
      const rug = !throwSpec && nearTable(sim.layout.nodes?.Z,log);
      if (throwSpec || rug) sendPose();
      const load = attachment(log);
      const local = !throwSpec && !rug && (load !== 'near' ||
        !!s.truck && Math.hypot(log.x-s.truck.x,log.y-s.truck.y)<9);
      const body = rug && physics.getLogBody(log);
      if (local) attached.set(log, {until:performance.now()+2000});
      else attached.delete(log);
      send({
        type: 'log_drop', local,
        motion: body ? [...body.velocity.toArray(),...body.angularVelocity.toArray()] : undefined,
        ...(local && logBatch ? {load,loose:load==='cargo' && !!log.loose} : {}),
        logId: id,
        throwSpec,
        x: log.x,
        y: log.y,
        height: log.height,
        rotation: log.rotation,
      });
    },
    onSell(logs:Log[]) {
      const logIds = logs.map(l => l.netId).filter(id => id !== undefined);
      for (const log of logs) attached.delete(log);
      for (const id of logIds) logsById.delete(id);
      send({
        type: 'coins_add',
        logIds,
        reason: `交货 ${logs.length} 根`,
      });
    },
  };
}
