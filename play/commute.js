import {crossings,smooth} from './travel.js';

const within=(p,q,r)=>q&&Math.hypot(p.x-q.x,p.y-q.y)<=r;

// A loaded outbound crossing earns one benefit per delivered load. Reversing
// over the centre line, swapping drivers or detouring can't stack the effects.
export function passBridge(layout,s,old,say,cue){
  if((!s.cargo.length&&!s.carrying)||s.crossed||!layout.nodes?.U)return;
  for(const [key,span] of Object.entries(crossings(layout))){
    if(old.x>=span.x||s.x<span.x||Math.abs(s.y-span.y)>span.halfWidth)continue;
    s.crossed=key;
    if(key==='U'){
      s.braced=true;
      cue('equip');
      say('北石桥加固了货架 · 抵消下次冲击');
    }else if(key==='S'){
      cue('bridgeBell');
      let diverted=false;
      for(const b of s.bears){
        if(!b.chasing||!b.visible||b.stun)continue;
        Object.assign(b,{sprint:0,windup:0,acquiring:false,acquireTime:0,
          distract:Math.max(b.distract||0,2.6),path:[]});
        diverted=true;
      }
      say(diverted?'桥铃引开了熊，趁现在上山！':'南钢桥 · 桥铃响了');
    }
    return;
  }
}

export function nearLift(layout,s){
  return !!within(s,layout.nodes?.O,8);
}

export function liftPrompt(layout,s){
  if(!s.truck)return "L 带滑板回家 · 进入次日";
  if(!within(s.truck,layout.nodes.O,10))return '把车开进山顶双缆站';
  if(Math.abs(s.truck.speed)>=.4)return '松开油门，停稳坐缆车';
  return 'L 乘缆车回家 · 进入次日';
}

export function boardLift(layout,s,say,cue){
  if(!nearLift(layout,s))return false;
  if(s.truck&&(!within(s.truck,layout.nodes.O,10)||Math.abs(s.truck.speed)>=.4)){
    say(liftPrompt(layout,s));return false;
  }
  if(s.truck)s.truck.speed=s.truck.bounce=0;
  s.air=s.vertical=s.dodge=s.repelTime=s.firstAlarm=0;
  s.beacon=null;s.toast=s.hint='';s.running=s.driving=s.skating=false;s.thirdPerson=true;
  s.skateSpeed=s.carve=0;s.trick=null;
  s.rideHome={elapsed:0,progress:0,fade:0,arrived:false,day:s.day+1};
  cue('cable');
  return true;
}

export function rideStep(s,dt,arrive){
  const r=s.rideHome;
  r.elapsed+=dt;
  // Show the docked cabins before the existing 11-second day change.
  r.progress=smooth(r.elapsed/10);
  r.fade=smooth((r.elapsed-10.2)/.8)*(1-smooth((r.elapsed-12.2)/.95));
  if(!r.arrived&&r.elapsed>=11){
    r.arrived=true;
    s.day=r.day;
    arrive();
  }
  if(r.elapsed>=13.15)s.rideHome=null;
}
