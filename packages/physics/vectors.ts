// Small mutable records shared with Rapier's JS/WASM bindings. Out parameters
// are allowed to alias the input, especially during the 90 Hz physics step.
export interface XYZ {x:number; y:number; z:number}
export interface Rotation extends XYZ {w:number}

export class Vec3 implements XYZ {
  x:number; y:number; z:number;
  constructor(x=0,y=0,z=0) { this.x=x; this.y=y; this.z=z; }
  set(x:number,y:number,z:number) { this.x=x; this.y=y; this.z=z; return this; }
  setZero() { this.set(0,0,0); }
  isZero() { return this.x===0 && this.y===0 && this.z===0; }
  copy(v:XYZ) { return this.set(v.x,v.y,v.z); }
  clone() { return new Vec3(this.x,this.y,this.z); }
  toArray() { return [this.x,this.y,this.z]; }
  vadd(v:XYZ,out=new Vec3()) { return out.set(this.x+v.x,this.y+v.y,this.z+v.z); }
  vsub(v:XYZ,out=new Vec3()) { return out.set(this.x-v.x,this.y-v.y,this.z-v.z); }
  vmul(v:XYZ,out=new Vec3()) { return out.set(this.x*v.x,this.y*v.y,this.z*v.z); }
  scale(k:number,out=new Vec3()) { return out.set(k*this.x,k*this.y,k*this.z); }
  addScaledVector(k:number,v:XYZ,out=new Vec3()) {
    return out.set(this.x+k*v.x,this.y+k*v.y,this.z+k*v.z);
  }
  lerp(v:XYZ,t:number,out=new Vec3()) {
    return out.set(this.x+t*(v.x-this.x),this.y+t*(v.y-this.y),this.z+t*(v.z-this.z));
  }
  dot(v:XYZ) { return this.x*v.x+this.y*v.y+this.z*v.z; }
  cross(v:XYZ,out=new Vec3()) {
    return out.set(this.y*v.z-this.z*v.y,this.z*v.x-this.x*v.z,this.x*v.y-this.y*v.x);
  }
  distanceSquared(v:XYZ) {
    const dx=this.x-v.x,dy=this.y-v.y,dz=this.z-v.z;
    return dx*dx+dy*dy+dz*dz;
  }
  distanceTo(v:XYZ) { return Math.sqrt(this.distanceSquared(v)); }
  lengthSquared() { return this.dot(this); }
  length() { return Math.sqrt(this.lengthSquared()); }
  normalize() {
    const length=this.length();
    if(length>0)this.scale(1/length,this);
    return length;
  }
  almostEquals(v:XYZ,epsilon=1e-6) {
    return Math.abs(this.x-v.x)<=epsilon && Math.abs(this.y-v.y)<=epsilon && Math.abs(this.z-v.z)<=epsilon;
  }
}

export class Quaternion implements Rotation {
  x:number; y:number; z:number; w:number;
  constructor(x=0,y=0,z=0,w=1) { this.x=x; this.y=y; this.z=z; this.w=w; }
  set(x:number,y:number,z:number,w:number) {
    this.x=x; this.y=y; this.z=z; this.w=w;
    return this;
  }
  clone() { return new Quaternion(this.x,this.y,this.z,this.w); }
  copy(q:Rotation) { return this.set(q.x,q.y,q.z,q.w); }
  toArray() { return [this.x,this.y,this.z,this.w]; }
  setFromAxisAngle(axis:XYZ,angle:number) {
    const k=Math.sin(angle/2);
    return this.set(k*axis.x,k*axis.y,k*axis.z,Math.cos(angle/2));
  }
  setFromEuler(x:number,y:number,z:number,order='YXZ') {
    if(order!=='YXZ')throw new Error('车辆旋转顺序应为 YXZ');
    const a=Math.sin(x/2),b=Math.sin(y/2),c=Math.sin(z/2);
    const A=Math.cos(x/2),B=Math.cos(y/2),C=Math.cos(z/2);
    return this.set(a*B*C+A*b*c,A*b*C-a*B*c,A*B*c-a*b*C,A*B*C+a*b*c);
  }
  mult(q:Rotation,out=new Quaternion()) {
    const {x,y,z,w}=this;
    return out.set(w*q.x+x*q.w+y*q.z-z*q.y,w*q.y-x*q.z+y*q.w+z*q.x,
      w*q.z+x*q.y-y*q.x+z*q.w,w*q.w-x*q.x-y*q.y-z*q.z);
  }
  vmult(v:XYZ,out=new Vec3()) {
    const {x,y,z,w}=this;
    const a=w*v.x+y*v.z-z*v.y,b=w*v.y+z*v.x-x*v.z,c=w*v.z+x*v.y-y*v.x;
    const d=-x*v.x-y*v.y-z*v.z;
    return out.set(a*w-d*x-b*z+c*y,b*w-d*y-c*x+a*z,c*w-d*z-a*y+b*x);
  }
  conjugate(out=new Quaternion()) { return out.set(-this.x,-this.y,-this.z,this.w); }
  private normSquared() { return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w; }
  inverse() {
    const k=1/this.normSquared();
    return new Quaternion(-this.x*k,-this.y*k,-this.z*k,this.w*k);
  }
  normalize() {
    const k=1/Math.sqrt(this.normSquared());
    return this.set(k*this.x,k*this.y,k*this.z,k*this.w);
  }
  slerp(q:Rotation,t:number) {
    const dot=this.x*q.x+this.y*q.y+this.z*q.z+this.w*q.w;
    let a=1-t,b=t;
    if(Math.abs(dot)<1-1e-6) {
      const angle=Math.acos(Math.abs(dot)),sin=Math.sin(angle);
      a=Math.sin(a*angle)/sin;
      b=Math.sin(b*angle)/sin;
    }
    if(dot<0)b=-b;
    return new Quaternion(a*this.x+b*q.x,a*this.y+b*q.y,a*this.z+b*q.z,a*this.w+b*q.w);
  }
  integrate(angular:XYZ,dt:number,factor:XYZ,out=new Quaternion()) {
    const {x,y,z,w}=this;
    const a=angular.x*factor.x,b=angular.y*factor.y,c=angular.z*factor.z,t=dt/2;
    return out.set(x+t*(a*w+b*z-c*y),y+t*(b*w+c*x-a*z),z+t*(c*w+a*y-b*x),w-t*(a*x+b*y+c*z));
  }
}
