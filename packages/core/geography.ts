import type {Point} from './math.ts';

// Horizontal coordinates are map metres (x east, y south). Geometry may
// also have a vertical height, which is never a second map coordinate.
export type Ground=(x:number,y:number)=>number;
export interface Landmark extends Point {name?:string}
export interface Road {path:number[][]; width:number; use?:string}
export interface BridgeSpan extends Point {halfWidth:number; halfLength:number}
export interface BridgeState {phase:'standing'|'falling'|'open'; progress:number; age:number}
export interface RoofPanel extends Point {
  rx:number; ry:number; bottom:number;
  top(x:number,y:number):number;
}

// The editor-free map, the simulation and small test maps share the same
// terrain functions. Scene instances and live entities are separate layers.
export interface Geography {
  width?:number;
  height?:number;
  nodes?:Record<string,Landmark>;
  edges?:Record<string,Road>;
  cable?:{from?:string;to?:number[]};
  buildings_minxy_maxxy?:Record<string,number[]>;
  crossings_width_length_name?:Record<string,(number|string)[]>;
  river_axis?:number[][];
  treeBridge?:BridgeState;
  sceneData?:object;
}
