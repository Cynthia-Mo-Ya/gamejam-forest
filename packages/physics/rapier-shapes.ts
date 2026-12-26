import type {ColliderDesc, Shape as RapierShape} from '@dimforge/rapier3d';
import type {Shape} from './bodies.ts';
import {AABB,Body,Heightfield,Cylinder,Box,Vec3,Quaternion} from './bodies.ts';

// A stationary post or wall never needs mass, velocity, inertia, sleep
// state or per-step transforms. Scale the same unit meshes used for logs
// so narrow-phase contact points and preview bounds agree at every seam.
type Geometry = {box:Vec3} | {radius:number; height:number; sides:number};
export type Obstacle = Geometry & {position:Vec3; quaternion?:Quaternion};

function template(geometry:Geometry){
  if ('box' in geometry) {
    // Fixed boxes have the same eight corners on every platform.
    const corners:Vec3[]=[];
    for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) corners.push(new Vec3(x,y,z));
    return corners;
  }
  return new Cylinder(1,1,2,geometry.sides).vertices;
}

const templates=new Map<number, Vec3[]>();
export class FixedObstacle {
  declare readonly wood?:never;
  readonly type=Body.STATIC;
  readonly collisionFilterGroup=1;
  readonly collisionFilterMask=-1;
  readonly collisionResponse=true;
  readonly position:Vec3;
  readonly quaternion:Quaternion;
  readonly shapes:RapierShape[];
  readonly aabb:AABB;
  world:object|null=null;
  aabbNeedsUpdate=false;
  constructor(Shape:typeof ColliderDesc, geometry:Obstacle) {
    const {position,quaternion=new Quaternion()}=geometry;
    this.position=position;
    this.quaternion=quaternion;
    const box='box' in geometry;
    const key=box?0:geometry.sides;
    let vertices=templates.get(key);
    if(!vertices){
      vertices=template(geometry);
      templates.set(key,vertices);
    }
    const scale=box?geometry.box:new Vec3(geometry.radius,geometry.height/2,geometry.radius);
    const points=vertices.map(v=>v.vmul(scale));
    this.aabb=new AABB().setFromPoints(points,position,quaternion);
    const description=box?Shape.cuboid(scale.x,scale.y,scale.z):hull(Shape,points);
    this.shapes=[description.shape];
  }
}

function hull(Shape:typeof ColliderDesc,vertices:Vec3[]){
  const points=new Float32Array(vertices.length*3);
  let index=0;
  for(const v of vertices){
    points[index++]=v.x;points[index++]=v.y;points[index++]=v.z;
  }
  const hull=Shape.convexHull(points);
  if(!hull)throw Error('原木碰撞体的顶点无法形成有效的凸包。');
  return hull;
}

// The terrain varies in height, but every 16 m tile uses the same
// diagonals. Rapier reads the indices into WASM and keeps the input
// arrays on the JS shape as well. Share only the read-only topology.
function triangulate(rows:number,cols:number){
  const faces=new Uint32Array((rows-1)*(cols-1)*6);
  let cursor=0;
  for(let i=0;i<rows-1;i++)for(let j=0;j<cols-1;j++){
    const k=i*cols+j;
    faces[cursor++]=k;faces[cursor++]=k+cols;faces[cursor++]=k+1;
    faces[cursor++]=k+cols+1;faces[cursor++]=k+1;faces[cursor++]=k+cols;
  }
  return faces;
}
const tileIndices=triangulate(17,17);

export function collider(Shape:typeof ColliderDesc,shape:Shape,round=false){
  if(shape instanceof Box){
    const {x,y,z}=shape.halfExtents;
    return Shape.cuboid(x,y,z);
  }
  if(shape instanceof Cylinder){
    if(round)return Shape.cylinder(shape.height/2,shape.radiusTop);
    return hull(Shape,shape.vertices);
  }
  if(shape instanceof Heightfield){
    // Retain the exact diagonal of every ground tile, including the two
    // ramps. The original body rotates the local XY plane into world XZ.
    const data=shape.data,n=data[0].length;
    const vertices=new Float32Array(data.length*n*3);
    const faces=data.length===17&&n===17?tileIndices:triangulate(data.length,n);
    for(let i=0;i<data.length;i++)for(let j=0;j<n;j++){
      const k=i*n+j;
      vertices[k*3]=i*shape.elementSize;
      vertices[k*3+1]=j*shape.elementSize;
      vertices[k*3+2]=data[i][j];
    }
    return Shape.trimesh(vertices,faces);
  }
  throw Error('无法映射原木或地形的碰撞形状。');
}
