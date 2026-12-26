import type {Point} from '../core/math.ts';
import {repelRange} from './jeans.ts';

interface Denim {jeans?:number;repelTime?:number;repelSkill?:number}

// Time in seconds. Both the skinned character and the simulation sample the
// same sweep, including the portion traversed between two rendered frames.
export const duration=[0,.72,1.06,1.32,.89];
export const squeeze=.43, spinStart=.27, spinEnd=1.02, gasLife=3.25;
const tau=2*Math.PI;
export const turn=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export function ease(t:number,a:number,b:number){
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
export function swept(t:number){
  const x=Math.max(0,Math.min(1,(t-spinStart)/(spinEnd-spinStart)));
  return tau*(x-.48*Math.sin(tau*x)/tau);
}
export function crosses(start:number,end:number,yaw:number,d:number){
  if(end<spinStart||start>spinEnd)return false;
  const a=swept(start),b=swept(end);
  // The broad seat and the bear's shoulders have a finite combined width.
  return Math.abs(turn(yaw-(a+b)/2))<=(b-a)/2+Math.asin(Math.min(.92,1.04/d));
}
export function cloudRadius(left:number){
  const t=gasLife-left;
  if(left<=0||t<=.16)return 0;
  // The first pulse stays tight. It takes another two seconds to diffuse.
  return .72*ease(t,.16,.53)+(repelRange[4]-.72)*ease(t,.5,2.4);
}
export function gasCloud(s:Partial<Point> & {gasLeft:number;yaw?:number;repelYaw?:number}){
  const t=gasLife-s.gasLeft,radius=cloudRadius(s.gasLeft);
  const yaw=s.repelYaw??(s.yaw||0)+Math.PI;
  // Follow the wielder without swivelling an already emitted puff on turns.
  const offset=(.4+1.68*ease(t,.16,.54))*(1-ease(t,.91,2.4));
  const dx=Math.cos(yaw)*offset,dy=Math.sin(yaw)*offset;
  return {x:(s.x??0)+dx,y:(s.y??0)+dy,dx,dy,radius};
}
export function touchesGas(cloud:Point & {radius:number},b:Point,slack=0){
  // Allow the bear's nose to reach the puff before its centre does.
  return cloud.radius>0&&Math.hypot(cloud.x-b.x,cloud.y-b.y)<=cloud.radius+.4+slack;
}
// A pose without an active skill only needs the worn garment.
export function repelSkill(s:Denim){
  if(s.repelSkill!=null&&s.repelSkill>=1&&s.repelSkill<=4)return s.repelSkill;
  const {jeans=0,repelTime=0}=s;
  return repelTime>0?(jeans>=2&&jeans<=4?jeans:1):0;
}
// A player with no trousers borrows the unlocked garment for its animation.
export function actionJeans(s:Denim){
  if(s.jeans||!s.repelTime||s.repelTime<0)return s.jeans||0;
  const skill=repelSkill(s);
  return skill>=2?skill:0;
}
export function denimPose(s:Denim & {yaw:number;repelYaw?:number}){
  const {repelTime=0}=s;
  const id=repelSkill(s),t=duration[id]-repelTime;
  const start=ease(t,0,.19),finish=ease(repelTime,0,.24);
  const bend=start*finish;
  const rear=s.yaw+Math.PI,aim=turn((s.repelYaw??s.yaw)-rear);
  const rotation=id===3?swept(t):0;
  const yaw=rear+aim*ease(t,0,.16)*finish+rotation;
  const reach=id===2?ease(t,.12,.37)*(1-ease(t,.68,.92)):
    id===3?ease(t,.12,spinStart)*(1-ease(t,spinEnd,1.22)):0;
  const pinch=id===2?ease(t,.365,.485)*(1-ease(t,.64,.77)):0;
  const kick=id===4?Math.sin((t-.18)*28)*ease(t,.18,.24)*(1-ease(t,.28,.63)):0;
  return {t,yaw,reach,bend,pinch,kick,rotation};
}
