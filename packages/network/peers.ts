import type {Simulation} from '../simulation/sim.ts';
import type {PeerPose} from '../simulation/state.ts';
import type {Member,PlayerUpdate} from '../protocol/events.js';
import {peerBody} from '../physics/collision.ts';
import {maxHp} from '../gameplay/health.ts';
import {queuePose,renderPeer,type createRoomClock,type Playback} from './player-sync.ts';

type RoomClock=ReturnType<typeof createRoomClock>;
type MemberView=Playback & {color:number;isHost:boolean};
function positioned(pose:PlayerUpdate['state']):pose is PeerPose{
  return pose.x!=null&&pose.y!=null&&pose.yaw!=null&&pose.air!=null;
}

// The roster includes peers still loading. A modern client only participates
// in gameplay after its first complete pose. No socket owns a rendered model.
export function createPeers(sim:Simulation,local:boolean){
  const roster=new Map<string,MemberView>();
  const peers=new Map<string,MemberView>();
  const s=sim.state;

  function createPeerEntry(info:Member,clock:RoomClock) {
    const base:PeerPose = {
      x: 18, y: 97, yaw: 0, pitch: 0, air: 0, vertical: 0, riderYaw: 0,
      skating: false, driving: false, passenger: null, running: false, hp: maxHp, defeat: null, rescue: null,
      axe: 0, jeans: 1, swing: 0, swingTool: -1, snapTime: 0,
      repelTime: 0, repelSkill: 0, repelYaw: 0, dodge: 0, dodgeYaw: 0,
      shakeTime: 0,
      clampReach: 2.25, springReach: 1.45, gasLeft: 0,
      carryingKind: null, carryingRadius: 0.21,
      face: null,
      truck: null, skateboard: null, speed: 0,
    };
    const st = info.state ? { ...base, ...info.state } : base;
    const peer:MemberView = {
      frames: [],
      playAt: -Infinity,
      id: info.id,
      boardSlot: info.boardSlot??0,
      truckSlot: info.truckSlot,
      name: info.name || '伐木工',
      color: info.color ?? 0x58c4ff,
      isHost: !!info.isHost,
      target: { ...st },
      current: { ...st },
      lastSeen: info.state ? performance.now() : null,
    };
    if (info.state) {
      const at=info.at??clock.now(performance.now());
      if (local) peer.latestAt=at;
      else queuePose(peer,at,peer.target);
    }
    return peer;
  }

  function register(info:Member,clock:RoomClock) {
    const peer=createPeerEntry(info,clock);
    roster.set(info.id,peer);
    if(info.state||!info.awaitingPose)peers.set(info.id,peer);
  }

  function update(msg:PlayerUpdate,clock:RoomClock) {
    const peer=roster.get(msg.id);
    if(!peer||!msg.state)return;
    const previous=peer.lastSeen==null?null:peer.target;
    if(!previous&&msg.type==='player_state_delta')return;
    const now=performance.now();
    // Room pilots receive the same expanded sample, not a per-recipient
    // copy. Seat changes replace it. Contact creates its own body if needed.
    if(local) {
      if(!positioned(msg.state)||msg.at<(peer.latestAt??-Infinity))return;
      peer.latestAt=msg.at;
      peer.target=peer.current=msg.state;
    } else {
      const received=clock.now(now);
      const at=msg.at??received;
      const target={...peer.target,...msg.state};
      if(!queuePose(peer,at,target,received))return;
      // The attacker has already played contact locally. Observers see
      // the swing and its result on the same buffered timeline.
      if(!previous?.reaction&&target.reaction&&target.reaction.by===s.playerId){
        peer.playAt=Math.max(peer.playAt,at);
        if(target.reaction.kind==='log')sim.confirmLogHit(peer.name);
      }
      peer.target=target;
    }
    peer.body=peerBody(s,previous,peer.target);
    peer.lastSeen=now;
    if(!previous)peers.set(msg.id,peer);
  }

  function render(roomTime:number,dt:number){
    if(!local)for (const peer of peers.values()){
      if(peer.frames.length)peer.current=renderPeer(peer,s,roomTime,dt);
    }
  }

  return {roster,peers,register,update,render,
    clear(){peers.clear();roster.clear();},
    remove(id:string){peers.delete(id);roster.delete(id);}
  };
}
