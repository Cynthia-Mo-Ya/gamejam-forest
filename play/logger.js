import * as T from './vendor/three.module.min.js';

// One player per world. Keep the mesh, skin, and sockets in the same hierarchy.
// The authored GLB faces +Z, has its origin between the feet, and is in metres.
export function logger({scene:root,animations}){
  const body=root.getObjectByName('DoudouBody');
  const grip=root.getObjectByName('RightGrip');
  body.castShadow=body.receiveShadow=true;
  body.frustumCulled=false;
  const mixer=new T.AnimationMixer(root);
  const clips=Object.fromEntries(animations.map(c=>[c.name,mixer.clipAction(c)]));
  let active,lastRepel=0,lastImpacts=0,counter=false;
  function animate(dt,s,speed){
    // F and Q both reveal the character, but only Q is a hip check.
    if(s.repelTime>lastRepel)counter=s.impacts!==lastImpacts;
    lastRepel=s.repelTime;
    lastImpacts=s.impacts;
    let action,phase;
    if(s.driving)action=clips.Idle;
    else if(s.repelTime>0&&!counter){
      action=clips.Bump;
      phase=1-s.repelTime/.72;
    }else if(s.swing>0&&s.axe!==0){
      action=clips.Chop;
      phase=1-s.swing/(s.snapTime ? .68 : s.stroke?.duration??.32);
    }else if(s.air>0){
      action=clips.Jump;
      // Vertical velocity reaches zero at the apex, including loaded jumps.
      phase=.5-.5*s.vertical/(s.carrying ? 6.65 : 7.65);
    }else if(speed>.02)action=s.running?clips.Run:clips.Walk;
    else action=clips.Idle;
    if(active!==action){
      action.reset().play();
      if(active)action.crossFadeFrom(active,action===clips.Chop ? .045 : .09,false);
      active=action;
    }
    if(phase!=null){
      action.paused=true;
      action.time=T.MathUtils.clamp(phase,0,1)*action.getClip().duration;
    }else if(action===clips.Walk||action===clips.Run){
      action.timeScale=(s.running?1.4:1.5)*Math.min(1,speed);
    }
    mixer.update(dt);
  }
  return {root,grip,color:body.material.color,animate};
}
