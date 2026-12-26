import type {RoomClient, PoseState} from './room-types.js';
import {deliver} from './room-delivery.ts';
import {broadcast,flushMovement} from './room-broadcast.ts';
import { playerImpact } from '../packages/physics/player-combat.ts';
import { canRescue, rescueDuration, rescueWindow } from '../packages/gameplay/rescue.ts';
import { canBoardPassenger, passengerStopped } from '../packages/gameplay/passenger.ts';
import {requestTruck} from './room-trucks.ts';
import {acceptPose,setPassenger} from './room-pose.ts';

function fresh(client: RoomClient, now: number) {
  return client.lastUpdate!==undefined && now-client.lastUpdate<=1000;
}

function claimBoard(client: RoomClient, starter: unknown) {
  const {room,lastState:rider}=client;
  const owner=[...room.players.values()].find(p=>{
    const state=p.lastState;
    return starter && state?.skateboard?.starter===starter && !state.skating && !state.rideHome;
  });
  const spot=owner?.lastState?.skateboard;
  // The pose channel rounds to millimetres. The free deck loses its starter
  // identifier as soon as a rider takes it, before any other request can win.
  if(!owner?.lastState || !spot || !rider?.skateboard?.starter ||
      typeof rider.x!=='number'||typeof rider.y!=='number'||
      !(Math.hypot(rider.x-spot.x,rider.y-spot.y)<=2.401) ||
      rider.skating||rider.driving||client.driver||rider.defeat||rider.rideHome||
      rider.reaction||rider.air||rider.onBed){
    deliver(client,{type:'board_taken'});
    return;
  }
  const spare=rider.skateboard;
  rider.skateboard={x:spot.x,y:spot.y,yaw:spot.yaw};
  const boards=[{id:client.id,board:rider.skateboard}];
  if(owner!==client){
    owner.lastState.skateboard=spare;
    boards.push({id:owner.id,board:spare});
  }
  broadcast(room,{type:'board_choice',boards});
}

function requestSeat(client: RoomClient, driverId: unknown, reset: unknown) {
  const now=Date.now();
  if(driverId===null){
    // Emergency return must also work when a driver's connection stalls.
    if(client.driver && (reset===true || !fresh(client.driver,now) ||
        passengerStopped(client.driver.lastState?.truck)))return setPassenger(client,null);
  }else if(typeof driverId==='string'){
    const driver=client.room.players.get(driverId);
    if(driver && driver!==client && !driver.rider && !driver.driver && !client.driver && !client.rider &&
        fresh(client,now) && fresh(driver,now) && canBoardPassenger(client.lastState,driver.lastState))
      return setPassenger(client,driver);
  }
  deliver(client,{type:'passenger_denied'});
}

// Only admitted players reach this router. The shared world gets first
// refusal for authoritative tree, log, bear and wheel events.
export function handleAction(client: RoomClient, packet: object, development=false) {
  const msg=packet as Record<string,unknown>;
  const room = client.room;
  if (!room) return;
  if (room.world.handle(client, msg)) return;

  switch (msg.type) {
    case 'dev_change': {
      if (!development) return;
      if (msg.action === 'coins' && typeof msg.value==='number' && Number.isInteger(msg.value) && msg.value >= 0 && msg.value <= 999999) {
        room.coins = msg.value;
        broadcast(room, { type: 'team_coins', coins: room.coins, byName: client.name, dev: true });
      } else if (msg.action === 'tree' && typeof msg.index==='number' && typeof msg.value==='number') {
        room.world.setHealth(msg.index, msg.value);
      } else if (typeof msg.action === 'string') {
        if (msg.action === 'cooldown') client.snapReady = 0;
        client.controller?.edit(msg.action,msg.value);
      }
      break;
    }
    case 'clock': {
      client.send({ type: 'clock', sent: msg.sent, serverTime: performance.now() });
      break;
    }
    case 'truck_request':
      if (typeof msg.slot!=='string' || typeof msg.ride!=='number' ||
          !requestTruck(client, {slot:msg.slot,ride:msg.ride})) deliver(client,{ type: 'truck_denied' });
      break;
    case 'truck_ack':
      if (client.truckPending === msg.revision) client.truckPending = 0;
      break;
    case 'board_request':
      return claimBoard(client,msg.starter);
    case 'passenger_request':
      return requestSeat(client,msg.driverId,msg.reset);
    case 'state_delta':
    case 'state':
      if (msg.state && typeof msg.state==='object' && !Array.isArray(msg.state))
        acceptPose(client,{type:msg.type, at:msg.at, state:msg.state as PoseState});
      return;
    case 'player_rescue': {
      if (typeof msg.targetId!=='string') return;
      const target = room.players.get(msg.targetId);
      const now = Date.now();
      // Check both ends of the sit animation and allow only one result
      // for this fall, even if two helpers pressed the key together.
      if (!target || target === client || target.rescuer || !client.rescuing ||
          client.rescuing.targetId !== target.id || client.rescuing.defeatId !== msg.defeatId ||
          client.lastState?.rescue?.elapsed !== rescueDuration || target.lastState?.defeat?.id !== msg.defeatId ||
          target.fellAt==null || now - target.fellAt >= rescueWindow * 1000 || !fresh(client,now) ||
          !fresh(target,now) || !canRescue(client.lastState, target.lastState)) return;
      target.rescuer = client.id;
      flushMovement(target);
      deliver(target,{ type: 'player_rescue', by: client.id, defeatId: msg.defeatId });
      break;
    }
    case 'rescued': {
      if (typeof msg.by==='string' && client.rescuer && client.rescuer === msg.by) {
        if (msg.ok) deliver(room.players.get(msg.by),{ type: 'rescued', id: client.id });
        else client.rescuer = null;
      }
      break;
    }
    case 'player_hit': {
      if (typeof msg.targetId!=='string'||typeof msg.action!=='string') return;
      const target = room.players.get(msg.targetId);
      const now = Date.now();
      if (!target || target === client || now - target.lastImpact < 200 ||
          !fresh(client,now) || !fresh(target,now)) return;
      const impact = playerImpact(client.lastState, target.lastState, msg.action, .35);
      if (!impact) return;
      target.lastImpact = now;
      flushMovement(target);
      deliver(target,{ type: 'player_hit', by: client.id, action: msg.action, impact, at: client.sampleAt });
      break;
    }
    case 'coins_add': {
      const {delta,baseValue,trips} = room.world.sell(client, Array.isArray(msg.logIds) ? msg.logIds : []);
      if (delta > 0) {
        room.coins += delta;
        if (baseValue > room.bestOrder) room.bestOrder = baseValue;
      }
      broadcast(room, {
        type: 'team_coins',
        coins: room.coins,
        bestOrder: room.bestOrder,
        trips, delta,
        byId: client.id,
        byName: client.name,
        reason: typeof msg.reason==='string' && msg.reason || '交货',
      });
      break;
    }
    case 'coins_spend': {
      const {cost,reqId,itemName}=msg;
      if(typeof reqId!=='number'||!Number.isSafeInteger(reqId)||reqId<0||
         typeof cost!=='number'||!Number.isSafeInteger(cost)||cost<0||
         itemName!=null&&typeof itemName!=='string')return;
      if (room.coins >= cost) {
        room.coins -= cost;
        deliver(client,{ type: 'spend_result', reqId, ok: true, coins: room.coins, itemName: itemName??undefined });
        broadcast(room, {
          type: 'team_coins',
          coins: room.coins,
          bestOrder: room.bestOrder,
          delta: -cost,
          byId: client.id,
          byName: client.name,
          reason: itemName ? `购买 ${itemName}` : '商店消费',
        });
      } else {
        deliver(client,{ type: 'spend_result', reqId, ok: false, coins: room.coins });
      }
      break;
    }
    case 'ping_loc': {
      if(typeof msg.x!=='number'||typeof msg.y!=='number'||!Number.isFinite(msg.x)||!Number.isFinite(msg.y))return;
      broadcast(room, {
        type: 'ping_loc',
        x: msg.x,
        y: msg.y,
        byId: client.id,
        byName: client.name,
        color: client.color,
      }, client.id);
      break;
    }
    default:
      break;
  }
}
