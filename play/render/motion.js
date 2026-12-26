// Render the interval between two known ticks. Never write interpolated
// transforms back into the authoritative simulation, collisions or packets.
import {Quaternion} from '../vendor/three.module.min.js';
const lerp=(a,b,t)=>a+(b-a)*t;
const angle=(a,b,t)=>b-Math.atan2(Math.sin(b-a),Math.cos(b-a))*(1-t);
const close=(a,b)=>Math.abs(a.x-b.x)<1&&Math.abs(a.y-b.y)<1;

export function motionHistory(state,ground){
  const poses=new WeakMap(),view=Object.create(state);
  let serial=0,alpha=1;
  function save(obj){
    let p=poses.get(obj);
    if(!p){
      p={};
      poses.set(obj,p);
    }
    p.serial=serial;p.x=obj.x;p.y=obj.y;p.yaw=obj.yaw;
    return p;
  }
  function saveLog(log){
    if(!log.rotation)return;
    const p=save(log);
    p.height=log.height;
    (p.quaternion??=new Quaternion()).fromArray(log.rotation);
  }
  function capture(){
    serial++;
    const p=save(state);
    p.air=state.air;
    p.driving=state.driving;p.skating=state.skating;
    p.seat=state.passenger;p.truck=state.truck;
    if(state.petPose)save(state.petPose);
    if(state.truck)save(state.truck);
    if(state.carrying)saveLog(state.carrying);
    for(const log of state.cargo)saveLog(log);
    for(const log of state.drops)saveLog(log);
    for(const bear of state.bears)if(bear.visible)save(bear);
  }
  function sample(obj){
    const p=poses.get(obj);
    if(!p||p.serial!==serial||!close(p,obj)||alpha===1)return obj;
    const pose=p.view??=Object.create(obj);
    pose.x=lerp(p.x,obj.x,alpha);
    pose.y=lerp(p.y,obj.y,alpha);
    pose.yaw=angle(p.yaw,obj.yaw,alpha);
    return pose;
  }
  function frame(t){
    const p=poses.get(state);
    if(t===1||!p||p.serial!==serial||!close(p,state)||p.driving!==state.driving||
      p.skating!==state.skating||state.passenger||p.seat||state.rideHome||state.defeat||state.rescue){
      alpha=1;
      return state;
    }
    alpha=t;
    view.x=lerp(p.x,state.x,t);
    view.y=lerp(p.y,state.y,t);
    view.air=lerp(p.air,state.air,t);
    // Interpolate raised feet in world space across floor discontinuities,
    // e.g. where the cabin floor begins beneath the sloping roof.
    if(ground&&p.air>0&&state.air>0&&(p.x!==state.x||p.y!==state.y)){
      view.air+=lerp(ground(p.x,p.y),ground(state.x,state.y),t)-ground(view.x,view.y);
    }
    view.petPose=state.petPose&&sample(state.petPose);
    view.truck=state.truck&&p.truck===state.truck?sample(state.truck):state.truck;
    // Keep the camera's response to the mouse immediate while the body turns.
    view.yaw=state.driving?view.truck.yaw:angle(p.yaw,state.yaw,t);
    view.viewYaw=state.viewYaw+(state.driving?0:state.yaw-view.yaw);
    return view;
  }
  function placeLog(log,mesh){
    const p=poses.get(log);
    mesh.position.set(log.x-96,log.height,log.y-64);
    mesh.quaternion.fromArray(log.rotation);
    if(!p||p.serial!==serial||alpha===1||!close(p,log)||Math.abs(p.height-log.height)>1)return;
    mesh.position.set(lerp(p.x,log.x,alpha)-96,lerp(p.height,log.height,alpha),lerp(p.y,log.y,alpha)-64);
    mesh.quaternion.slerp(p.quaternion,1-alpha);
  }
  return {capture,frame,sample,placeLog,reset(){serial++;alpha=1}};
}
