import * as T from './vendor/three.module.min.js';
import {sawReleaseTime} from './harvest.js';
import {glove} from './snap.js';
import {denimRig} from './denim.js';
import {repelMode} from './jeans.js';
import {landTime} from './defeat.js';

// Phase, ankle X, sole lift, ankle Z, toe angle. +X is the rider's left,
// +Z points toward the nose. The rear foot scoops the tail on a shove-it.
const flick=[
  [.07,.07,.035,.25,-.51],[.14,.15,.08,.32,-.29],[.23,.27,.16,.33,-.12],
  [.37,.20,.22,.26,-.28],[.49,.14,.235,.22,-.47],[.65,.07,.18,.19,-.60],
];
const scoop=[
  [.06,-.025,.035,-.26,-1.27],[.16,-.18,.16,-.33,-1.66],[.25,-.31,.225,-.22,-1.95],
  [.41,-.19,.285,-.125,-1.54],[.57,.05,.245,-.18,-1.12],[.68,.045,.18,-.23,-1.08],
];
const tricks={
  kick:{Left:flick,Right:[
    [.07,-.01,.025,-.225,-1.24],[.16,-.016,.145,-.225,-1.16],[.26,-.024,.23,-.21,-1.20],
    [.46,-.028,.27,-.19,-1.28],[.65,-.014,.21,-.21,-1.24],
  ]},
  // Lead with the heel, then open the front knee away from the rolling deck.
  heel:{Left:[
    [.07,.01,.06,.24,-.41],[.17,-.12,.19,.28,.12],[.26,-.205,.255,.26,.39],
    [.41,.025,.32,.20,.18],[.55,.185,.295,.21,-.06],[.67,.105,.19,.19,-.38],
  ],Right:[
    [.07,.02,.045,-.20,-1.18],[.17,.08,.17,-.25,-1.08],[.32,.05,.24,-.29,-.93],
    [.53,-.12,.255,-.27,-1.47],[.67,-.08,.18,-.215,-1.38],
  ]},
  shove:{Left:[
    [.08,.055,.085,.16,-.64],[.17,.08,.185,.13,-.53],[.32,.15,.30,.11,-.38],
    [.49,.23,.265,.14,-.29],[.65,.115,.18,.22,-.56],
  ],Right:scoop},
  tre:{Left:flick,Right:scoop},
  // Both soles tuck close to the hips to clear the vertical nose and tail.
  dolphin:{Left:[
    [.08,.055,.09,.27,-.56],[.17,.095,.22,.32,-.41],[.30,.18,.36,.24,-.18],
    [.46,.21,.40,.13,-.22],[.63,.155,.36,.15,-.41],[.70,.08,.24,.18,-.56],
  ],Right:[
    [.08,-.036,.105,-.21,-1.27],[.17,-.095,.24,-.20,-1.25],[.30,-.14,.365,-.13,-1.13],
    [.46,-.16,.39,-.095,-1.19],[.63,-.125,.36,-.21,-1.31],[.70,-.06,.24,-.23,-1.28],
  ]},
  // On the half-flip, drop the toe toward the rail and lift it a second time.
  casper:{Left:[
    [.08,.105,.07,.225,-.43],[.17,.215,.17,.23,-.31],[.30,.235,.26,.18,-.15],
    [.45,.05,.145,.23,-.97],[.57,-.075,.29,.29,-1.16],[.67,.02,.205,.25,-.8],
  ],Right:[
    [.09,-.015,.09,-.23,-1.27],[.18,-.055,.185,-.25,-1.38],[.32,-.09,.215,-.23,-1.34],
    [.46,-.19,.33,-.25,-1.57],[.62,-.15,.2,-.29,-1.56],
  ]},
};
const starts=new Map(Object.keys(tricks).map((id,i)=>[id,i]));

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
  function leg(side,stance,catchHeight){
    const thigh=root.getObjectByName(side+'UpperLeg'),shin=root.getObjectByName(side+'LowerLeg');
    const foot=root.getObjectByName(side+'Foot');
    const hip=thigh.getWorldPosition(new T.Vector3());
    hip.y-=crouch;
    const base=foot.getWorldPosition(new T.Vector3()).y;
    const a=shin.position.length(),b=foot.position.length();
    const times=[],upperKeys=[],lowerKeys=[],footKeys=[];
    // Store each move in a one-second interval of the paused clip. The
    // jump clock seeks both knees and the board with the same phase.
    const catchPose=[.75,stance[0],catchHeight,stance[2],stance[3]];
    for(const [id,start] of starts)for(const [t,x,y,z,yaw] of [
      [0,...stance],...tricks[id][side],catchPose,[.85,...stance],
    ]){
      // Bend the knee toward the toes without stretching either leg.
      const ankle=new T.Vector3(x,base+y,z);
      const axis=ankle.clone().sub(hip),d=axis.length();
      const along=(d*d+a*a-b*b)/(2*d);
      axis.normalize();
      const turn=new T.Quaternion().setFromAxisAngle(up,yaw);
      const pole=new T.Vector3(0,0,1).applyQuaternion(turn).projectOnPlane(axis).normalize();
      const knee=hip.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      function aim(bone,direction){
        const q=orientation(bone).premultiply(turn);
        return new T.Quaternion().setFromUnitVectors(up.clone().applyQuaternion(q),direction.normalize()).multiply(q);
      }
      const upper=aim(thigh,knee.clone().sub(hip)),lower=aim(shin,ankle.sub(knee));
      times.push(start+t);
      upperKeys.push(...orientation(hips).invert().multiply(upper).toArray());
      lowerKeys.push(...upper.invert().multiply(lower).toArray());
      footKeys.push(...lower.invert().multiply(turn).multiply(orientation(foot)).toArray());
    }
    for(const [bone,values] of [[thigh,upperKeys],[shin,lowerKeys],[foot,footKeys]])
      tracks.push(new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,values));
  }
  leg('Left',[.04,0,.18,-.65],.10);
  leg('Right',[-.01,0,-.21,-1.24],.12);
  return new T.AnimationClip('SkateLegs',starts.size,tracks);
}

// Hip travel in metres, then backwards tilt, thigh lift, knee bend, arm
// spread and reach in radians. The legs kick up just as the back hits.
function knockdownClip(root){
  const times= [   0,  .09,  .18,  .32,  .43, landTime,  .57,  .69,  .76];
  const up=    [.660, .600, .685, .620, .490,     .375, .428, .386, .386];
  const back=  [   0,  .06,  .19,  .39,  .55,      .62,  .66,  .68,  .68];
  const tilt=  [   0,  .22,  .35,  .72, 1.19,     1.67, 1.52, 1.69, 1.69];
  const thigh= [   0,  .55,  .47,  .94, 1.41,     1.90, 1.97, 1.29, 1.29];
  const bend=  [   0,  .99,  .65, 1.08, 1.02,      .78,  .62,  .56,  .56];
  const spread=[   0,  .49,  .97, 1.18,  .96,      .60,  .48,  .48,  .44];
  const reach= [   0,  .20,  .56,  .74,  .45,     -.25, -.04, -.45, -.48];
  const nod=   [   0, -.18,    0,    0,  .19,     -.10,  .06,    0,    0];
  // Root maps local Y to forward and Z to up. Author rotations in the
  // model's axes, then convert each one through its parent's bind pose.
  const tracks=[new T.VectorKeyframeTrack('Hips.position',times,up.flatMap((y,i)=>[0,-back[i],y]))];
  function joint(name,angles){
    const bone=root.getObjectByName(name);
    const parent=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
    const bind=bone.getWorldQuaternion(new T.Quaternion());
    const keys=times.flatMap((_,i)=>{
      const q=new T.Quaternion().setFromEuler(new T.Euler(...angles(i),'YXZ'));
      return q.premultiply(parent).multiply(bind).toArray();
    });
    tracks.push(new T.QuaternionKeyframeTrack(name+'.quaternion',times,keys));
  }
  joint('Hips',i=>[-tilt[i],0,0]);
  joint('Head',i=>[nod[i],0,0]);
  for(const [side,k] of [['Left',1],['Right',-1]]){
    joint(side+'UpperLeg',i=>[tilt[i]-thigh[i],0,k*bend[i]*.19]);
    joint(side+'LowerLeg',i=>[bend[i],0,0]);
    joint(side+'UpperArm',i=>[0,-k*reach[i],k*spread[i]]);
    joint(side+'ForeArm',i=>[0,-k*reach[i]*.54,0]);
  }
  return new T.AnimationClip('Knockdown',-1,tracks);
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
  const down=mixer.clipAction(knockdownClip(root)).setLoop(T.LoopOnce,1);
  down.clampWhenFinished=true;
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
    // Distinguish a Q hip check from a counter triggered by bear contact.
    if(s.repelTime>lastRepel)counter=s.impacts!==lastImpacts;
    lastRepel=s.repelTime;
    lastImpacts=s.impacts;
    let action,phase;
    if(s.defeat&&!s.hp){
      action=down;
      phase=s.defeat.elapsed/down.getClip().duration;
    }else if(s.driving)action=clips.Idle;
    else if(s.repelTime>0&&!counter&&!s.flip){
      action=clips.Bump;
      phase=1-s.repelTime/.72;
    }else if(s.skating&&(!s.swing||!s.axe||s.carrying))action=idle;
    else if(s.swing>0&&s.axe!==0){
      action=s.skating?chop:clips.Chop;
      const p=1-s.swing/(s.snapTime?glove.duration:s.stroke?.duration||s.swingDuration||.32);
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
    }else if(s.air>0&&!s.onRock&&!s.onBed){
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
      if(active===down){
        mixer.stopAllAction();active=null;
      }else if(skating&&!wasSkating){
        mixer.stopAllAction();active=null;
        legs.reset().play();legs.paused=true;
      }else if(!skating&&wasSkating)legs.fadeOut(.09);
      action.reset().play();
      if(active)action.crossFadeFrom(active,action===clips.Chop||action===chop ? .045 : .09,false);
      active=action;
    }
    if(skating){
      const id=s.trick?.id;
      legs.time=id==='backflip'?0:(starts.get(id)??0)+(s.flip||0);
    }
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
      if(repelMode(state.jeans)===1){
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
