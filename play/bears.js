import * as T from './vendor/three.module.min.js';
import {coatMaterial} from './bear-palette.mjs';
import {bearProfiles, howlSeconds, swipeRecovery} from './pursuit.js';

const shoulder = {ranger:2.02, heavy:2.29, brush:1.91, river:1.84};

// Object3D.clone copies the mesh but normally leaves it bound to the source
// skeleton. Reconnect every joint to this bear, sharing just immutable data.
function copySkin(root, kind) {
  const copy = root.clone(), nodes = new Map();
  function pair(a,b) {
    nodes.set(a,b);
    a.children.forEach((child,i)=>pair(child,b.children[i]));
  }
  pair(root,copy);
  for(const [source,mesh] of nodes){
    if(!mesh.isSkinnedMesh)continue;
    const {bones,boneInverses}=source.skeleton;
    mesh.bind(new T.Skeleton(bones.map(b=>nodes.get(b)),boneInverses.map(m=>m.clone())),source.bindMatrix);
    mesh.material=coatMaterial(source.material,kind);
    mesh.castShadow=mesh.receiveShadow=true;
    // The standing silhouette extends above the bind-pose bounds. world.js
    // already filters inactive and distant bears before advancing the mixer.
    mesh.frustumCulled=false;
  }
  return copy;
}

export function guardian(kind, {scene,animations}) {
  const size=shoulder[kind]/shoulder.ranger;
  const root=new T.Group(), actor=copySkin(scene,kind);
  root.name='Guardian_'+kind;
  actor.rotation.y=-Math.PI/2; // The artist's +X corresponds to the valley's +Z.
  actor.scale.setScalar(size);
  root.add(actor);
  const mixer=new T.AnimationMixer(actor);
  const actions=Object.fromEntries(animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
  const profile=bearProfiles[kind];
  const impact=actions.Swipe.getClip().duration*2/3;
  const follow=actions.Swipe.getClip().duration-impact;
  let active;
  root.userData.animate=(dt,b)=>{
    let action, phase;
    if(b.stun>0) action=actions.Stagger;
    else if(b.howl>0){
      action=actions.RearUp;
      phase=1-b.howl/howlSeconds;
    }else if(b.windup>0 || b.cooldown>swipeRecovery-follow){
      // Match the contact frame to the existing damage check, even when a
      // heavier bear telegraphs its attack for longer. No new hit logic.
      action=actions.Swipe;
      phase=(b.windup>0 ? impact*(1-b.windup/profile.delay) : impact+swipeRecovery-b.cooldown)/(impact+follow);
    }else action=b.walking?actions.Run:actions.Idle;
    if(active!==action){
      action.reset().play();
      if(active)action.crossFadeFrom(active,.095,false);
      active=action;
    }
    if(phase!=null){
      action.paused=true;
      action.time=T.MathUtils.clamp(phase,0,.99999)*action.getClip().duration;
    }else if(action===actions.Run){
      action.timeScale=profile.speed/(4.32*size)*(b.sprint>0?1.38:1);
    }
    mixer.update(dt);
  };
  return root;
}
