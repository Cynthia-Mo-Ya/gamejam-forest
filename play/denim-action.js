import {repelRange} from './jeans.js';

// Time in seconds. Both the skinned character and the simulation sample the
// same sweep, including the portion traversed between two rendered frames.
export const duration=[0,.72,1.06,1.32,.89];
export const squeeze=.43, spinStart=.27, spinEnd=1.02, gasLife=3.25;
const tau=2*Math.PI;
export const turn=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function ease(t,a,b){
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
export function swept(t){
  const x=Math.max(0,Math.min(1,(t-spinStart)/(spinEnd-spinStart)));
  return tau*(x-.48*Math.sin(tau*x)/tau);
}
export function crosses(start,end,yaw,d){
  if(end<spinStart||start>spinEnd)return false;
  const a=swept(start),b=swept(end);
  // The broad seat and the bear's shoulders have a finite combined width.
  return Math.abs(turn(yaw-(a+b)/2))<=(b-a)/2+Math.asin(Math.min(.92,1.04/d));
}
export function cloudRadius(left){
  return repelRange[4]*ease(gasLife-left,.18,.74)*ease(left,0,.48);
}
// Older peers only send the worn outfit with their animation timer.
export function repelSkill(s){
  if(s.repelSkill>=1&&s.repelSkill<=4)return s.repelSkill;
  return s.repelTime>0?(s.jeans>=2&&s.jeans<=4?s.jeans:1):0;
}
// A player with no trousers borrows the unlocked garment for its animation.
export function actionJeans(s){
  return s.jeans||(s.repelTime>0&&repelSkill(s)>=2?s.repelSkill:0);
}
export function denimPose(s){
  const id=repelSkill(s),t=duration[id]-s.repelTime;
  const start=ease(t,0,.19),finish=ease(s.repelTime,0,.24);
  const bend=start*finish;
  const rear=s.yaw+Math.PI,aim=turn(s.repelYaw-rear);
  const rotation=id===3?swept(t):0;
  const yaw=rear+aim*ease(t,0,.16)*finish+rotation;
  const reach=id===2?ease(t,.12,.37)*(1-ease(t,.68,.92)):
    id===3?ease(t,.12,spinStart)*(1-ease(t,spinEnd,1.22)):0;
  const pinch=id===2?ease(t,.365,.485)*(1-ease(t,.64,.77)):0;
  const kick=id===4?Math.sin((t-.18)*28)*ease(t,.18,.24)*(1-ease(t,.28,.63)):0;
  return {t,yaw,reach,bend,pinch,kick,rotation};
}
