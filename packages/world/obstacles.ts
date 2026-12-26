import type {Ground,Landmark} from '../core/geography.ts';
import type {Terrain} from './layout.ts';

// Placement code describes the walkable part of a prop. The collision
// solver owns its horizontal boundaries, cell indexing and actor clearance.
export interface Obstacle {
  hop:number;
  topRadius?:number;
  profile?:Ground;
  cylinder?:{center:number;rise:number;radius:number;yaw:number;length:number};
}
export interface ObstacleBuilder {
  box(x:number,y:number,width:number,depth:number,yaw:number,label:string,displayId?:number):Obstacle;
  circle(x:number,y:number,radius:number,label:string):Obstacle;
  segment(ax:number,ay:number,bx:number,by:number,radius:number,label:string):Obstacle;
}
export interface Valley extends Terrain {nodes:Record<string,Landmark>}
