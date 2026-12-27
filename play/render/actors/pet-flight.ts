import {petChannels} from './pet-channels.ts';
import * as T from '../../vendor/three.module.min.js';

const {min,max,sin}=Math;
const smooth=(t:number)=>(t=max(0,min(1,t)),t*t*(3-2*t));
const feathers=['Wing','Elbow','Wrist','Primaries'];

// Express the outstretched glide pose in each feather's parent frame.
function glidePose(skeleton:T.Skeleton,side:number){
  const angles=[[.08,.21,.8],[.24,.1,1],[.12,.02,1.16],[.17,-.04,1.25]];
  let parent=new T.Quaternion();
  const inverseBind=(bone:T.Bone)=>new T.Quaternion().setFromRotationMatrix(
    skeleton.boneInverses[skeleton.bones.indexOf(bone)]);
  return feathers.map((name,i)=>{
    const bone=skeleton.getBoneByName(name+(side>0?'_L':'_R'));
    if(!bone||!(bone.parent instanceof T.Bone))throw Error('啄木鸟翅膀缺少骨骼 '+name);
    const [back,up,twist]=angles[i];
    const swing=new T.Quaternion().setFromEuler(new T.Euler(twist,side*back,side*up,'YZX'));
    const pose=inverseBind(bone.parent).multiply(parent.invert()).multiply(swing).multiply(inverseBind(bone).invert());
    parent=swing;
    return pose;
  });
}

export function createPetFlight(root:T.Object3D,idleClip:T.AnimationClip,mixer:T.AnimationMixer){
  const mesh=root.getObjectByProperty('isSkinnedMesh',true);
  if(!(mesh instanceof T.SkinnedMesh))throw Error('啄木鸟缺少蒙皮');
  const {skeleton}=mesh;
  skeleton.pose();
  const idle=mixer.clipAction(idleClip);
  const changes=petChannels();
  function bone(name:string){
    const node=skeleton.getBoneByName(name);
    if(!node)throw Error('啄木鸟缺少骨骼 '+name);
    return node;
  }
  const overlay=(name:string)=>changes.rotation(bone(name).quaternion);
  const height=changes.position(bone('Hover').position),origin=height.clone();
  const body=overlay('Hover'),breast=overlay('Breast'),head=overlay('Head'),tail=overlay('Tail');
  const thighs:T.Quaternion[]=[],wings:{value:T.Quaternion;open:T.Quaternion}[]=[];
  for(const side of [1,-1]){
    const suffix=side>0?'_L':'_R';
    const glide=glidePose(skeleton,side);
    for(const [i,name] of feathers.entries())
      wings.push({value:overlay(name+suffix),open:glide[i]});
    thighs.push(overlay('Thigh'+suffix));
  }
  const euler=new T.Euler(),q=new T.Quaternion();
  function tilt(value:T.Quaternion,pitch:number,yaw:number,roll:number){
    value.premultiply(q.setFromEuler(euler.set(-pitch,yaw,-roll)));
  }
  let pace=0,time=0,active=false;
  function restore(){
    if(active)changes.restore();
  }
  function update(dt:number,speed=0,turn=0){
    if(active&&!dt)return;
    restore();
    if(!active){idle.reset().play();active=true}
    pace+=max(-dt*2.1,min(dt*2.6,min(1,speed/9)-pace));
    time+=dt;
    const cruise=smooth(pace/.68);
    const glide=cruise*smooth((pace-.4)*2.5)*smooth(1.85*sin(time*3.7-1));
    idle.timeScale=1+.3*pace-.35*glide;
    mixer.update(dt);
    // Three may skip unchanged tracks. Preserve the clean sampled pose
    // for the next frame and for handoff to the tree-strike animation.
    changes.capture();
    // Idle already contains a complete hovering cycle. Lower only in
    // forward flight and keep the same wingbeat phase through braking.
    if(!pace)return;
    height.lerp(origin,cruise*(.66-.095*pace));
    for(const thigh of thighs)tilt(thigh,.31*pace,0,0);
    for(const {value,open} of wings)value.slerp(open,glide);
    const bank=turn*cruise;
    tilt(body,.23*pace,0,-.34*bank);
    tilt(breast,.18*sin(cruise*Math.PI),0,0);
    tilt(head,-.18*pace,.23*bank,.19*bank);
    tilt(tail,-.29*cruise,-.23*bank,0);
  }
  function stop(){
    restore();idle.stop();active=false;
    pace=time=0;
  }
  return {update,stop,reset:stop};
}
