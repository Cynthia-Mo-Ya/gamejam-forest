import type {Cue} from '../core/sound-events.ts';
import type {Point} from '../core/math.ts';
import type {Geography} from '../core/geography.ts';
import type {PoseState} from '../core/state.js';
import {smooth} from './travel.ts';
import {rescueWindow} from './rescue.ts';
import {fixtures} from './cabin-layout.ts';

interface Bed extends Point {cx:number;cy:number;height:number;yaw:number}
type Accessible=(x:number,y:number)=>boolean;
export interface Fall {
  id:number;elapsed:number;black:number;started:number;homeAt:number;multiplayer:boolean;
  wake?:number;thirdPerson?:boolean;returning?:boolean;bed?:Bed;rescuer?:PoseState['rescue'];
}
interface Patient extends Point {
  yaw:number;viewYaw:number;thirdPerson:boolean;carrying?:unknown;hp:number;
  air:number;vertical:number;onBed:boolean;onRock:boolean;defeat:Fall|null;
  bears:{walking:boolean;followThrough:number}[];
}

export const landTime=.50;
const homeAt=1.45,fade=.26;
// Seconds from the cut to the cabin. Allow time to sit up and balance
// before pushing off, but keep the drop from the mattress short.
export const wakeTiming={rise:.38,seated:1.22,push:1.38,land:1.77,ready:1.95};

export function startDefeat(s:Patient,bear:Point,stepAccess:Accessible,obstructed:(a:Point,b:Point)=>boolean,id:number){
  // Fall away from the hit. Near a trunk, use a free patch to either side.
  const toward=Math.atan2(bear.y-s.y,bear.x-s.x);
  const turn=[0,.72,-.72,1.38,-1.38].find(a=>
    stepAccess(s.x-1.28*Math.cos(toward+a),s.y-1.28*Math.sin(toward+a)))??0;
  s.yaw=toward+turn;
  // See the bear and the whole fall in profile, even from first person.
  const side=s.carrying?1:-1;
  s.viewYaw=[side*1.86,-side*1.86,side*1.24,-side*1.24].find(a=>!obstructed(s,{
    x:s.x-2.7*Math.cos(s.yaw+a),y:s.y-2.7*Math.sin(s.yaw+a),
  }))??side*1.24;
  s.thirdPerson=true;
  s.defeat={elapsed:0,black:0,id,multiplayer:!!id,started:performance.now(),homeAt:id?rescueWindow:homeAt};
}

// Rendering caps long frames for physics. Don't stretch a minute of waiting
// into several minutes on slow phones or after switching tabs.
export function defeatTime(d:Fall){
  return d.multiplayer?Math.max(d.elapsed,(performance.now()-d.started)/1000):d.elapsed;
}

// Losing the connection ends the wait. Keep the remaining fall and fade.
export function leaveRescue(d:Fall){
  d.multiplayer=false;
  d.rescuer=null;
  d.homeAt=homeAt;
  d.elapsed=Math.min(d.elapsed,homeAt-fade);
}

// The headboard is on the west wall. Swing out over the south rail,
// avoiding the nightstand at the head and the chest at the foot.
export function bedside(layout:Geography,canStand:Accessible,slot=0):Bed|undefined{
  const cabin=layout.buildings_minxy_maxxy?.cabin;
  if(!cabin||!layout.nodes?.H)return;
  const [west,north,east,south]=cabin,[dx,dy,width,,height]=fixtures.Bed;
  const cx=(west+east)/2+dx,cy=(north+south)/2+dy;
  const offsets=[.57,1.56,-.42];
  for(let i=0;i<offsets.length;i++){
    const x=cx+offsets[(slot+i)%offsets.length],y=cy+width/2+.79;
    if(canStand(x,y))return {cx,cy,height:height+.012,x,y,yaw:Math.atan2(layout.nodes.H.y-y,east-x)};
  }
}

function wake(s:Patient,d:Fall,t:number,bed:Bed){
  const {cx,cy,x,y,yaw,height}=bed;
  const {rise,seated,push,land}=wakeTiming;
  const ease=(from:number,to:number)=>smooth((t-from)/(to-from));
  const sit=ease(rise,seated),turn=ease(rise+.10,seated-.05);
  const hop=ease(push-.04,land-.03),faceDoor=ease(push+.03,land-.03);
  const flight=Math.max(0,Math.min(1,(t-push)/(land-push)));
  s.x=cx-.42+.52*sit+(x-cx-.10)*hop;
  s.y=cy+.24+.83*sit+(y-cy-1.07)*hop;
  s.yaw=1.38*turn+(yaw-1.38)*faceDoor;
  s.onRock=t<push; // Cabin furniture uses the static surface, not the truck bed.
  s.air=height*(1-flight*flight);
  d.wake=t;
}

export function stepDefeat(s:Patient,dt:number,physics:{tick(dt:number):void},cue:Cue,
  home:(message?:string)=>void,returnHome=false){
  const d=s.defeat;
  if(!d)return;
  const previous=d.elapsed;
  if(returnHome&&d.multiplayer&&!s.hp&&!d.returning&&!d.rescuer&&previous>=landTime){
    d.returning=true;
    d.homeAt=Math.min(rescueWindow,previous+fade);
  }
  d.elapsed+=dt;
  d.elapsed=defeatTime(d);
  const t=d.elapsed-d.homeAt;
  if(!s.hp){
    // In LAN games the patrol resumes as soon as the finishing swipe ends.
    if(!d.multiplayer||d.elapsed<landTime)for(const b of s.bears){
      b.walking=false;
      b.followThrough=Math.max(0,b.followThrough-dt);
    }
    if(s.air&&!s.onBed&&!s.onRock){
      s.air=Math.max(0,s.air+(s.vertical-11*dt)*dt);
      s.vertical=s.air?s.vertical-22*dt:0;
    }
    physics.tick(dt);
    if(previous<landTime&&d.elapsed>=landTime)cue('caught');
    d.black=smooth(1+t/fade);
    if(t< -1e-8)return;
    d.black=1;
    d.rescuer=null;
    home(d.multiplayer?(d.returning?'已回木屋复活':'等待救援超时，已回木屋复活'):undefined);
    d.thirdPerson=s.thirdPerson;
  }else d.black=1-smooth(t/fade);
  if(d.bed){
    s.thirdPerson=true;
    const before=d.wake??0;
    wake(s,d,Math.max(0,t),d.bed);
    if(before<wakeTiming.land&&t>=wakeTiming.land)cue('bedLanding');
  }
  if(t>=(d.bed?wakeTiming.ready:fade)-1e-8){
    s.thirdPerson=d.thirdPerson??s.thirdPerson;
    s.defeat=null;
  }
}
