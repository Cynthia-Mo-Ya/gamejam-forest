import {petScale} from './pet-catalog.mjs';
import * as T from './vendor/three.module.min.js';
import {copySkin} from './copy-skin.js';

export function companion(id,pets){
  if(id==='raccoon')id='Raccoon';
  if(!pets?.[id])return null;
  const {scene,animations}=pets[id],root=copySkin(scene);
  root.name='Partner_'+id;
  root.scale.setScalar(petScale);
  const mixer=new T.AnimationMixer(root);
  const idle=mixer.clipAction(animations.find(c=>c.name==='Idle')).play();
  const work=mixer.clipAction(animations.find(c=>c.name==='Work'));
  const last=new T.Vector3(),start=new T.Vector3();
  let working=null,returning=0,seen=false;
  root.userData.tick=(dt,s,ground)=>{
    const job=s?.petWork?.id===id?s.petWork:null;
    if(working!==job){
      start.copy(seen?last:root.position);
      if(job){
        idle.stop();
        work.reset().play();
        returning=0;
      }else{
        work.stop();
        idle.reset().play();
        returning=.28;
      }
      working=job;
    }
    if(job){
      // One simulation clock for the clip and damage. The pet reaches its
      // own work spot before the earliest contact (the raccoon's 0.467 s).
      const t=Math.min(1,job.elapsed/.38);
      root.position.set(job.x-96,ground(job.x,job.y),job.y-64);
      root.position.lerp(start,1-t*t*(3-2*t));
      root.rotation.y=Math.PI/2-job.yaw;
      work.time=job.elapsed%work.getClip().duration;
      mixer.update(0);
    }else{
      if(returning>0){
        returning=Math.max(0,returning-dt);
        root.position.lerp(start,returning/.28);
      }
      mixer.update(dt);
    }
    seen=true;
    last.copy(root.position);
  };
  return root;
}
