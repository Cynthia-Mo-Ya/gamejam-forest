import type * as T from 'three';
import type {GameMap} from '../../packages/simulation/state.ts';
import type {MapSource} from '../../packages/world/layout.ts';

export type SourceMap=GameMap & MapSource;
export interface Rig {
  scene:T.Object3D;
  animations:T.AnimationClip[];
}
export interface Studio {
  geometry:T.BufferGeometry;
  shaders:Record<string,string>;
}
export interface GameAssets {
  layout:SourceMap;
  model:T.Object3D;
  vehicles:Record<string,T.Object3D>;
  bear:Rig;
  doudou:Rig;
  pets:Record<string,Rig>;
  tools:T.Object3D;
  studio:Studio;
}

// The packer stores offsets relative to the start of the inflated buffer.
// Scene nodes for procedurally replaced geometry retain their materials.
export type Attribute=[offset:number,count:number,code:'f'|'U'|'u'|'i'|'b'|'s',size:number,normalized:boolean];
interface Transform {
  name:string;
  position:number[];
  quaternion:number[];
  scale:number[];
}
export interface RigidNode extends Transform {
  material?:number;
  geometry?:number;
  userData:Record<string,unknown>;
  children:RigidNode[];
}
type Paint=Pick<T.MeshPhysicalMaterialParameters,'name'|'side'|'roughness'|'metalness'|'vertexColors'|'specularIntensity'> &
  {color:number[];specularColor?:number[]};
type RigNode=Transform & {children:number[];bone?:boolean} & (
  | {paint?:never;joints?:never}
  | {paint:Paint;coat?:boolean;geometry:number;joints:number[];inverses:number[][];bind:number[]}
);
type Track=[target:string,type:'vector'|'quaternion',times:Attribute,values:Attribute,interpolation:T.InterpolationModes];
export interface PackedRig {
  nodes:RigNode[];
  clips:{name:string;duration:number;tracks:Track[]}[];
}
type Coated=PackedRig & {image:string};
export interface PackedScene {
  format:number;
  materials:(T.MeshStandardMaterialParameters & {image?:string})[];
  geometries:{attributes:Record<string,Attribute>;index?:Attribute}[];
  bear:Coated;
  pets:Record<string,Coated>;
  doudou:PackedRig;
  studio:{geometry:number;shaders:Studio['shaders']};
  root:RigidNode;
  tools:RigidNode;
  vehicles:Record<string,RigidNode>;
}
