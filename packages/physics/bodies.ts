import type {Log} from './timber-types.ts';
import {Vec3, Quaternion, type XYZ} from './vectors.ts';
export {Vec3, Quaternion};

// Gameplay owns poses, forces and bounding volumes. Rapier owns every solver
// step, contact and query. Static terrain has no velocities or inertia.
export class AABB {
  lowerBound:Vec3;
  upperBound:Vec3;
  constructor({lowerBound=new Vec3(),upperBound=new Vec3()}={}) {
    this.lowerBound=lowerBound;
    this.upperBound=upperBound;
  }
  copy(other:AABB) {
    this.lowerBound.copy(other.lowerBound);
    this.upperBound.copy(other.upperBound);
    return this;
  }
  overlaps(other:AABB) {
    const a=this.lowerBound,b=this.upperBound,c=other.lowerBound,d=other.upperBound;
    return a.x<=d.x && a.y<=d.y && a.z<=d.z && c.x<=b.x && c.y<=b.y && c.z<=b.z;
  }
  reset() {
    this.lowerBound.set(Infinity,Infinity,Infinity);
    this.upperBound.set(-Infinity,-Infinity,-Infinity);
  }
  include(p:XYZ) {
    const a=this.lowerBound,b=this.upperBound;
    a.set(Math.min(a.x,p.x),Math.min(a.y,p.y),Math.min(a.z,p.z));
    b.set(Math.max(b.x,p.x),Math.max(b.y,p.y),Math.max(b.z,p.z));
  }
  setFromPoints(points:Vec3[],position?:Vec3,rotation?:Quaternion) {
    this.reset();
    for(const point of points)this.include(rotation ? rotation.vmult(point,tmp) : point);
    if(position){
      this.lowerBound.vadd(position,this.lowerBound);
      this.upperBound.vadd(position,this.upperBound);
    }
    return this;
  }
}

const tmp=new Vec3(),offset=new Vec3(),rot=new Quaternion(),partBounds=new AABB();
export class Box {
  halfExtents:Vec3;
  vertices:Vec3[]=[];
  constructor(half:Vec3) {
    this.halfExtents=half;
    for(const z of [-half.z,half.z])for(const y of [-half.y,half.y])for(const x of [-half.x,half.x])
      this.vertices.push(new Vec3(x,y,z));
  }
}

export class Cylinder {
  vertices:Vec3[]=[];
  radiusTop:number;
  height:number;
  constructor(top:number,bottom:number,height:number,sides:number) {
    this.radiusTop=top;
    this.height=height;
    for(let i=0;i<sides;i++) {
      const a=2*Math.PI*i/sides;
      const x=-Math.sin(a),z=Math.cos(a);
      this.vertices.push(new Vec3(x*bottom,-height/2,z*bottom),new Vec3(x*top,height/2,z*top));
    }
  }
}

export class Heightfield {
  data:number[][];
  elementSize:number;
  minValue=Infinity;
  maxValue=-Infinity;
  constructor(data:number[][],{elementSize=1}={}) {
    this.data=data;
    this.elementSize=elementSize;
    for(const row of data)for(const value of row){
      this.minValue=Math.min(this.minValue,value);
      this.maxValue=Math.max(this.maxValue,value);
    }
  }
  calculateWorldAABB(p:Vec3,_rotation:Quaternion,lower:Vec3,upper:Vec3) {
    // Every ground tile is rotated -90 degrees around X at unit spacing.
    const pad=.001;
    lower.set(p.x-pad,p.y+Math.min(0,2*this.minValue)-1-pad,p.z-(this.data[0].length-1)-pad);
    upper.set(p.x+this.data.length-1+pad,p.y+this.maxValue+pad,p.z+pad);
  }
}

export class Material {
  friction:number;
  constructor({friction}:{friction:number}) { this.friction=friction; }
}
export class RaycastResult {
  hitPointWorld=new Vec3();
  body:object|null=null;
  distance=-1;
  reset() { this.body=null; this.distance=-1; this.hitPointWorld.setZero(); }
}
export type Shape = Box|Cylinder|Heightfield;
type Options = {
  type?:number; mass?:number; position?:Vec3; quaternion?:Quaternion; shape?:Shape;
  collisionFilterGroup?:number; collisionFilterMask?:number;
  linearDamping?:number; angularDamping?:number;
  allowSleep?:boolean; sleepSpeedLimit?:number; sleepTimeLimit?:number;
};
let nextId=0;
export class Body {
  static readonly DYNAMIC=1;
  static readonly STATIC=2;
  static readonly KINEMATIC=4;
  static readonly AWAKE=0;
  static readonly SLEEPING=2;
  readonly id=nextId++;
  // These are attached on demand. Avoid allocating log or vehicle fields
  // on terrain, player colliders and other bodies that never use them.
  declare world?: object | null;
  declare wood?: Log;
  declare material?: Material | null;
  declare ride?: number;
  declare updateInertiaWorld?: () => void;
  readonly shapes:Shape[]=[];
  readonly shapeOffsets:Vec3[]=[];
  readonly shapeOrientations:Quaternion[]=[];
  readonly position=new Vec3();
  readonly quaternion=new Quaternion();
  readonly velocity=new Vec3();
  readonly angularVelocity=new Vec3();
  readonly angularFactor=new Vec3(1,1,1);
  readonly force=new Vec3();
  readonly torque=new Vec3();
  readonly inertia=new Vec3();
  readonly aabb=new AABB();
  aabbNeedsUpdate=true;
  collisionResponse=true;
  collisionFilterGroup:number;
  collisionFilterMask:number;
  type:number;
  mass:number;
  linearDamping:number;
  angularDamping:number;
  allowSleep:boolean;
  sleepSpeedLimit:number;
  sleepTimeLimit:number;
  sleepState=Body.AWAKE;
  timeLastSleepy=0;
  constructor(options:Options={}) {
    this.mass=options.mass??0;
    this.type=options.type??(this.mass>0?Body.DYNAMIC:Body.STATIC);
    this.collisionFilterGroup=options.collisionFilterGroup??1;
    this.collisionFilterMask=options.collisionFilterMask??-1;
    this.linearDamping=options.linearDamping??.01;
    this.angularDamping=options.angularDamping??.01;
    this.allowSleep=options.allowSleep??true;
    this.sleepSpeedLimit=options.sleepSpeedLimit??.1;
    this.sleepTimeLimit=options.sleepTimeLimit??1;
    if(options.position)this.position.copy(options.position);
    if(options.quaternion)this.quaternion.copy(options.quaternion);
    if(options.shape)this.addShape(options.shape);
  }
  addShape(shape:Shape,local=new Vec3(),q=new Quaternion()) {
    this.shapes.push(shape);
    this.shapeOffsets.push(local.clone());
    this.shapeOrientations.push(q.clone());
    this.aabbNeedsUpdate=true;
    if(this.mass>0)this.updateMassProperties();
    return this;
  }
  updateAABB() {
    const bounds=this.aabb;
    bounds.reset();
    for(let i=0;i<this.shapes.length;i++){
      const shape=this.shapes[i];
      this.pointToWorldFrame(this.shapeOffsets[i],offset);
      this.quaternion.mult(this.shapeOrientations[i],rot);
      if(shape instanceof Heightfield)
        shape.calculateWorldAABB(offset,rot,partBounds.lowerBound,partBounds.upperBound);
      else partBounds.setFromPoints(shape.vertices,offset,rot);
      bounds.include(partBounds.lowerBound);
      bounds.include(partBounds.upperBound);
    }
    this.aabbNeedsUpdate=false;
  }
  updateMassProperties() {
    this.updateAABB();
    const d=this.aabb.upperBound.vsub(this.aabb.lowerBound);
    const k=this.mass/12,x=d.x*d.x,y=d.y*d.y,z=d.z*d.z;
    this.inertia.set(k*(y+z),k*(x+z),k*(x+y));
  }
  pointToLocalFrame(p:Vec3,out=new Vec3()) {
    return this.quaternion.conjugate().vmult(p.vsub(this.position,out),out);
  }
  pointToWorldFrame(p:Vec3,out=new Vec3()) {
    return this.quaternion.vmult(p,out).vadd(this.position,out);
  }
  vectorToLocalFrame(v:Vec3) { return this.quaternion.conjugate().vmult(v); }
  getVelocityAtWorldPoint(p:Vec3,out:Vec3) {
    p.vsub(this.position,out);
    return this.angularVelocity.cross(out,out).vadd(this.velocity,out);
  }
  wakeUp() { this.sleepState=Body.AWAKE; }
  sleep() { this.sleepState=Body.SLEEPING; this.velocity.setZero(); this.angularVelocity.setZero(); }
  sleepTick(now:number) {
    if(!this.allowSleep)return;
    const slow=this.velocity.lengthSquared()+this.angularVelocity.lengthSquared()<this.sleepSpeedLimit**2;
    if(!slow)this.wakeUp();
    else if(this.sleepState===Body.AWAKE){this.sleepState=1;this.timeLastSleepy=now;}
    else if(now-this.timeLastSleepy>this.sleepTimeLimit)this.sleep();
  }
  applyForce(f:Vec3) {
    if(this.type!==Body.DYNAMIC)return;
    if(this.sleepState===Body.SLEEPING)this.wakeUp();
    this.force.vadd(f,this.force);
  }
  applyImpulse(impulse:Vec3,relative:Vec3=new Vec3()) {
    if(this.type!==Body.DYNAMIC)return;
    this.wakeUp();
    this.velocity.addScaledVector(1/this.mass,impulse,this.velocity);
    const local=this.vectorToLocalFrame(relative.cross(impulse));
    local.set(local.x/this.inertia.x,local.y/this.inertia.y,local.z/this.inertia.z);
    this.angularVelocity.vadd(this.quaternion.vmult(local),this.angularVelocity);
  }
}
