// The north wall has a clear bay between the curtains and blanket chest.
// x/y are map metres. The frame faces the centre of the room (+y).
export function cabinMirror(layout){
  const cabin=layout.buildings_minxy_maxxy?.cabin;
  if(!cabin)return null;
  const [west,north,east]=cabin;
  return {x:(west+east)/2+2,y:north+.68,width:2.48,depth:.32};
}

export function facingMirror(s,mirror){
  if(!mirror||s.driving||s.skating||s.rideHome||s.mapOpen||s.air||s.dodge||s.repelTime||s.chase)return false;
  const dx=mirror.x-s.x,z=s.y-mirror.y;
  if(z<mirror.depth/2||z>2.7||Math.abs(dx)>mirror.width/2+.55)return false;
  // Aim at the nearest part of the glass, not a tiny point at its centre.
  const side=Math.sign(dx)*Math.max(0,Math.abs(dx)-mirror.width*.36);
  const yaw=s.yaw+(s.thirdPerson?s.viewYaw||0:0);
  return side*Math.cos(yaw)-z*Math.sin(yaw)>.56*Math.hypot(side,z);
}
