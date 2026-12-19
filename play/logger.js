import * as T from './vendor/three.module.min.js';
import {sawReleaseTime} from './harvest.js';
import {glove} from './snap.js';
import {denimRig} from './denim.js';

// Bake a two-foot stance once in the model's frame. Keep the idle motion
// above the waist, including the shoulder the log rests on. Local +Z is
// the nose of the board, and the Stand socket is level with the soles.
function skateLegs(root){
  const tracks=[];
  const hips=root.getObjectByName('Hips'),up=new T.Vector3(0,1,0);
  const crouch=.065;
  // The imported Root bone maps local Z to model-space Y.
  const position=hips.position.clone();
  position.z-=crouch;
  tracks.push(new T.VectorKeyframeTrack('Hips.position',[0],position.toArray()));
  const orientation=bone=>bone.getWorldQuaternion(new T.Quaternion());
  function leg(side,stance,keys){
    const thigh=root.getObjectByName(side+'UpperLeg'),shin=root.getObjectByName(side+'LowerLeg');
    const foot=root.getObjectByName(side+'Foot');
    const hip=thigh.getWorldPosition(new T.Vector3());
    hip.y-=crouch;
    const base=foot.getWorldPosition(new T.Vector3()).y;
    const a=shin.position.length(),b=foot.position.length();
    const times=[],upperKeys=[],lowerKeys=[],footKeys=[];
    // Both feet are planted at the beginning and end of a kickflip.
    for(const [t,x,y,z,yaw] of [[0,...stance],...keys,[.85,...stance],[1,...stance]]){
      // Bend the knee toward the toes without stretching either leg.
      const ankle=new T.Vector3(x,base+y,z);
      const axis=ankle.clone().sub(hip),d=axis.length();
      const along=(d*d+a*a-b*b)/(2*d);
      axis.normalize();
      const turn=new T.Quaternion().setFromAxisAngle(up,yaw);
      const pole=new T.Vector3(0,0,1).applyQuaternion(turn).projectOnPlane(axis).normalize();
      const knee=hip.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(a*a-along*along));
      function aim(bone,direction){
        const q=orientation(bone).premultiply(turn);
        return new T.Quaternion().setFromUnitVectors(up.clone().applyQuaternion(q),direction.normalize()).multiply(q);
      }
      const upper=aim(thigh,knee.clone().sub(hip)),lower=aim(shin,ankle.sub(knee));
      times.push(t);
      upperKeys.push(...orientation(hips).invert().multiply(upper).toArray());
      lowerKeys.push(...upper.invert().multiply(lower).toArray());
      footKeys.push(...lower.invert().multiply(turn).multiply(orientation(foot)).toArray());
    }
    for(const [bone,values] of [[thigh,upperKeys],[shin,lowerKeys],[foot,footKeys]])
      tracks.push(new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,values));
  }
  // Phase, ankle X, sole lift, ankle Z, toe angle. Flick the front foot
  // past the edge, tuck both knees, then catch the deck before landing.
  leg('Left',[.04,0,.18,-.65],[
    [.07,.07,.035,.25,-.51],[.14,.15,.08,.32,-.29],[.23,.27,.16,.33,-.12],
    [.37,.20,.22,.26,-.28],[.49,.14,.235,.22,-.47],[.65,.07,.18,.19,-.60],[.75,.04,.10,.18,-.65],
  ]);
  leg('Right',[-.01,0,-.21,-1.24],[
    [.07,-.01,.025,-.225,-1.24],[.16,-.016,.145,-.225,-1.16],[.26,-.024,.23,-.21,-1.20],
    [.46,-.028,.27,-.19,-1.28],[.65,-.014,.21,-.21,-1.24],[.75,-.01,.12,-.21,-1.24],
  ]);
  return new T.AnimationClip('SkateLegs',1,tracks);
}

// One player per world. Keep the mesh, skin, and sockets in the same hierarchy.
// The authored GLB faces +Z, has its origin between the feet, and is in metres.
export function logger({scene:root,animations}){
  const body=root.getObjectByName('DoudouBody');
  const grip=root.getObjectByName('RightGrip');
  body.castShadow=body.receiveShadow=true;
  body.frustumCulled=false;
  const mixer=new T.AnimationMixer(root);
  const clips=Object.fromEntries(animations.map(c=>[c.name,mixer.clipAction(c)]));
  const legs=mixer.clipAction(skateLegs(root));
  // The torso can cut and recover while the stance or flip keeps playing.
  function upperBody(action){
    const clip=action.getClip();
    const upper=clip.tracks.filter(t=>!/^Hips\.|(Leg|Foot)\./.test(t.name));
    return mixer.clipAction(new T.AnimationClip('Skate'+clip.name,clip.duration,upper));
  }
  const idle=upperBody(clips.Idle),chop=upperBody(clips.Chop);
  const denim=denimEffects(root);
  const jeans=denimRig(root);
  let active,lastRepel=0,lastImpacts=0,counter=false;
  function animate(dt,s,speed){
    // Q is a hip check and must keep its denim deformation rather than
    // borrowing the ordinary bump clip used by a bear impact.
    if(s.repelTime>lastRepel)counter=s.impacts!==lastImpacts;
    lastRepel=s.repelTime;
    lastImpacts=s.impacts;
    let action,phase;
    if(s.driving)action=clips.Idle;
    else if(s.skating&&(!s.swing||!s.axe||s.carrying))action=idle;
    else if(s.repelTime>0&&!counter){
      action=clips.Bump;
      phase=1-s.repelTime/.72;
    }else if(s.swing>0&&s.axe!==0){
      action=s.skating?chop:clips.Chop;
      const p=1-s.swing/(s.snapTime ? glove.duration : s.stroke?.duration??.32);
      // Match the torso's peak to the contact phase of the shared hand rig.
      const contact=s.snapTime?glove.contact/glove.duration:s.stroke?.contact??.5;
      const arc=p<contact?.5*p/contact:.5+.5*(p-contact)/(1-contact);
      if(s.stroke?.saw){
        // During a continuous cut the swing timer stays at contact. Follow
        // the blade's running clock so the shoulders keep working too.
        const {landed,cutTime,duration,ending,frozen}=s.stroke;
        const pull=s.axe===3;
        const work=landed?.5-(pull?.21:.07)*Math.sin(pull?2*Math.PI*cutTime/duration:89*cutTime)
          :.5*(ending?frozen:p)/contact;
        phase=ending?T.MathUtils.lerp(1,work,s.swing/sawReleaseTime):work;
      }
      else if(s.axe===5||s.axe===6)phase=p<contact?.5*(p/contact)**3:arc;
      else phase=arc;
    }else if(s.air>0&&!s.onBed){
      action=clips.Jump;
      // Vertical velocity reaches zero at the apex, including loaded jumps.
      phase=.5-.5*s.vertical/(s.jumpVelocity||(s.carrying ? 8.7 : 9.4));
    }else if(speed>.02)action=s.running?clips.Run:clips.Walk;
    else action=clips.Idle;
    const skating=action===idle||action===chop;
    if(active!==action){
      // The board appears immediately, even in the middle of a running
      // stride. No weight from a fading step may lift a foot off the deck.
      const wasSkating=active===idle||active===chop;
      if(skating&&!wasSkating){
        mixer.stopAllAction();active=null;
        legs.reset().play();legs.paused=true;
      }else if(!skating&&wasSkating)legs.fadeOut(.09);
      action.reset().play();
      if(active)action.crossFadeFrom(active,action===clips.Chop||action===chop ? .045 : .09,false);
      active=action;
    }
    if(skating)legs.time=s.flip||0;
    if(phase!=null){
      action.paused=true;
      action.time=T.MathUtils.clamp(phase,0,1)*action.getClip().duration;
    }else if(action===clips.Walk||action===clips.Run){
      action.timeScale=(s.running?1.4:1.5)*Math.min(1,speed);
    }
    mixer.update(dt);
    denim(s);jeans(s);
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
      if(state.jeans===1){
        const squash=Math.sin(Math.PI*flex);
        bone.scale.set(1+.14*squash,1-.11*squash,1+.08*squash);
        continue;
      }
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
