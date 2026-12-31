import {randomBytes} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {recoveryMs} from '../packages/protocol/direct.ts';
import {roomCapacity} from '../packages/protocol/rooms.ts';
import type {Connection} from './room-types.js';
import type {TrialAccess} from './trial-access.ts';

export interface Wire {
  send(data:unknown,cached?:Buffer):Buffer|undefined;
  close():void;
}
export interface Seat extends Connection {
  socket:EventEmitter & {writableNeedDrain:boolean};
  close():void;
  send(data:unknown,cached?:Buffer):Buffer|undefined;
  detach(wire:Wire,explicit:boolean):void;
}
type Change=(seat:Seat,state:'pause'|'resume')=>void;

// Seat identity, room grant and worker routing outlive the transport. Only the
// private channel carries the single-use secret. Never put it in a share URL.
export function directSessions(trial?:TrialAccess){
  const seats=new Set<Seat>();
  const exits=new Map<string,(scope?:string)=>void>();
  const tokens=new Map<string,(wire:Wire,instance:string,scope?:string)=>Seat|undefined>();
  function create(id:string,wire:Wire,recoverable:boolean,leave:(seat:Seat)=>void,change:Change){
    if(trial&&seats.size>=roomCapacity)return;
    let current:Wire|undefined=wire;
    let leaveKey:string|undefined;
    let token:string|undefined,instance:string|undefined;
    let grant:ReturnType<TrialAccess['room']>|undefined;
    let expiry:NodeJS.Timeout|undefined;
    const socket=Object.assign(new EventEmitter(),{writableNeedDrain:false});
    function attach(next:Wire,expected:string,scope?:string){
      if(!instance||instance!==expected||scope&&scope!==instance)return;
      const stale=current;
      current=next;
      clearTimeout(expiry);
      stale?.close();
      if(leaveKey)exits.delete(leaveKey);
      tokens.delete(token!);
      token=undefined;
      socket.writableNeedDrain=false;
      socket.emit('drain');
      change(seat,'resume');
      return seat;
    }
    function close(){
      if(!seats.delete(seat))return;
      clearTimeout(expiry);
      if(token)tokens.delete(token);
      if(leaveKey)exits.delete(leaveKey);
      grant?.release();
      leave(seat);
      current?.close();
      current=undefined;
    }
    const seat:Seat={id,room:null,socket,close,
      detach(source,explicit){
        if(current!==source||!seats.has(seat))return;
        current=undefined;
        if(explicit||!token)return close();
        change(seat,'pause');
        expiry=setTimeout(close,recoveryMs).unref();
      },
      send(data,cached){
        if(!current)return cached;
        if(data&&typeof data==='object'&&'type' in data&&data.type==='welcome'&&'room' in data&&'instance' in data){
          instance=String(data.instance);
          grant??=trial?.room(String(data.room),instance);
          if(recoverable&&!token&&'inputVersion' in data&&data.inputVersion!==undefined){
            token=randomBytes(24).toString('base64url');
            tokens.set(token,attach);
            leaveKey=randomBytes(24).toString('base64url');
            exits.set(leaveKey,scope=>{if(!scope||scope===instance)close()});
          }
          return current.send({...data,invite:grant?.key,resumeKey:token,leaveKey});
        }
        return current.send(data,cached);
      }
    };
    seats.add(seat);
    return seat;
  }
  return {create,exit:(key:string,scope?:string)=>exits.get(key)?.(scope),
    resume:(key:string,wire:Wire,instance:string,scope?:string)=>tokens.get(key)?.(wire,instance,scope),
    close(){for(const seat of seats)seat.close()}
  };
}
