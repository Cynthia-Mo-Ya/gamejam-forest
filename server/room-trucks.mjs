import {truckAccessPoint} from '../play/physics/collision.js';
import {passengerStopped} from '../play/rules/passenger.js';
import {broadcast} from './room-broadcast.mjs';

// Each client simulates at most one chassis. Its slot travels with the truck,
// even when the other player has no vehicle or both players swap at once.
/**
 * @param {import('../play/types.js').RoomClient} a
 * @param {import('../play/types.js').RoomClient} b
 * @param {import('../play/types.js').RoomClient} [driver]
 */
function exchange(a,b,driver){
  if(!a.lastState||!b.lastState)return;
  const room=a.room;
  const cargo=room.world.swapCargo(a,b);
  const changes=[];
  const riderA=a.rider,riderB=b.rider;
  [a.truckSlot,b.truckSlot]=[b.truckSlot,a.truckSlot];
  [a.lastState.truck,b.lastState.truck]=[b.lastState.truck,a.lastState.truck];
  for(const [p,s] of /** @type {const} */([[a,a.lastState],[b,b.lastState]])){
    s.driving=p===driver;
    s.loaded=s.driving&&cargo[p.id].length>0;
    s.strap=null;
    p.truckPending=++p.truckRevision;
    changes.push({id:p.id,slot:p.truckSlot,truck:s.truck,revision:p.truckRevision,cargo:cargo[p.id]});
  }
  // Parked passengers follow the vehicle, independently of the driver.
  const seats=[];
  for(const [holder,rider] of /** @type {const} */([[a,riderB],[b,riderA]])){
    holder.rider=rider;
    if(!rider)continue;
    rider.driver=holder;
    if(rider.lastState)rider.lastState.passenger=holder.id;
    seats.push({id:rider.id,driverId:holder.id});
  }
  broadcast(room,{type:'truck_change',driverId:driver?.id,changes,seats});
}

/** @param {import('../play/types.js').RoomClient | undefined} p */
function parked(p){
  const s=p?.lastState;
  return s&&!s.driving&&!s.rideHome&&passengerStopped(s.truck);
}

/**
 * @param {import('../play/types.js').RoomClient} client
 * @param {import('../play/types.js').TruckRequestMessage} msg
 * @returns {boolean}
 */
export function requestTruck(client,msg){
  const {room,lastState:s}=client;
  if(!s||typeof s.x!=='number'||typeof s.y!=='number')return false;
  if(!Number.isFinite(s.x)||!Number.isFinite(s.y))return false;
  const holder=[...room.players.values()].find(p=>p.truckSlot===msg.slot);
  const truck=holder?.lastState?.truck;
  if(!client.truckSlot||!msg.slot||!parked(client)||!parked(holder)||!truck||truck.ride!==msg.ride||
      ![3,4,5,6].includes(truck.ride)||!s.hp||s.skating||s.defeat||s.reaction||s.rescue||
      s.carryingKind||client.driver||client.lastUpdate==null||Date.now()-client.lastUpdate>1000)return false;
  const point=truckAccessPoint(truck,s.x,s.y);
  const distance=Math.hypot(s.x-point.x,s.y-point.y);
  if(!(distance<=(truck.tailgate>0?3.9:3.4)+.003))return false;
  Object.assign(s,{x:truck.x,y:truck.y,yaw:truck.yaw});
  if(holder&&holder!==client)exchange(client,holder,client);
  else{
    s.driving=true;
    client.truckPending=++client.truckRevision;
    client.send({type:'truck_change',driverId:client.id,revision:client.truckRevision});
  }
  return true;
}

// Return parked vehicles to their original simulators whenever both are
// available. Never pull the other driver out of a moving truck.
/** @param {import('../play/types.js').RoomClient} client */
export function returnTruck(client){
  if(!client.truckSlot||client.truckSlot===client.id||!parked(client))return;
  const players=client.room.players;
  const owner=players.get(client.truckSlot);
  if(owner&&parked(owner))exchange(client,owner);
  if(client.truckSlot===client.id)return;
  const holder=[...players.values()].find(p=>p.truckSlot===client.id);
  if(holder&&parked(holder))exchange(client,holder);
}

// Splice the departed player out of a longer exchange without interrupting
// anyone still driving. The surviving slot is again eligible for the shop.
/** @param {import('../play/types.js').RoomClient} client */
export function leaveTruck(client){
  if(!client.truckSlot||client.truckSlot===client.id)return;
  if(client.lastState?.truck){
    client.lastState.driving=false;
    client.lastState.truck.speed=0;
    returnTruck(client);
  }
  if(client.truckSlot===client.id)return;
  for(const holder of client.room.players.values()){
    if(holder.truckSlot!==client.id)continue;
    holder.truckSlot=client.truckSlot;
    broadcast(client.room,{type:'truck_slot',id:holder.id,slot:holder.truckSlot});
    break;
  }
}
