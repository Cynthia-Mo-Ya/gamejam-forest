import type {Point} from '../core/math.ts';
import type {Ground} from '../core/geography.ts';
import type {BearBody} from '../gameplay/bear-body.ts';
import type {HitStatus} from './player-combat.ts';
import type {XYZ} from './vectors.ts';
import type {Solid} from './rapier-world.ts';
import type {Solver,Log,LogBody,Throw,Carrier} from './timber-types.ts';

type ThrowableBear=BearBody & {launchHeight?:number};
type Player=Point & HitStatus & {air?:number;skating?:boolean};
export interface Targets<B extends ThrowableBear> extends Player {
  playerId?:Carrier;worldOnly?:boolean;bears:B[];
  remotePeers?:ReadonlyMap<string,{id:string;lastSeen:number|null;target:Player}>|null;
}
import {AABB,Body,Vec3} from './bodies.ts';
import {logHalf} from '../gameplay/carry.ts';
import {bearContact,torsoRadius} from '../gameplay/bear-body.ts';
import {bearSize} from '../gameplay/bear-gait.ts';
import {deckHeight} from '../gameplay/fleet.ts';
import {canBeHit} from './player-combat.ts';

const {abs,sin,cos,min,max}=Math;
export const throwDelay=.25;
export const flightLimit=3;
const clamp=(x:number,a:number,b:number)=>max(a,min(b,x));

export function throwSpec(s:Point & {yaw:number;viewYaw:number;pitch:number;carrying:Point|null},seconds:number):Throw{
  const charge=clamp((seconds-throwDelay)/.8,0,1);
  const view=s.yaw+s.viewYaw,log=s.carrying;
  if(!log)throw new Error('预览抛掷时需要正在搬运的原木');
  // Converge from the actual shoulder towards the centre of the view.
  const distance=5+4*charge;
  const yaw=Math.atan2(s.y+distance*sin(view)-log.y,s.x+distance*cos(view)-log.x);
  return {yaw,pitch:s.pitch,charge};
}

export function throwVelocity({yaw,pitch,charge}:Throw,out:Vec3){
  const angle=.23+clamp(pitch,-1.25,.75)*.78;
  const speed=8+7*charge,forward=speed*cos(angle);
  out.set(cos(yaw)*forward,speed*sin(angle),sin(yaw)*forward);
}

// Test the whole cylinder at each 90 Hz substep. Even at full charge the
// centre travels less than the smallest log radius per step on level ground.
export function logTarget<B extends ThrowableBear>(s:Targets<B>,ground:Ground,p:XYZ,axis:XYZ,radius:number,owner:Carrier){
  function touches(player:Player){
    const dx=player.x-p.x,dz=player.y-p.z;
    if(abs(dx)>2||abs(dz)>2||!canBeHit(player))return false;
    const foot=ground(player.x,player.y)+(player.air||0)+(player.skating?deckHeight:0);
    // Clip tilted logs to the vertical span of the player first. The
    // closest point in plan view alone can be well above their head.
    let lo=-logHalf,hi=logHalf;
    if(abs(axis.y)<1e-6){
      if(p.y<foot-radius||p.y>foot+1.62+radius)return false;
    }else{
      const bottom=(foot-radius-p.y)/axis.y,top=(foot+1.62+radius-p.y)/axis.y;
      lo=max(lo,min(bottom,top));hi=min(hi,max(bottom,top));
      if(lo>hi)return false;
    }
    const along=clamp((dx*axis.x+dz*axis.z)/(axis.x**2+axis.z**2||1),lo,hi);
    return (dx-along*axis.x)**2+(dz-along*axis.z)**2<=(torsoRadius+radius)**2;
  }
  if(!s.worldOnly&&s.playerId!==owner&&touches(s))return {player:s.playerId};
  for(const peer of s.remotePeers?.values()??[]){
    if(peer.id===owner||peer.lastSeen==null||performance.now()-peer.lastSeen>1000)continue;
    if(touches(peer.target))return {player:peer.id};
  }
  for(const bear of s.bears){
    if(bear.visible===false||abs(p.x-bear.x)>4||abs(p.z-bear.y)>4)continue;
    const foot=ground(bear.x,bear.y)+(bear.launchHeight||0);
    const top=foot+bearSize(bear.kind)*(bear.rise||bear.howl?2.7:2.02);
    for(let i=-4;i<=4;i++){
      const along=i*logHalf/4,h=p.y+axis.y*along;
      if(h>=foot-radius&&h<=top+radius&&bearContact(bear,p.x+along*axis.x,p.z+along*axis.z,radius))
        return {bear};
    }
  }
  return null;
}

// Trace a second, unregistered cylinder. Sharing the held body's shapes
// preserves the bark radius and the actual tilt without stepping the live
// world, waking cargo or disturbing the contact cache used by the truck.
export function throwPreview<T>(world:Solver,terrain:(p:Vec3,reach:number)=>void,step:number,
  findTarget:(log:Log,p:Vec3,axis:Vec3)=>T){
  const probe=new Body({mass:1}),bounds=new AABB(),local=new AABB(),nearby:Solid[]=[];
  const points=Array.from({length:1+Math.ceil(flightLimit/step)},()=>new Vec3());
  return (body:LogBody,spec:Throw)=>{
    const {position:p,velocity:v}=probe;
    // No writes to the held body's arrays. Reuse the probe when aim moves.
    if(probe.shapeOffsets[0]!==body.shapeOffsets[0]){
      probe.shapes.splice(0,probe.shapes.length,...body.shapes);
      probe.shapeOffsets.splice(0,probe.shapeOffsets.length,...body.shapeOffsets);
      probe.shapeOrientations.splice(0,probe.shapeOrientations.length,...body.shapeOrientations);
    }
    probe.quaternion.copy(body.quaternion);
    // A released log has zero spin. Rotate the hull once for the whole
    // prediction, then translate its bounds for each free-flight sample.
    p.setZero();
    probe.updateAABB();
    local.copy(probe.aabb);
    p.copy(body.position);
    points[0].copy(p);
    throwVelocity(spec,v);
    const advance=world.freeFlight(body,step);
    const collides=world.flightTest(body,probe);
    let target=null,count=1;
    for(;count<points.length;count++){
      advance(p,v);
      points[count].copy(p);
      if(count%10===1){
        terrain(p,3.5);
        nearby.length=0;
        bounds.lowerBound.set(p.x-3.5,p.y-4,p.z-3.5);
        bounds.upperBound.set(p.x+3.5,p.y+4,p.z+3.5);
        world.nearby(bounds,nearby);
      }
      p.vadd(local.lowerBound,probe.aabb.lowerBound);
      p.vadd(local.upperBound,probe.aabb.upperBound);
      for(const obstacle of nearby){
        if(obstacle===body||!(body.collisionFilterMask&obstacle.collisionFilterGroup)||
            !probe.aabb.overlaps(obstacle.aabb))continue;
        if(collides(obstacle)){
          // A predictive solver resolves contact on the approach step.
          return {...spec,points,count:world.predictiveContacts?count:count+1,target};
        }
      }
      target=findTarget(body.wood,p,body.wood.axis);
      if(target)break;
    }
    return {...spec,points,count:min(count+1,points.length),target};
  };
}
