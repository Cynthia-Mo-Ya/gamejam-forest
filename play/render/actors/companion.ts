import type {GameAssets} from '../../data/scene-types.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import type {Place} from '../../../packages/simulation/state.ts';
import type {PetPoseInfo,PetWorkInfo} from '../../../packages/core/state.js';
import type {PetJob} from '../../../packages/gameplay/pet-follow.ts';
import {petScale,petSize,petRadius,type showCompanion} from '../../../packages/gameplay/pet-catalog.ts';
import {createPetFollow} from '../../../packages/gameplay/pet-follow.ts';
import {createPetStride} from './pet-stride.ts';
import * as T from '../../vendor/three.module.min.js';
import {createPetFlight} from './pet-flight.ts';
import {copySkin} from './copy-skin.ts';

const {atan,cos,sin,PI,min,max,exp}=Math;

// All pet skins, including the frog's eyes, share the rig's local axes.
// Sampled wings, paws and tails stay within .8 of this centre. Leave extra
// room for blends and let each camera test the scaled, rotated sphere.
const petBounds=new T.Sphere(new T.Vector3(0,.5,0),1.25);

export type PetFrame=Parameters<typeof showCompanion>[0] & Partial<Place> & {
  petPose?:PetPoseInfo|null;
  petWork?:(PetWorkInfo & Partial<PetJob>)|null;
};
export type Walk=(x:number,y:number,radius:number)=>boolean;
type Joint={b:T.Bone;p:T.Vector3;q:T.Quaternion;pos:T.Vector3;rot:T.Quaternion};
function positioned(point:Partial<Place>):point is Place{
  return point.x!=null&&point.y!=null&&point.yaw!=null;
}

// Only planted paws follow the slope. Hovering and work poses stay upright.
function place(root:T.Object3D,{x,y,yaw}:Place,ground:Ground,alignFeet:boolean){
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

export function companion(id:string,pets:GameAssets['pets'],canWalk?:Walk){
  if(id==='raccoon')id='Raccoon';
  if(!pets||typeof id!=='string'||!Object.hasOwn(pets,id))return null;
  const {scene,animations}=pets[id],root=copySkin(scene);
  root.name='Partner_'+id;
  root.scale.setScalar(petScale*petSize(id));
  root.traverse(o=>{
    if(!(o instanceof T.SkinnedMesh))return;
    o.castShadow=o.frustumCulled=true;
    (o.boundingSphere??=new T.Sphere()).copy(petBounds);
  });
  // Standalone rig previews don't run the game's simulation.
  let preview:ReturnType<typeof createPetFollow>|undefined;
  const mixer=new T.AnimationMixer(root);
  const idle=animations.find(c=>c.name==='Idle'),strike=animations.find(c=>c.name==='Work');
  if(!idle||!strike)throw Error('伙伴缺少待机或工作动作 '+id);
  const work=mixer.clipAction(strike);
  const bird=id==='Woodpecker';
  const motion=bird?createPetFlight(root,idle,mixer):createPetStride(id,root,idle,mixer);
  // Blend the procedural stride (or wingbeat) into the authored wind-up.
  // Restore clean samples before the mixer skips any constant tracks.
  const joints:Joint[]=[];
  root.traverse(b=>{
    if(b instanceof T.Bone)joints.push({b,p:b.position.clone(),q:b.quaternion.clone(),pos:b.position.clone(),rot:b.quaternion.clone()});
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
  let working:PetWorkInfo|null=null,turn=0,lastYaw:number|undefined;
  motion.update(0,0,0);
  const reset=()=>{
    preview?.reset();
    restore();
    release=0;
    work.stop();
    working=null;
    motion.reset();
    turn=0;lastYaw=undefined;
  };
  const tick=(dt:number,s:PetFrame,ground:Ground)=>{
    const order=s.petWork?.id===id?s.petWork:null;
    const target=order&&positioned(order)?order:null;
    let pose:(Place & {speed?:number})|null=s.petPose??(s.x==null?target:null);
    if(!pose&&positioned(s)){
      preview??=createPetFollow(canWalk&&((x,y)=>canWalk(x,y,petRadius(id))));
      pose=preview.step(dt,s,target);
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
  return Object.assign(root,{userData:{...root.userData,reset,tick}});
}
