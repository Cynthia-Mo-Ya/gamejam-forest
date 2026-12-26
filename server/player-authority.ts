import {editPlayer} from '../packages/simulation/dev-commands.ts';
import {createSim} from '../packages/simulation/sim.js';
import {gameClock} from '../packages/core/game-clock.ts';
import {createParticipant} from '../packages/network/participant.js';
import {normalizeFace} from '../packages/gameplay/face-config.js';
import {cabinMirror,mirrorEntrance} from '../packages/gameplay/cabin-mirror.js';
import {InputBuffer,batchSize} from '../packages/protocol/input.ts';
import {correction} from '../packages/protocol/correction.ts';
import type {WorldConstructor} from '../packages/physics/rapier.js';
import type {RoomClient} from './room-types.js';

type Controller = NonNullable<RoomClient['controller']>;
type Receive = (message:object, world?:object)=>void;
type Action = {type:string};
type Player = Parameters<typeof correction>[0] & {
  carrying: {netId?:string} | null;
  trees: object[];
  bears: object[];
};

// Rules are shared with the offline simulation. Only this private transport
// can dispatch outcomes to the room. A socket can enqueue controls only.
export function playerAuthority(terrain:object,World:WorldConstructor) {
  return function attach(client:RoomClient, dispatch:(action:Action)=>void):Controller {
    const sim=createSim(terrain,()=>{},Math.random,World);
    const s:Player=sim.state;
    const inputs=new InputBuffer(s.trees.length,s.bears.length);
    const outgoing:Action[]=[];
    const edits:{action:string;value:unknown;after:number}[]=[];
    let receive:Receive;
    let welcome:object|null=null;
    let started=false,steps=0,inventory='',idle=0;
    let currentInput=0,checkInventory=false;
    const participant=createParticipant(sim,(listener:Receive)=>{
      receive=listener;
      return {
        local:true, bufferedAmount:0, get nextInput(){return currentInput;},
        send(packet:Action){outgoing.push(structuredClone(packet));}
      };
    });

    function deliver(packet:object) {
      if(!('type' in packet))return;
      if(packet.type==='welcome'){
        welcome={...packet,poseVersion:undefined,worldVersion:undefined};
      }else if(packet.type==='world_snapshot'&&welcome){
        receive(welcome,structuredClone(packet));
        welcome=null;
      }else if(packet.type==='player_state'){
        receive(packet);
      }else{
        // Bear animation and stake resolution may annotate their local copy.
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
      const next=inputs.next();
      if(!next){
        idle+=dt;
        if(idle>.2)participant.tick(dt,true);
        commit();
        return;
      }
      if(!started){
        started=true;
        const mirror=cabinMirror(sim.layout);
        if(mirror)Object.assign(s,mirrorEntrance(mirror,client.boardSlot));
        sim.step(0);
      }
      idle=0;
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
        client.send(correction(s,seq,checkInventory || key!==inventory));
        checkInventory=false;
        inventory=key;
      }
    }

    let last=performance.now();
    const clock=gameClock(tick);
    return {
      receive:deliver,commit,
      accept(packet){
        if(!inputs.accept(packet))return;
        if(packet&&typeof packet==='object'&&'face' in packet&&packet.face)
          s.characterFace=normalizeFace(packet.face);
      },
      edit(action,value){
        if(edits.length<32)edits.push({action,value,after:inputs.latest});
      },
      advance(now){
        if(started||inputs.length)clock.advance((now-last)/1000);
        last=now;
      },
      dispose(){sim.physics.reset();}
    };
  };
}
