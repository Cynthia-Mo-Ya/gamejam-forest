import type * as T from 'three';
import type {Ground} from '../../packages/core/geography.ts';
import type {Log} from '../../packages/physics/timber-types.ts';
import {Vec3} from '../../packages/physics/vectors.ts';
import type {Renderer} from '../runtime/renderer.ts';
import type {phone} from './props.ts';

// Lens marks use Three world coordinates, with Y up. Actor paths keep map coordinates.
export type Mark=[number,number,number];
export type Lens=(eye:Mark,aim:Mark,fov:number,roll?:number)=>void;

export type Turn=(root:T.Object3D,name:string,axis:T.Vector3,angle:number)=>void;
export type Phone=ReturnType<typeof phone>;
export interface BorrowedLight {lamp:T.PointLight;restore():void}
export interface Stage {
  scene:T.Scene;bear:T.Object3D;
  renderer?:Renderer;camera?:T.PerspectiveCamera;
}

// The opening reuses the valley renderer. It owns its state and never creates
// a body in the player's physics world, or updates a player's save.
export interface Shot {
  scene:T.Scene;camera:T.PerspectiveCamera;renderer:Renderer;
  people:T.Object3D;units:T.Object3D[];shadows:T.Object3D[];telegraphs:T.Object3D[];
  trees:T.Group[];g:Ground;cart?:T.Object3D;partner:T.Object3D|null;
  singleLog(log:Log):T.Group|undefined;
  borrowLight?():BorrowedLight;
}
export function stageLog(kind:string,radius:number):Log{
  return {kind,radius,rotation:[0,0,0,1],axis:new Vec3(1,0,0),x:0,y:0,height:0,falling:false,basePrice:0};
}
