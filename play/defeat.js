import {smooth} from './travel.js';
import {rescueWindow} from './rescue.js';

export const landTime=.50;
const fadeAt=.88,homeAt=1.04,revealAt=1.20,endAt=1.52;

export function startDefeat(s,bear,stepAccess,obstructed,id){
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
  s.defeat={elapsed:0,black:0,id,multiplayer:!!id,started:performance.now()};
}

// Rendering caps long frames for physics. Don't stretch a minute of waiting
// into several minutes on slow phones or after switching tabs.
export function defeatTime(d){
  return d.multiplayer?Math.max(d.elapsed,(performance.now()-d.started)/1000):d.elapsed;
}

export function stepDefeat(s,dt,physics,cue,home){
  const d=s.defeat,previous=d.elapsed;
  d.elapsed+=dt;
  d.elapsed=defeatTime(d);
  const t=d.elapsed-(d.multiplayer?rescueWindow-homeAt:0);
  if(t<revealAt)d.black=smooth((t-fadeAt)/(homeAt-fadeAt));
  else d.black=1-smooth((t-revealAt)/(endAt-revealAt));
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
    if(t>=homeAt-1e-8)home(d.multiplayer?'等待救援超时，已回木屋复活':undefined);
  }
  if(t>=endAt)s.defeat=null;
}
