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
  // Leave the carrying arm in its authored rest pose while the legs and
  // torso keep moving. The log follows the right grip under its own centre.
  const loaded=Object.fromEntries(animations.map(c=>{
    const tracks=c.tracks.filter(track=>!track.name.startsWith('RightShoulder.')&&
      !track.name.startsWith('RightUpperArm.')&&!track.name.startsWith('RightForeArm.')&&!track.name.startsWith('RightHand.'));
    return [c.name,mixer.clipAction(new T.AnimationClip(c.name+'Loaded',c.duration,tracks))];
  }));
  const denim=denimEffects(root);
  let active;
  function animate(dt,s,speed){
    const poses=s.carrying&&!s.swing?loaded:clips;
    let action,phase;
    if(s.driving)action=poses.Idle;
    else if(s.repelTime>0){
      action=poses.Bump;
      phase=1-s.repelTime/.72;
    }else if(s.swing>0){
      action=poses.Chop;
      const p=1-s.swing/(s.swingDuration||.32);
      // Retiming the rig keeps the shoulder, grip and moving jaws in sync.
      const arc=p<.45?p/.9:.5+(p-.45)/1.1;
      if(s.axe===3)phase=.48-.21*Math.sin(3*Math.PI*p);
      else if(s.axe===4)phase=.48-.07*Math.sin(16*Math.PI*p);
      else if(s.axe===5||s.axe===6)phase=p<.45?.5*(p/.45)**3:arc;
      else phase=arc;
    }else if(s.air>0){
      action=poses.Jump;
      // Vertical velocity reaches zero at the apex, including loaded jumps.
      phase=.5-.5*s.vertical/(s.jumpVelocity||(s.carrying?8.7:9.4));
    }else if(speed>.02)action=s.running?poses.Run:poses.Walk;
    else action=poses.Idle;
    if(active!==action){
      action.reset().play();
      if(active)action.crossFadeFrom(active,action===poses.Chop ? .045 : .09,false);
      active=action;
    }
    if(phase!=null){
      action.paused=true;
      action.time=T.MathUtils.clamp(phase,0,1)*action.getClip().duration;
    }else if(action===poses.Walk||action===poses.Run){
      action.timeScale=(s.running?1.4:1.5)*Math.min(1,speed);
    }
    mixer.update(dt);
    denim(s);
  }
  return {root,grip,color:body.material.color,animate};
}

const part=(group,geo,mat,x=0,y=0,z=0,rot=[])=>{
  const o=new T.Mesh(geo,mat);o.position.set(x,y,z);if(rot.length)o.rotation.set(...rot);
  o.castShadow=o.receiveShadow=true;group.add(o);return o;
};
const ball=(g,mat,x,y,z,rx,ry,rz)=>{
  const o=part(g,new T.SphereGeometry(1,14,10),mat,x,y,z);o.scale.set(rx,ry,rz);return o;
};
const rod=(g,mat,a,b,r=.035)=>{
  const v=new T.Vector3(...b).sub(new T.Vector3(...a)),p=new T.Vector3(...a).add(new T.Vector3(...b)).multiplyScalar(.5);
  const o=part(g,new T.CylinderGeometry(r,r,v.length(),8),mat,p.x,p.y,p.z);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;
};

function denimEffects(root){
  // The seam opens out onto a dark fabric lining. Torn threads and the
  // expanding puffs share one moving outlet on the back of the jeans.
  const vent=new T.Group();vent.name="Denim_TornSeam";root.add(vent);vent.visible=false;
  const thread=new T.MeshStandardMaterial({color:0x4b86a0});
  const fray=new T.MeshStandardMaterial({color:0xf3e7d2});
  const seam=new T.Group();vent.add(seam);
  ball(seam,new T.MeshStandardMaterial({color:0x263430}),0,0,0,.133,.098,.034);
  for(let i=0;i<17;i++){
    const a=i*Math.PI*2/17,b=a+.31,r=.12+.019*Math.sin(i*47);
    const x=Math.cos(a)*r,y=Math.sin(a)*r*.74;
    rod(seam,thread,[x,y,-.02],[.133*Math.cos(b),.095*Math.sin(b),-.02],.023);
    rod(seam,fray,[x,y,-.027],[1.2*x,1.19*y,-.076-.023*Math.sin(i)],.007);
  }
  const clouds=Array.from({length:10},(_,i)=>{
    const m=new T.MeshBasicMaterial({color:[0xe6fb81,0xa7d263,0xcfe97d][i%3],transparent:true,depthWrite:false});
    const puff=ball(vent,m,0,0,0,1,1,1);puff.castShadow=puff.receiveShadow=false;
    return puff;
  });
  const hips=root.getObjectByName('Hips');
  const glutes=['LeftGlute','RightGlute'].map(name=>root.getObjectByName(name));
  return state=>{
    const flex=Math.sin(Math.PI*(state.repelTime||0)/.72);
    // Local Y follows each glute out from the pelvis. Widen the pinch and
    // lengthen the spin without adding a second pair of rigid hip meshes.
    for(const bone of glutes){
      bone.scale.set(1+(state.jeans===2 ? .4 : .1)*flex,1+(state.jeans===3?1.5:.45)*flex,1+.18*flex);
    }
    const firing=state.jeans===4&&state.repelTime>0;
    vent.visible=firing;
    if(firing){
      const phase=1-state.repelTime/.72;
      vent.position.copy(glutes[0].position).lerp(glutes[1].position,.5);
      vent.position.z+=.204*glutes[0].scale.y;
      vent.position.applyQuaternion(hips.quaternion).add(hips.position);
      vent.position.applyQuaternion(hips.parent.quaternion).add(hips.parent.position);
      seam.scale.setScalar(Math.min(1,flex*3.8));
      for(const [i,puff] of clouds.entries()){
        const t=T.MathUtils.clamp((phase-.085-i*.035)/.57,0,1);
        puff.visible=t>0&&t<1;
        puff.position.set(Math.sin(i*4.1)*.69*t,Math.cos(i*2.4)*t*.42+.28*t,-.065-2.6*t);
        puff.scale.setScalar(.045+t*(.55+.14*(i%3)));
        puff.material.opacity=.71*(1-t);
      }
    }
  };
}
