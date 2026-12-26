import type {Point} from '../core/math.ts';
import {bearSize} from './bear-gait.ts';

export interface BearBody extends Point {
  kind:string;yaw:number;visible:boolean;
  rise:number;howl:number;howlDuration:number;toolAction?:string;tool?:string;plan?:unknown;
  attack:string;windup:number;followThrough:number;
}

// Longitudinal limits and radii in the unscaled ranger rig, in metres.
// The front includes the muzzle and shoulders. The rear covers the hips,
// hind legs and tail. Raised shoulders widen the middle during a rear-up.
const front=[.05,.70,.80];
const body=[[-.99,0,.68],front];
const raised=[...body,[-.36,.14,.94]];
// Allow for the logger's torso beyond the smaller foot used on scenery.
export const torsoRadius=.44;
export const faceDistance=(b:{kind:string})=>(front[1]+front[2])*bearSize(b.kind)+torsoRadius;

// The normal points from the bear towards the other body. Both movers
// query the same shape, including when testing an uncommitted bear step.
export function bearContact(b:BearBody,x:number,y:number,r=torsoRadius,bx=b.x,by=b.y,yaw=b.yaw??0){
  const dx=x-bx,dy=y-by;
  if(b.visible===false||Math.abs(dx)>2+r||Math.abs(dy)>2+r)return null;
  const size=bearSize(b.kind),c=Math.cos(yaw),v=Math.sin(yaw);
  const along=dx*c+dy*v;
  const up=b.rise>0||b.howl>0&&b.howlDuration>.22||b.toolAction==='drag'||b.toolAction==='push'||
    b.tool==='branch'&&b.plan&&b.toolAction==='sweep'||
    (b.attack==='swipe'||b.attack==='cargo')&&(b.windup>0||b.followThrough>0);
  let depth=.00001,nx,ny=0;
  for(const [lo,hi,width] of up?raised:body){
    const t=Math.max(lo*size,Math.min(hi*size,along));
    const u=dx-t*c,w=dy-t*v,d2=u*u+w*w,radius=r+width*size;
    if(d2>=radius*radius)continue;
    const d=Math.sqrt(d2);
    if(radius-d<=depth)continue;
    depth=radius-d;
    nx=d>1e-8?u/d:-v;
    ny=d>1e-8?w/d:c;
  }
  return nx==null?null:{depth,nx,ny};
}

// For short steps, find the last free fraction of the relative motion.
export function bearTravel(b:BearBody,x:number,y:number,dx:number,dy:number,r=torsoRadius){
  if(!bearContact(b,x+dx,y+dy,r))return 1;
  let lo=0,hi=1;
  for(let i=0;i<12;i++){
    const t=(lo+hi)/2;
    if(bearContact(b,x+dx*t,y+dy*t,r))hi=t;
    else lo=t;
  }
  return lo;
}

// Feet can stop while a dodge or the first-person camera still leans
// forward. Limit that offset only in the direction of an actual contact.
export function leanRoom(s:Point & {bears?:readonly BearBody[];driving?:boolean},yaw:number,reach:number,r:number){
  if(!reach||!s?.bears?.length||s.driving)return 1;
  const dx=reach*Math.cos(yaw),dy=reach*Math.sin(yaw);
  let fraction=1;
  for(const b of s.bears)fraction=Math.min(fraction,bearTravel(b,s.x,s.y,dx,dy,r));
  return fraction;
}
