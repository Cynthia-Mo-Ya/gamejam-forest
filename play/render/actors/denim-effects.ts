import type {ActorPose} from './actor-pose.ts';
import {part} from '../model.ts';
import * as T from '../../vendor/three.module.min.js';
import {denimGeometry} from './denim-geometry.ts';
import {denimDye,type outfitMotion} from './denim.ts';
import {actionJeans,ease,spinEnd,spinStart,duration,squeeze} from '../../../packages/gameplay/denim-action.ts';

const {sin,cos,PI}=Math;
type Move=ReturnType<typeof outfitMotion>;


function fabric(root:T.Object3D,name:string,geometry:T.BufferGeometry,material:T.Material){
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=true;
  root.add(mesh);
  return mesh;
}

function clampPanels(root:T.Object3D){
  const {panel,piping,fold,patch,hem}=denimGeometry();
  const denim=new T.MeshStandardMaterial({roughness:.86});
  const thread=new T.MeshStandardMaterial({color:0xffbc63,roughness:.68});
  const faded=new T.MeshStandardMaterial({roughness:.88});
  const panels=[-1,1].map(side=>{
    const pad=fabric(root,side>0?'LeftClamp':'RightClamp',panel,denim);
    fabric(pad,'Piping',piping,thread);
    fabric(pad,'Pocket',patch,faded);
    fabric(pad,'Hem',hem,thread);
    const hinge=fabric(root,'ClampFold',fold,denim);
    return {side,pad,hinge};
  });
  const axis=new T.Vector3();
  return (s:ActorPose,skill:number,pose:Move,hip:T.Vector3)=>{
    const active=skill===2&&!!pose&&pose.reach>.015;
    for(const {pad,hinge} of panels)pad.visible=hinge.visible=active;
    if(!active)return;
    denim.color.setHex(denimDye(actionJeans(s)));
    faded.color.copy(denim.color).lerp(thread.color,.055);
    const {reach,pinch}=pose;
    // Meet the near cheek, even when the target is at the edge of range.
    const end=T.MathUtils.clamp((s.clampReach??2.25)-.6,1.02,2.05);
    const span=Math.min(1.16,end*.67),squash=sin(PI*pinch);
    const spread=.14+reach*(.75-.42*pinch);
    const z=hip.z+(span*.5-end-hip.z)*reach;
    for(const {side,pad,hinge} of panels){
      pad.position.set(side*spread,hip.y+reach*(.18+.055*squash),z);
      pad.rotation.set(0,side*(PI/2-.12+.05*pinch),side*(.17*pinch-.14));
      pad.scale.set(span*reach,reach*(1+.09*squash),reach*(1-.22*pinch));
      // Only the short folded base stretches, the contact faces stay flat.
      hinge.position.set(side*.082,hip.y+.048*reach,hip.z+.26);
      axis.copy(pad.position);
      axis.z+=span*.37*reach;
      axis.x-=side*span*.06*reach;
      axis.sub(hinge.position);
      hinge.position.addScaledVector(axis,.5);
      hinge.scale.set(.139*reach,.305*reach,axis.length()+.09*reach);
      hinge.rotation.set(-Math.atan2(axis.y,Math.hypot(axis.x,axis.z)),Math.atan2(axis.x,axis.z),0,'YXZ');
    }
  };
}

function sweepBaton(root:T.Object3D){
  const {baton:geo,seams}=denimGeometry();
  const denim=new T.MeshStandardMaterial({roughness:.83,vertexColors:true});
  const baton=fabric(root,'SweepBaton',geo,denim);
  const thread=new T.MeshStandardMaterial({color:0xffd786,side:T.DoubleSide});
  for(const strip of seams)fabric(baton,'BiasSeam',strip,thread);
  return (s:ActorPose,skill:number,pose:Move,hip:T.Vector3)=>{
    baton.visible=skill===3&&!!pose&&pose.reach>.015;
    if(!baton.visible||!pose)return;
    denim.color.setHex(denimDye(actionJeans(s)));
    const {reach,t}=pose;
    const turn=PI*ease(t,spinStart,spinEnd),swing=sin(turn);
    baton.position.copy(hip);baton.position.z+=.16;
    baton.scale.set(reach,.70*reach,reach*(4.07+baton.position.z));
    baton.rotation.set(.055+.043*swing,.07*swing,.31*sin(2*turn));
  };
}

// A short burst on the contact frame, anchored to the end of the spring
// or to the point where the two panels close.
function snap(root:T.Object3D){
  const group=new T.Group();
  group.name='DenimSnap';root.add(group);
  const rays=new T.InstancedMesh(denimGeometry().ray,
    new T.MeshBasicMaterial({color:0xfff5ba,transparent:true,depthWrite:false}),10);
  const ray=new T.Object3D();
  for(let i=0;i<rays.count;i++){
    const a=2*PI*i/rays.count;
    ray.rotation.set(0,0,a);
    ray.position.set(-.48*sin(a),.48*cos(a),.1*cos(2*a));
    ray.scale.y=i%2?.6:1;
    ray.updateMatrix();
    rays.setMatrixAt(i,ray.matrix);
  }
  group.add(rays);
  return (s:ActorPose,skill:number,hip:T.Vector3)=>{
    const age=duration[skill]-(s.repelTime??0)-(skill===1?.2:squeeze);
    group.visible=(skill===1||skill===2)&&!s.flip&&age>=-.015&&age<.16;
    if(!group.visible)return;
    const f=ease(age,-.015,.16);
    const distance=skill===1?(s.springReach??1.45)+.32:Math.min(s.clampReach??2.25,2.6)-.83;
    group.position.set(0,hip.y+(skill===1?0:.18),-distance);
    group.scale.setScalar((skill===1?.82:1.35)+f*.55);
    rays.material.opacity=1-f;
  };
}

function wind(root:T.Object3D){
  const group=new T.Group();
  root.add(group);
  const mat=new T.MeshBasicMaterial({color:0xfff7cf,side:T.DoubleSide,transparent:true,depthWrite:false});
  for(const geo of denimGeometry().arcs)group.add(new T.Mesh(geo,mat));
  return (skill:number,pose:Move)=>{
    group.visible=skill===3&&!!pose&&pose.reach>.8;
    if(group.visible&&pose)mat.opacity=.8*ease(pose.t,.26,.47)*(1-ease(pose.t,1,1.09));
  };
}

export function denimEffects(root:T.Object3D){
  const glutes=['LeftGlute','RightGlute'].map(n=>part(root,n));
  const spine=part(root,'Spine'),head=part(root,'Head');
  const back=new T.Quaternion(),neck=new T.Quaternion();
  const clamp=clampPanels(root),sweep=sweepBaton(root),arc=wind(root),burst=snap(root);
  const vent=new T.Group();vent.name='Denim_TornSeam';root.add(vent);
  const hip=new T.Vector3(),other=new T.Vector3();
  let leaned=false,needsReset=true;
  function restore(){
    if(leaned){spine.quaternion.copy(back);head.quaternion.copy(neck);leaned=false}
  }
  function pose(s:ActorPose,skill:number,move:Move){
    // Apply the initial hidden pose and clear one final frame after a move.
    // Ordinary walk, jump and carry clips do not touch these attachments.
    if(!skill&&!needsReset)return;
    needsReset=!!skill;
    if(move){
      back.copy(spine.quaternion);neck.copy(head.quaternion);leaned=true;
      // Local X on this rig points to the character's right. Hinge above
      // the hips so the feet keep the contact points of the authored clip.
      spine.rotateX(-(.58*move.bend+.12*move.kick));
      head.rotateX(.24*move.bend);
    }
    if(move||skill===1){
      glutes[0].getWorldPosition(hip);
      glutes[1].getWorldPosition(other);
      root.worldToLocal(hip.lerp(other,.5));
    }
    const squash=skill===1?sin(PI*sin(PI*(s.repelTime||0)/.72)):0;
    for(const bone of glutes)bone.scale.set(1+.14*squash,1-.11*squash,1+.08*squash);
    clamp(s,skill,move,hip);sweep(s,skill,move,hip);arc(skill,move);burst(s,skill,hip);
    vent.visible=!!move&&skill===4;
    if(!vent.visible)return;
    vent.position.copy(hip);vent.position.z-=.19;
  }
  return {restore,pose};
}
