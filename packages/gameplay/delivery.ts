import type {Cue} from '../core/sound-events.ts';
import type {Point} from '../core/math.ts';

interface Load {
  driving?:boolean;cargo?:unknown[];loaded?:boolean;carrying?:unknown;carryingKind?:string|null;
}
interface Hunter {chasing?:boolean;targetId?:string|null}
interface DeliveryState extends Load,Point {
  playerId?:string|null;onBed:boolean;skating:boolean;skateboard?:Point|null;truck?:Point|null;
  deliveryChase:boolean;deliveryPace:number;serverWorld?:boolean;bellTime:number;bears:Hunter[];
}
interface Roads {safe(p:Point):boolean;towardTown(p:Point,dx:number,dy:number):number}

// A parked truck's load belongs to the truck, not the person walking away.
// Remote poses carry the timber kind and a loaded flag instead of log objects.
export function hasTimber(player:Load){
  return player.driving?!!(player.cargo?.length??player.loaded):!!(player.carrying||player.carryingKind);
}

export const chasingPlayer=(b:Hunter,s:{playerId?:string|null})=>!!b.chasing&&(!b.targetId||b.targetId===s.playerId);

// Measure progress along the outgoing lane, not camera yaw or throttle.
// A short turn to load the truck should not summon a patrol. Once committed,
// slowing for a corner or briefly steering around a tree keeps the same bear.
export function deliveryRun(s:DeliveryState,roads:Roads,pursuit:{alarm(delivery:boolean):unknown},cue:Cue,onBell=()=>{}){
  let progress=0,backtrack=0,retry=0,bellRequested=false;
  function clear(){
    s.deliveryChase=false;
    s.deliveryPace=progress=backtrack=retry=0;
  }
  function reset(){
    clear();
    bellRequested=false;
    if(!s.serverWorld||s.bellTime==null)s.bellTime=0;
  }
  reset();
  function tick(dt:number,x:number,y:number,canDispatch=true){
    if(!s.serverWorld)s.bellTime=Math.max(0,s.bellTime-dt);
    if(roads.safe(s)){
      // Request once on entry, even if the last chasing pose is still
      // visible while waiting for the room's confirmation.
      if(!bellRequested&&!s.bellTime&&(s.deliveryChase||s.bears.some(b=>chasingPlayer(b,s)))){
        if(s.serverWorld){bellRequested=true;onBell()}
        else{
          s.bellTime=2.8;
          cue('millBell');
        }
      }
      clear();
      return;
    }
    bellRequested=false;
    if(!hasTimber(s)||!s.driving&&s.onBed){
      clear();
      return;
    }
    const dx=s.x-x,dy=s.y-y,d=Math.hypot(dx,dy);
    if(!dt||d>dt*20+.05)return;
    s.deliveryPace=d/dt;
    if(!s.deliveryChase&&!s.driving&&!s.skating){
      // Walking back to the board or lining up with a tailgate can include
      // a few eastbound steps. Count departure once the player passes it.
      for(const p of [s.skateboard,s.truck]){
        if(!p)continue;
        const distance=Math.hypot(p.x-x,p.y-y);
        if(distance<23&&Math.hypot(p.x-s.x,p.y-s.y)<distance-.45*d){
          progress=0;
          return;
        }
      }
    }
    const forward=roads.towardTown(s,dx,dy);
    if(s.deliveryChase){
      backtrack=Math.max(0,backtrack-forward);
      if(backtrack>6){clear();return}
    }else{
      progress=Math.max(0,progress+forward-.18*d);
      if(progress<1.25)return;
      s.deliveryChase=true;
    }
    if(!canDispatch)return;
    retry=Math.max(0,retry-dt);
    if(s.bears.some(b=>chasingPlayer(b,s)))retry=1.6;
    else if(!retry){
      pursuit.alarm(true);
      retry=1.6;
    }
  }
  return {tick,reset};
}
