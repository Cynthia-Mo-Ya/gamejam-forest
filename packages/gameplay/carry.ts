import {clamp} from '../core/math.ts';

// Metres in Doudou's frame. The upper arm starts at the end of the
// clavicle. Forearm, wrist and grip offsets come from the neutral GLB.
export const armLength=.18531+.13428,gripOffset=.04981;
export const logHalf=1.2;
const shoulderRight=.318;
const rest=.04,grasp=.10;
export const shoulderSide=(radius:number)=>.34+.8*radius;

// Point under the near side of the cylinder for both physics and hand IK.
// The long axis is unit length in the horizontal plane.
export function palmPoint(radius:number,front:number,right:number,c:number,v:number){
  const dx=front-grasp,dz=right-shoulderRight;
  const along=clamp(-dx*c-dz*v,-1.16,1.16);
  const inset=clamp(dz*c-dx*v,-radius*.5,radius*.5);
  return {front:front+along*c+inset*v,right:right+along*v-inset*c,
    below:Math.sqrt(radius*radius-inset*inset),along};
}

export function carryTarget(radius:number){
  return {front:rest,right:shoulderSide(radius),height:1.01+radius};
}
