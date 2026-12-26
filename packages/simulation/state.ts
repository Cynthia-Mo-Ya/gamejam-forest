import type {Point} from '../core/math.ts';
import type {Hit} from '../core/controls.ts';
import type {BridgeState,Landmark} from '../core/geography.ts';
import type {PoseState,RideHomeInfo,TruckInfo} from '../core/state.js';
import type {Stroke} from '../gameplay/catalog.ts';
import type {newTable} from '../gameplay/casino.ts';
import type {Fall} from '../gameplay/defeat.ts';
import type {Face} from '../gameplay/face-config.ts';
import type {ForestState,Track} from '../gameplay/forest-sync.ts';
import type {nextHit} from '../gameplay/harvest.ts';
import type {Inventory,Offer} from '../gameplay/market.ts';
import type {Facing} from '../gameplay/orbit.ts';
import type {tricks} from '../gameplay/skate-tricks.ts';
import type {DisplayBed} from '../gameplay/tailgate.ts';
import type {Reaction} from '../gameplay/reactions.ts';
import type {Log,Tree,Truck} from '../physics/timber-types.ts';
import type {logPhysics} from '../physics/log-physics.ts';
import type {Terrain,TreeSeed} from '../world/layout.ts';
import type {Bear,BearSeed} from './bear-state.ts';
import type {PetState} from './pet-work.ts';

export type Place=Point & {yaw:number};
export type Board=Place & {starter?:string};
export type ContactPoint=Point & {z:number};
export interface GameMap extends Omit<Terrain,'trees'|'nodes'> {
  trees?:TreeSeed[]; bears?:BearSeed[]; nodes?:Record<string,Landmark & {name:string}>;
  loanTruck?:boolean;fullProgress?:boolean;tutorial?:boolean;
}
export type Layout=GameMap & {treeBridge:BridgeState};
export type Physics=ReturnType<typeof logPhysics<Bear>>;
export type PeerPose=PoseState & Point & {yaw:number;air:number};
export interface Peer {
  id:string;name:string;truckSlot?:string|null;boardSlot:number;lastSeen:number;
  target:PeerPose;current:PeerPose;body?:PeerPose;
}
export type Task={tool:number;hit:Hit;distance:number;stuck:number};
export type Swing=Omit<Stroke,'reach'> & {
  tool:number;hit?:Hit|null;treeIndex:number;landed:boolean;peer?:Peer;bear?:Bear;
  ending?:boolean;repeat?:boolean;frozen?:number;cutTime?:number;nextHit?:number;
};
export type RescueTarget=Point & {id:string;near:boolean;ready:boolean};
export type Destination=Point & {
  key?:string;label:string;stage?:number;scissors?:boolean;board?:boolean;
};
export type Recoil={distance:number;travel:number;duration:number;left:number;yaw:number};

// These are the live records shared by gameplay systems in one simulation.
// Saved progress, rendered frames and wire poses each expose a smaller view.
interface Movement extends Point,Facing {
  pitch:number;air:number;vertical:number;running:boolean;blocked:number;
  onBed:boolean;onRock:boolean;displayId?:number;displayBeds:Record<number,DisplayBed>;
  skateboard:Board|null;skating:boolean;starterBoard:string|null;
  passenger:string|null;passengerTruck:Truck|TruckInfo|null;seatPending:false|number;
  readonly ride:number;readonly riderYaw:number;readonly flip:number;
  skateSpeed:number;skateYaw:number;carve:number;trick:typeof tricks[number]|null;jumpVelocity:number;
  rideHome:RideHomeInfo|null;hasRiddenLift:boolean;soaked:boolean;wading:number;shakeTime:number;
  crossed:string;braced:boolean;ramShake:number;ramLost:boolean;shock:number;
}
interface Harvest {
  trees:Tree[];nearbyTrees(range?:number):Tree[];axe:number;
  lockedTree:number;aimPoint:ContactPoint|null;swingPoint:ContactPoint|null;
  approach:Task|null;autoMoving:boolean;stroke:Swing|null;
  sawHold:{tool:number;hit?:Hit|null;age:number;started:boolean}|null;
  toolIdle:number;snapTime:number;snapCooldown:number;throwTime:number;
  throwAim:ReturnType<Physics['previewThrow']>;stopCut:boolean;
  swing:number;swingId:number;swingDuration:number;swingTool:number;swingTree:number;
  previousPunch:number;punchSide:number;toolTime:number;contactId:number;heldTree:number;
  prediction:ReturnType<typeof nextHit>|null;noise:number;chopNoiseActive:boolean;
  quiet:number;lastAlertTree:number;firstAlarm:number;
}
interface Combat {
  hp:number;defeat:Fall|null;regenWait?:number|null;devInvincible?:boolean;
  reaction:Reaction|null;playerGuard:number;bearRecoil:Recoil|null;
  rescue:NonNullable<PoseState['rescue']>|null;rescueTarget:RescueTarget|null;rescueTargets:RescueTarget[];
  dodge:number;dodgeReady:number;dodgeYaw:number;denimReady:number;
  repelSkill:number;repelTime:number;repelYaw:number;gasLeft:number;learnedMove:number;
  clampTarget?:Bear|null;springTarget?:Bear|null;clampReach?:number;springReach?:number;
  chase:boolean;alerted:boolean;danger:number;alarm:number;windup:number;invulnerable:number;
  approachTime:number;approachDistance:number;approachDirection:number;approachName:string;
  roars:number;impacts:number;snorts:number;deliveryChase:boolean;deliveryPace:number;
  strikeCargo?:(bear:Bear,kind:string)=>boolean;
}
interface Town {
  offers:Offer[];offer?:Offer|null;shop:string;lastShop?:string;atMirror?:boolean;openMirror?:boolean;
  coins:number;bestOrder:number;orderGoal:number;owned:Inventory;jeans:number;
  lastOrder?:{count:number;paid:number;value:number;record:boolean;achieved:boolean};
  roulette:ReturnType<typeof newTable>;
}
interface Guidance {
  target:Destination|null;tutorial:boolean;tryAttack:boolean;repelPrompt:boolean;leftHome?:boolean;
  canCut?:boolean;action:string;hint:string;toast:string;hitNote?:boolean;
  boardAction:string;woodAction:string;cableAction:string;tradeAction:string;
}
export interface GameState extends Movement,Harvest,Combat,Town,Guidance,PetState,ForestState {
  dayTime:number;treeBridge:BridgeState;bears:Bear[];bearTracks:Track[];bellTime:number;
  truck:Truck|null;carrying:Log|null;cargo:Log[];drops:Log[];
  playerSlot:number;playerId:string|null;characterColor:number;characterFace?:Face|null;
  worldOnly?:boolean;serverWorld?:boolean;remotePeers?:Map<string,Peer>|null;mapPaused:boolean;
  onTreeRegrow?:(tree:Tree)=>void;
  regrowthBlocked?:(tree:Tree,radius:number)=>boolean;
}
