import * as T from './vendor/three.module.min.js';
import {createHandPoses} from './hands.js';

const Y=new T.Vector3(0,1,0);

// The native mittens are fully weighted to the hand bones. While gripping
// something, render the matching articulated hand shapes in their place.
// Cull back faces so the camera can sit inside the head without losing shadows.
function bodyRanges(body){
  const geo=body.geometry,indices=geo.index.array;
  const {skinIndex,skinWeight}=geo.attributes;
  const hand=body.skeleton.bones.map(b=>b.name.endsWith('Hand'));
  const palms=[],rest=[];
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i];
    const section=hand[skinIndex.getX(a)]&&skinWeight.getX(a)===1?palms:rest;
    section.push(a,indices[i+1],indices[i+2]);
  }
  indices.set(rest);indices.set(palms,rest.length);
  geo.index.needsUpdate=true;
  body.material.side=T.FrontSide;
  return posed=>geo.setDrawRange(0,posed?rest.length:indices.length);
}

// Solve the elbow in shoulder space. Allow elastic reach for punches
// without scaling the hand or carrying the correction into the next clip.
function arm(root,side){
  const name=side>0?'Right':'Left';
  const upper=root.getObjectByName(name+'UpperArm'),fore=root.getObjectByName(name+'ForeArm');
  const hand=root.getObjectByName(name+'Hand');
  const a=fore.position.length(),b=hand.position.length();
  const bind=[upper,fore,hand].map(bone=>bone.quaternion.clone());
  const saved=bind.map(q=>q.clone());
  const direction=new T.Vector3(),elbow=new T.Vector3(),wrist=new T.Vector3(),pole=new T.Vector3();
  const rotation=new T.Quaternion(),inverse=new T.Quaternion(),axis=new T.Vector3();
  const compensate=new T.Matrix4();
  let posed=false;
  function restore(){
    if(!posed)return;
    upper.quaternion.copy(saved[0]);fore.quaternion.copy(saved[1]);hand.quaternion.copy(saved[2]);
    upper.scale.setScalar(1);fore.matrixAutoUpdate=hand.matrixAutoUpdate=true;posed=false;
  }
  function point(bone,base,target){
    axis.copy(Y).applyQuaternion(base);
    bone.quaternion.setFromUnitVectors(axis,target).multiply(base);
  }
  function solve(target,fingers){
    posed=true;
    saved[0].copy(upper.quaternion);saved[1].copy(fore.quaternion);saved[2].copy(hand.quaternion);
    upper.parent.worldToLocal(wrist.copy(target)).sub(upper.position);
    const length=Math.max(.001,wrist.length()),stretch=Math.max(1,length/(a+b)*1.03);
    direction.copy(wrist).divideScalar(length);
    upper.parent.getWorldQuaternion(inverse).invert().multiply(root.quaternion);
    pole.set(-side*.63,-1,-.48).applyQuaternion(inverse);
    pole.addScaledVector(direction,-pole.dot(direction)).normalize();
    const along=(length*length+(a*a-b*b)*stretch*stretch)/(2*length);
    const bend=Math.sqrt(Math.max(0,(a*stretch)**2-along*along));
    elbow.copy(direction).multiplyScalar(along).addScaledVector(pole,bend);

    wrist.sub(elbow).normalize();
    point(upper,bind[0],elbow.normalize());
    rotation.copy(upper.quaternion).invert();
    point(fore,bind[1],wrist.applyQuaternion(rotation));
    if(fingers){
      fingers.applyQuaternion(inverse).applyQuaternion(rotation);
      fingers.applyQuaternion(rotation.copy(fore.quaternion).invert());
      point(hand,bind[2],fingers.normalize());
    }else hand.quaternion.copy(bind[2]);
    // Lengthen only the bone axis, preserving the arm's thickness.
    if(stretch>1){
      upper.scale.y=stretch;
      compensate.makeScale(1,1/stretch,1);
      fore.matrixAutoUpdate=hand.matrixAutoUpdate=false;
      fore.updateMatrix();hand.updateMatrix();
      fore.matrix.premultiply(compensate).setPosition(0,a,0).scale(axis.set(1,stretch,1));
      hand.matrix.premultiply(compensate).setPosition(0,b,0);
    }
  }
  return {restore,solve};
}

// Lean over the feet as the gaze drops. The wrists follow the same pivot
// in both views, so looking down never brings the elbows up to the reticle.
export function viewLean(pitch){
  return .605*T.MathUtils.smoothstep(-pitch,.28,1.52);
}

export function createArms(player,toolModels){
  const {root,color}=player;
  const ranges=bodyRanges(root.getObjectByName('DoudouBody'));
  const left=arm(root,-1),right=arm(root,1);
  const frame=new T.Group();frame.name='HandPoses';root.add(frame);
  const pose=createHandPoses(frame,color,toolModels,.68);
  const target=new T.Vector3(),fingers=new T.Vector3(),inverseRoot=new T.Quaternion();
  let lowered=0;
  function follow(joint,mitten){
    if(mitten.children[0].morphTargetInfluences)target.set(.021,-.165,0);
    else target.set(.136,-.112,.117);
    joint.solve(mitten.localToWorld(target));
  }
  return function update(dt,s,speed,bob,time,aspect,paper){
    left.restore();right.restore();
    if(!s.mapOpen)player.animate(dt,s,speed);
    const holding=!!s.carrying;
    const counter=s.strikeYaw!=null&&s.swing>0;
    // The original Walk / Run / Idle clips already animate both arms.
    // Lower the equipment, then give the whole skeleton back to the mixer.
    const rest=!counter&&!s.approach&&!s.swing&&!holding&&!s.driving&&!s.repelTime;
    const relax=rest?T.MathUtils.smoothstep(s.toolIdle??0,2,2.26):0;
    lowered=counter||holding||s.driving||s.repelTime?0:Math.max(relax,lowered-dt/.10);
    const active=!s.mapOpen&&lowered<1&&(counter||(!s.driving&&!s.repelTime&&!holding));
    ranges(active);
    const swing=Math.sin(Math.min(1,(s.swing||0)/(s.stroke?.duration??.32))*Math.PI);
    frame.aspect=aspect;
    const pitch=s.pitch||0;
    const tilt=pitch<0?pitch:Math.min(pitch,.5)*.68;
    frame.position.set(0,1.36+.024*bob,s.driving&&counter?1.1+.65*swing:viewLean(pitch));
    frame.position.z*=1-lowered;
    frame.position.y-=.13*lowered;
    frame.rotation.set(T.MathUtils.lerp(tilt,-.94,lowered),Math.PI,0,'YXZ');
    const hands=pose(s,swing,bob,time,active);
    if(paper){
      // Hold the two lower corners with the same skinned mittens.
      for(const side of [-1,1]){
        target.set(side*paper.userData.halfGrip,-.66,.09);
        fingers.set(-side*.16,1,-.22).transformDirection(paper.matrixWorld);
        fingers.applyQuaternion(inverseRoot.copy(root.quaternion).invert());
        (side===1?right:left).solve(paper.localToWorld(target),fingers);
      }
    }else if(active){
      follow(left,hands.left);
      if(hands.right)follow(right,hands.right);
      else{
        // The socket is on the moving cuff itself, including blade extension.
        // Enter through its lower rim and point the hand up the sleeve axis.
        hands.cuff.getWorldPosition(target);
        fingers.copy(Y).transformDirection(hands.cuff.matrixWorld);
        fingers.applyQuaternion(inverseRoot.copy(root.quaternion).invert());
        right.solve(target,fingers);
      }
    }else if(holding&&!s.driving&&!s.repelTime){
      // Bring the wrist up under the bark, and cup the outside of the log.
      const side=.34+.8*(s.carrying.radius||.205);
      target.set(-side-.025,1.018,.234);
      fingers.set(-.8,.48,.4);
      // Follow the bark, then rotate the palm onto the trailing cut end.
      const log=s.carrying;
      if(log.rotation){
        const c=Math.cos(s.yaw),v=Math.sin(s.yaw);
        const x=log.x-s.x,z=log.y-s.y,forward=c*x+v*z;
        const height=log.height-root.position.y-log.radius;
        if(s.loading){
          const along=c*log.axis.x+v*log.axis.z;
          const end=forward-1.2*Math.abs(along);
          const push=T.MathUtils.smoothstep(end,.07,.42);
          const offset=c*z-v*x-1.2*Math.sign(along)*(c*log.axis.z-v*log.axis.x);
          target.set(T.MathUtils.clamp(-offset,-.72,.44),
            height-.045+push*(log.radius-.045),T.MathUtils.clamp(end-.095,.23,.87));
          fingers.set(-.72*(1-push),.48+.5*push,.4-.22*push);
        }else{
          const reach=T.MathUtils.smoothstep(forward,.18,1.12);
          target.x-=T.MathUtils.clamp(c*z-v*x-side,-.12,.12);
          target.y+=T.MathUtils.clamp(height-1.06,-.17,.18);
          target.lerp(fingers.set(-.23,T.MathUtils.clamp(height,.66,1.62),.58),reach);
          fingers.set(-.8+reach*.95,.48,.4+reach);
        }
      }
      right.solve(root.localToWorld(target),fingers);
    }
  };
}
