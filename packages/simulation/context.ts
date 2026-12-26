import type {Point} from '../core/math.ts';
import type {WheelBet,RouletteLog} from '../core/state.js';
import type {createTable} from '../gameplay/casino.ts';
import type {freight} from '../gameplay/routes.ts';
import type {rooms} from '../gameplay/travel.ts';
import type {collisionMap} from '../physics/collision.ts';
import type {Log,Tree,Throw} from '../physics/timber-types.ts';
import type {Bear} from './bear-state.ts';
import type {createPetWork} from './pet-work.ts';
import type {createPursuit} from './pursuit.ts';
import type {createCombat} from './sim-combat.ts';
import type {createHarvest} from './sim-harvest.ts';
import type {GameState,Layout,Peer,Physics,Place,ContactPoint} from './state.ts';

export type Cue=(name:string,data?:number|string|object)=>void;
export type Say=(text:string,seconds?:number,hitNote?:boolean)=>void;
export type Mark=ContactPoint & {damage:number};

// A game session supplies actions, never a socket or a renderer. The public
// world supplies contact targets; the participant supplies controls and UI.
export interface Connection {
  peers:Map<string,Peer>;
  playerId?:string|null;boardSlot?:number;
  isClient?:boolean;freeBoards?:boolean;sharedTrucks?:boolean;
  truckSlot?:string|null;purchasePending?:boolean;
  sendState?():void;
  requestTruck?(peer:Peer|null):void;
  requestBoard?(starter:string):void;
  requestPassenger?(driver:string|null,reset?:boolean):void;
  onRescue?(target:string,id:number):void;
  onPlayerHit?(target:string,action:string):void;
  onTreeHit?(index:number,mark:Mark|null,pet:boolean,loud:boolean):void;
  onSnapTrees?(indices:number[]):void;
  onLogPick?(log:Log):void;
  onLogDrop?(log:Log,spec?:Throw):void;
  onLogHit?(target:string,owner:string,yaw:number):void;
  onWheel?(bet:WheelBet,stakes?:RouletteLog[]):void;
  onForestBell?():void;
  onSell?(logs:Log[]):void;
  onSpend?(price:number,label:string,equip:()=>void):void;
  onBearRepel?(index:number,mode:number):void;
  tickClientBears?(dt:number):void;
}

// All systems see the same entities. The session binds their callbacks
// once, so per-tick work never needs to construct service objects.
export interface Context {
  layout:Layout;state:GameState;trees:Tree[];bears:Bear[];
  nodes:NonNullable<Layout['nodes']>;
  houses:ReturnType<typeof rooms>;roads:ReturnType<typeof freight>;
  treeRadius:()=>number;learned:Set<string>;
  views:{walk:boolean;drive:boolean;passenger:boolean;shop:boolean};
  boardParking:Place;loanParking:Place;cableParking:Place;passengerStop:Place;stationBoard:Place;
  collision:ReturnType<typeof collisionMap>;
  cue:Cue;random:()=>number;say:Say;
  readonly net:Connection|null;
  readonly physics:Physics;
  readonly pursuit:ReturnType<typeof createPursuit>;
  readonly petWork:ReturnType<typeof createPetWork>;
  readonly table:ReturnType<typeof createTable>;
  readonly harvest:ReturnType<typeof createHarvest>;
  readonly combat:ReturnType<typeof createCombat>;
  updateTarget():void;
  resetToastTime():void;
}
