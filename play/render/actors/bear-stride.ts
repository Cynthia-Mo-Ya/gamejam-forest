import {part} from '../model.ts';
import type {Object3D} from 'three';
import {Matrix4,Vector3,Quaternion,MathUtils} from '../../vendor/three.module.min.js';

// Run was authored with a 72 cm stance and a 2.304 m cycle. When extending
// the stride, keep the planted paw moving back exactly as far as the body
// travels. Retain the animated shoulder, spine, scapula and head.
const bend=(z:number,y:number)=>Math.atan2(-z,-y);
export function stridePose(root:Object3D,actor:Object3D,size:number){
  const limbs:{bones:Object3D[];a:number;b:number;front:boolean;offset:number;base:Quaternion[]}[]=[];
  for(const side of ['L','R'])for(const front of [true,false]){
    const chain=front?['UpperArm','Forearm','FrontPaw','FrontClaw']:['Thigh','Shin','HindPaw','HindClaw'];
    const bones=chain.map(name=>part(actor,name+'_'+side));
    const a=bones[1].position.length(),b=bones[2].position.length();
    const offset=(side==='L'?0:.5)+(front?0:.5625);
    limbs.push({bones,a,b,front,offset,base:[new Quaternion(),new Quaternion(),new Quaternion()]});
  }
  const inverse=new Matrix4(),points=Array.from({length:4},()=>new Vector3());
  let changed=false;
  function restore(){
    if(!changed)return;
    for(const {bones,base} of limbs)for(let i=0;i<3;i++)bones[i].quaternion.copy(base[i]);
    changed=false;
  }
  function pose(phase:number,stride:number,weight:number){
    changed=true;
    root.updateWorldMatrix(true,false);
    inverse.copy(root.matrixWorld).invert();
    const length=stride/size;
    const effort=MathUtils.smoothstep(length,2.3,5);
    const reach=.36+.105*effort;
    const contact=2*reach/length;
    for(const {bones,base,front,a,b,offset} of limbs){
      bones[3].updateWorldMatrix(true,false);
      for(let i=0;i<4;i++){
        if(i<3)base[i].copy(bones[i].quaternion);
        points[i].setFromMatrixPosition(bones[i].matrixWorld).applyMatrix4(inverse).divideScalar(size);
      }
      const [hip,knee,ankle,claw]=points;
      const t=(phase+offset)%1;
      const swing=Math.max(0,t-contact)/(1-contact),wave=Math.sin(Math.PI*swing);
      const dx=t<=contact?reach-length*t:-reach*Math.cos(Math.PI*swing);
      const lift=wave**1.35*((front?.135:.117)+.108*effort);
      const z=(front?.691:-.868)+dx-hip.z,y=(front?.228:.22)+lift-hip.y;
      const d=MathUtils.clamp(Math.hypot(z,y),Math.abs(a-b)+.0001,a+b-.0001);
      const angle=bend(z,y),sign=front?1:-1;
      const upper=angle+sign*Math.acos((d*d+a*a-b*b)/(2*d*a))-bend(knee.z-hip.z,knee.y-hip.y);
      const lower=angle-sign*Math.acos((d*d+b*b-a*a)/(2*d*b))-bend(ankle.z-knee.z,ankle.y-knee.y);
      const curl=wave*(.087+.192*Math.cos(Math.PI*swing));
      const paw=(front?-1.158:-1.167)+curl-bend(claw.z-ankle.z,claw.y-ankle.y);
      bones[0].rotateZ(weight*upper);
      bones[1].rotateZ(weight*(lower-upper));
      bones[2].rotateZ(weight*(paw-lower));
    }
  }
  return {pose,restore};
}
