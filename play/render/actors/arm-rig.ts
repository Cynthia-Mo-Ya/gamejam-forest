import * as T from '../../vendor/three.module.min.js';
import {part} from '../model.ts';

const Y=new T.Vector3(0,1,0);

// Solve the elbow in shoulder space. Allow elastic reach for punches
// without scaling the hand or carrying the correction into the next clip.
export function arm(root:T.Object3D,side:-1|1){
  const name=side>0?'Right':'Left';
  const upper=part(root,name+'UpperArm'),fore=part(root,name+'ForeArm');
  const hand=part(root,name+'Hand');
  if(!upper.parent)throw Error('手臂缺少肩关节 '+name);
  const shoulder=upper.parent;
  const a=fore.position.length(),b=hand.position.length();
  const bind=[upper,fore,hand].map(bone=>bone.quaternion.clone());
  const saved=bind.map(q=>q.clone());
  const direction=new T.Vector3(),elbow=new T.Vector3(),wrist=new T.Vector3(),pole=new T.Vector3();
  const rotation=new T.Quaternion(),inverse=new T.Quaternion(),axis=new T.Vector3();
  const compensate=new T.Matrix4();
  let posed=false;
  function restore(){
    if(!posed)return;
    upper.quaternion.copy(saved[0]);fore.quaternion.copy(saved[1]);hand.quaternion.copy(saved[2]);
    upper.scale.setScalar(1);fore.matrixAutoUpdate=hand.matrixAutoUpdate=true;posed=false;
  }
  function point(bone:T.Object3D,base:T.Quaternion,target:T.Vector3){
    axis.copy(Y).applyQuaternion(base);
    bone.quaternion.setFromUnitVectors(axis,target).multiply(base);
  }
  function solve(target:T.Vector3,fingers?:T.Vector3|null,elastic=true){
    posed=true;
    saved[0].copy(upper.quaternion);saved[1].copy(fore.quaternion);saved[2].copy(hand.quaternion);
    shoulder.worldToLocal(wrist.copy(target)).sub(upper.position);
    // A carried object can lag or hit a rail. Reach towards it without
    // stretching either bone or carrying the correction into other poses.
    if(!elastic)wrist.clampLength(Math.abs(a-b)+.0001,a+b-.0001);
    const length=Math.max(.001,wrist.length()),stretch=elastic?Math.max(1,length/(a+b)*1.03):1;
    direction.copy(wrist).divideScalar(length);
    shoulder.getWorldQuaternion(inverse).invert().multiply(root.quaternion);
    pole.set(-side*.63,-1,-.48).applyQuaternion(inverse);
    pole.addScaledVector(direction,-pole.dot(direction)).normalize();
    const along=(length*length+(a*a-b*b)*stretch*stretch)/(2*length);
    const bend=Math.sqrt(Math.max(0,(a*stretch)**2-along*along));
    elbow.copy(direction).multiplyScalar(along).addScaledVector(pole,bend);

    wrist.sub(elbow).normalize();
    point(upper,bind[0],elbow.normalize());
    rotation.copy(upper.quaternion).invert();
    point(fore,bind[1],wrist.applyQuaternion(rotation));
    if(fingers){
      fingers.applyQuaternion(inverse).applyQuaternion(rotation);
      fingers.applyQuaternion(rotation.copy(fore.quaternion).invert());
      point(hand,bind[2],fingers.normalize());
    }else hand.quaternion.copy(bind[2]);
    // Lengthen only the bone axis, preserving the arm's thickness.
    if(stretch>1){
      upper.scale.y=stretch;
      compensate.makeScale(1,1/stretch,1);
      fore.matrixAutoUpdate=hand.matrixAutoUpdate=false;
      fore.updateMatrix();hand.updateMatrix();
      fore.matrix.premultiply(compensate).setPosition(0,a,0).scale(axis.set(1,stretch,1));
      hand.matrix.premultiply(compensate).setPosition(0,b,0);
    }
  }
  return {restore,solve,upper,hand,grip:part(root,name+'Grip').position.length()};
}

// Avatar scale, then the wheel or handlebar centre and half grip span,
// measured in the vehicle's local frame (+X forward, +Z to the right).
const seats:Record<number,[number,number,number,number]>={
  3:[.83,.343,1.102,.269],
  4:[.90,.645,1.102,.269],
  5:[.82,1.60,1.365,.146],
  6:[1,3.48,2.26,.205],
};
type SeatPose=(cart:T.Object3D,passenger:boolean,x:number,y:number,z:number,span:number)=>void;
export const seatedHands=new WeakMap<T.Object3D,SeatPose>();

export function seatRider(root:T.Object3D,cart:T.Object3D,passenger:boolean){
  const {ride,seat,passengerSeat}=cart.userData;
  const point=passenger?passengerSeat:seat;
  if(!point||!seats[ride])return;
  const [scale,x,y,span]=seats[ride];
  root.scale.setScalar(scale);
  root.position.fromArray(point);
  root.position.y-=.60*scale;
  cart.localToWorld(root.position);
  root.quaternion.copy(cart.quaternion);
  root.rotateY(Math.PI/2);
  seatedHands.get(root)?.(cart,passenger,x,y,point[2],span);
}
