import {part,isSurface} from '../model.ts';
import {random as sequence} from '../random.ts';
import type {ActorPose} from './actor-pose.ts';
import * as T from '../../vendor/three.module.min.js';
import {shakeDuration,firstBeat,beatInterval,beats} from '../../../packages/gameplay/water-shake.ts';

const {sin,cos,PI}=Math;
const ease=T.MathUtils.smoothstep;
const up=new T.Vector3(0,1,0);

// Use the same distribution on both clients. Each swing sheds a few
// heavier drops and a fan of finer spray over several frames.
function sprayPattern(){
  const random=sequence(871);
  const pattern=[];
  for(let i=0;i<beats;i++){
    const side=i%2?-1:1,wet=1-.125*i;
    for(let j=0;j<Math.round(45*wet);j++){
      const fine=j%4!==0;
      const at=firstBeat+i*beatInterval-.052+.085*random();
      const size=(fine?.005+.008*random():.014+.014*random())*(.65+.35*wet);
      const life=Math.min(shakeDuration-at,.23+random()*.23+.07*wet);
      const speed=(1.45+random()*3.15)*(.68+.32*wet);
      const pitch=.04+1.04*random();
      const velocity=new T.Vector3(side*speed*cos(pitch),speed*sin(pitch),.48-2*random());
      pattern.push({at,life,size,velocity,side:i%2});
    }
  }
  return pattern;
}
const pattern=sprayPattern();

function waterDrops(root:T.Object3D,glutes:T.Object3D[]){
  // The river is built after the local rig. Borrow its live material on
  // first use so the water tint, sunlight and transparency stay in sync.
  const river=root.parent?.getObjectByName('River_Current');
  if(!river||!isSurface(river))return;
  const water=river.material;
  const geometry=new T.SphereGeometry(1,9,6);
  // River UVs are metres across and along the channel. Use the shallow
  // edge of the current instead of sampling the deepest part of the bed.
  const {uv}=geometry.attributes;
  for(let i=0;i<uv.count;i++)uv.setX(i,6.12+.4*uv.getX(i));
  const mesh=new T.InstancedMesh(geometry,water,pattern.length);
  mesh.receiveShadow=true;
  mesh.renderOrder=1;
  mesh.name='WaterShake';
  // Own the batch with the rig, but let released drops travel in world
  // space, independently of the player's subsequent turns and footsteps.
  mesh.matrixWorldAutoUpdate=false;
  mesh.frustumCulled=mesh.visible=false;
  root.add(mesh);
  const drops=pattern.map(()=>({origin:new T.Vector3(),launch:new T.Vector3()}));
  const sources=glutes.map(()=>new T.Vector3());
  const drop=new T.Object3D(),velocity=new T.Vector3(),last=new T.Vector3(),drift=new T.Vector3();
  let previous=-1;
  return (t:number)=>{
    mesh.visible=false;
    mesh.count=0;
    if(t<0||t<previous)previous=-1;
    if(t<0)return;
    if(previous>=0&&t>previous)drift.subVectors(root.position,last).multiplyScalar(.72/(t-previous)).clampLength(0,6);
    else drift.setScalar(0);
    // All drops born on one side during this frame share a world pose.
    // Querying the bone for every drop would update its entire parent chain.
    let sampled=0;
    for(let i=0;i<pattern.length;i++){
      const p=pattern[i],age=t-p.at;
      if(age<0||age>=p.life)continue;
      const {origin,launch}=drops[i];
      if(previous<p.at){
        const bit=1<<p.side;
        if(!(sampled&bit)){
          glutes[p.side].getWorldPosition(sources[p.side]);
          sampled|=bit;
        }
        origin.copy(sources[p.side]);
        launch.copy(p.velocity).applyQuaternion(root.quaternion);
        origin.addScaledVector(launch,.045);
        launch.add(drift);
      }
      const u=age/p.life,drag=p.size<.014?2.5:.85;
      const travel=(1-Math.exp(-age*drag))/drag;
      drop.position.copy(origin).addScaledVector(launch,travel);
      drop.position.y-=4.905*age*age;
      velocity.copy(launch).multiplyScalar(1-travel*drag);
      velocity.y-=9.81*age;
      const size=p.size*(1-ease(u,.64,1));
      const stretch=1+Math.min(2.8,velocity.length()*.68)*(1-ease(age,.02,.24));
      drop.quaternion.setFromUnitVectors(up,velocity.normalize());
      drop.scale.set(size,size*stretch,size);
      drop.updateMatrix();
      mesh.setMatrixAt(mesh.count++,drop.matrix);
    }
    if(mesh.count){
      const transforms=mesh.instanceMatrix;
      transforms.clearUpdateRanges();
      transforms.addUpdateRange(0,mesh.count*transforms.itemSize);
      transforms.needsUpdate=true;
      mesh.visible=true;
    }
    previous=t;last.copy(root.position);
  };
}

export function waterShakeRig(root:T.Object3D){
  const joint=(name:string)=>part(root,name);
  const hips=joint('Hips'),spine=joint('Spine'),head=joint('Head');
  const legs=[joint('LeftUpperLeg'),joint('RightUpperLeg')];
  const glutes=[joint('LeftGlute'),joint('RightGlute')];
  const saved=[hips,spine,head,...legs,...glutes].map(b=>[b,b.position.clone(),b.quaternion.clone()] as const);
  const offset=new T.Vector3(),shift=new T.Vector3(),turn=new T.Quaternion();
  let spray:ReturnType<typeof waterDrops>,posed=false;
  function restore(){
    if(!posed)return;
    for(const [b,p,q] of saved){b.position.copy(p);b.quaternion.copy(q)}
    posed=false;
  }
  function pose(s:ActorPose){
    if(!s.shakeTime||s.shakeTime<0){spray?.(-1);return}
    for(const [b,p,q] of saved){p.copy(b.position);q.copy(b.quaternion)}
    posed=true;
    const t=shakeDuration-s.shakeTime;
    const bend=ease(t,0,.18)*(1-ease(t,.92,1.19));
    const angle=PI*(t-firstBeat)/beatInterval;
    const weight=ease(t,.09,.21)*(1-ease(t,.76,1.07));
    const sway=cos(angle)*weight,lag=cos(angle-.52)*weight;
    // Hips face -Z in the bind pose. Pivot the waist, compensating both
    // thighs so the sampled walk, run and skateboard contacts stay intact.
    // Move the seat back with the pelvis only. Extra travel on the glute
    // bones would stretch the silhouette and the denim away from the legs.
    offset.set(-.065*sway,0,.035*bend);
    hips.position.add(shift.copy(offset).applyQuaternion(hips.quaternion));
    turn.setFromAxisAngle(up,-.31*sway);
    hips.quaternion.multiply(turn);
    turn.invert();
    for(const leg of legs){
      leg.position.sub(offset).applyQuaternion(turn);
      leg.quaternion.premultiply(turn);
    }
    spine.quaternion.premultiply(turn);
    if(s.carrying||s.thirdPerson===false){
      // Keep the shoulder under the physical log and the eyes on the camera.
      spine.position.sub(offset).applyQuaternion(turn);
    }else{
      spine.rotateX(-.51*bend);
      spine.rotateZ(-.18*sway);
      head.rotateX(.2*bend);
      head.rotateZ(.12*lag);
    }
    for(const [i,bone] of glutes.entries()){
      const side=i?-1:1;
      bone.position.x-=.033*lag;
      bone.position.y+=.053*bend+.038*side*lag;
    }
    spray??=waterDrops(root,glutes);
    spray?.(t);
  }
  return {restore,pose};
}
