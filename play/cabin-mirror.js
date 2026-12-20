// The north wall has a clear bay between the curtains and the boot bench.
// x/y are map metres. The frame faces the centre of the room (+y).
export function cabinMirror(layout){
  const cabin=layout.buildings_minxy_maxxy?.cabin;
  if(!cabin)return null;
  const [west,north,east]=cabin;
  return {x:(west+east)/2+2,y:north+.68,width:2.48,depth:.32};
}

// Stage only the opening edit here. Returning home and reopening the
// handheld during play keep their own positions and camera settings.
export function mirrorEntrance(mirror){
  return {x:mirror.x,y:mirror.y+1.2,yaw:-Math.PI/2,pitch:0,viewYaw:0,
    thirdPerson:true,orbitTime:0,moveBasis:null};
}

// Keep the reflected face beside the handheld, or above it in portrait.
// Offset the lens rather than turning the actor away from the glass.
export function frameMirror(view,game,w,h,mix){
  const aspect=w/h,wide=aspect>=1.2;
  view.copy(game,false);
  if(!mix)return;
  view.position.z-=.36*mix;
  view.position.y-=.09*mix;
  view.rotation.x+=.075*mix;
  const scale=wide?Math.min(1.08,.54*aspect):Math.min(.62,1.08*aspect);
  view.zoom=1+(scale-1)*mix;
  view.setViewOffset(w,h,wide?.29*w*mix:0,wide?0:.265*h*mix,w,h);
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
