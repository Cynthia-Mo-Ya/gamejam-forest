import type {Ground} from '../core/geography.ts';
import type {Point} from '../core/math.ts';
import type {LogBody} from './timber-types.ts';
import type {XYZ} from './vectors.ts';
import {clamp} from '../core/math.ts';
import {carryTarget} from '../gameplay/carry.ts';
import {deckHeight} from '../gameplay/fleet.ts';
import {Vec3} from './bodies.ts';

interface Holder extends Point {air:number;yaw:number;riderYaw?:number;skating?:boolean}
const {sin,cos}=Math;
const X=new Vec3(1,0,0),Y=new Vec3(0,1,0);

// A grip lasts for one pickup. Keep its history and scratch vectors private
// so a second player or room cannot change the spring's previous target.
export function shoulderGrip(s:Holder,ground:Ground,body:LogBody){
  let origin:Vec3|null=body.position.clone(),age=0,elapsed=0,hasPrevious=false;
  const previous=new Vec3(),target=new Vec3(),velocity=new Vec3();
  const point=new Vec3(),f=new Vec3(),delta=new Vec3();
  const axis=new Vec3(),desired=new Vec3(),torque=new Vec3();
  const {front,right,height}=carryTarget(body.wood.radius);

  function locate(){
    const yaw=s.riderYaw??s.yaw,c=cos(yaw),v=sin(yaw);
    target.set(s.x+c*front-v*right,ground(s.x,s.y)+s.air+height+(s.skating?deckHeight:0),s.y+v*front+c*right);
    if(origin&&age<.26){
      const t=clamp((age-.10)/.16,0,1),pull=t*t*(3-2*t);
      target.x=origin.x+(target.x-origin.x)*pull;
      target.z=origin.z+(target.z-origin.z)*pull;
    }
  }
  // Getting on or off changes the shoulder's position instantly. Do not
  // convert that jump to momentum on the next substep.
  function move(position?:XYZ){
    origin=null;
    locate();
    previous.copy(target);
    hasPrevious=true;
    elapsed=0;
    body.position.copy(position??target);
    body.quaternion.setFromAxisAngle(Y,-(s.riderYaw??s.yaw));
    body.velocity.setZero();body.angularVelocity.setZero();
    body.aabbNeedsUpdate=true;
    body.wakeUp();
  }
  function advance(dt:number){
    age+=dt;
    elapsed+=dt;
  }
  // A frame with no physics step still contributes to the measured speed.
  function sample(){
    locate();
    if(hasPrevious&&elapsed>0){
      target.vsub(previous,velocity);
      velocity.scale(1/elapsed,velocity);
      const speed=velocity.length(),limit=s.skating?14:9;
      if(speed>limit)velocity.scale(limit/speed,velocity);
    }else velocity.setZero();
    previous.copy(target);
    hasPrevious=true;
    elapsed=0;
  }
  // The player already reached the render pose. Rewind the shoulder to
  // the middle of each solver step, applying bounded forces for contacts.
  function pull(secondsBack:number){
    target.addScaledVector(-secondsBack,velocity,point);
    point.vsub(body.position,f);
    f.scale(300,f);
    velocity.vsub(body.velocity,delta);
    f.addScaledVector(31,delta,f);
    f.y+=9.81;
    f.scale(body.mass*Math.min(1,95/Math.max(1,f.length())),f);
    body.applyForce(f);

    const angle=s.riderYaw??s.yaw;
    body.quaternion.vmult(X,axis);
    desired.set(cos(angle),0,sin(angle));
    // The cylinder has equivalent ends. Turn via the nearer one.
    axis.cross(desired,torque);
    torque.scale(axis.dot(desired)<0?-185:185,torque);
    torque.addScaledVector(-23,body.angularVelocity,torque);
    // Suppress axial spin without amplifying the small axial inertia.
    torque.addScaledVector(-.91*torque.dot(axis),axis,torque);
    torque.scale(.5*body.mass,body.torque);
  }
  return {move,advance,sample,pull};
}
