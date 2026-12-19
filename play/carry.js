// Metres in Doudou's frame. The upper arm starts at the end of the
// clavicle. Forearm, wrist and grip offsets come from the neutral GLB.
export const armLength=.18531+.13428,gripOffset=.04981;
export const logHalf=1.2;
const shoulder={right:.318,height:1.02,front:.026};
const rest=.04,grasp=.10;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const shoulderSide=radius=>.34+.8*radius;

// A long log can slide through the grip along its axis. Limit the lateral
// distance to the bark instead of measuring to the centre of the log.
export function maxSlide(radius,angle){
  const c=Math.cos(angle),v=Math.sin(angle);
  const across=(shoulderSide(radius)-shoulder.right)*c-(rest-grasp)*v;
  return Math.min(1.16,(radius*.5+.155+Math.sign(v)*across)/Math.max(.001,Math.abs(v)));
}

// Point under the near side of the cylinder for both physics and hand IK.
// The long axis is unit length in the horizontal plane.
export function palmPoint(radius,front,right,c,v){
  const dx=front-grasp,dz=right-shoulder.right;
  const along=clamp(-dx*c-dz*v,-1.16,1.16);
  const inset=clamp(dz*c-dx*v,-radius*.5,radius*.5);
  return {front:front+along*c+inset*v,right:right+along*v-inset*c,
    below:Math.sqrt(radius*radius-inset*inset),along};
}

export function carryTarget(grip,radius){
  grip.reach=clamp(grip.reach,0,maxSlide(radius,grip.angle));
  const front=rest+grip.reach,right=shoulderSide(radius);
  const palm=palmPoint(radius,front,right,Math.cos(grip.angle),Math.sin(grip.angle));
  // Reserve a little elbow bend for walking. Only the unused part of the
  // arm's reach is available vertically. Clamp the input accumulator too,
  // so reversing direction immediately moves the log away from a limit.
  const span=Math.hypot(palm.right-shoulder.right,palm.front-shoulder.front);
  const range=Math.sqrt(Math.max(0,(armLength-.02)**2-span*span));
  const neutral=1.01+radius;
  const mid=shoulder.height+palm.below+.024-neutral;
  grip.lift=clamp(grip.lift,mid-range,mid+range);
  return {front,right,height:neutral+grip.lift};
}
