import type {Bear} from '../../../packages/simulation/bear-state.ts';
import {part} from '../model.ts';
import type {Rig} from '../../data/scene-types.ts';
import * as T from '../../vendor/three.module.min.js';
import {mountTool} from './ranger-tools.ts';
import {copySkin} from './copy-skin.ts';
import {coatMaterial} from './bear-palette.ts';
import {stridePose} from './bear-stride.ts';
import {bearProfiles,howlSeconds,bearSize,strideLength} from '../../../packages/gameplay/bear-gait.ts';
import {bearHitReaction} from './bear-hit-reaction.ts';

export function guardian(kind:string,{scene,animations}:Rig) {
  const size=bearSize(kind);
  const root=new T.Group(), actor=copySkin(scene);
  actor.traverse(mesh=>{
    if(!(mesh instanceof T.SkinnedMesh))return;
    if(!(mesh.material instanceof T.MeshStandardMaterial))throw Error('护林熊毛皮需要标准材质');
    mesh.material=coatMaterial(mesh.material,kind);
    mesh.castShadow=mesh.receiveShadow=true;
    // The coat's local origin is at the feet. Allow for a full rear-up,
    // swipe and recoil, without reskinning every vertex to refit each frame.
    // Three tests this volume independently for the eye, mirror and sun.
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),4);
    mesh.frustumCulled=true;
  });
  root.name='Guardian_'+kind;
  actor.rotation.y=-Math.PI/2; // The artist's +X corresponds to the valley's +Z.
  actor.scale.setScalar(size);
  root.add(actor);
  const poseTool=mountTool(root,actor,size);
  const legs=stridePose(root,actor,size);
  const hitReaction=bearHitReaction(actor);
  const mixer=new T.AnimationMixer(actor);
  const actions=Object.fromEntries(animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
  const profile=bearProfiles[kind];
  const impact=actions.Swipe.getClip().duration*2/3;
  const follow=actions.Swipe.getClip().duration-impact;
  const hips=['Thigh_L','Thigh_R'].map(name=>{
    const bone=part(actor,name);
    return {bone,base:new T.Quaternion(),axis:new T.Vector3()};
  });
  const q=new T.Quaternion(),frame=new T.Quaternion();
  const neck=['Neck','Head'].map(name=>({bone:part(actor,name),base:new T.Quaternion()}));
  let active:T.AnimationAction|undefined,stepping=false,lowered=false,gait=0;
  const animate=(dt:number,b:Bear,toothHeight?:number)=>{
    // Mixer tracks can be constant between frames. Restore all additive
    // poses before sampling, otherwise holding a tool changes the bind pose.
    hitReaction.restore();
    poseTool.restore();
    legs.restore();
    if(lowered)for(const part of neck)part.bone.quaternion.copy(part.base);
    const bow=b.attack==='bow'&&(b.windup>0||b.rush>0||b.followThrough>0);
    lowered=bow&&!(b.stun>0||b.ram>0);
    if(stepping)for(const h of hips)h.bone.quaternion.copy(h.base);
    stepping=b.toolAction==='drag'||b.toolAction==='push';
    let action:T.AnimationAction,phase:number|undefined;
    if(b.stun>0||b.ram>0) action=actions.Stagger;
    else if(stepping){
      // Keep the left or right forepaw bearing down while stepping back.
      action=actions.RearUp;
      phase=.228+.01*Math.sin(9*Math.PI*b.toolProgress);
    }else if(b.tool==='branch'&&b.plan&&b.toolAction==='sweep'&&!b.windup){
      action=actions.RearUp;phase=.167+.013*Math.sin(4*Math.PI*b.toolProgress);
    }else if(b.rise>0){
      action=actions.RearUp;phase=.08+.59*(1-b.rise/1.2);
    }else if(b.howl>0&&(b.howlDuration??howlSeconds)>=howlSeconds){
      action=actions.RearUp;
      phase=1-b.howl/howlSeconds;
    }else if(bow||b.attack==='ram'&&b.windup>0){
      action=b.walking||b.rush>0?actions.Run:actions.Idle;
    }else if(b.rush>0){
      action=actions.Run;
    }else if(b.windup>0||b.followThrough>0&&['swipe','cargo'].includes(b.attack)){
      // Match the contact frame to the existing damage check, even when a
      // heavier bear telegraphs its attack for longer. No new hit logic.
      action=actions.Swipe;
      const progress=1-b.windup/(b.windupTotal||profile.delay);
      const contact=b.toolAction==='sweep'?(b.attack==='cargo'?.552:.58):impact/(impact+follow);
      phase=b.windup>0?contact*progress:contact+(1-contact)*(1-b.followThrough/.26);
    }else action=b.walking?actions.Run:actions.Idle;
    if(active!==action){
      action.reset().play();
      if(active)action.crossFadeFrom(active,.095,false);
      active=action;
    }
    if(action===actions.Run){
      const speed=b.sprint>0?10.5:profile.speed;
      gait=b.gait??gait+dt*speed/strideLength(kind,speed);
      phase=gait%1;
    }
    if(phase!=null){
      action.paused=true;
      action.time=T.MathUtils.clamp(phase,0,.99999)*action.getClip().duration;
    }
    mixer.update(dt);
    if(action===actions.Run&&phase!=null&&b.stride>0)legs.pose(phase,b.stride,action.getEffectiveWeight());
    if(lowered){
      const dip=b.windup>0?T.MathUtils.smoothstep(1-b.windup/b.windupTotal,0,.72):
        b.rush>0?1:T.MathUtils.smoothstep(b.followThrough,0,.26);
      for(const {bone,base} of neck){
        base.copy(bone.quaternion);
        bone.rotateZ((bone.name==='Neck'?.48:-.16)*dip);
      }
    }
    if(stepping){
      // Backpedal under tension on the rake. Reverse the gait when pushing.
      const stride=.36*Math.sin((b.toolAction==='drag'?10:-12)*Math.PI*b.toolProgress);
      hips[0].bone.parent!.getWorldQuaternion(q).invert().multiply(root.getWorldQuaternion(frame));
      for(const [i,h] of hips.entries()){
        h.base.copy(h.bone.quaternion);
        h.axis.set(1,0,0).applyQuaternion(q);
        h.bone.rotateOnWorldAxis(h.axis,i?stride:-stride);
      }
    }
    poseTool(b,dt,toothHeight);
    hitReaction.apply(b);
  };
  return Object.assign(root,{userData:{...root.userData,animate}});
}

export type Guardian=ReturnType<typeof guardian>;
