import type {Point} from '../core/math.ts';
import type {Vehicle} from './collision.ts';

export interface HitStatus {
  hp?:number;driving?:boolean;passenger?:string|null;mapOpen?:boolean;
  defeat?:unknown;rescue?:unknown;rideHome?:unknown;dodge?:unknown;reaction?:unknown;playerGuard?:unknown;
}
type Target=Partial<Point> & HitStatus & {air?:number};
interface Attacker extends Target {
  yaw?:number;truck?:(Vehicle & {speed:number})|null;carrying?:unknown;carryingKind?:string|null;
  swing?:unknown;axe?:unknown;jeans?:unknown;repelSkill?:unknown;repelTime?:number;gasLeft?:number;repelYaw?:number;
}
export type Impact={kind:keyof typeof reactions;yaw:number};
export type Reaction=Impact & {left:number;by:string};
const positioned=<T extends Target>(p:T):p is T & Point & {air:number}=>
  Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.air);
import {bearRadius,bumperReach,vehicleGap} from './collision.ts';
import {repelRange} from '../gameplay/jeans.ts';
import {gasCloud,touchesGas,repelSkill} from '../gameplay/denim-action.ts';

// Only these reactions cross the gameplay boundary. Bear damage, inventory
// and respawn are independent of player contact.
export const reactions={
  stun:{duration:.34,travel:.34,distance:0,lift:0,tilt:0,label:'打晕'},
  log:{duration:1.5,travel:.2,distance:0,lift:0,tilt:.24,label:'用原木砸晕'},
  push:{duration:.24,travel:.24,distance:1.55,lift:0,tilt:.38,label:'击退'},
  down:{duration:.88,travel:.32,distance:2.3,lift:3,tilt:1.47,label:'击倒'},
  launch:{duration:1.06,travel:.73,distance:5.2,lift:7.8,tilt:1.47,label:'撞飞'},
};

export const meleeReach=(axe:unknown)=>axe?2.1:1.65;
export const ramSpeed=6;
export const canBeHit=(s:HitStatus)=>!s.defeat&&!s.rescue&&s.hp!==0&&!s.driving&&!s.passenger&&!s.rideHome&&!s.mapOpen&&!s.dodge&&!s.reaction&&!s.playerGuard;

// Use the same contact envelope on the sender, LAN server and recipient.
// Only the action is requested. Direction and impulse come from game state.
export function playerImpact(a:Attacker|null|undefined,b:Target|null|undefined,action:unknown,margin=0):Impact|undefined{
  if(!a||!b||!canBeHit(b)||a.defeat||a.rescue||a.hp===0||a.passenger||a.rideHome||a.mapOpen||a.reaction)return;
  if(!positioned(a)||!positioned(b)||a.yaw==null||!Number.isFinite(a.yaw))return;
  const x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y);
  if(d>7||Math.abs(a.air-b.air)>1.4)return;
  const yaw=d>.01?Math.atan2(y,x):a.yaw;
  if(action==='ram'){
    const truck=a.truck;
    if(!a.driving||!truck||!Number.isInteger(truck.ride)||truck.ride<3||!Number.isFinite(truck.yaw)||
       !Number.isFinite(truck.speed)||truck.speed<ramSpeed||!Number.isFinite(truck.bend??0))return;
    // vehicleGap includes the bear's radius. Substitute a player's shoulder.
    if(Math.cos(truck.yaw-yaw)>.4&&vehicleGap(b,truck,a.x,a.y)+bearRadius<=bumperReach+margin)
      return {kind:'launch',yaw:truck.yaw};
    return;
  }
  if(a.driving||a.dodge)return;
  if(action==='melee'&&!a.carrying&&!a.carryingKind&&typeof a.swing==='number'&&a.swing>0&&d<=meleeReach(a.axe)+margin&&Math.cos(yaw-a.yaw)>.45){
    return {kind:a.axe?'stun':'push',yaw};
  }
  if(action==='repel'){
    const mode=repelSkill({repelTime:a.repelTime??0,jeans:typeof a.jeans==='number'?a.jeans:0,
      repelSkill:typeof a.repelSkill==='number'?a.repelSkill:0});
    if(!mode||d>repelRange[mode]+margin)return;
    if(mode===4){
      if(a.gasLeft!=null&&a.gasLeft>0&&touchesGas(gasCloud({x:a.x,y:a.y,yaw:a.yaw,repelYaw:a.repelYaw,gasLeft:a.gasLeft}),b,margin))return {kind:'push',yaw};
    }else if((a.repelTime??0)>0)return {kind:mode===2?'down':'launch',yaw};
  }
}

// Integrate a decelerating impulse over the actual step, including the last
// partial frame. walk() sweeps the same walls and ledges as normal movement.
export function moveReaction(s:Point & {reaction:Reaction|null;air:number},dt:number,
  walk:(p:Point,amount:number,yaw:number)=>void){
  const hit=s.reaction;
  if(!hit)return;
  const {duration,travel,distance}=reactions[hit.kind];
  const remaining=(left:number)=>Math.max(0,1-(duration-left)/travel)**2;
  const next=Math.max(0,hit.left-dt);
  const amount=distance*(remaining(hit.left)-remaining(next));
  if(amount>0||s.air)walk(s,amount,hit.yaw);
  hit.left=next;
  if(!next)s.reaction=null;
}
