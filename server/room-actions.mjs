import {broadcast,flushMovement} from './room-broadcast.mjs';
import { playerImpact } from '../play/physics/player-combat.js';
import { canRescue, rescueDuration, rescueWindow } from '../play/rules/rescue.js';
import { canBoardPassenger, passengerStopped } from '../play/rules/passenger.js';
import {requestTruck} from './room-trucks.mjs';
import {acceptPose,setPassenger} from './room-pose.mjs';

// Only admitted players reach this router. The shared world gets first
// refusal for authoritative tree, log, bear and wheel events.
export function handleAction(client, msg, development) {
  const room = client.room;
  if (!room) return;
  if (room.world.handle(client, msg)) return;

  switch (msg.type) {
    case 'dev_change': {
      if (!development) return;
      if (msg.action === 'coins' && Number.isInteger(msg.value) && msg.value >= 0 && msg.value <= 999999) {
        room.coins = msg.value;
        broadcast(room, { type: 'team_coins', coins: room.coins, byName: client.name, dev: true });
      } else if (msg.action === 'tree') {
        room.world.setHealth(msg.index, msg.value);
      } else if (msg.action === 'cooldown') {
        client.snapReady = 0;
      }
      break;
    }
    case 'clock': {
      client.send({ type: 'clock', sent: msg.sent, serverTime: performance.now() });
      break;
    }
    case 'truck_request':
      if (!requestTruck(client, msg)) client.send({ type: 'truck_denied' });
      break;
    case 'truck_ack':
      if (client.truckPending === msg.revision) client.truckPending = 0;
      break;
    case 'board_request': {
      const rider = client.lastState;
      const owner = [...room.players.values()].find(p =>
        msg.starter && p.lastState?.skateboard?.starter === msg.starter &&
        !p.lastState.skating && !p.lastState.rideHome);
      const spot = owner?.lastState.skateboard;
      // Poses are rounded to millimetres on the wire.
      const inReach = rider && spot && Math.hypot(rider.x - spot.x, rider.y - spot.y) <= 2.401;
      if (!inReach || !rider.skateboard?.starter || rider.skating || rider.driving || client.driver ||
          rider.defeat || rider.rideHome || rider.reaction || rider.air || rider.onBed) {
        client.send({ type: 'board_taken' });
        break;
      }
      // Exchange the two parked positions, leaving player/respawn slots alone.
      // Removing the starter id commits this choice before the next request.
      const spare = rider.skateboard;
      rider.skateboard = { x: spot.x, y: spot.y, yaw: spot.yaw };
      const boards = [{ id: client.id, board: rider.skateboard }];
      if (owner !== client) {
        owner.lastState.skateboard = spare;
        boards.push({ id: owner.id, board: spare });
      }
      broadcast(room, { type: 'board_choice', boards });
      break;
    }
    case 'passenger_request': {
      const driver = room.players.get(msg.driverId);
      const now = Date.now();
      if (msg.driverId === null) {
        // Emergency return must work in transit, and a suspended driver
        // may never send a stopped frame.
        if (client.driver && (msg.reset === true || now - client.driver.lastUpdate > 1000 ||
            passengerStopped(client.driver.lastState.truck))) {
          setPassenger(client, null);
          return;
        }
      } else if (driver && driver !== client && !driver.rider && !driver.driver &&
          !client.driver && !client.rider && client.lastState && driver.lastState &&
          now - client.lastUpdate <= 1000 && now - driver.lastUpdate <= 1000 &&
          canBoardPassenger(client.lastState, driver.lastState)) {
        setPassenger(client, driver);
        return;
      }
      client.send({ type: 'passenger_denied' });
      break;
    }
    case 'state_delta':
    case 'state':
      return acceptPose(client, msg);
    case 'player_rescue': {
      const target = room.players.get(msg.targetId);
      const now = Date.now();
      // Check both ends of the sit animation and allow only one result
      // for this fall, even if two helpers pressed the key together.
      if (!target || target === client || target.rescuer || !client.rescuing ||
          client.rescuing.targetId !== target.id || client.rescuing.defeatId !== msg.defeatId ||
          client.lastState.rescue?.elapsed !== rescueDuration || target.lastState?.defeat?.id !== msg.defeatId ||
          now - target.fellAt >= rescueWindow * 1000 || now - client.lastUpdate > 1000 ||
          now - target.lastUpdate > 1000 || !canRescue(client.lastState, target.lastState)) return;
      target.rescuer = client.id;
      flushMovement(target);
      target.send({ type: 'player_rescue', by: client.id, defeatId: msg.defeatId });
      break;
    }
    case 'rescued': {
      if (client.rescuer && client.rescuer === msg.by) {
        if (msg.ok) room.players.get(msg.by)?.send({ type: 'rescued', id: client.id });
        else client.rescuer = null;
      }
      break;
    }
    case 'player_hit': {
      const target = room.players.get(msg.targetId);
      const now = Date.now();
      if (!target || target === client || now - target.lastImpact < 200 ||
          now - client.lastUpdate > 1000 || now - target.lastUpdate > 1000) return;
      const impact = playerImpact(client.lastState, target.lastState, msg.action, .35);
      if (!impact) return;
      target.lastImpact = now;
      flushMovement(target);
      target.send({ type: 'player_hit', by: client.id, action: msg.action, impact, at: client.sampleAt });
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
        reason: msg.reason || '交货',
      });
      break;
    }
    case 'coins_spend': {
      const cost = Math.max(0, Math.floor(Number(msg.cost) || 0));
      const reqId = msg.reqId;
      if (room.coins >= cost) {
        room.coins -= cost;
        client.send({ type: 'spend_result', reqId, ok: true, coins: room.coins });
        broadcast(room, {
          type: 'team_coins',
          coins: room.coins,
          bestOrder: room.bestOrder,
          delta: -cost,
          byId: client.id,
          byName: client.name,
          reason: msg.itemName ? `购买 ${msg.itemName}` : '商店消费',
        });
      } else {
        client.send({ type: 'spend_result', reqId, ok: false, coins: room.coins });
      }
      break;
    }
    case 'ping_loc': {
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
