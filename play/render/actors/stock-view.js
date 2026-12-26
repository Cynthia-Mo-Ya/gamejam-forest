import {petScale,petSize,petRadius,showCompanion} from '../../../packages/gameplay/pet-catalog.ts';
import {createPetFollow} from '../../../packages/gameplay/pet-follow.js';
import {createPetStride} from './pet-stride.js';
import * as T from '../../vendor/three.module.min.js';
import {createPetFlight} from './pet-flight.js';
import {copySkin} from './copy-skin.js';
import {releaseClone,releaseModel} from '../release-view.js';

const {atan,cos,sin,PI,min,max,exp}=Math;

// All pet skins, including the frog's eyes, share the rig's local axes.
// Sampled wings, paws and tails stay within .8 of this centre. Leave extra
// room for blends and let each camera test the scaled, rotated sphere.
const petBounds=new T.Sphere(new T.Vector3(0,.5,0),1.25);

// Only planted paws follow the slope. Hovering and work poses stay upright.
function place(root,{x,y,yaw},ground,alignFeet){
  root.position.set(x-96,ground(x,y),y-64);
  let pitch=0,roll=0;
  if(alignFeet){
    const dx=(ground(x+.2,y)-ground(x-.2,y))/.4;
    const dy=(ground(x,y+.2)-ground(x,y-.2))/.4;
    const c=cos(yaw),v=sin(yaw);
    pitch=-atan(dx*c+dy*v);
    roll=atan((dx*v-dy*c)*cos(pitch));
  }
  root.rotation.set(pitch,PI/2-yaw,roll,'YXZ');
}

export function companion(id,pets,canWalk){
  if(id==='raccoon')id='Raccoon';
  if(!pets||typeof id!=='string'||!Object.hasOwn(pets,id))return null;
  const {scene,animations}=pets[id],root=copySkin(scene);
  root.name='Partner_'+id;
  root.scale.setScalar(petScale*petSize(id));
  root.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    o.castShadow=o.frustumCulled=true;
    (o.boundingSphere??=new T.Sphere()).copy(petBounds);
  });
  // Standalone rig previews don't run the game's simulation.
  let preview;
  const mixer=new T.AnimationMixer(root);
  const idle=animations.find(c=>c.name==='Idle');
  const work=mixer.clipAction(animations.find(c=>c.name==='Work'));
  const bird=id==='Woodpecker';
  const motion=bird?createPetFlight(root,idle,mixer):createPetStride(id,root,idle,mixer);
  // Blend the procedural stride (or wingbeat) into the authored wind-up.
  // Restore clean samples before the mixer skips any constant tracks.
  const joints=[];
  root.traverse(b=>{
    if(b.isBone)joints.push({b,p:b.position.clone(),q:b.quaternion.clone(),pos:b.position.clone(),rot:b.quaternion.clone()});
  });
  let blending=false,release=0;
  function restore(){
    if(!blending)return;
    for(const {b,pos,rot} of joints){
      b.position.copy(pos);
      b.quaternion.copy(rot);
    }
    blending=false;
  }
  let working=null,turn=0,lastYaw;
  motion.update(0,0,0);
  root.userData.reset=()=>{
    preview?.reset();
    restore();
    release=0;
    work.stop();
    working=null;
    motion.reset();
    turn=0;lastYaw=undefined;
  };
  root.userData.tick=(dt,s,ground)=>{
    const order=s.petWork?.id===id?s.petWork:null;
    let pose=s.petPose??(s.x==null?order:null);
    if(!pose&&s.x!=null){
      preview??=createPetFollow(canWalk&&((x,y)=>canWalk(x,y,petRadius(id))));
      pose=preview.step(dt,s,order);
    }
    // Keep stepping or flying until the last part of the wind-up.
    const job=order&&Number.isFinite(order.elapsed)&&order.elapsed>=.2?order:null;
    if(pose)place(root,pose,ground,!bird&&!job);
    // A remote job is a fresh sample each frame, even on the same tree.
    const changed=!!working!==!!job||working?.index!==job?.index;
    if(changed){
      for(const {b,p,q} of joints){
        p.copy(b.position);
        q.copy(b.quaternion);
      }
      release=job?0:.14;
    }
    restore();
    if(changed){
      if(job){
        motion.stop();
        work.reset().play();
      }else work.stop();
      working=job;
      turn=0;lastYaw=undefined;
    }
    if(job){
      // The simulation clock also determines damage, even at low frame rates.
      work.time=job.elapsed%work.getClip().duration;
      mixer.update(0);
    }else{
      // Follow the animal's own heading. The character can look around freely.
      if(dt>0&&pose){
        const delta=(lastYaw??pose.yaw)-pose.yaw;
        const rate=Math.atan2(sin(delta),cos(delta))/dt;
        turn+=(max(-1,min(1,rate/6))-turn)*(1-exp(-dt*12));
      }
      lastYaw=pose?.yaw;
      motion.update(dt,pose?.speed||0,turn);
    }
    release=max(0,release-dt);
    const t=job?(job.elapsed-.2)/.16:1-release/.14;
    if(t<1){
      const mix=t*t*(3-2*t);
      for(const {b,p,q,pos,rot} of joints){
        pos.copy(b.position);
        rot.copy(b.quaternion);
        b.position.lerpVectors(p,pos,mix);
        b.quaternion.slerpQuaternions(q,rot,mix);
      }
      blending=true;
    }
    return pose;
  };
  return root;
}

// Each player owns a rig and a contact shadow. Meshes, clips and textures
// stay shared with the shop and with other copies of the same species.
export function createPetView(scene,pets,feet,canWalk){
  let id,model,shadow;
  function dispose(){
    if(model)releaseClone(model);
    if(shadow)releaseModel(shadow);
    id=model=shadow=null;
  }
  function update(s,dt,viewer){
    if(id&&s.pet!==id)dispose();
    const p=s.petPose;
    // Only the local preview can compute a fallback path. Hidden, stale
    // or older packets must never spawn a follower at the observer's feet.
    let visible=showCompanion(s);
    if(visible&&!canWalk){
      visible=!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&
        Number.isFinite(p.yaw)&&Number.isFinite(p.speed)&&
        (!viewer||(p.x-viewer.x)**2+(p.y-viewer.y)**2<80**2);
    }
    if(!visible){
      if(model?.visible){
        model.userData.reset();
        model.visible=shadow.visible=false;
      }
      return;
    }
    if(!model){
      model=companion(s.pet,pets,canWalk);
      if(!model)return;
      id=s.pet;
      shadow=feet.create(.55,.42*petSize(id));
      shadow.name='PartnerContact';
      scene.add(model,shadow);
    }
    model.visible=shadow.visible=true;
    const pose=model.userData.tick(dt,s,feet.height);
    feet.place(shadow,pose,model,model.position.y);
  }
  return {update,dispose,get model(){return model},get shadow(){return shadow}};
}
