import {petScale,petSize,petRadius} from './pet-catalog.mjs';
import {createPetFollow} from './pet-follow.js';
import {createPetStride} from './pet-stride.js';
import * as T from './vendor/three.module.min.js';
import {createPetFlight} from './pet-flight.js';
import {copySkin} from './copy-skin.js';

const {atan,cos,sin,PI,min,max,exp}=Math;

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
  if(!pets?.[id])return null;
  const {scene,animations}=pets[id],root=copySkin(scene);
  root.name='Partner_'+id;
  root.scale.setScalar(petScale*petSize(id));
  root.traverse(o=>{if(o.isSkinnedMesh)o.castShadow=true});
  const radius=petRadius(id);
  const follow=createPetFollow(canWalk&&((x,y)=>canWalk(x,y,radius)));
  const mixer=new T.AnimationMixer(root);
  const idle=animations.find(c=>c.name==='Idle');
  const work=mixer.clipAction(animations.find(c=>c.name==='Work'));
  const bird=id==='Woodpecker';
  const motion=bird?createPetFlight(root,idle,mixer):createPetStride(id,root,idle,mixer);
  let working=null,turn=0,lastYaw;
  motion.update(0,0,0);
  root.userData.reset=()=>{
    follow.reset();
    work.stop();
    working=null;
    motion.reset();
    turn=0;lastYaw=undefined;
  };
  root.userData.tick=(dt,s,ground)=>{
    const job=s.petWork?.id===id?s.petWork:null;
    const owner=s.x==null?job:s;
    const pose=owner&&follow.step(dt,owner,job);
    if(pose)place(root,pose,ground,!bird&&!job);
    if(working!==job){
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
    return pose;
  };
  return root;
}
