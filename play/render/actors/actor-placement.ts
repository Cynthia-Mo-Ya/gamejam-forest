import * as T from '../../vendor/three.module.min.js';
import type {ActorPose} from './actor-pose.ts';
import {landTime} from '../../../packages/gameplay/defeat.ts';
import {rescueApex,rescueImpact} from '../../../packages/gameplay/rescue.ts';
import {reactions} from '../../../packages/gameplay/reactions.ts';
import type {Ground} from '../../../packages/core/geography.ts';

// Rotate about a horizontal axis perpendicular to the shove, irrespective
// of which way the avatar was looking. Keep the torso above the ground.
const fallAxis=new T.Vector3();
export function poseImpact(root:T.Object3D,hit:ActorPose['reaction']){
  if(!hit||!Object.hasOwn(reactions,hit.kind))return 0;
  const {duration,tilt}=reactions[hit.kind];
  const fall=T.MathUtils.smoothstep(duration-hit.left,0,duration*.32);
  const rise=T.MathUtils.smoothstep(hit.left,0,duration*.36);
  const angle=tilt*fall*rise,lean=Math.sin(angle);
  // A short shove is absorbed by the spine and knees. Keep the camera
  // response without tipping the supporting foot (or the board).
  if(hit.kind==='push')return lean;
  fallAxis.set(Math.sin(hit.yaw),0,-Math.cos(hit.yaw));
  root.rotateOnWorldAxis(fallAxis,angle);
  root.position.x-=.5*lean*Math.cos(hit.yaw);
  root.position.z-=.5*lean*Math.sin(hit.yaw);
  // Settle onto the back or shoulder, then bring the feet underneath
  // the hips as the torso rises.
  root.position.y+=hit.kind==='log'?.39*lean*lean:
    .34*lean*lean-.78*lean*rise*(1-rise);
  return lean;
}

function fallSlope(s:ActorPose,g:Ground){
  if(s.onBed||s.onRock)return 0;
  return Math.atan2(g(s.x-1.4*Math.cos(s.yaw),s.y-1.4*Math.sin(s.yaw))-g(s.x,s.y),1.4);
}

export function poseDefeat(root:T.Object3D,shadow:T.Object3D,s:ActorPose,g:Ground){
  if(!s.defeat||!('elapsed' in s.defeat))return 0;
  const settle=T.MathUtils.smoothstep(s.defeat.elapsed,0,landTime*1.08);
  const slope=fallSlope(s,g);
  root.rotateX(slope*settle);
  shadow.rotateY(slope);
  shadow.translateX(-.88*settle);
  shadow.scale.x+=.23*settle;
  return settle;
}

// Aim just below the chest joint to keep the downed player's face visible.
// Move only the rendered rig so takeoff and landing share the same footing.
export function poseRescue(root:T.Object3D,s:ActorPose,g:Ground){
  if(!s.rescue)return;
  const r=s.rescue,t=r.elapsed;
  const weight=T.MathUtils.smoothstep(t,.16,rescueApex)*(1-T.MathUtils.smoothstep(t-rescueImpact,.41,.97));
  const chest=.82,slope=r.air>0?0:fallSlope(r,g),reach=chest*Math.cos(slope);
  const yaw=r.yaw-s.yaw;
  root.position.x=T.MathUtils.lerp(root.position.x,r.x-96-reach*Math.cos(r.yaw),weight);
  root.position.z=T.MathUtils.lerp(root.position.z,r.y-64-reach*Math.sin(r.yaw),weight);
  root.position.y=T.MathUtils.lerp(root.position.y,g(r.x,r.y)+(r.air||0)-.05+chest*Math.sin(slope),weight);
  root.rotation.set(slope*weight,Math.PI/2-s.yaw-weight*Math.atan2(Math.sin(yaw),Math.cos(yaw)),0,'YXZ');
}
