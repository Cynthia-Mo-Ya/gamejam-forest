import * as T from '../../vendor/three.module.min.js';
import {sawReleaseTime} from '../../../packages/gameplay/harvest.ts';
import {glove} from '../../../packages/gameplay/snap.ts';
import {denimRig} from './denim.js';
import {landTime,wakeTiming} from '../../../packages/gameplay/defeat.js';
import {rescueApex,rescueDive,rescueDuration,rescueImpact,rescueSquash} from '../../../packages/gameplay/rescue.ts';
import {rescueSoul} from './rescue-soul.js';
import {denimEffects} from './denim-effects.js';
import {repelSkill,denimPose} from '../../../packages/gameplay/denim-action.js';
import {reactions} from '../../../packages/physics/player-combat.js';
import {waterShakeRig} from './water-shake-view.js';
import {disableSkinCulling} from './copy-skin.js';

// Rotate about a horizontal axis perpendicular to the shove, irrespective
// of which way the avatar was looking. Keep the torso above the ground.
const fallAxis=new T.Vector3();
export function poseImpact(root,hit){
  if(!hit||!Object.hasOwn(reactions,hit.kind))return 0;
  const {duration,tilt}=reactions[hit.kind];
  const fall=T.MathUtils.smoothstep(duration-hit.left,0,duration*.32);
  const rise=T.MathUtils.smoothstep(hit.left,0,duration*.36);
  const angle=tilt*fall*rise,lean=Math.sin(angle);
  // A short shove is absorbed by the spine and knees. Keep the camera
  // response without tipping the supporting foot (or the board).
  if(hit.kind==='push')return lean;
  fallAxis.set(Math.sin(hit.yaw),0,-Math.cos(hit.yaw));
  root.rotateOnWorldAxis(fallAxis,angle);
  root.position.x-=.5*lean*Math.cos(hit.yaw);
  root.position.z-=.5*lean*Math.sin(hit.yaw);
  // Settle onto the back or shoulder, then bring the feet underneath
  // the hips as the torso rises.
  root.position.y+=hit.kind==='log'?.39*lean*lean:
    .34*lean*lean-.78*lean*rise*(1-rise);
  return lean;
}

function fallSlope(s,g){
  if(s.onBed||s.onRock)return 0;
  return Math.atan2(g(s.x-1.4*Math.cos(s.yaw),s.y-1.4*Math.sin(s.yaw))-g(s.x,s.y),1.4);
}

export function poseDefeat(root,shadow,s,g){
  const settle=T.MathUtils.smoothstep(s.defeat.elapsed,0,landTime*1.08);
  const slope=fallSlope(s,g);
  root.rotateX(slope*settle);
  shadow.rotateY(slope);
  shadow.translateX(-.88*settle);
  shadow.scale.x+=.23*settle;
  return settle;
}

// Aim just below the chest joint to keep the downed player's face visible.
// Move only the rendered rig so takeoff and landing share the same footing.
export function poseRescue(root,s,g){
  const r=s.rescue,t=r.elapsed;
  const weight=T.MathUtils.smoothstep(t,.16,rescueApex)*(1-T.MathUtils.smoothstep(t-rescueImpact,.41,.97));
  const chest=.82,slope=r.air>0?0:fallSlope(r,g),reach=chest*Math.cos(slope);
  const yaw=r.yaw-s.yaw;
  root.position.x=T.MathUtils.lerp(root.position.x,r.x-96-reach*Math.cos(r.yaw),weight);
  root.position.z=T.MathUtils.lerp(root.position.z,r.y-64-reach*Math.sin(r.yaw),weight);
  root.position.y=T.MathUtils.lerp(root.position.y,g(r.x,r.y)+(r.air||0)-.05+chest*Math.sin(slope),weight);
  root.rotation.set(slope*weight,Math.PI/2-s.yaw-weight*Math.atan2(Math.sin(yaw),Math.cos(yaw)),0,'YXZ');
}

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
const prone=landTime*1.52;
function knockdownClip(root){
  // Only the rescue compression samples the final pose, kicking the
  // feet up and lifting the hands with the weight on the chest.
  const times=[0,.18,.36,.64,.86,1,1.14,1.38,1.52].map(t=>t*landTime);
  times.push(prone+1);
  const up=    [.660, .600, .685, .620, .490,     .375, .428, .386, .386, .386];
  const back=  [   0,  .06,  .19,  .39,  .55,      .62,  .66,  .68,  .68,  .68];
  const tilt=  [   0,  .22,  .35,  .72, 1.19,     1.67, 1.52, 1.69, 1.69, 1.69];
  const thigh= [   0,  .55,  .47,  .94, 1.41,     1.90, 1.97, 1.29, 1.29, 2.14];
  const bend=  [   0,  .99,  .65, 1.08, 1.02,      .78,  .62,  .56,  .56,  .32];
  const spread=[   0,  .49,  .97, 1.18,  .96,      .60,  .48,  .48,  .44,  .18];
  const reach= [   0,  .20,  .56,  .74,  .45,     -.25, -.04, -.45, -.48,  .33];
  const nod=   [   0, -.18,    0,    0,  .19,     -.10,  .06,    0,    0,  .10];
  return bodyClip(root,'Knockdown',{times,up,back,tilt,thigh,bend,spread,reach,nod});
}

// Lift the head off the pillow first. Fold at the hips, swing the legs
// over the edge and push off with both hands before unfolding to land.
function wakeClip(root){
  const {rise,seated,push,land,ready}=wakeTiming;
  const times=[0,rise,.62,.92,seated,push,push+.06,push+.17,land-.10,land,land+.06,land+.12,ready];
  const up=    [ .364, .364, .256, .112, .123, .184, .318, .540, .658, .603, .559, .637, .660];
  const back=Array(times.length).fill(0);
  const tilt=  [ 1.30, 1.29,  .86,  .15, -.12, -.30, -.28, -.06,  .02, -.16, -.23, -.12,    0];
  const thigh= [ 1.32, 1.36, 1.99, 1.92, 1.51, 1.42, 1.23, 1.05,  .46,  .44,  .60,  .30,    0];
  const bend=  [  .31,  .36,  .82,  .67, 1.19, 1.32, 1.42, 1.59,  .84,  .88, 1.16,  .58,    0];
  const spread=[  .30,  .24,  .39,  .28, -.16, -.12,  .10,  .87,  .72,  .14,  .21,  .15,  .09];
  const reach= [ -.22,  .18,  .64,  .16, -.42, -.52, -.54, -.10,  .36,  .40,  .48,  .26,  .03];
  const nod=   [  .08,  .35,  .42,  .24,  .12, -.03, -.06,  .12,  .21,  .05,  .16,  .08,    0];
  return bodyClip(root,'Wake',{times,up,back,tilt,thigh,bend,spread,reach,nod});
}

// Feet tuck on the way up and swing forward during the hang. The seat
// barely drifts at the apex, then accelerates through the last two keys.
function rescueClip(root){
  const apex=rescueApex,dive=rescueDive,hit=rescueImpact;
  const times= [   0,  .16,  .27,  .40, apex, (apex+dive)/2, dive, hit-.10, hit-.05,
    hit,hit+.07,hit+.22,hit+.41,hit+.53,hit+.67,hit+.84,hit+.97,rescueDuration];
  const up=    [.660, .435, 1.27, 1.94, 2.16, 2.21, 2.15, 1.98, 1.56, .760, .760, .760, .760, 1.27, 1.47, 1.11, .505, .660]
    .map((y,i)=>y-.23*rescueSquash(times[i]));
  const back=  [   0,  .12,  .04,    0,    0,    0,    0,    0,    0,    0,    0,    0,    0,  .01,  .03,  .06,  .07,    0];
  const tilt=  [   0, -.42, -.21,  .04,  .17,  .35,  .44,  .48,  .50,  .46,  .55,  .50,  .38,  .22, -.10, -.22, -.31,    0];
  const thigh= [   0, 1.03,  .82, 1.42, 1.81, 2.08, 2.27, 2.28, 2.20, 2.12, 2.29, 2.20, 2.04, 1.82, 1.19,  .85,  .71,    0];
  const bend=  [   0, 1.77, 1.26, 1.13,  .86,  .45,  .19,  .13,  .13,  .18,  .17,  .13,  .15,  .44, 1.24, 1.08, 1.42,    0];
  const spread=[   0,  .14, 1.04, 1.93, 2.21, 2.03, 1.75, 1.65, 1.54, 1.20, 1.27, 1.23, 1.26, 1.96, 1.58,  .97,  .34,    0];
  const reach= [   0, -.75,  .41,  .18,  .25,  .46,  .77,  .88,  .97, 1.13, 1.21, 1.25, 1.20,  .35,  .11,  .04,  .65,    0];
  const nod=   [   0,  .16, -.03,  .22,  .36,  .43,  .38,  .33,  .28,  .28,  .26,  .22,  .17,  .03, -.14, -.15,  .26,    0];
  return bodyClip(root,'Rescue',{times,up,back,tilt,thigh,bend,spread,reach,nod});
}

function bodyClip(root,name,{times,up,back,tilt,thigh,bend,spread,reach,nod,splay}){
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
    joint(side+'UpperLeg',i=>[tilt[i]-thigh[i],0,k*(splay?.[i]??bend[i]*.19)]);
    joint(side+'LowerLeg',i=>[bend[i],0,0]);
    joint(side+'UpperArm',i=>[0,-k*reach[i],k*spread[i]]);
    joint(side+'ForeArm',i=>[0,-k*reach[i]*.54,0]);
  }
  return new T.AnimationClip(name,-1,tracks);
}

// Handlebars, wheel, cab passenger, then scooter pillion. Tuck the
// pillion's feet onto the low inner rails, clear of a full load.
function ridingClip(root){
  const times=[0,1,2,3];
  const clip=bodyClip(root,'Rider',{
    times,up:[.66,.66,.66,.66],back:[0,0,0,0],tilt:[-.21,-.09,.05,.05],
    thigh:[1.43,1.46,1.48,1.52],bend:[1.22,1.22,1.62,1.66],splay:[.07,.23,.77,.42],
    spread:[0,0,0,0],reach:[0,0,0,0],nod:[-.17,-.07,.04,.04],
  });
  for(const side of ['Left','Right']){
    clip.tracks.push(new T.VectorKeyframeTrack(side+'LowerLeg.scale',times,[1,1.75,1, 1,1,1, 1,1,1, 1,1,1]));
  }
  return clip;
}

// Sampled on top of the idle or skate stance. Keep the displacement in the
// simulation, so a collision with a nearby wall also stops the rendered rig.
function recoilRig(root){
  const hips=root.getObjectByName('Hips'),base=hips.position.clone();
  const rotations=[];
  function joint(name){
    const bone=root.getObjectByName(name);
    rotations.push([bone,bone.quaternion.clone()]);
    return bone;
  }
  const spine=joint('Spine'),chest=joint('Chest'),head=joint('Head');
  const legs=['Left','Right'].map((name,i)=>{
    const upper=joint(name+'UpperLeg'),lower=joint(name+'LowerLeg'),foot=joint(name+'Foot');
    return {side:i?-1:1,upper,lower,foot,ankle:foot.getWorldPosition(new T.Vector3()).y,
      level:foot.getWorldQuaternion(new T.Quaternion())};
  });
  const axis=new T.Vector3(),dir=new T.Vector3(),p=new T.Vector3(),q=new T.Quaternion();
  const motion={};
  let posed=false;
  function restore(){
    if(!posed)return;
    for(const [bone,rotation] of rotations)bone.quaternion.copy(rotation);
    hips.position.copy(base);
    posed=false;
  }
  function fall(elapsed,left,travel){
    // Keep the staggered kicks on the replicated clock, even when the
    // first packet a spectator sees is already halfway through the flight.
    const ease=T.MathUtils.smoothstep;
    const flight=elapsed/travel;
    const kick=ease(elapsed,0,.105)*(1-ease(flight,.55,1.04));
    const lag=ease(flight,.12,.52)*(1-ease(flight,.73,1.12));
    const land=ease(flight,.78,1)*ease(left,0,.27);
    const brace=ease(left,0,.19)*(1-ease(left,.19,.32));
    const scissor=Math.sin(flight*2*Math.PI)*kick;
    const lean=.48*kick-.68*lag-.13*land-.43*brace;
    spine.quaternion.premultiply(q.setFromAxisAngle(axis,.65*lean));
    chest.quaternion.premultiply(q.setFromAxisAngle(axis,.35*lean));
    head.quaternion.premultiply(q.setFromAxisAngle(axis,.16*kick-.27*lag-.19*brace));
    chest.rotateY(.22*scissor);
    for(const {side,upper,lower,foot} of legs){
      const lead=side*(1-2*ease(dir.x,.05,.3));
      const cycle=lead*scissor;
      const bend=.92*kick+.52*cycle+(.47+.19*lead)*land+.62*brace;
      const swing=.64*kick-.48*cycle+.13*land;
      upper.rotateX(-.5*bend+dir.z*swing);
      upper.rotateZ(dir.x*swing*.68-side*(.31*kick+.13*land));
      lower.rotateX(bend);
      foot.rotateX(-.32*bend+.24*cycle);
    }
    motion.kick=kick;motion.lag=lag;motion.land=land;
    motion.scissor=scissor;motion.lean=lean;motion.lift=0;
    return motion;
  }
  function pose(hit,s){
    if(!hit)return null;
    for(const [bone,rotation] of rotations)rotation.copy(bone.quaternion);
    base.copy(hips.position);
    posed=true;
    // The root already includes the rider's yaw and the slope of the deck.
    dir.set(Math.cos(hit.yaw),0,Math.sin(hit.yaw)).applyQuaternion(q.copy(root.quaternion).invert());
    dir.y=0;dir.normalize();
    motion.x=dir.x;motion.z=dir.z;
    // The bind pose has local X and Z opposite to the model's axes.
    axis.set(-dir.z,0,dir.x);
    const {duration,travel,distance,lift}=reactions[hit.kind]??hit;
    const ease=T.MathUtils.smoothstep,elapsed=duration-hit.left;
    motion.falling=lift>0;
    if(motion.falling)return fall(elapsed,hit.left,travel);
    // The step lands at the end of the physical shove. A heavier attack
    // gets a longer airborne beat without slowing the recovery controls.
    const t=travel===duration?elapsed/duration:
      elapsed<travel?.5*elapsed/travel:1-.5*hit.left/(duration-travel);
    const force=ease(distance,1.4,3);
    const kick=ease(t,0,.19)*(1-ease(t,.24,.62));
    const land=ease(t,.33,.58)*(1-ease(t,.63,1));
    const lag=ease(t,.06,.28)*(1-ease(t,.31,.72));
    const lean=((.59+.14*force)*kick-.24*land)*(s.carrying?.57:s.skating?.78:1);
    spine.quaternion.premultiply(q.setFromAxisAngle(axis,.68*lean));
    chest.quaternion.premultiply(q.setFromAxisAngle(axis,.32*lean));
    head.quaternion.premultiply(q.setFromAxisAngle(axis,.18*lag-.12*land));
    if(!s.skating){
      // The foot opposite the impact swings free. The other foot catches
      // the body and both knees flex to absorb the landing.
      let clearance=Infinity;
      const rightKick=ease(dir.x,.05,.30);
      for(const {side,upper,lower,foot,ankle,level} of legs){
        const free=side<0?rightKick:1-rightKick;
        const bend=(.52+.16*free)*kick+(1.04-.29*free)*land;
        const swing=(.83*free-.18)*kick+(.21*free-.12)*land;
        upper.rotateX(-.5*bend+dir.z*swing);
        upper.rotateZ(dir.x*swing*.74-side*.11*(kick+land));
        lower.rotateX(bend);
        // Keep the soles level as the knees bend, then pitch the free toe.
        foot.quaternion.copy(lower.getWorldQuaternion(q)).invert().multiply(root.quaternion).multiply(level);
        foot.rotateX(.22*free*kick);
        const y=root.worldToLocal(foot.getWorldPosition(p)).y;
        clearance=Math.min(clearance,y-ankle);
      }
      const weight=ease(t,0,.13)*(1-ease(t,.75,1));
      hips.position.z+=(.055+.048*force)*kick-clearance*weight;
    }
    // The arm solver consumes this same phase after sampling the shoulders.
    motion.kick=kick;motion.land=land;motion.lag=lag;
    motion.lean=lean;motion.lift=hips.position.z-base.z;
    return motion;
  }
  return {pose,restore};
}

// One player per world. Keep the mesh, skin, and sockets in the same hierarchy.
// The authored GLB faces +Z, has its origin between the feet, and is in metres.
export function logger({scene:root,animations},camera,baked={}){
  const body=root.getObjectByName('DoudouBody');
  const grip=root.getObjectByName('RightGrip');
  body.castShadow=body.receiveShadow=true;
  disableSkinCulling(body);
  const mixer=new T.AnimationMixer(root);
  const clips=Object.fromEntries(animations.map(c=>[c.name,mixer.clipAction(c)]));
  // Copies of the same bind pose can share immutable tracks. Every actor
  // still owns a mixer and its own playback clocks, actions and bindings.
  const legs=mixer.clipAction(baked.legs??=skateLegs(root));
  const down=mixer.clipAction(baked.down??=knockdownClip(root)).setLoop(T.LoopOnce,1);
  const wake=mixer.clipAction(baked.wake??=wakeClip(root)).setLoop(T.LoopOnce,1);
  const sit=mixer.clipAction(baked.sit??=rescueClip(root)).setLoop(T.LoopOnce,1);
  const ride=mixer.clipAction(baked.ride??=ridingClip(root)).setLoop(T.LoopOnce,1);
  down.clampWhenFinished=wake.clampWhenFinished=sit.clampWhenFinished=ride.clampWhenFinished=true;
  // The torso can cut and recover while the stance or flip keeps playing.
  function upperBody(action){
    const clip=action.getClip();
    const upper=clip.tracks.filter(t=>!/^Hips\.|(Leg|Foot)\./.test(t.name));
    return mixer.clipAction(new T.AnimationClip('Skate'+clip.name,clip.duration,upper));
  }
  const idle=upperBody(clips.Idle),chop=upperBody(clips.Chop);
  const denim=denimEffects(root);
  const jeans=denimRig(root);
  const recoil=recoilRig(root);
  const shake=waterShakeRig(root);
  const head=root.getObjectByName('Head'),neck=new T.Quaternion(),eye=new T.Vector3();
  let active,soul,turned=false,lastRepel=0,lastImpacts=0,counter=false;
  function animate(dt,s,speed){
    body.userData.updateExpression?.(s);
    // Distinguish a first-skill hip check from a counter triggered by contact.
    if(s.repelTime>lastRepel)counter=s.impacts!==lastImpacts;
    lastRepel=s.repelTime;
    lastImpacts=s.impacts;
    let action,phase,squash=0;
    const rescueTime=s.defeat?.rescuer?.elapsed;
    if(rescueTime!=null&&!soul)soul=rescueSoul(root);
    soul?.(rescueTime);
    const skill=repelSkill(s);
    let hit=null;
    if(!s.defeat&&!s.rescue&&!s.passenger&&!s.driving&&!s.rideHome&&!s.mapOpen){
      if(s.reaction){
        if(reactions[s.reaction.kind]?.distance>0)hit=s.reaction;
      }else if(s.bearRecoil?.left>0&&s.thirdPerson!==false&&!s.repelTime&&!s.swing&&!s.dodge&&!s.flip){
        hit=s.bearRecoil;
      }
    }
    if(s.defeat&&!s.hp){
      action=down;
      squash=rescueSquash(rescueTime);
      phase=(Math.min(prone,s.defeat.elapsed)+Math.max(0,squash))/down.getClip().duration;
    }else if(s.defeat?.wake!=null){
      action=wake;
      phase=s.defeat.wake/wakeTiming.ready;
    }else if(s.rescue){
      action=sit;
      phase=s.rescue.elapsed/rescueDuration;
    }else if(!s.rideHome&&(s.passenger||s.driving&&s.truck)){
      action=ride;
      const frame=s.passenger?((s.passengerTruck??s.truck)?.ride===3?3:2):(s.truck.ride<5?0:1);
      phase=frame/ride.getClip().duration;
    }else if(hit)action=s.skating?idle:clips.Idle;
    else if(s.driving||s.reaction)action=clips.Idle;
    else if(s.repelTime>0&&!counter&&!s.flip){
      action=clips.Bump;
      if(skill>=2){
        const {bend,kick,t}=denimPose(s);
        phase=bend*.51+.054*kick+(t>.45?.49*(1-bend):0);
      }else phase=1-s.repelTime/.72;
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
      if(active===down||action===wake||active===ride||action===ride||skating&&!wasSkating){
        mixer.stopAllAction();active=null;
        if(skating){legs.reset().play();legs.paused=true}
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
    recoil.restore();
    shake.restore();
    denim.restore();
    if(turned){head.quaternion.copy(neck);turned=false}
    mixer.update(dt);
    // Turn slightly into profile on either side of the action. Use a
    // fresh copy of the sampled pose even when the clip is held still.
    const sitTime=s.rescue?.elapsed??rescueTime;
    if(camera&&(action===down||sitTime>.3&&sitTime<rescueImpact+.61)){
      // Let the head roll toward the lens as the shoulders hit the ground.
      const weight=action===down
        ?T.MathUtils.smoothstep(s.defeat.elapsed,.16,landTime+.08)
        :T.MathUtils.smoothstep(sitTime,.3,rescueApex+.08)*(1-T.MathUtils.smoothstep(sitTime-rescueImpact,.27,.61));
      const side=root.worldToLocal(eye.copy(camera.position)).normalize().x;
      neck.copy(head.quaternion);
      if(action===down)head.rotateX(-.16*weight);
      head.rotateY((action===down?.94:.68)*weight*side);
      turned=true;
    }
    denim.pose(s);jeans(s,squash);
    shake.pose(s);
    return recoil.pose(hit,s);
  }
  return {root,grip,color:body.material.color,animate};
}
