import type {Bear} from '../../../packages/simulation/bear-state.ts';
import * as T from '../../vendor/three.module.min.js';
import {stunStars} from './hit-effects.ts';

const clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(x:number)=>{x=clamp(x);return x*x*(3-2*x)};

// Render-only hit reactions. Gameplay owns hit timing, displacement and
// flight height; this remembers every local transform it changes so an
// interrupted reaction cannot leave a bear, or its carried tool, distorted.
export function bearHitReaction(actor:T.Object3D){
  const names=['Head','Jaw','Neck','Spine01','Spine02','Chest','Scapula_L','Scapula_R',
    'UpperArm_L','UpperArm_R','Forearm_L','Forearm_R','FrontPaw_L','FrontPaw_R'];
  const bones=names.map(name=>actor.getObjectByName(name)).filter(bone=>bone!=null)
    .map(bone=>({bone,base:new T.Quaternion()}));
  const find=(name:string)=>bones.find(part=>part.bone.name===name)?.bone;
  const left=find('UpperArm_L'),right=find('UpperArm_R');
  const leftPaw=find('FrontPaw_L'),rightPaw=find('FrontPaw_R');
  const neck=find('Neck'),head=find('Head'),jaw=find('Jaw');
  const lower=find('Spine01'),upper=find('Spine02'),chest=find('Chest');
  const arms=['L','R'].map(side=>({
    shoulder:find('Scapula_'+side),arm:find('UpperArm_'+side),
    elbow:find('Forearm_'+side),paw:find('FrontPaw_'+side)
  }));
  const baseScale=actor.scale.clone(),basePosition=actor.position.clone(),baseRotation=actor.rotation.clone();
  if(!actor.parent)throw Error('护林熊还没有挂载到场景');
  const stars=stunStars(actor.parent);
  let applied=false;

  function restore(){
    if(!applied)return;
    for(const part of bones)part.bone.quaternion.copy(part.base);
    actor.scale.copy(baseScale);
    actor.position.copy(basePosition);
    actor.rotation.copy(baseRotation);
    stars.visible=false;
    applied=false;
  }
  function capture(){
    for(const part of bones)part.base.copy(part.bone.quaternion);
    baseScale.copy(actor.scale);basePosition.copy(actor.position);baseRotation.copy(actor.rotation);
    applied=true;
  }
  function rotate(bone:T.Object3D|undefined,axis:T.Vector3,amount:number){bone?.rotateOnAxis(axis,amount)}
  function showStars(elapsed:number,time:number,height:number){
    stars.visible=true;
    stars.children.forEach((o,i)=>{
      const a=i*Math.PI*2/3+elapsed*6.8;
      o.position.set(.68*Math.cos(a),height+.11*Math.sin(a*2),.84+.5*Math.sin(a));
      o.rotation.set(-.42,-.5*Math.sin(a),a);
      o.scale.setScalar(smooth((elapsed-.09)/.18)*smooth(time/.23));
    });
  }
  const x=new T.Vector3(1,0,0),y=new T.Vector3(0,1,0),z=new T.Vector3(0,0,1);
  let previousAge=0,snap=0,lift=0,initialSnap=0,initialLift=0;

  function apply(b:Bear){
    const hit=b.followUp??b;
    const impact=hit.denimTime>0&&hit.denimDuration>0&&
      (hit.denimHit==='punch'||hit.denimHit==='tool'||hit.denimHit==='log');
    const special=b.denimTime>0&&b.denimDuration>0;
    if(!impact)previousAge=snap=lift=initialSnap=initialLift=0;
    if(!impact&&!special)return;
    capture();
    if(impact){
      // The muzzle leads the impulse. The weight rocks over the hips without
      // translating the rig or disturbing the planted hind feet.
      const kind=hit.denimHit;
      const age=(hit.denimDuration-hit.denimTime)/(kind==='log'?.42:hit.denimDuration);
      const force=kind==='log'?1.25:kind==='tool'?1.16:1;
      const direction=(b.yaw??0)-(hit.denimYaw??b.yaw??0);
      const side=Math.sin(direction),front=(1-Math.cos(direction))*.5;
      // Another jab can land before the last one settles. Crossfade the
      // two weights, never the accumulated transforms of the skinned rig.
      if(age<previousAge){initialSnap=snap;initialLift=lift}
      previousAge=age;
      const blend=initialSnap||initialLift?smooth(age/.14):1;
      snap=T.MathUtils.lerp(initialSnap,force*smooth((age+.035)/.16)*smooth((.54-age)/.34),blend);
      lift=T.MathUtils.lerp(initialLift,force*smooth((age+.02)/.22)*smooth((.66-age)/.4),blend);
      const returnDip=force*smooth((age-.49)/.21)*smooth((1-age)/.3);
      const pitch=lift*(.66+.34*front);
      const recoil=snap-.34*returnDip;
      const land=returnDip*.06;
      rotate(lower,z,-.21*pitch);rotate(upper,z,-.14*pitch+land);
      rotate(chest,z,.08*pitch);
      rotate(lower,x,.18*side*lift);rotate(chest,y,-.13*side*lift);
      rotate(neck,z,-.34*recoil);rotate(head,z,-.31*recoil);
      rotate(neck,x,.28*side*recoil);rotate(head,x,.26*side*recoil);
      rotate(jaw,z,.17*snap);
      // Draw the shoulders back and fold the elbows while the paws unload.
      // Counter-rotate each joint on landing to keep the pads planted as
      // the chest dips. The four angles cancel the spine's extra pitch.
      for(const {shoulder,arm,elbow,paw} of arms){
        rotate(shoulder,z,.52*pitch-.6*land);
        rotate(arm,z,.05*pitch+1.5*land);
        rotate(elbow,z,-.6*pitch-3.8*land);
        rotate(paw,z,.46*pitch+1.9*land);
      }
    }
    // Keep the log's stars and the special poses independent of a jab,
    // even when the jab ends after the original stun has worn off.
    if(!special)return;
    const kind=b.denimHit,time=b.denimTime,duration=b.denimDuration;
    const elapsed=clamp(duration-time,0,duration),age=elapsed/duration;
    if(kind==='log'){
      showStars(elapsed,time,2.34*baseScale.y);
    }else if(kind==='clamp'){
      // First quarter-second: two jaws compress the silhouette and pop both
      // paws up. The rest is a short dazed collapse which eases back upright.
      const pinch=smooth(elapsed/.12)*smooth((.39-elapsed)/.15);
      const faint=smooth(clamp((elapsed-.25)/.22))*smooth(clamp((duration-elapsed)/.22));
      actor.scale.x*=1-.24*pinch;
      actor.scale.z*=1-.32*pinch;
      actor.scale.y*=1+.19*pinch-.22*faint;
      rotate(left,x,-.72*pinch-.32*faint);rotate(right,x,-.72*pinch-.32*faint);
      rotate(leftPaw,z,.31*pinch);rotate(rightPaw,z,-.31*pinch);
      rotate(neck,z,.36*faint);rotate(head,z,.22*faint);
      actor.rotation.z+=.25*faint;
      showStars(elapsed,time,2.08-.48*faint);
    }else if(kind==='spin'){
      // Position and height are supplied by simulation.  This only gives the
      // airborne body its tumble, then a small, visible landing rebound.
      const airborne=smooth(clamp(age/.63));
      const landing=smooth(clamp((age-.63)/.18));
      const localYaw=(b.denimYaw??b.yaw??0)-(b.yaw??0);
      const tilt=Math.sin(airborne*Math.PI);
      actor.rotation.z+=Math.sin(localYaw)*.46*tilt;
      actor.rotation.x-=Math.cos(localYaw)*.55*tilt;
      actor.rotation.y+=Math.PI*2*airborne;
      const bounce=Math.sin(clamp((age-.63)/.37)*Math.PI)*Math.exp(-3.2*landing);
      actor.position.y+=.12*bounce;
      actor.scale.y*=1-.14*bounce;
      actor.scale.x*=1+.09*bounce;
      rotate(neck,x,.28*Math.sin(age*Math.PI*5)*(1-landing));
    }else if(kind==='gas'){
      // A quick choke: shoulders hunch, paws fan the air and the head shakes.
      const cough=Math.sin(age*Math.PI);
      rotate(left,x,-.5*cough);rotate(right,x,-.5*cough);
      rotate(leftPaw,z,.22*cough);rotate(rightPaw,z,-.22*cough);
      rotate(neck,z,.12*cough*Math.sin(age*Math.PI*3));
      rotate(head,y,.26*cough*Math.sin(age*Math.PI*5));
      actor.position.y+=.035*Math.sin(age*Math.PI*4)*cough;
    }
  }
  return {restore,apply};
}
