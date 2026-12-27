import * as T from '../../vendor/three.module.min.js';
import {sawReleaseTime} from '../../../packages/gameplay/harvest.ts';
import {glove} from '../../../packages/gameplay/snap.ts';
import {denimRig,outfitMotion} from './denim.ts';
import {landTime,wakeTiming} from '../../../packages/gameplay/defeat.ts';
import {rescueApex,rescueDuration,rescueImpact,rescueSquash} from '../../../packages/gameplay/rescue.ts';
import {rescueSoul} from './rescue-soul.ts';
import {denimEffects} from './denim-effects.ts';
import {repelSkill} from '../../../packages/gameplay/denim-action.ts';
import {reactions} from '../../../packages/gameplay/reactions.ts';
import {waterShakeRig} from './water-shake-view.ts';
import {disableSkinCulling} from './copy-skin.ts';

import type {ActorPose} from './actor-pose.ts';
import type {Rig} from '../../data/scene-types.ts';
import {part,characterSkin} from '../model.ts';
import {recoilRig,type Impact} from './recoil-rig.ts';
import {skateLegs,starts} from './skate-legs.ts';
import {knockdownClip,wakeClip,rescueClip,ridingClip,prone} from './actor-clips.ts';
export {poseImpact,poseDefeat,poseRescue} from './actor-placement.ts';

type Baked=Partial<Record<'legs'|'down'|'wake'|'sit'|'ride',T.AnimationClip>>;

// One player per world. Keep the mesh, skin, and sockets in the same hierarchy.
// The authored GLB faces +Z, has its origin between the feet, and is in metres.
export function logger({scene:root,animations}:Rig,camera?:T.Camera,baked:Baked={}){
  const body=characterSkin(root);
  const grip=part(root,'RightGrip');
  body.castShadow=body.receiveShadow=true;
  disableSkinCulling(body);
  const mixer=new T.AnimationMixer(root);
  const clips=Object.fromEntries(animations.map(c=>[c.name,mixer.clipAction(c)]));
  // Copies of the same bind pose can share immutable tracks. Every actor
  // still owns a mixer and its own playback clocks, actions and bindings.
  const legs=mixer.clipAction(baked.legs??=skateLegs(root));
  const down=mixer.clipAction(baked.down??=knockdownClip(root)).setLoop(T.LoopOnce,1);
  const wake=mixer.clipAction(baked.wake??=wakeClip(root)).setLoop(T.LoopOnce,1);
  const sit=mixer.clipAction(baked.sit??=rescueClip(root)).setLoop(T.LoopOnce,1);
  const ride=mixer.clipAction(baked.ride??=ridingClip(root)).setLoop(T.LoopOnce,1);
  down.clampWhenFinished=wake.clampWhenFinished=sit.clampWhenFinished=ride.clampWhenFinished=true;
  // The torso can cut and recover while the stance or flip keeps playing.
  function upperBody(action:T.AnimationAction){
    const clip=action.getClip();
    const upper=clip.tracks.filter(t=>!/^Hips\.|(Leg|Foot)\./.test(t.name));
    return mixer.clipAction(new T.AnimationClip('Skate'+clip.name,clip.duration,upper));
  }
  const idle=upperBody(clips.Idle),chop=upperBody(clips.Chop);
  const denim=denimEffects(root);
  const jeans=denimRig(root);
  const recoil=recoilRig(root);
  const shake=waterShakeRig(root);
  const head=part(root,'Head'),neck=new T.Quaternion(),eye=new T.Vector3();
  let active:T.AnimationAction|null=null,soul:ReturnType<typeof rescueSoul>|undefined;
  let turned=false,lastRepel=0,lastImpacts=0,counter=false;
  function animate(dt:number,s:ActorPose,speed:number){
    const {repelTime=0,impacts=0,swing=0}=s;
    const fallen=s.defeat&&'elapsed' in s.defeat?s.defeat:null;
    body.userData.updateExpression?.(s);
    // Distinguish a first-skill hip check from a counter triggered by contact.
    if(repelTime>lastRepel)counter=impacts!==lastImpacts;
    lastRepel=repelTime;
    lastImpacts=impacts;
    let action:T.AnimationAction,phase:number|undefined,squash=0;
    const rescueTime=fallen?.rescuer?.elapsed;
    if(rescueTime!=null&&!soul)soul=rescueSoul(root);
    soul?.(rescueTime);
    const skill=repelSkill(s),move=outfitMotion(s,skill);
    let hit:Impact=null;
    if(!s.defeat&&!s.rescue&&!s.passenger&&!s.driving&&!s.rideHome&&!s.mapOpen){
      if(s.reaction){
        if(reactions[s.reaction.kind]?.distance>0)hit=s.reaction;
      }else if(s.bearRecoil&&s.bearRecoil.left>0&&s.thirdPerson!==false&&!repelTime&&!s.swing&&!s.dodge&&!s.flip){
        hit=s.bearRecoil;
      }
    }
    if(fallen&&!s.hp){
      action=down;
      squash=rescueSquash(rescueTime??0);
      phase=(Math.min(prone,(fallen?.elapsed??0))+Math.max(0,squash))/down.getClip().duration;
    }else if(s.defeat?.wake!=null){
      action=wake;
      phase=s.defeat.wake/wakeTiming.ready;
    }else if(s.rescue){
      action=sit;
      phase=s.rescue.elapsed/rescueDuration;
    }else if(!s.rideHome&&(s.passenger||s.driving&&s.truck)){
      action=ride;
      const frame=s.passenger?((s.passengerTruck??s.truck)?.ride===3?3:2):((s.truck?.ride??0)<5?0:1);
      phase=frame/ride.getClip().duration;
    }else if(hit)action=s.skating?idle:clips.Idle;
    else if(s.driving||s.reaction)action=clips.Idle;
    else if(repelTime>0&&!counter&&!s.flip){
      action=clips.Bump;
      if(move){
        const {bend,kick,t}=move;
        phase=bend*.51+.054*kick+(t>.45?.49*(1-bend):0);
      }else phase=1-repelTime/.72;
    }else if(s.skating&&(!s.swing||!s.axe||s.carrying))action=idle;
    else if(swing>0&&s.axe!==0){
      action=s.skating?chop:clips.Chop;
      const p=1-swing/(s.snapTime?glove.duration:s.stroke?.duration||s.swingDuration||.32);
      // Match the torso's peak to the contact phase of the shared hand rig.
      const contact=s.snapTime?glove.contact/glove.duration:s.stroke?.contact??.5;
      const arc=p<contact?.5*p/contact:.5+.5*(p-contact)/(1-contact);
      if(s.stroke?.saw){
        // During a continuous cut the swing timer stays at contact. Follow
        // the blade's running clock so the shoulders keep working too.
        const {landed,cutTime=0,duration,ending,frozen=p}=s.stroke;
        const pull=s.axe===3;
        const work=landed?.5-(pull?.21:.07)*Math.sin(pull?2*Math.PI*cutTime/duration:89*cutTime)
          :.5*(ending?frozen:p)/contact;
        phase=ending?T.MathUtils.lerp(1,work,swing/sawReleaseTime):work;
      }
      else if(s.axe===5||s.axe===6)phase=p<contact?.5*(p/contact)**3:arc;
      else phase=arc;
    }else if((s.air??0)>0&&!s.onRock&&!s.onBed){
      action=clips.Jump;
      // Vertical velocity reaches zero at the apex, including loaded jumps.
      phase=.5-.5*(s.vertical??0)/(s.jumpVelocity||(s.carrying ? 8.7 : 9.4));
    }else if(speed>.02)action=s.running?clips.Run:clips.Walk;
    else action=clips.Idle;
    const skating=action===idle||action===chop;
    if(active!==action){
      // The board appears immediately, even in the middle of a running
      // stride. No weight from a fading step may lift a foot off the deck.
      const wasSkating=active===idle||active===chop;
      if(active===down||action===wake||active===ride||action===ride||skating&&!wasSkating){
        mixer.stopAllAction();active=null;
        if(skating){legs.reset().play();legs.paused=true}
      }else if(!skating&&wasSkating)legs.fadeOut(.09);
      action.reset().play();
      if(active)action.crossFadeFrom(active,action===clips.Chop||action===chop ? .045 : .09,false);
      active=action;
    }
    if(skating){
      const id=s.trick?.id;
      legs.time=id==='backflip'?0:(starts.get(id??'')??0)+(s.flip||0);
    }
    if(phase!=null){
      action.paused=true;
      action.time=T.MathUtils.clamp(phase,0,1)*action.getClip().duration;
    }else if(action===clips.Walk||action===clips.Run){
      action.timeScale=(s.running?1.4:1.5)*Math.min(1,speed);
    }
    recoil.restore();
    shake.restore();
    denim.restore();
    if(turned){head.quaternion.copy(neck);turned=false}
    mixer.update(dt);
    // Turn slightly into profile on either side of the action. Use a
    // fresh copy of the sampled pose even when the clip is held still.
    const sitTime=s.rescue?.elapsed??rescueTime??0;
    if(camera&&(action===down||sitTime>.3&&sitTime<rescueImpact+.61)){
      // Let the head roll toward the lens as the shoulders hit the ground.
      const weight=action===down
        ?T.MathUtils.smoothstep((fallen?.elapsed??0),.16,landTime+.08)
        :T.MathUtils.smoothstep(sitTime,.3,rescueApex+.08)*(1-T.MathUtils.smoothstep(sitTime-rescueImpact,.27,.61));
      const side=root.worldToLocal(eye.copy(camera.position)).normalize().x;
      neck.copy(head.quaternion);
      if(action===down)head.rotateX(-.16*weight);
      head.rotateY((action===down?.94:.68)*weight*side);
      turned=true;
    }
    denim.pose(s,skill,move);jeans(s,squash,skill,move);
    shake.pose(s);
    return recoil.pose(hit,s);
  }
  return {root,body,grip,color:body.material.color,animate};
}
