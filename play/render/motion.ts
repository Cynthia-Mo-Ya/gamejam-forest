import type {Object3D} from 'three';
import type {Ground} from '../../packages/core/geography.ts';
import type {Point} from '../../packages/core/math.ts';
import type {GameState,Place} from '../../packages/simulation/state.ts';
import type {Log} from '../../packages/physics/timber-types.ts';

// Render the interval between two known ticks. Never write interpolated
// transforms back into the authoritative simulation, collisions or packets.
import {Quaternion} from '../vendor/three.module.min.js';
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const angle=(a:number,b:number,t:number)=>b-Math.atan2(Math.sin(b-a),Math.cos(b-a))*(1-t);
const close=(a:Point,b:Point)=>Math.abs(a.x-b.x)<1&&Math.abs(a.y-b.y)<1;

interface Pose extends Place {serial:number;view?:Place}
interface TimberPose extends Point {serial:number;height:number;quaternion:Quaternion}

export function motionHistory(state:GameState,ground?:Ground){
  const poses=new WeakMap<Place,Pose>(),logs=new WeakMap<Log,TimberPose>();
  // Only these fields of the main player need history. Logs have a
  // quaternion rather than a yaw and can never be sampled as a rider.
  const previous={
    serial:-1,x:0,y:0,yaw:0,air:0,driving:false,skating:false,
    seat:state.passenger,truck:state.truck
  };
  const view:GameState=Object.create(state);
  let serial=0,alpha=1;
  function save(obj:Place){
    const p=poses.get(obj);
    if(!p)poses.set(obj,{serial,x:obj.x,y:obj.y,yaw:obj.yaw});
    else{
      p.serial=serial;p.x=obj.x;p.y=obj.y;p.yaw=obj.yaw;
    }
  }
  function saveLog(log:Log){
    if(!log.rotation)return;
    let p=logs.get(log);
    if(!p){
      p={serial,x:0,y:0,height:0,quaternion:new Quaternion()};
      logs.set(log,p);
    }
    p.serial=serial;p.x=log.x;p.y=log.y;p.height=log.height;
    p.quaternion.fromArray(log.rotation);
  }
  function capture(){
    const p=previous;
    p.serial=++serial;p.x=state.x;p.y=state.y;p.yaw=state.yaw;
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
  function sample<P extends Place>(obj:P):P{
    const p=poses.get(obj);
    if(!p||p.serial!==serial||!close(p,obj)||alpha===1)return obj;
    const pose=p.view??=Object.create(obj);
    pose.x=lerp(p.x,obj.x,alpha);
    pose.y=lerp(p.y,obj.y,alpha);
    pose.yaw=angle(p.yaw,obj.yaw,alpha);
    // This view inherits the exact object used as the WeakMap key.
    return pose as P;
  }
  function frame(t:number){
    const p=previous;
    if(t===1||p.serial!==serial||!close(p,state)||p.driving!==state.driving||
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
    view.yaw=state.driving&&view.truck?view.truck.yaw:angle(p.yaw,state.yaw,t);
    view.viewYaw=state.viewYaw+(state.driving?0:state.yaw-view.yaw);
    return view;
  }
  function placeLog(log:Log,mesh:Object3D){
    const p=logs.get(log);
    mesh.position.set(log.x-96,log.height,log.y-64);
    mesh.quaternion.fromArray(log.rotation);
    if(!p||p.serial!==serial||alpha===1||!close(p,log)||Math.abs(p.height-log.height)>1)return;
    mesh.position.set(lerp(p.x,log.x,alpha)-96,lerp(p.height,log.height,alpha),lerp(p.y,log.y,alpha)-64);
    mesh.quaternion.slerp(p.quaternion,1-alpha);
  }
  return {capture,frame,sample,placeLog,reset(){serial++;alpha=1}};
}
