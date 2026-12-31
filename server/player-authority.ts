import type {RoomEvent,Receive,Welcome} from '../packages/protocol/events.js';
import {editPlayer} from '../packages/simulation/dev-commands.ts';
import {createSession} from '../packages/simulation/sim-session.ts';
import {inputClock} from './input-clock.ts';
import {createParticipant} from '../packages/network/participant.ts';
import {normalizeFace} from '../packages/gameplay/face-config.ts';
import {cabinMirror,mirrorEntrance} from '../packages/gameplay/cabin-mirror.ts';
import {PlayerInputs} from './player-inputs.ts';
import {batchSize} from '../packages/protocol/input.ts';
import {correction} from '../packages/protocol/correction.ts';
import type {WorldConstructor} from '../packages/physics/rapier.ts';
import type {RoomClient} from './room-types.js';

type Controller = NonNullable<RoomClient['controller']>;
type Action = {type:string};
// Rules are shared with the offline simulation. Only this private transport
// can dispatch outcomes to the room. A socket can enqueue controls only.
export function playerAuthority(terrain:object,World:WorldConstructor) {
  return function attach(client:RoomClient, dispatch:(action:Action)=>void):Controller {
    const sim=createSession(terrain,{PhysicsWorld:World});
    const s=sim.state;
    const inputs=new PlayerInputs(s.trees.length,s.bears.length);
    const outgoing:Action[]=[];
    const edits:{action:string;value:unknown;after:number}[]=[];
    let receive:Receive;
    let welcome:Welcome|null=null;
    let started=false,steps=0,inventory='';
    let currentInput=0,checkInventory=false;
    const participant=createParticipant(sim,(listener:Receive)=>{
      receive=listener;
      return {
        local:true, bufferedAmount:0, get nextInput(){return currentInput;},
        send(packet){
          // A pilot in this process negotiates named actions only.
          if('type' in packet)outgoing.push(structuredClone(packet));
        }
      };
    });

    function deliver(packet:RoomEvent) {
      if(packet.type==='welcome'){
        welcome={...packet,poseVersion:undefined,worldVersion:undefined};
      }else if(packet.type==='world_snapshot'&&welcome){
        receive(welcome,structuredClone(packet));
        welcome=null;
      }else if(packet.type==='player_state'||packet.type==='world_tick'||packet.type==='world_delta'){
        // The frequent samples are read-only. Each replica owns its own
        // animation clocks, physics objects and interpolation state.
        receive(packet);
      }else{
        // Rare events such as cargo swaps may hand off mutable objects.
        receive(structuredClone(packet));
      }
    }

    function commit(){
      // Seat transfers can enqueue an immediate reply. Drain in order after
      // stepping, without running any gameplay recursively from a callback.
      for(const packet of outgoing)dispatch(packet);
      outgoing.length=0;
    }

    function tick(dt:number){
      const next=inputs.next()!;
      if(!started){
        started=true;
        const mirror=cabinMirror(sim.layout);
        if(mirror)Object.assign(s,mirrorEntrance(mirror,client.boardSlot));
        sim.step(0);
      }
      const {input,seq}=next;
      currentInput=seq;
      // Reconfirm even rejected transactions. A fast client can predict a
      // different shop or a free swap that our simulation didn't accept.
      checkInventory ||= !!input.trade;
      // A paused developer menu may open with movement still in flight.
      // Apply its changes in input order before the first step after resume.
      while(edits.length && edits[0].after<seq){
        const {action,value}=edits.shift()!;
        if(editPlayer(sim,action,value))inventory='';
      }
      const carrying=input.woodId&&s.carrying?.netId===input.woodId;
      sim.step(dt,carrying?{...input,woodLog:s.carrying}:input);
      participant.tick(dt);
      commit();
      if(++steps>=batchSize||!inputs.length){
        steps=0;
        const key=[s.axe,s.pet,s.jeans,s.coins,s.truck?.ride].join('/');
        const ack=correction(s,seq,checkInventory || key!==inventory);
        if(inputs.dropped)ack.dropped=inputs.dropped;
        client.send(ack);
        checkInventory=false;
        inventory=key;
      }
    }

    let last=performance.now();
    const advanceInput=inputClock(tick,dt=>{
      participant.tick(dt,true);
      commit();
    });
    return {
      receive:deliver,commit,
      recover(resume){
        inputs.discard();
        edits.length=0;
        steps=0;
        if(s.truck)s.truck.speed=0;
        s.skateSpeed=0;
        if(!resume)return;
        // Skip every accepted sequence, including abandoned in-flight taps.
        const pilot=correction(s,inputs.latest,true);
        return {pilot,cargo:s.cargo.flatMap(log=>log.netId?[log.netId]:[]),
          skateboard:s.skateboard?{...s.skateboard}:null,starterBoard:s.starterBoard,
          passenger:client.driver?.id??null,truckSlot:client.truckSlot};
      },
      accept(packet){
        if(!inputs.accept(packet))return;
        if(packet&&typeof packet==='object'&&'face' in packet&&packet.face)
          s.characterFace=normalizeFace(packet.face);
      },
      edit(action,value){
        if(edits.length<32)edits.push({action,value,after:inputs.latest});
      },
      advance(now){
        if(started||inputs.length)advanceInput((now-last)/1000,inputs.length);
        last=now;
      },
      dispose(){sim.physics.reset();}
    };
  };
}
