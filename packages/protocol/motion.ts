import {decodePose} from './pose-wire.ts';
import {isRoomEvent} from './read-events.ts';
import type {RoomEvent,Welcome} from './events.js';
import type {PoseState} from './types.js';

// Only absolute visual samples may cross the unordered stream.
const movement=new Set(['x','y','yaw','pitch','speed','skateSpeed','skateYaw',
  'riderYaw','carve','toolTime','toolIdle','petPose']);
export function continuous(state:PoseState){
  for(const key in state)if(!movement.has(key))return false;
  return true;
}

// A sample cannot overtake the reliable action it depends on. The following
// sample also includes every movement change since that action.
export function motionReader(){
  const players=new Map<string,{base:number;latest:number}>();
  function baseline(id:string,at:number){players.set(id,{base:at,latest:at})}
  return {
    reset(msg:Welcome){
      players.clear();
      for(const p of msg.players??[])if(p.state)baseline(p.id,p.at??0);
    },
    observe(msg:RoomEvent){
      if(msg.type==='player_leave')players.delete(msg.playerId);
      if(msg.type==='player_state'||msg.type==='player_state_delta')baseline(msg.id,msg.at);
    },
    decode(data:unknown){
      if(!data||typeof data!=='object'||!('base' in data)||typeof data.base!=='number'||
        !Number.isFinite(data.base)||!('pose' in data)||!Array.isArray(data.pose))return;
      const msg=decodePose(data.pose,true);
      if(!isRoomEvent(msg)||msg.type!=='player_state_delta'||!continuous(msg.state))return;
      const player=players.get(msg.id);
      if(!player||data.base>player.base||msg.at<=player.latest)return;
      player.latest=msg.at;
      return msg;
    }
  };
}
