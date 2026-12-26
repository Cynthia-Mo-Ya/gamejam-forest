import type {Cue} from '../core/sound-events.ts';
import type {Point} from '../core/math.ts';
import type {Geography,BridgeState} from '../core/geography.ts';
import type {RideHomeInfo} from '../core/state.js';
import {crossings,smooth,passable} from './travel.ts';

type Notice=(message:string,duration?:number)=>void;
interface Load extends Point {
  cargo:unknown[]; driving:boolean; carrying:object|null; crossed:string; braced:boolean;
}
interface Rider extends Point {
  truck:(Point & {speed:number; bounce?:number})|null;
  toast:string; hint:string; thirdPerson:boolean;
  rideHome:RideHomeInfo|null; hasRiddenLift:boolean;
}
const within=(p:Point,q:Point|undefined,r:number)=>q&&Math.hypot(p.x-q.x,p.y-q.y)<=r;

// Both banks trigger the same event. Keep the trigger off the north road;
// at top speed there is room for the tree to land before the front wheels.
export function approachesBridge(layout:Geography,s:Point & {yaw?:number},previous:Partial<Point>){
  const m=layout.nodes?.M;
  if(!m)return false;
  const dx=s.x-(previous.x??s.x),dy=s.y-(previous.y??s.y);
  const side=Math.abs(s.y-m.y),span=crossings(layout).M;
  previous.x=s.x;
  previous.y=s.y;
  // Leave room for a fully accelerated truck exiting the west junction.
  const triggerDistance=s.x<m.x?30:27;
  if(side>13||Math.hypot(Math.max(0,Math.abs(s.x-m.x)-span.halfLength),side)>triggerDistance)return false;
  // The north road dips southwest before merging. A small correction
  // there shouldn't drop the tree until the player turns back west.
  const westbound=dx||dy?dx < -Math.abs(dy):Math.cos(s.yaw??0) < -Math.SQRT1_2;
  return s.x<=m.x+span.halfLength+8||westbound;
}

// Advance the single shared bridge clock once, regardless of player count.
export function stepTreeBridge(b:BridgeState,dt:number,trigger:boolean,say:Notice,cue:Cue){
  if(b.age>=3.5)return;
  if(b.phase==='standing'){
    if(!trigger)return;
    b.phase='falling';
    cue('trunkSnap');
    say('河边的大树要倒了！',1.6);
  }
  b.age+=dt;
  b.progress=Math.min(1,b.age/1.65);
  if(b.phase==='falling'&&b.progress===1){
    b.phase='open';
    cue('trunkLand');
    say('树干搭到对岸了！对准中间过河');
  }
}

// A loaded outbound crossing earns one benefit per delivered load. Reversing
// over the centre line, swapping drivers or detouring can't stack the effects.
export function passBridge(layout:Geography,s:Load,old:Point,say:Notice,cue:Cue){
  if(!(s.driving?s.cargo.length:s.carrying)||s.crossed||!layout.nodes?.U)return;
  for(const [key,span] of Object.entries(crossings(layout))){
    if(!passable(layout,key)||old.x>=span.x||s.x<span.x||Math.abs(s.y-span.y)>span.halfWidth)continue;
    s.crossed=key;
    if(key==='U'&&s.driving){
      s.braced=true;
      cue('equip');
      say('北石桥加固了货架 · 抵消下次冲击');
    }
    return;
  }
}

export function nearLift(layout:Geography,s:Point){
  return !!within(s,layout.nodes?.O,8);
}

export function liftPrompt(layout:Geography,s:Pick<Rider,"truck">){
  if(!s.truck)return "E 带滑板回家";
  if(!within(s.truck,layout.nodes?.O,10))return '把车开进山顶双缆站';
  if(Math.abs(s.truck.speed)>=.4)return '松开油门，停稳坐缆车';
  return 'E 乘缆车回家';
}

export function boardLift(layout:Geography,s:Rider,say:Notice,cue:Cue){
  if(!nearLift(layout,s))return false;
  if(s.truck&&(!within(s.truck,layout.nodes?.O,10)||Math.abs(s.truck.speed)>=.4)){
    say(liftPrompt(layout,s));return false;
  }
  if(s.truck)s.truck.bounce=0;
  s.toast=s.hint='';s.thirdPerson=true;
  s.rideHome={elapsed:0,progress:0};
  s.hasRiddenLift=true;
  cue('cable');
  return true;
}

const rideSeconds=10;
export function rideStep(s:Pick<Rider,"rideHome">,dt:number,arrive:()=>void){
  const r=s.rideHome;
  if(!r)return;
  r.elapsed+=dt;
  r.progress=smooth(r.elapsed/rideSeconds);
  if(r.elapsed>=rideSeconds-1e-8){
    s.rideHome=null;
    arrive();
  }
}
