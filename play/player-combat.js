import {bearRadius,bumperReach,playerSpacing,vehicleGap} from './collision.js';
import {repelRange} from './jeans.js';
import {gasCloud,touchesGas,repelSkill} from './denim-action.js';

// Only these reactions cross the gameplay boundary. Bear damage, inventory
// and respawn are independent of player contact.
export const reactions={
  stun:{duration:.34,travel:.34,distance:0,lift:0,tilt:0,label:'打晕'},
  log:{duration:1.5,travel:.2,distance:0,lift:0,tilt:.24,label:'用原木砸晕'},
  push:{duration:.24,travel:.24,distance:1.55,lift:0,tilt:.38,label:'击退'},
  down:{duration:.88,travel:.32,distance:2.3,lift:3,tilt:1.47,label:'击倒'},
  launch:{duration:1.06,travel:.73,distance:5.2,lift:7.8,tilt:1.47,label:'撞飞'},
};

export const meleeReach=axe=>axe?2.1:1.65;
export const canBeHit=s=>!s.defeat&&!s.rescue&&s.hp!==0&&!s.driving&&!s.passenger&&!s.rideHome&&!s.mapOpen&&!s.dodge&&!s.reaction&&!s.playerGuard;

function ramHeading(a,b,d,margin){
  if(a.driving){
    const truck=a.truck;
    if(!Number.isInteger(truck?.ride)||!Number.isFinite(truck.yaw)||
       !Number.isFinite(truck.speed)||truck.speed<6||!Number.isFinite(truck.bend??0))return;
    // vehicleGap includes the bear's radius. Substitute a player's shoulder.
    if(vehicleGap(b,truck,a.x,a.y)+bearRadius<=bumperReach+margin)return truck.yaw;
  }else if(d<=(a.skating?1:playerSpacing+.01)+margin){
    if(a.dodge>0)return a.dodgeYaw;
    if(a.skating)return a.skateSpeed>=6?a.skateYaw:undefined;
    if(a.running)return a.yaw;
  }
}

// Use the same contact envelope on the sender, LAN server and recipient.
// Only the action is requested. Direction and impulse come from game state.
export function playerImpact(a,b,action,margin=0){
  if(!a||!b||!canBeHit(b)||a.defeat||a.rescue||a.hp===0||a.passenger||a.rideHome||a.mapOpen||a.reaction)return;
  if(![a.x,a.y,a.air,a.yaw,b.x,b.y,b.air].every(Number.isFinite))return;
  const x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y);
  if(d>7||Math.abs(a.air-b.air)>1.4)return;
  const yaw=d>.01?Math.atan2(y,x):a.yaw;
  if(action==='ram'){
    const heading=ramHeading(a,b,d,margin);
    if(!Number.isFinite(heading)||Math.cos(heading-yaw)<=.4)return;
    return {kind:a.skating||a.driving||a.dodge?'launch':'down',yaw:heading};
  }
  if(a.driving||a.dodge)return;
  if(action==='melee'&&!a.carrying&&!a.carryingKind&&a.swing>0&&d<=meleeReach(a.axe)+margin&&Math.cos(yaw-a.yaw)>.45){
    return {kind:a.axe?'stun':'push',yaw};
  }
  if(action==='repel'){
    const mode=repelSkill(a);
    if(!mode||d>repelRange[mode]+margin)return;
    if(mode===4){
      if(a.gasLeft>0&&touchesGas(gasCloud(a),b,margin))return {kind:'push',yaw};
    }else if(a.repelTime>0)return {kind:mode===2?'down':'launch',yaw};
  }
}

// Integrate a decelerating impulse over the actual step, including the last
// partial frame. walk() sweeps the same walls and ledges as normal movement.
export function moveReaction(s,dt,walk){
  const hit=s.reaction,{duration,travel,distance}=reactions[hit.kind];
  const remaining=left=>Math.max(0,1-(duration-left)/travel)**2;
  const next=Math.max(0,hit.left-dt);
  const amount=distance*(remaining(hit.left)-remaining(next));
  if(amount>0||s.air)walk(s,amount,hit.yaw);
  hit.left=next;
  if(!next)s.reaction=null;
}
