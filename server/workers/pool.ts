import {fork, type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import type {RoomSocket} from '../room-types.js';
import {roomKey, type RoomListing} from '../../packages/protocol/rooms.ts';
import type {Inbound,Outbound} from './messages.ts';

interface SocketClient {
  id:string;
  socket:RoomSocket;
  close(code:number):void;
  send(data:object,frame?:Buffer):Buffer|undefined;
}
interface Slot {
  child:ChildProcess;
  ready:boolean;
  clients:Map<string,SocketClient>;
  rooms:RoomListing[];
  queued:number;
  blocked:Set<string>;
}
interface Lease {
  worker:Slot;
  key:string;
  // The first join is the only packet dispatched until admission completes.
  // Keep a short bounded queue for pipelined inputs or a second join attempt.
  pending:string[]|null;
  bytes:number;
}
interface Route {worker:Slot; count:number}

export function workerCount(value:unknown) {
  const count=Number(value??0);
  if (!Number.isSafeInteger(count) || count<0 || count>64)
    throw new Error('GAME_WORKERS 必须是 0 到 64 之间的整数');
  return count;
}

// Sockets remain on the gateway. Reserve the route before the IPC write so
// two simultaneous creates of the same room reach the same registry.
export async function createPool(count:number, development=false, spawnWorker:typeof fork=fork) {
  const leases=new Map<string,Lease>(), routes=new Map<string,Route>();
  const workers=new Set<Slot>();
  const restarting=new Set<NodeJS.Timeout>();
  let closing=false;

  function post(slot:Slot,packet:Inbound) {
    if (!slot.child.connected) return;
    const bytes=packet.type==='data'?Buffer.byteLength(packet.raw):16;
    slot.queued+=bytes;
    slot.child.send(packet,(error:Error|null)=>{
      slot.queued-=bytes;
      if (error && !closing) slot.child.kill();
    });
  }
  function release(id:string) {
    const lease=leases.get(id);
    if (!lease) return;
    leases.delete(id);
    lease.worker.clients.delete(id);
    lease.worker.blocked.delete(id);
    const route=routes.get(lease.key)!;
    if (--route.count===0) routes.delete(lease.key);
    return lease.worker;
  }
  function receive(slot:Slot,message:Outbound) {
    if (closing || !workers.has(slot)) return;
    if (message.type==='rooms') slot.rooms=message.rooms;
    if (message.type==='reject' || message.type==='accepted') {
      const lease=leases.get(message.id);
      const client=slot.clients.get(message.id);
      if (!client || lease?.worker!==slot || !lease.pending) return;
      const queued=lease.pending;
      lease.pending=null;
      if (message.type==='reject') release(message.id);
      // A retry for another room must run the router again. Otherwise its
      // world could survive on a worker with no corresponding socket lease.
      for (const raw of queued) handleMessage(client,raw);
      return;
    }
    if (message.type!=='frames') return;
    const encoded=new Map<object,Buffer>();
    for (const [id,packet] of message.frames) {
      const owner=slot.clients.get(id);
      if (!owner) continue;
      const frame=owner.send(packet,encoded.get(packet));
      if (frame) encoded.set(packet,frame);
      if (owner.socket.writableNeedDrain && !slot.blocked.has(id)) {
        slot.blocked.add(id);
        post(slot,{type:'pressure',id,blocked:true});
        owner.socket.once('drain',()=>{
          if (slot.blocked.delete(id)) post(slot,{type:'pressure',id,blocked:false});
        });
      }
    }
  }
  function launch():Promise<void> {
    return new Promise((resolve,reject)=>{
      const child=spawnWorker(new URL('./runner.ts',import.meta.url),development?['--dev']:[],{
        serialization:'advanced',execArgv:[],stdio:['ignore','inherit','inherit','ipc']
      });
      const slot:Slot={child,ready:false,clients:new Map(),rooms:[],queued:0,blocked:new Set()};
      workers.add(slot);
      const timeout=setTimeout(()=>child.kill(),20000).unref();
      child.on('message',(message:Outbound)=>{
        if (message.type==='ready') {
          clearTimeout(timeout);
          slot.ready=true;
          resolve();
        } else receive(slot,message);
      });
      child.once('error',reject);
      child.once('exit',()=>{
        clearTimeout(timeout);
        workers.delete(slot);
        if (!slot.ready) reject(new Error('房间工作进程初始化失败'));
        for (const [id,client] of slot.clients) {
          release(id);
          client.close(1011);
        }
        if (slot.ready && !closing) restart();
      });
    });
  }
  function restart() {
    const timer=setTimeout(()=>{
      restarting.delete(timer);
      if (!closing) launch().catch(()=>{ if (!closing) restart(); });
    },500).unref();
    restarting.add(timer);
  }
  async function close() {
    closing=true;
    for (const timer of restarting) clearTimeout(timer);
    await Promise.all([...workers].map(async slot=>{
      const done=once(slot.child,'exit');
      post(slot,{type:'stop'});
      const kill=setTimeout(()=>slot.child.kill(),3000).unref();
      try { await done; } finally { clearTimeout(kill); }
    }));
  }
  function reserve(client:SocketClient,raw:string) {
    let packet;
    try { packet=JSON.parse(raw); } catch { return; }
    if (packet?.type!=='join') return;
    const key=roomKey(packet.room);
    if (!key) {
      client.send({type:'room_error',message:'请填写房间名，最多 16 个字符。'});
      return;
    }
    let route=routes.get(key);
    if (!route) {
      const candidates=[...workers].filter(slot=>slot.ready);
      const load=(worker:Slot)=>worker.clients.size+worker.rooms.length;
      const worker=candidates.sort((a,b)=>load(a)-load(b))[0];
      if (!worker) {
        client.send({type:'room_error',message:'房间服务正在恢复，请稍后重试。'});
        return;
      }
      routes.set(key,route={worker,count:0});
    }
    route.count++;
    route.worker.clients.set(client.id,client);
    const lease:Lease={worker:route.worker,key,pending:[],bytes:0};
    leases.set(client.id,lease);
    return lease;
  }
  function handleMessage(client:SocketClient,raw:string) {
    const existing=leases.get(client.id);
    if (existing?.pending) {
      existing.bytes+=Buffer.byteLength(raw);
      if (existing.pending.length>=16 || existing.bytes>65536) return client.close(1013);
      existing.pending.push(raw);
      return;
    }
    const lease=existing??reserve(client,raw);
    if (!lease) return;
    if (lease.worker.queued>8*1024*1024) return client.close(1013);
    post(lease.worker,{type:'data',id:client.id,raw});
  }
  try { await Promise.all(Array.from({length:count},launch)); }
  catch (error) { await close(); throw error; }
  return {
    handleMessage,
    recover(client:SocketClient,state:'pause'|'resume'){
      const lease=leases.get(client.id);
      if(lease)post(lease.worker,{type:'recover',id:client.id,state});
    },
    leaveRoom(client:SocketClient) {
      const worker=release(client.id);
      if (worker) post(worker,{type:'leave',id:client.id});
    },
    // A worker can still have its last listing in the IPC queue when the
    // final socket leaves or a new room reuses its name on another worker.
    listRooms:()=>[...workers].flatMap(slot=>slot.rooms.filter(room=>
      routes.get(roomKey(room.code))?.worker===slot)),
    close
  };
}
