import type {Bear} from '../../../packages/simulation/bear-state.ts';
import {part} from '../model.ts';
import * as T from '../../vendor/three.module.min.js';
import {rangerTool} from '../forest/forest-tools.ts';

const V=T.Vector3, Q=T.Quaternion, tau=2*Math.PI;
const {smoothstep,clamp}=T.MathUtils;

// Work in the unscaled bear frame. The arm planes are solved in the
// scapula frame so the joint lengths survive both rearing and running.
function armRig(actor:T.Object3D,side:number){
  const bones=['UpperArm','Forearm','FrontPaw','FrontClaw'].map(n=>part(actor,n+(side>0?'_L':'_R')));
  const base=bones.map(()=>new Q());
  const [upper,fore,paw,claw]=bones;
  const a=fore.position.length(),b=paw.position.length();
  const shoulder=new Q(),inverse=new Q(),turn=new Q(),axis=new V(),elbow=new V(),line=new V();
  const frame=new T.Matrix4(),x=new V(),z=new V();
  const grip=new Q().setFromRotationMatrix(frame.makeBasis(new V(side,0,0),new V(0,0,-side),new V(0,1,0)));
  function point(bone:T.Object3D,dir:T.Vector3){
    axis.set(0,1,0).applyQuaternion(bone.quaternion);
    bone.quaternion.premultiply(turn.setFromUnitVectors(axis,dir.normalize()));
  }
  function pose(root:T.Group,size:number,wrist:T.Vector3,across:T.Vector3,haft:T.Vector3,face:T.Vector3,weight=1){
    for(let i=0;i<bones.length;i++)base[i].copy(bones[i].quaternion);
    upper.parent!.getWorldQuaternion(shoulder).invert().multiply(root.getWorldQuaternion(turn));
    line.copy(wrist).multiplyScalar(size);
    upper.parent!.worldToLocal(root.localToWorld(line)).sub(upper.position);
    const d=clamp(line.length(),Math.abs(a-b)+.001,a+b-.002);
    line.normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    elbow.set(side*.56,-.68,-1).applyQuaternion(shoulder);
    elbow.addScaledVector(line,-elbow.dot(line)).normalize().multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(line,along);
    line.multiplyScalar(d).sub(elbow);
    point(upper,elbow);
    point(fore,line.applyQuaternion(inverse.copy(upper.quaternion).invert()));
    frame.makeBasis(x.copy(across).multiplyScalar(side),face,z.copy(haft).multiplyScalar(-side));
    inverse.copy(upper.quaternion).multiply(fore.quaternion).invert();
    paw.quaternion.setFromRotationMatrix(frame).premultiply(shoulder).premultiply(inverse);
    claw.rotation.z=1.35;
    if(weight<1)for(let i=0;i<bones.length;i++)bones[i].quaternion.slerp(base[i],1-weight);
  }
  function restore(){
    for(let i=0;i<bones.length;i++)bones[i].quaternion.copy(base[i]);
  }
  return {pose,restore,paw,grip};
}

export function mountTool(root:T.Group,actor:T.Object3D,size:number){
  const arms=[armRig(actor,-1),armRig(actor,1)];
  const wrist=new V(),target=new V(),haft=new V(),across=new V(),face=new V(),aim=new V(),rest=new V();
  const models=new Map<string,ReturnType<typeof rangerTool>>();
  let tool:ReturnType<typeof rangerTool>|undefined,side=-1,ready=false;
  let active:ReturnType<typeof armRig>|null=null,support:ReturnType<typeof armRig>|null=null;
  function pose(b:Bear,dt:number,toothHeight?:number){
    if(tool)tool.visible=false;
    if(!b.tool){ready=false;return}
    if(!models.has(b.tool))models.set(b.tool,rangerTool(b.tool));
    tool=models.get(b.tool)!;tool.visible=true;
    const drag=b.toolAction==='drag',push=b.toolAction==='push';
    const search=b.tool==='branch'&&b.plan&&b.toolAction==='sweep'&&!b.windup;
    if(b.tool!=='rake')side=-1;
    else if(drag)side=b.drag?.side||1;
    else if(!ready&&b.memory?.bridge)side=b.memory.bridge==='S'?-1:1;
    active=arms[side>0?1:0];
    // The tool never interpolates relative to the paw. Only joint angles
    // and the wrist target change, including on the return to the run.
    if(tool.parent!==active.paw){
      active.paw.add(tool);
      tool.position.set(-.226,.191,0);
      tool.quaternion.copy(active.grip);
      ready=false;
    }
    const p=b.toolProgress||0;
    root.worldToLocal(active.paw.getWorldPosition(wrist)).divideScalar(size);
    wrist.x+=side*.21;
    wrist.y=Math.max(.58,wrist.y+.19);
    wrist.z+=.14;
    rest.set(side*.61,.32,.9).normalize();
    aim.copy(rest);
    if(drag)aim.set(side*.39,-.005,1);
    else if(push)aim.set(-side*.20,.56+.032*Math.sin(p*tau*4),.86);
    else if(search)aim.set(.79*Math.sin(tau*p)+.28,.045-.06*Math.sin(tau*p*2),.94);
    else if(b.toolAction==='sweep'){
      const raise=smoothstep(p,.02,.52),strike=smoothstep(p,.54,.99);
      aim.lerp(target.set(side*.78,1.18,.32).normalize(),raise)
        .lerp(target.set(-side*.38,b.attack==='cargo'?.16:-.52,1).normalize(),strike);
      if(b.followThrough>0)aim.lerp(rest,1-smoothstep(b.followThrough,0,.26));
    }
    aim.normalize();
    if(!ready||dt>=.18)haft.copy(aim);
    else haft.lerp(aim,1-Math.exp(-dt*(b.windup?43:19))).normalize();
    ready=true;
    across.set(haft.z,0,-haft.x).normalize();
    face.crossVectors(across,haft);
    if(drag||push){
      // Place the centre root against the crown of the rolling log or
      // stone. The distance between the wrist and the working tooth is fixed.
      target.set(drag?side*1.1:0,toothHeight??(drag?.547:1.479),drag?1.8:1.6).divideScalar(size)
        .addScaledVector(haft,-1.52).addScaledVector(face,-.686).addScaledVector(across,.226*side);
      wrist.lerp(target,smoothstep(p,0,.048));
    }
    active.pose(root,size,wrist,across,haft,face);
    if(push){
      // The leading paw braces the thicker branch above the lower hand.
      support=arms[side>0?0:1];
      target.copy(wrist).addScaledVector(haft,.61).addScaledVector(across,-.452*side);
      support.pose(root,size,target,across,haft,face,smoothstep(p,0,.08)*(1-smoothstep(p,.94,1)));
    }
  }
  pose.restore=()=>{active?.restore();support?.restore();active=support=null};
  return pose;
}
