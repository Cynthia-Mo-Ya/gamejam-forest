import {EventEmitter} from 'node:events';
import {createRooms} from '../rooms.ts';
import {serverPhysics} from '../server-physics.ts';
import {playerAuthority} from '../player-authority.ts';
import {publishedRooms,published} from '../room-world.ts';
import type {BroadcastRoom,Connection} from '../room-types.js';
import type {Inbound,Outbound} from './messages.ts';

const clients=new Map<string,WorkerClient>();
const World=await serverPhysics();
const rooms=createRooms(publishedRooms(World),process.argv.includes('--dev'),playerAuthority(published,World));
let stopping=false,listingChanged=false;
let batch:Array<[string,object]>=[];
function send(message:Outbound) {
  if (!stopping && process.connected) process.send!(message);
}
function flush() {
  if (listingChanged) advertise();
  if (batch.length) send({type:'frames',frames:batch});
  batch=[];
}
function advertise() {
  listingChanged=false;
  send({type:'rooms',rooms:rooms.listRooms()});
}

class WorkerClient implements Connection {
  id:string;
  room:BroadcastRoom|null=null;
  socket=Object.assign(new EventEmitter(),{writableNeedDrain:false});
  constructor(id:string) { this.id=id; }
  send(packet:object) {
    if (!batch.length) queueMicrotask(flush);
    // Advanced serialization preserves references for identical broadcasts.
    batch.push([this.id,packet]);
    if ('type' in packet && packet.type==='team_coins') listingChanged=true;
  }
}

function stop() {
  if (stopping) return;
  stopping=true;
  rooms.close();
  clients.clear();
  if (process.connected) process.disconnect();
}
process.on('disconnect',stop);
process.on('message',(event:Inbound)=>{
  if (stopping) return;
  if (event.type==='stop') return stop();
  const {id}=event;
  const player=clients.get(id);
  if (event.type==='leave') {
    if (player) {
      rooms.leaveRoom(player);
      clients.delete(id);
      advertise();
    }
    return;
  }
  if(event.type==='recover'){
    if(player)rooms.recover(player,event.state);
    return;
  }
  if (event.type==='pressure') {
    if (player) {
      player.socket.writableNeedDrain=event.blocked;
      if (!event.blocked) player.socket.emit('drain');
    }
    return;
  }
  if (player) {
    rooms.handleMessage(player,event.raw);
    return;
  }
  const joining=new WorkerClient(id);
  rooms.handleMessage(joining,event.raw);
  if (joining.room) {
    clients.set(id,joining);
    send({type:'accepted',id});
    advertise();
  } else {
    flush();
    send({type:'reject',id});
  }
});
send({type:'ready'});
