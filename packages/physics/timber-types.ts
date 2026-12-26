import type {Point} from '../core/math.ts';
import type {Timber} from '../gameplay/catalog.ts';
import type {Body,Vec3,Quaternion} from './bodies.ts';
import type {World} from './solver.ts';
import type {Vehicle} from './collision.ts';

export type Solver=InstanceType<typeof World>;
export type Throw={yaw:number;pitch:number;charge:number};
export type Carrier=string|null|undefined;

// A log stays the same object while falling, carried, loaded and sold.
// Its optional room identity and the rigid body's handle are independent.
export interface Log extends Point {
  kind:string;radius:number;height:number;basePrice:number;
  rotation:number[];axis:Vec3;falling:boolean;
  loose?:boolean;inFlight?:boolean;wagerLost?:boolean;
  multiplier?:number;netId?:string;carrierId?:string|null;
}
export interface Tree extends Point {
  index:number;grove?:string|null;kind:string;wood:Timber;scale:number;protected?:boolean;
  hits:number;marks:(Point & {z:number;damage:number})[];cut:boolean;rootOffset?:number;regrowIn?:number;fall:Fall|null;
}
interface Fall {log:Log;age:number;fade:number;pose?:Log}
interface Flight {
  age:number;yaw:number;owner:Carrier;
  free?:{advance:(position:Vec3,velocity:Vec3)=>void;p:Vec3;v:Vec3};
}
export type LogBody=Body & {wood:Log};
export interface Entry {
  body:LogBody;tree:Tree|null;fall:Fall|null;
  flight?:Flight|null;checked?:boolean;rugTime?:number;
  supported?:boolean;still?:number;aboveDeck?:number;airborne?:number;
}
export type TruckBody=Body & {ride:number;target:{p:Vec3;q:Quaternion}|null};
export interface Truck extends Vehicle {
  speed:number;bounce?:number;strap?:Vec3[]|null;bias?:number;topHeavy?:number;lean?:number;
}
export interface CargoState {
  truck:Truck|null;driving:boolean;carrying:Log|null;cargo:Log[];drops:Log[];
  shock?:number;pet?:string;braced?:boolean;
}
