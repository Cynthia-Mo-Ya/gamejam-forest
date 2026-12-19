// GLB hinge in vehicle space (+X forward), panel length and half width.
// The semi's coordinates belong to the trailer, not the tractor.
export const gates={
  4:{x:-1.624,length:.627,width:.54},
  5:{x:-2.117,length:1.037,width:.87},
  6:{x:-7.872,length:1.416,width:1.25}
};

export function atRear(player,vehicle,id,loading=false){
  const gate=gates[id];
  if(!gate||player.driving||Math.abs(vehicle.speed||0)>.05)return false;
  const yaw=vehicle.yaw-(id===6?vehicle.bend||0:0);
  const c=Math.cos(yaw),v=Math.sin(yaw),dx=player.x-vehicle.x,dz=player.y-vehicle.y;
  const back=gate.x-dx*c-dz*v,side=dz*c-dx*v;
  if(!loading)return back>-.75&&back<3.65&&Math.abs(side)<gate.width+1.25;
  // The wider proximity zone opens the gate even with empty hands.
  // Only offer a push if the player is facing into the bed.
  const angle=player.yaw-yaw;
  return back>.35&&back<2.1&&Math.abs(side)<gate.width+.28&&Math.cos(angle)>.6&&
    back*Math.cos(angle)-side*Math.sin(angle)>.56*Math.hypot(back,side);
}

export function gateStep(progress,open,dt){
  return open?Math.min(1,progress+dt/.36):Math.max(0,progress-dt/.32);
}

export function gateAngle(progress){
  return Math.PI/2*progress*progress*(3-2*progress);
}
