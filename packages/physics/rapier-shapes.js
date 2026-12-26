import {AABB,Body,Heightfield,Cylinder,Box,Vec3,Quaternion} from './bodies.ts';

// A stationary post or wall never needs mass, velocity, inertia, sleep
// state or per-step transforms. Scale the same unit meshes used for logs
// so narrow-phase contact points and preview bounds agree at every seam.
function boxVertices(){
  const box=new Box(new Vec3(1,1,1));
  return box.vertices??box.convexPolyhedronRepresentation.vertices;
}
const templates=new Map();
export class FixedObstacle{
  constructor(Shape,{position,quaternion=new Quaternion(),box,radius,height,sides}){
    this.type=Body.STATIC;
    this.collisionFilterGroup=1;
    this.collisionFilterMask=-1;
    this.collisionResponse=true;
    this.position=position;
    this.quaternion=quaternion;
    const key=box?0:sides;
    let vertices=templates.get(key);
    if(!vertices){
      vertices=box?boxVertices():
        new Cylinder(1,1,2,sides).vertices;
      templates.set(key,vertices);
    }
    const scale=box??new Vec3(radius,height/2,radius);
    const points=vertices.map(v=>v.vmul(scale));
    this.aabb=new AABB().setFromPoints(points,position,quaternion);
    const description=box?Shape.cuboid(box.x,box.y,box.z):hull(Shape,points);
    this.shapes=[description.shape];
  }
}

function hull(Shape,vertices){
  const points=new Float32Array(vertices.length*3);
  let index=0;
  for(const v of vertices){
    points[index++]=v.x;points[index++]=v.y;points[index++]=v.z;
  }
  return Shape.convexHull(points);
}

// The terrain varies in height, but every 16 m tile uses the same
// diagonals. Rapier reads the indices into WASM and keeps the input
// arrays on the JS shape as well. Share only the read-only topology.
function triangulate(rows,cols){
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

export function collider(Shape,shape,round){
  if(shape instanceof Box){
    const {x,y,z}=shape.halfExtents;
    return Shape.cuboid(x,y,z);
  }
  if(shape instanceof Cylinder){
    if(round)return Shape.cylinder(shape.height/2,shape.radiusTop);
    return hull(Shape,shape.vertices);
  }
  if(shape instanceof Heightfield){
    // Retain the exact diagonal of every Cannon tile, including the two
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
  throw Error('Unmapped shape '+shape.type);
}
