import type {Actor,ActorPose,RecoilPose} from './actor-pose.ts';
import type {paperMotion} from '../map/paper.ts';
import {bodyRanges} from './copy-skin.ts';
import {arm,seatedHands} from './arm-rig.ts';
import {part} from '../model.ts';
import * as T from '../../vendor/three.module.min.js';
import {createHandPoses} from './hands.ts';
import {palmPoint,shoulderSide,gripOffset} from '../../../packages/gameplay/carry.ts';
import {glove} from '../../../packages/gameplay/snap.ts';
import {leanRoom} from '../../../packages/gameplay/bear-body.ts';
export {seatRider} from './arm-rig.ts';

type Joint=ReturnType<typeof arm>;
type Paper=ReturnType<ReturnType<typeof paperMotion>>;

const Y=new T.Vector3(0,1,0);

// Left and right wrist targets at takeoff and recovery, in the rider's
// frame. A carried log always keeps the right hand on the bark.
const balancePoses:Record<string,[number[],number[]]>={
  kick:    [[.56,1.21,-.14, -.51,.89,.18],[.62,1.02,.10, -.55,1.09,-.11]],
  heel:    [[.52,.9,.20, -.47,1.27,-.07],[.56,1.24,.03, -.53,.90,-.16]],
  shove:   [[.47,1.04,.26, -.48,1.10,-.20],[.46,1.15,-.28, -.43,1.01,.25]],
  tre:     [[.44,1.32,-.08, -.54,.91,.16],[.56,.88,.17, -.46,1.26,-.08]],
  dolphin: [[.44,1.28,.16, -.44,1.24,.13],[.48,1.13,-.29, -.47,1.09,-.23]],
  casper:  [[.56,1.02,-.23, -.50,.97,.22],[.47,1.27,.17, -.50,1.20,-.13]],
  backflip:[[.44,1.33,.07, -.43,1.29,.07],[.45,.92,.22, -.46,.93,.21]],
};

// Lean over the feet as the gaze drops. The wrists follow the same pivot
// in both views, so looking down never brings the elbows up to the reticle.
export function viewLean(pitch:number,s?:Pick<ActorPose,'x'|'y'|'yaw'|'bears'|'driving'>){
  const reach=.605*T.MathUtils.smoothstep(-pitch,.28,1.52);
  return s?.bears?reach*leanRoom(s,s.yaw,reach,.05):reach;
}

export function createArms(player:Actor,toolModels:T.Object3D,remote=false){
  // The renderer can already have patched the imported material by now.
  const {root,body,color}=player;
  const ranges=bodyRanges(body);
  const left=arm(root,-1),right=arm(root,1);
  const frame=Object.assign(new T.Group(),{aspect:1});frame.name='HandPoses';root.add(frame);
  const pose=createHandPoses(frame,color,toolModels,.68);
  const target=new T.Vector3(),fingers=new T.Vector3(),inverseRoot=new T.Quaternion();
  const aimFrame=new T.Quaternion(),start=new T.Vector3(),end=new T.Vector3();
  const restWrist=new T.Vector3();
  const spine=part(root,'Spine'),untwisted=new T.Quaternion();
  let twisted=false;
  seatedHands.set(root,(cart,passenger,x,y,z,span)=>{
    if(body.userData.cabFill&&cart.userData.ride>=5)body.userData.cabFill.value=.28;
    for(const side of [-1,1]){
      const joint=side===1?right:left;
      if(passenger){
        // Relax the hands beside the knees, clear of the other rider.
        joint.solve(root.localToWorld(target.set(-side*.32,.77,.20)),null,false);
      }else{
        cart.localToWorld(target.set(x,y,z+side*span));
        fingers.set(0,0,1);
        target.addScaledVector(end.copy(fingers).applyQuaternion(root.quaternion),-joint.grip*root.scale.x);
        joint.solve(target,fingers);
      }
    }
  });
  function readMap({paper,reach,take,twist,gripL,gripR,hold,lower}:NonNullable<Paper>){
    // Turn the right shoulder back, then untwist as the left hand meets
    // the folded edge. Always derive the reach from this frame's wrist.
    if(twist>0){
      untwisted.copy(spine.quaternion);twisted=true;
      spine.rotateY(-.42*twist);spine.rotateX(-.18*twist);
    }
    inverseRoot.copy(root.quaternion).invert();
    for(const side of [-1,1]){
      const joint=side===1?right:left,weight=side===1?reach:take;
      if(!weight)continue;
      joint.hand.getWorldPosition(restWrist);
      target.set(side*(side===1?gripR:gripL),T.MathUtils.lerp(.075,-.32-.085*lower,hold),.012-.016*lower);
      paper.localToWorld(target);
      fingers.set(-side*.23,1,-.24).transformDirection(paper.matrixWorld);
      fingers.applyQuaternion(inverseRoot);
      if(side===1){
        fingers.lerp(start.set(.7,-.4,-.54),1-hold).normalize();
        target.lerp(root.localToWorld(start.set(-.28,.856,-.345)),1-T.MathUtils.smoothstep(reach,0,1));
      }
      target.addScaledVector(end.copy(fingers).applyQuaternion(root.quaternion),-gripOffset);
      target.lerp(restWrist,1-weight);
      joint.solve(target,fingers);
    }
  }
  let lowered=0,raised=0;
  function follow(joint:Joint,mitten:T.Object3D,weight:number){
    if(mitten.children[0] instanceof T.Mesh&&mitten.children[0].morphTargetInfluences)target.set(.021,-.165,0);
    else target.set(.136,-.112,.117);
    mitten.localToWorld(target);
    if(weight<1&&mitten.parent){
      // Blend the punching hand into the actual walk/idle wrist. Moving
      // both the mesh and its IK target avoids a jump at the handoff.
      joint.hand.getWorldPosition(restWrist);
      mitten.parent.worldToLocal(restWrist);
      mitten.parent.worldToLocal(target);
      restWrist.sub(target).multiplyScalar(1-weight);
      mitten.position.add(restWrist);
      mitten.parent.localToWorld(target.add(restWrist));
    }
    joint.solve(target);
  }
  function balance(s:ActorPose,joint:Joint,x:number,y:number,z:number){
    target.set(x,y,z);
    const t=s.flip??0;
    if(t>0&&t<.85){
      const [from,to]=balancePoses[s.trick?.id??'kick']??balancePoses.kick;
      const i=joint===left?0:3;
      const sweep=T.MathUtils.smoothstep(t,.23,.63);
      const weight=T.MathUtils.smoothstep(t,0,.24)*(1-T.MathUtils.smoothstep(t,.63,.85));
      start.fromArray(from,i).lerp(end.fromArray(to,i),sweep);
      target.lerp(start,weight);
    }
    joint.solve(root.localToWorld(target),null,false);
  }
  // Let the wrists trail the shoulders, then sweep them back to catch
  // balance. Use the same solver as carrying, without stretching either arm.
  function brace(joint:Joint,side:number,{x,z,kick,land,lag,falling,scissor}:RecoilPose){
    const weight=Math.min(1,kick+land+lag);
    const swing=.17*land-.19*lag;
    const sweep=falling?side*.19*scissor:0;
    // On a sideways fall the lower arm folds along the body instead
    // of reaching straight through the floor.
    const tuck=falling?Math.max(0,side*x)*land:0;
    joint.upper.getWorldPosition(target);
    start.set(side*(.18+.08*kick-.36*tuck)+x*swing,.10*kick-.14*land+.05*side*lag+sweep,
      z*swing+.045*side*lag+.20*tuck).applyQuaternion(root.quaternion);
    target.add(start).lerp(joint.hand.getWorldPosition(restWrist),1-weight);
    joint.solve(target,null,false);
  }
  function update(dt:number,s:ActorPose,speed:number,bob:number,time:number,aspect:number,paper:Paper,heldMesh?:T.Object3D|null){
    if(body.userData.cabFill)body.userData.cabFill.value=0;
    root.scale.setScalar(1);
    left.restore();right.restore();
    if(twisted){spine.quaternion.copy(untwisted);twisted=false}
    const recoil=!s.mapPaused&&player.animate(dt,s,speed);
    if(s.driving||s.passenger||s.rescue||s.defeat&&(!s.hp||s.defeat.wake!=null)){
      raised=lowered=0;
      ranges(false);
      pose(s,0,0,time,false);
      return;
    }
    const holding=!!s.carrying;
    // The original Walk / Run / Idle clips already animate both arms.
    // Lower the equipment, then give the whole skeleton back to the mixer.
    const rest=!s.approach&&!s.swing&&!holding&&!s.driving&&!s.repelTime;
    const bare=(remote||s.thirdPerson)&&!s.axe;
    const duration=s.stroke?.duration||s.swingDuration||.32;
    const remaining=s.swing||0;
    const continuing=s.heldTree!=null&&s.heldTree>=0&&!s.stopCut&&!s.trees?.[s.heldTree]?.cut;
    if(bare){
      // Rise into the jab, then lower during its return, not after a
      // separate idle delay. Keep the guard between consecutive punches.
      const rise=T.MathUtils.smoothstep(duration-remaining,0,.09);
      const fall=T.MathUtils.smoothstep(remaining,0,.10);
      const previous=T.MathUtils.smoothstep(s.previousPunch||0,0,.10);
      const guard=continuing?raised:Math.max(0,raised-dt/.085);
      const blend=Math.min(1,rise*fall+previous);
      raised=holding||s.driving||s.repelTime||s.mapOpen?0:Math.max(blend,guard);
    }else raised=0;
    const balancing=s.skating&&rest&&!s.axe&&(bare?!raised:!s.toolTime);
    const glovePunch=(remote||s.thirdPerson)&&s.axe===glove.level&&s.swingTool===glove.level;
    const relax=rest&&!balancing?(glovePunch&&!continuing?Math.min(1,lowered+dt/.09)
      :T.MathUtils.smoothstep(s.toolIdle??0,2,2.26)):0;
    lowered=holding||s.driving||s.repelTime?0:Math.max(relax,lowered-dt/.10);
    const throwTime=s.throwTime??0;
    const throwing=throwTime>0&&rest&&!recoil&&!s.reaction&&!s.mapOpen&&!s.flip;
    const active=!throwing&&!s.reaction&&!balancing&&!s.mapOpen&&!paper&&(bare?raised>0&&!recoil:lowered<1)&&!s.driving&&!s.repelTime&&!holding;
    ranges(active);
    const swing=Math.sin(Math.min(1,remaining/duration)*Math.PI);
    frame.aspect=aspect;
    const pitch=s.pitch||0;
    const tilt=pitch<0?pitch:Math.min(pitch,.5)*.68;
    frame.position.set(0,(s.skating?1.31:1.36)+.024*bob,viewLean(pitch,s));
    const drop=bare?0:lowered;
    frame.position.z*=1-drop;
    frame.position.y-=.13*drop;
    frame.rotation.set(T.MathUtils.lerp(tilt,-.94,drop),Math.PI,0,'YXZ');
    if(recoil&&active){
      // Turn the tool about the same hinge as the chest. Pull the grips
      // towards the shoulders instead of lengthening the forearms.
      aimFrame.setFromAxisAngle(start.set(recoil.z,0,-recoil.x),recoil.lean);
      frame.position.y-=.85;
      frame.position.z-=.10*recoil.lag;
      frame.position.applyQuaternion(aimFrame);
      frame.position.y+=.85+recoil.lift;
      frame.quaternion.premultiply(aimFrame);
    }
    if(active&&s.skating&&s.yaw!=null){
      // Match the camera ray even when carving or crossing a slope.
      aimFrame.setFromAxisAngle(Y,Math.PI/2-s.yaw).premultiply(inverseRoot.copy(root.quaternion).invert());
      frame.position.applyQuaternion(aimFrame);
      frame.quaternion.premultiply(aimFrame);
    }
    const hands=pose(s,swing,bob,time,active);
    if(recoil&&!active&&!paper){
      brace(left,1,recoil);
      if(!holding)brace(right,-1,recoil);
    }
    if(paper){
      readMap(paper);
    }else if(throwing){
      // Follow the departing log with the right palm. Ease both wrists
      // back to this frame's walking pose without extending the bones.
      const push=T.MathUtils.smoothstep(.36-throwTime,0,.095);
      const weight=T.MathUtils.smoothstep(throwTime,0,.24);
      untwisted.copy(spine.quaternion);twisted=true;
      spine.rotateY((-.18+.6*push)*weight);
      spine.rotateX(.16*push*weight);
      for(const joint of [left,right]){
        joint.hand.getWorldPosition(restWrist);
        if(joint===right)target.set(-.48+.18*push,1.04+(.14+.23*pitch)*push,.1+.53*push);
        else target.set(.5,.9,.22-.46*push);
        joint.solve(root.localToWorld(target).lerp(restWrist,1-weight),null,false);
      }
    }else if(active&&hands){
      const weight=bare?raised:1;
      follow(left,hands.left,weight);
      if(hands.right)follow(right,hands.right,weight);
      else if(hands.cuff){
        // The socket is on the moving cuff itself, including blade extension.
        // Enter through its lower rim and point the hand up the sleeve axis.
        hands.cuff.getWorldPosition(target);
        fingers.copy(Y).transformDirection(hands.cuff.matrixWorld);
        fingers.applyQuaternion(inverseRoot.copy(root.quaternion).invert());
        right.solve(target,fingers);
      }
    }else if(!recoil&&s.skating&&rest){
      // Relax at a stop, open the arms at speed and counter the turn.
      const spread=Math.max(T.MathUtils.smoothstep(s.skateSpeed??0,0,7),Math.sin(Math.PI*(s.flip||0)));
      const tilt=.08*spread*Math.sin(s.carve||0);
      const sway=.022*Math.sin(time*2.6);
      balance(s,left,.49+.12*spread,.75+.21*spread+tilt+sway,.045+.10*spread);
      balance(s,right,-.46-.13*spread,.76+.17*spread-tilt-sway,.02-.11*spread);
    }else if(s.carrying){
      const log=s.carrying,r=log.radius||.205;
      if(s.throwAim&&!recoil&&!s.flip){
        untwisted.copy(spine.quaternion);twisted=true;
        spine.rotateY(-.18*s.throwAim.charge);
      }
      if(s.skating&&!recoil){
        // Counterbalance the log with the free arm, keeping both feet planted.
        const reach=T.MathUtils.smoothstep(s.skateSpeed??0,0,7);
        balance(s,left,.59+.035*reach,.87+.10*reach,.075);
      }
      const yaw=s.riderYaw??s.yaw;
      let front=.04,side=shoulderSide(r),height=1.06+r,angle=0;
      // A move turns the avatar independently of the player's travel direction.
      // Rotate the visible log with the grip without spinning the physics body.
      const turning=(s.repelTime??0)>0&&!s.flip;
      const physical=log.rotation&&!turning;
      if(turning&&heldMesh){
        root.localToWorld(heldMesh.position.set(-side,height,front));
        heldMesh.quaternion.copy(root.quaternion);
        heldMesh.rotateY(-Math.PI/2);
      }
      if(physical){
        const c=Math.cos(yaw),v=Math.sin(yaw),x=log.x-s.x,z=log.y-s.y;
        front=c*x+v*z;side=c*z-v*x;
        height=log.height-root.position.y;
        if(log.axis)angle=Math.atan2(log.axis.z,log.axis.x)-yaw;
      }
      // Let the palm slide along the bark as the shoulder leans forward
      // or back on a slope. Leave some room for the folded elbow.
      const slide=s.skating&&physical?
        .06+target.copy(Y).applyQuaternion(root.quaternion).applyAxisAngle(Y,yaw-Math.PI/2).z:0;
      const palm=palmPoint(r,front-slide,side,Math.cos(angle),Math.sin(angle));
      fingers.set(-.8,.48,.4).normalize();
      target.set(-palm.right,height-palm.below+(physical&&log.axis?palm.along*log.axis.y:0),palm.front+slide);
      target.addScaledVector(fingers,-gripOffset);
      // The deck follows the hillside. The physical log stays horizontal.
      if(s.skating&&physical){
        target.applyAxisAngle(Y,Math.PI/2-yaw).add(root.position);
        fingers.applyAxisAngle(Y,Math.PI/2-yaw).applyQuaternion(inverseRoot.copy(root.quaternion).invert());
      }else root.localToWorld(target);
      right.solve(target,fingers,false);
    }
  }
  update.dispose=pose.dispose;
  return update;
}
