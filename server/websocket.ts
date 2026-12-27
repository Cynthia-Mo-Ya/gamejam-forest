import {leaveFrame} from '../packages/protocol/rooms.ts';
import type {IncomingMessage} from 'node:http';
import type {Socket} from 'node:net';
import {WebSocket, WebSocketServer} from 'ws';
import type {Connection, BroadcastRoom} from './room-types.js';

// A connection carries control batches, never asset files or full world saves.
// The library enforces the bound on the whole message, including fragments.
export const messageLimit=64*1024;
const upgrade=new WebSocketServer({
  noServer:true, clientTracking:false, perMessageDeflate:false, maxPayload:messageLimit,
});

export class GameSocket implements Connection {
  readonly socket:Socket;
  private readonly ws:WebSocket;
  private writing=false;
  private readonly flush=()=>{
    this.writing=false;
    this.socket.uncork();
  };
  id='';
  alive=true;
  room:BroadcastRoom|null=null;

  constructor(socket:Socket,ws:WebSocket) {
    this.socket=socket;
    this.ws=ws;
    const heartbeat=()=>{this.alive=true;};
    ws.on('pong',heartbeat);
    ws.on('ping',heartbeat);
    ws.on('error',()=>ws.terminate());
  }

  listen(onMessage:(data:string)=>void, cleanup:()=>void) {
    let left=false;
    const leave=()=>{
      if(left)return;
      left=true;
      cleanup();
    };
    this.ws.once('close',leave);
    this.ws.on('message',(data,binary)=>{
      if(this.ws.readyState!==WebSocket.OPEN)return;
      if(binary)return this.close(1003);
      this.alive=true;
      const text=data.toString();
      if(text===leaveFrame) {
        leave();
        this.close();
        return;
      }
      onMessage(text);
    });
  }

  // One JSON encoding per packet format, reused across room recipients.
  // The library owns framing, masking, control frames and the closing handshake.
  send(payload:unknown, cached?:Buffer):Buffer|undefined {
    if(this.ws.readyState!==WebSocket.OPEN)return cached;
    if(this.ws.bufferedAmount>2*1024*1024) {
      this.close(1013);
      return cached;
    }
    const frame=cached??Buffer.from(JSON.stringify(payload));
    // A room step can produce poses, actions and corrections for the same
    // socket. Keep each WebSocket frame intact and let TCP flush them together
    // at the end of this turn, without a batching timer or another game tick.
    if(!this.writing){
      this.writing=true;
      this.socket.cork();
      queueMicrotask(this.flush);
    }
    this.ws.send(frame,{binary:false,compress:false});
    return frame;
  }

  ping() {
    if(this.ws.readyState===WebSocket.OPEN)this.ws.ping();
  }

  close(code=1000) {
    if(this.ws.readyState!==WebSocket.OPEN)return;
    this.ws.close(code);
    const timer=setTimeout(()=>this.ws.terminate(),2000).unref();
    this.ws.once('close',()=>clearTimeout(timer));
  }
}

export function acceptWebSocket(req:IncomingMessage,socket:Socket,head:Buffer,connect:(client:GameSocket)=>void) {
  if(URL.parse(req.url??'/','http://localhost')?.pathname!=='/ws'){
    socket.destroy();
    return;
  }
  upgrade.handleUpgrade(req,socket,head,ws=>connect(new GameSocket(socket,ws)));
}
