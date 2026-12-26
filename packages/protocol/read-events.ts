import type {RoomEvent,Snapshot,Welcome} from './events.js';
import {roomCapacity} from './rooms.ts';

// Check complete collections before publishing any of them. An incomplete
// full tick could otherwise delete every existing log or half-apply a map.
type ObjectData=Record<string,unknown>;
const record=(x:unknown):x is ObjectData=>!!x&&typeof x==='object'&&!Array.isArray(x);
const num=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const index=(x:unknown)=>num(x)&&Number.isSafeInteger(x)&&x>=0;
const id=(x:unknown):x is string=>typeof x==='string'&&x.length>0;
const point=(p:unknown)=>record(p)&&num(p.x)&&num(p.y);
const place=(p:unknown)=>record(p)&&point(p)&&num(p.yaw);
const optional=(value:unknown,check:(v:unknown)=>boolean)=>value==null||check(value);
const list=(items:unknown,check:(v:unknown)=>boolean)=>Array.isArray(items)&&items.every(check);

function pose(p:unknown,partial=false){
  if(!record(p))return false;
  if(partial?('x' in p&&!num(p.x)||'y' in p&&!num(p.y)):!point(p))return false;
  return optional(p.yaw,num)&&optional(p.air,num)&&optional(p.truck,place)&&
    optional(p.skateboard,place)&&optional(p.petPose,place)&&optional(p.defeat,record)&&
    optional(p.rescue,record)&&optional(p.reaction,record);
}
function member(p:unknown){
  return record(p)&&id(p.id)&&optional(p.at,num)&&optional(p.state,pose);
}
export function isWelcome(p:unknown):p is Welcome{
  if(!record(p)||p.type!=='welcome'||p.serverWorld!==true||!id(p.playerId))return false;
  if(p.players===undefined)return true;
  if(!Array.isArray(p.players)||p.players.length>roomCapacity)return false;
  const ids=new Set<string>();
  for(const player of p.players){
    if(!member(player)||ids.has(player.id))return false;
    ids.add(player.id);
  }
  return true;
}

function timber(p:unknown){
  return record(p)&&id(p.netId)&&point(p)&&num(p.height)&&num(p.radius)&&p.radius>0&&
    Array.isArray(p.rotation)&&p.rotation.length===4&&p.rotation.every(num)&&
    optional(p.multiplier,num)&&optional(p.carrierId,id);
}
function wheel(p:unknown){
  if(!record(p))return false;
  if('clock' in p)return index(p.clock)&&num(p.elapsed);
  return list(p.stakes,item=>Array.isArray(item)&&item.length===2&&item.every(id))&&
    list(p.waiting,id)&&optional(p.round,r=>record(r)&&index(r.id)&&num(r.elapsed)&&list(r.ids,id));
}
function mark(p:unknown){
  return record(p)&&point(p)&&num(p.z)&&optional(p.damage,num);
}
function world(p:ObjectData){
  if(!Array.isArray(p.logs)||!optional(p.wheel,wheel))return false;
  if(p.bridge!=null){
    const b=p.bridge;
    if(!record(b)||b.phase!=='standing'&&b.phase!=='falling'&&b.phase!=='open'||
       !num(b.progress)||!num(b.age))return false;
  }
  if(p.bears!=null&&(!Array.isArray(p.bears)||!p.bears.every(place)))return false;
  const delta=p.type==='world_delta';
  const ids=!delta&&p.logs.length>1?new Set<string>():null;
  for(const item of p.logs){
    if(delta&&record(item)&&id(item.netId)&&num(item.multiplier)&&!('x' in item)&&!('y' in item))continue;
    if(!timber(item)||ids?.has(item.netId))return false;
    ids?.add(item.netId);
  }
  return true;
}
export function isSnapshot(p:unknown):p is Snapshot{
  if(!record(p)||p.type!=='world_snapshot'||!world(p)||!Array.isArray(p.trees))return false;
  const seen=new Set<number>();
  for(const tree of p.trees){
    if(!tree||!index(tree.index)||seen.has(tree.index)||!num(tree.hits)||
       tree.marks!=null&&!list(tree.marks,mark))return false;
    seen.add(tree.index);
  }
  return true;
}

// Only admitted sessions reach this boundary. The handshake, prediction
// receipts and player corrections are handled separately by the transport.
export function isRoomEvent(p:unknown):p is RoomEvent{
  if(!record(p))return false;
  switch(p.type){
    case 'world_tick':case 'world_delta':return world(p);
    case 'player_state':case 'player_state_delta':
      return id(p.id)&&optional(p.at,num)&&pose(p.state,p.type==='player_state_delta');
    case 'player_join':return member(p.player);
    case 'player_leave':return id(p.playerId);
    case 'host_change':return id(p.hostId);
    case 'clock':return num(p.sent)&&num(p.serverTime);
    case 'truck_slot':return id(p.id)&&id(p.slot);
    case 'truck_change':
      return (p.changes==null||list(p.changes,c=>record(c)&&id(c.id)&&optional(c.truck,place)&&
        (c.id!==p.driverId||!!c.truck)&&list(c.cargo,timber)))&&
        (p.seats==null||list(p.seats,s=>record(s)&&id(s.id)&&id(s.driverId)));
    case 'board_choice':return list(p.boards,b=>record(b)&&id(b.id)&&place(b.board));
    case 'passenger_change':return id(p.id)&&(p.driverId===null||id(p.driverId));
    case 'player_hit':return id(p.by)&&id(p.action)&&record(p.impact)&&num(p.impact.yaw)&&
      ['stun','log','push','down','launch'].includes(String(p.impact.kind));
    case 'log_hit':return id(p.by)&&num(p.yaw);
    case 'player_rescue':return id(p.by)&&index(p.defeatId);
    case 'rescued':return id(p.id);
    case 'bear_vehicle':return index(p.index)&&id(p.kind);
    case 'tree_state':return index(p.index)&&num(p.hits)&&optional(p.mark,mark)&&optional(p.log,timber);
    case 'tree_regrow':return index(p.index);
    case 'wheel_state':return wheel(p.wheel);
    case 'log_denied':return timber(p.log);
    case 'log_claimed':return id(p.logId)&&id(p.carrierId);
    case 'log_sold':case 'log_wager_lost':return list(p.logIds,id);
    case 'team_coins':return index(p.coins);
    case 'spend_result':return index(p.reqId)&&index(p.coins)&&typeof p.ok==='boolean';
    case 'ping_loc':return num(p.x)&&num(p.y);
    case 'truck_denied':case 'passenger_denied':case 'board_taken':case 'tree_alarm':return true;
    default:return false;
  }
}
