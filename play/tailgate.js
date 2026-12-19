import {showroom} from './fleet.js';
import {elevation} from './mountain.js';
import {onBridge,surface} from './travel.js';

// GLB hinge in vehicle space (+X forward), panel length and half width.
// The semi's coordinates belong to the trailer, not the tractor.
export const gates={
  4:{x:-1.624,length:.627,width:.54},
  5:{x:-2.117,length:1.037,width:.87},
  6:{x:-7.872,length:1.416,width:1.25}
};

// Loan truck surfaces, in the same +X frame as the rigid-body boxes.
// The open gate's inner face is a small step above the bed.
export const truckDeck={top:.805,front:.795,rail:1.84,lip:.89,hinge:.803};
// In vehicle space: top is the supporting surface, lip the inner face
// of the folded panel. The scooter has a raised pillion but no gate.
export const decks={
  3:{top:.926,front:-.41,rear:-.85,width:.18,seatTop:.812,seatFront:.10},
  4:{top:.536,front:-.173,rail:1.162,lip:.581,hinge:.536},
  5:truckDeck,
  6:{top:1.4715,front:1.443,rail:2.884,lip:1.526,hinge:1.47}
};

export function displayBeds(layout){
  if(!layout.buildings_minxy_maxxy?.garage||!layout.nodes?.V)return {};
  const beds={};
  for(const stand of showroom(layout)){
    if(!decks[stand.id])continue;
    beds[stand.id]={...stand,c:Math.cos(stand.yaw),v:Math.sin(stand.yaw),
      base:elevation(stand.x,stand.y)+.004,up:1,rise:0,tailgate:0};
  }
  return beds;
}

// Distance to the middle line of the actual loading area. A semi's
// tailgate is almost eight metres behind its origin at the fifth wheel.
export function displayDistance(player,stand){
  const {id,c,v}=stand,dx=player.x-stand.x,dy=player.y-stand.y;
  const a=dx*c+dy*v,deck=decks[id],gate=gates[id];
  const rear=gate?gate.x-gate.length:deck.rear;
  return Math.hypot(dy*c-dx*v,Math.max(0,rear-a,a-deck.front));
}

export function truckPitch(layout,{x,y,yaw}){
  const c=Math.cos(yaw),v=Math.sin(yaw);
  return Math.atan2(surface(layout,x+c,y+v)-surface(layout,x-c,y-v),2);
}

export function truckBase(layout,{x,y}){
  return surface(layout,x,y)-(x>=220||onBridge(x,y,layout)?0:.035);
}

export function atRear(player,vehicle,id){
  const gate=gates[id];
  if(!gate||player.driving||Math.abs(vehicle.speed||0)>.05)return false;
  const yaw=vehicle.yaw-(id===6?vehicle.bend||0:0);
  const c=Math.cos(yaw),v=Math.sin(yaw),dx=player.x-vehicle.x,dz=player.y-vehicle.y;
  const back=gate.x-dx*c-dz*v,side=dz*c-dx*v;
  // Keep the panel down while someone is in the bed, including a jump
  // back out. Leaving the area or taking the wheel closes it as before.
  if(Math.abs(side)<=gate.width&&back>=gate.x-decks[id].front&&back<=0)return true;
  return back>-.75&&back<3.65&&Math.abs(side)<gate.width+1.25;
}

export function gateStep(progress,open,dt){
  return open?Math.min(1,progress+dt/.36):Math.max(0,progress-dt/.32);
}

export function gateAngle(progress){
  return Math.PI/2*progress*progress*(3-2*progress);
}
