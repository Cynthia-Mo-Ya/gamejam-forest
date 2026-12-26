import * as T from '../../vendor/three.module.min.js';
import {part} from '../model.ts';
import type {ActorPose,RecoilPose} from './actor-pose.ts';
import {reactions} from '../../../packages/gameplay/reactions.ts';

export type Impact=ActorPose['reaction']|ActorPose['bearRecoil'];

// Sampled on top of the idle or skate stance. Keep the displacement in the
// simulation, so a collision with a nearby wall also stops the rendered rig.
export function recoilRig(root:T.Object3D){
  const hips=part(root,'Hips'),base=hips.position.clone();
  const rotations:[T.Object3D,T.Quaternion][]=[];
  function joint(name:string){
    const bone=part(root,name);
    rotations.push([bone,bone.quaternion.clone()]);
    return bone;
  }
  const spine=joint('Spine'),chest=joint('Chest'),head=joint('Head');
  const legs=['Left','Right'].map((name,i)=>{
    const upper=joint(name+'UpperLeg'),lower=joint(name+'LowerLeg'),foot=joint(name+'Foot');
    return {side:i?-1:1,upper,lower,foot,ankle:foot.getWorldPosition(new T.Vector3()).y,
      level:foot.getWorldQuaternion(new T.Quaternion())};
  });
  const axis=new T.Vector3(),dir=new T.Vector3(),p=new T.Vector3(),q=new T.Quaternion();
  const motion:RecoilPose={x:0,z:0,kick:0,lag:0,land:0,scissor:0,lean:0,lift:0,falling:false};
  let posed=false;
  function restore(){
    if(!posed)return;
    for(const [bone,rotation] of rotations)bone.quaternion.copy(rotation);
    hips.position.copy(base);
    posed=false;
  }
  function fall(elapsed:number,left:number,travel:number){
    // Keep the staggered kicks on the replicated clock, even when the
    // first packet a spectator sees is already halfway through the flight.
    const ease=T.MathUtils.smoothstep;
    const flight=elapsed/travel;
    const kick=ease(elapsed,0,.105)*(1-ease(flight,.55,1.04));
    const lag=ease(flight,.12,.52)*(1-ease(flight,.73,1.12));
    const land=ease(flight,.78,1)*ease(left,0,.27);
    const brace=ease(left,0,.19)*(1-ease(left,.19,.32));
    const scissor=Math.sin(flight*2*Math.PI)*kick;
    const lean=.48*kick-.68*lag-.13*land-.43*brace;
    spine.quaternion.premultiply(q.setFromAxisAngle(axis,.65*lean));
    chest.quaternion.premultiply(q.setFromAxisAngle(axis,.35*lean));
    head.quaternion.premultiply(q.setFromAxisAngle(axis,.16*kick-.27*lag-.19*brace));
    chest.rotateY(.22*scissor);
    for(const {side,upper,lower,foot} of legs){
      const lead=side*(1-2*ease(dir.x,.05,.3));
      const cycle=lead*scissor;
      const bend=.92*kick+.52*cycle+(.47+.19*lead)*land+.62*brace;
      const swing=.64*kick-.48*cycle+.13*land;
      upper.rotateX(-.5*bend+dir.z*swing);
      upper.rotateZ(dir.x*swing*.68-side*(.31*kick+.13*land));
      lower.rotateX(bend);
      foot.rotateX(-.32*bend+.24*cycle);
    }
    motion.kick=kick;motion.lag=lag;motion.land=land;
    motion.scissor=scissor;motion.lean=lean;motion.lift=0;
    return motion;
  }
  function pose(hit:Impact,s:ActorPose){
    if(!hit)return null;
    for(const [bone,rotation] of rotations)rotation.copy(bone.quaternion);
    base.copy(hips.position);
    posed=true;
    // The root already includes the rider's yaw and the slope of the deck.
    dir.set(Math.cos(hit.yaw),0,Math.sin(hit.yaw)).applyQuaternion(q.copy(root.quaternion).invert());
    dir.y=0;dir.normalize();
    motion.x=dir.x;motion.z=dir.z;
    // The bind pose has local X and Z opposite to the model's axes.
    axis.set(-dir.z,0,dir.x);
    const forceProfile='kind' in hit?reactions[hit.kind]:hit;
    const {duration,travel,distance}=forceProfile;
    const ease=T.MathUtils.smoothstep,elapsed=duration-hit.left;
    motion.falling='lift' in forceProfile&&forceProfile.lift>0;
    if(motion.falling)return fall(elapsed,hit.left,travel);
    // The step lands at the end of the physical shove. A heavier attack
    // gets a longer airborne beat without slowing the recovery controls.
    const t=travel===duration?elapsed/duration:
      elapsed<travel?.5*elapsed/travel:1-.5*hit.left/(duration-travel);
    const force=ease(distance,1.4,3);
    const kick=ease(t,0,.19)*(1-ease(t,.24,.62));
    const land=ease(t,.33,.58)*(1-ease(t,.63,1));
    const lag=ease(t,.06,.28)*(1-ease(t,.31,.72));
    const lean=((.59+.14*force)*kick-.24*land)*(s.carrying?.57:s.skating?.78:1);
    spine.quaternion.premultiply(q.setFromAxisAngle(axis,.68*lean));
    chest.quaternion.premultiply(q.setFromAxisAngle(axis,.32*lean));
    head.quaternion.premultiply(q.setFromAxisAngle(axis,.18*lag-.12*land));
    if(!s.skating){
      // The foot opposite the impact swings free. The other foot catches
      // the body and both knees flex to absorb the landing.
      let clearance=Infinity;
      const rightKick=ease(dir.x,.05,.30);
      for(const {side,upper,lower,foot,ankle,level} of legs){
        const free=side<0?rightKick:1-rightKick;
        const bend=(.52+.16*free)*kick+(1.04-.29*free)*land;
        const swing=(.83*free-.18)*kick+(.21*free-.12)*land;
        upper.rotateX(-.5*bend+dir.z*swing);
        upper.rotateZ(dir.x*swing*.74-side*.11*(kick+land));
        lower.rotateX(bend);
        // Keep the soles level as the knees bend, then pitch the free toe.
        foot.quaternion.copy(lower.getWorldQuaternion(q)).invert().multiply(root.quaternion).multiply(level);
        foot.rotateX(.22*free*kick);
        const y=root.worldToLocal(foot.getWorldPosition(p)).y;
        clearance=Math.min(clearance,y-ankle);
      }
      const weight=ease(t,0,.13)*(1-ease(t,.75,1));
      hips.position.z+=(.055+.048*force)*kick-clearance*weight;
    }
    // The arm solver consumes this same phase after sampling the shoulders.
    motion.kick=kick;motion.land=land;motion.lag=lag;
    motion.lean=lean;motion.lift=hips.position.z-base.z;
    return motion;
  }
  return {pose,restore};
}
