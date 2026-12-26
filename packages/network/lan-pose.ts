import type {PoseMessage,PoseState,PoseTuple} from '../protocol/types.js';
import type {GameState} from '../simulation/state.ts';
import type {createRoomClock} from './player-sync.ts';
import {poseVersion,encodePose} from '../protocol/pose-wire.ts';
import {packSelfState,actionKey} from './player-sync.ts';

const STATE_INTERVAL = 0.05;   // 20 Hz 玩家状态同步
export const keyframeInterval = 40;     // Full pose every ~2 s, sooner during action bursts.
// About three loaded-truck samples waiting for the network. Leave room
// for actions and ownership updates instead of queuing obsolete transforms.
const backlogBytes = 8192;
// Advance the baseline only when a sample goes onto this connection.
interface Transport {
  send(msg:PoseMessage|PoseTuple):void;
  bufferedAmount:number;
  inputsOnly?:boolean;
}
type Clock=ReturnType<typeof createRoomClock>;
type Negotiation={poseDelta?:boolean;poseVersion?:number};
export function createPoseSender(s:GameState,socket:Transport){
  const {send}=socket;
  let clock:Clock,lastAction:string,lastPaused:boolean,sampleTicks=0;
  let stateTimer = 0, suspended = false;
  let prevX:number, prevY:number, speed = 0;

  let lastFace:PoseState['face'];
  let poseBaseline:Record<string,unknown>|null, poseFullIn=0, compactPose=false;
  function reset(msg:Negotiation,roomClock:Clock){
    clock=roomClock;
    poseBaseline=msg.poseDelta===true?Object.create(null):null;
    compactPose=!!poseBaseline&&msg.poseVersion===poseVersion;
    poseFullIn=0;
    lastFace=undefined;
    suspended=false;
    stateTimer=speed=sampleTicks=0;
    prevX=s.x;
    prevY=s.y;
    sendPose();
  }

  function sendPose(action?:string) {
    if(socket.inputsOnly)return;
    action ??= actionKey(s);
    lastAction = action;
    const state = packSelfState(s, speed, suspended);
    lastPaused = !!state.paused;
    const at = clock.now(performance.now());
    if (poseBaseline) {
      // WebSockets preserve order. An empty patch still timestamps a sample
      // for interpolation, contact checks and the room's liveness timeout.
      const full = poseFullIn === 0;
      poseFullIn = full ? keyframeInterval - 1 : poseFullIn - 1;
      const fields:PoseState = full ? state : {};
      for (const key in state) {
        // A removed optional field must survive JSON as an explicit clear.
        // Rescue, reaction and other nested objects can change in place.
        const value = state[key] ?? null;
        const signature = value && typeof value === 'object' ? JSON.stringify(value) : value;
        if (full || poseBaseline[key] !== signature) {
          fields[key] = value;
          poseBaseline[key] = signature;
        }
      }
      const msg:PoseMessage = { type: full ? 'state' : 'state_delta', at, state: fields };
      send(compactPose ? encodePose(msg) : msg);
      return;
    }
    // The face editor replaces the configuration on confirmation.
    if (state.face === lastFace) state.face = undefined;
    else lastFace = state.face;
    send({ type: 'state', at, state });
  }

  function tick(dt:number,paused:boolean,frameDt:number,now:number,world:{flush(now:number,congested:boolean):void}){
    suspended=paused;
    // A display-only frame must not consume local movement or send a pose.
    if (dt === 0 && frameDt > 0) return;
    if(socket.inputsOnly) {
      // No state serialization for the input protocol. Retire temporary
      // local truck attachments even while idle.
      stateTimer += dt;
      if(stateTimer+1e-9 >= STATE_INTERVAL) {
        stateTimer = Math.max(0,stateTimer-STATE_INTERVAL);
        world.flush(now,false);
      }
      return;
    }
    const distance = Math.hypot(s.x-prevX, s.y-prevY);
    speed = dt > 0 && distance <= dt*12+.01 ? Math.min(1, distance/(dt*5)) : 0;
    prevX = s.x;
    prevY = s.y;
    stateTimer += dt;
    const due = Math.floor((stateTimer + 1e-9) / STATE_INTERVAL);
    let congested = false;
    if (due) {
      stateTimer = Math.max(0, stateTimer - due * STATE_INTERVAL);
      // Count 20 Hz slots rather than checking wall time on slot boundaries.
      // A frame arriving 1 ms early must not cost another 50 ms of movement.
      sampleTicks += due;
      const queued = socket.bufferedAmount;
      const every = queued >= 4*backlogBytes ? 4 : queued >= backlogBytes ? 2 : 1;
      congested = sampleTicks < every;
    }
    // Coalesce only periodic samples. Do not advance a delta baseline
    // until its frame has been sent. Keep the two-second refresh cadence
    // and resume from the last sent pose as soon as the queue drains.
    const sample = due && (!congested || poseBaseline && poseFullIn === 0);
    if (sample) sampleTicks = 0;
    const action = actionKey(s);
    if (sample || action !== lastAction || lastPaused !== (paused || !!s.mapPaused)) sendPose(action);
    else if (congested && poseBaseline) poseFullIn--;
    if (due) world.flush(now,congested);

  }

  return {reset,tick,sendPose,refresh(){poseFullIn=0;sendPose()}};
}
