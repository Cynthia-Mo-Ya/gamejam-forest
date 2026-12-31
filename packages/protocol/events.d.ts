import type {BridgeState} from '../core/geography.ts';
import type {Point} from '../core/math.ts';
import type {Impact,PoseState,RouletteClock,RouletteState,TruckInfo,WorldBear,WorldLog} from '../core/state.js';

// Events after wire decoding. The in-process pilot and browser both
// consume these. Neither a local body handle nor a render object is sent.
export interface Member {
  id:string; name:string; color?:number; isHost?:boolean; boardSlot:number;
  truckSlot?:string; awaitingPose?:boolean; state?:PoseState|null; at?:number;
}
export interface Recovery {
  pilot: import('./correction.ts').Correction;
  cargo:string[];
  passenger:string|null;
  skateboard:{x:number;y:number;yaw:number}|null;
  starterBoard:string|null;
  truckSlot?:string;
}
export interface Welcome {
  resumeKey?:string; leaveKey?:string;
  recovery?:Recovery;
  type:'welcome'; serverWorld:true; instance?:string; invite?:string; snapshotFollows?:boolean; inputVersion?:number;
  playerId:string; hostId:string; room:string; isHost:boolean; color:number; name:string;
  serverTime:number; dayOrigin:number; coins:number; bestOrder:number; boardSlot:number;
  freeBoards?:boolean; sharedTrucks?:boolean; roomWheel?:boolean; players:Member[];
  poseDelta?:boolean; poseVersion?:number; logBatch?:boolean; worldVersion?:number;
}

type CutMark=Point & {z:number;damage:number};
type Wheel=RouletteClock|RouletteState;
export interface Contents {
  logs:WorldLog[]; bears:WorldBear[]; wheel?:Wheel; forest?:unknown; bridge?:BridgeState;
}
export interface Snapshot extends Contents {
  type:'world_snapshot';
  trees:{index:number;hits:number;cut:boolean;marks?:CutMark[]}[];
}
export type WorldEvent=
  | {type:'tree_state';index:number;hits:number;cut:boolean;clearMarks?:boolean;
    by?:string;pet?:boolean;mark?:CutMark|null;log?:WorldLog|null}
  | {type:'tree_regrow';index:number}
  | {type:'log_denied';log:WorldLog}
  | {type:'log_claimed';logId:string;carrierId:string}
  | {type:'wheel_state';wheel:Wheel;reason?:string}
  | {type:'log_wager_lost'|'log_sold';logIds:string[];by:string};

export interface TruckExchange {
  type:'truck_change'; driverId?:string; revision?:number;
  changes?:{id:string;slot?:string;truck?:TruckInfo|null;revision:number;cargo:WorldLog[]}[];
  seats?:{id:string;driverId:string}[];
}
export interface PlayerUpdate {
  type:'player_state'|'player_state_delta'; id:string; at:number; state:PoseState;
}
export type WorldBroadcast=WorldEvent | (Contents & {type:'world_tick'|'world_delta'});
export type RoomEvent=Welcome | Snapshot | WorldBroadcast | PlayerUpdate | TruckExchange
  | {type:'clock';sent:number;serverTime:number}
  | {type:'player_join';player:Member}
  | {type:'player_leave';playerId:string;name:string}
  | {type:'host_change';hostId:string;hostName:string}
  | {type:'truck_slot';id:string;slot:string}
  | {type:'truck_denied'|'board_taken'|'passenger_denied'|'tree_alarm'}
  | {type:'board_choice';boards:{id:string;board:NonNullable<PoseState['skateboard']>}[]}
  | {type:'passenger_change';id:string;driverId:string|null}
  | {type:'player_hit';by:string;action:string;impact:Impact;at:number}
  | {type:'log_hit';by:string;yaw:number}
  | {type:'player_rescue';by:string;defeatId:number}
  | {type:'rescued';id:string}
  | {type:'bear_vehicle';index:number;kind:string}
  | {type:'team_coins';byName:string;byId?:string;coins:number;dev?:boolean;
     delta?:number;trips?:number;bestOrder?:number;reason?:string}
  | {type:'input_confirmed';seq:number;held?:string|null}
  | {type:'spend_result';coins:number;reqId:number;ok:boolean;itemName?:string}
  | {type:'ping_loc';x:number;y:number;byId:string;byName:string;color:number};
export type Receive=(message:RoomEvent,initial?:Snapshot)=>void;
