import {petChannels} from './pet-channels.ts';
import {part} from '../model.ts';
import * as T from '../../vendor/three.module.min.js';

const {min,max,sin,cos,PI,sqrt,exp}=Math;
const tau=2*PI;
const smooth=(t:number)=>(t=max(0,min(1,t)),t*t*(3-2*t));
const vector=()=>new T.Vector3(),quat=()=>new T.Quaternion();

// Everything below is in unscaled model space: +Y up, +Z forward. Solve
// before applying the terrain normal so turns and slopes share a foot plane.
function frame(bone:T.Object3D|null,rotation:T.Quaternion,position?:T.Vector3){
  rotation.identity();
  position?.set(0,0,0);
  for(let b=bone;b instanceof T.Bone;b=b.parent){
    if(position)position.applyQuaternion(b.quaternion).add(b.position);
    rotation.premultiply(b.quaternion);
  }
  return rotation;
}

// Cache the bend plane and joint frames from the relaxed pose. The two bones
// keep their lengths while the torso rolls and the supporting paw stays put.
function leg(joint:(name:string)=>T.Object3D,side:string,cat:boolean,front=false){
  const hip=joint((front?'UpperArm':'Thigh')+side);
  const knee=joint((front?'Forearm':'Shin')+side);
  const paw=joint((front?'FrontPaw':cat?'HindPaw':'Foot')+side);
  const origin=vector(),mid=vector(),rest=vector();
  const upper=frame(hip,quat(),origin),lower=frame(knee,quat(),mid),sole=frame(paw,quat(),rest);
  const a=mid.clone().sub(origin).normalize(),b=rest.clone().sub(mid).normalize();
  const axis=rest.clone().sub(origin).normalize();
  const pole=a.clone().addScaledVector(axis,-a.dot(axis)).normalize();
  const l=knee.position.length(),r=paw.position.length(),reach=l+r-.0003;
  const parent=quat(),thigh=quat(),shin=quat(),target=vector(),bend=vector();
  const up=vector(),down=vector(),pitch=quat(),right=new T.Vector3(1,0,0);

  function aim(phase:number,duty:number,span:number,weight:number,height:number){
    const p=(phase+1)%1;
    const u=max(0,min(1,(p-duty*.5)/(1-duty)));
    const arc=sin(PI*u);
    // Match the ground speed during stance. Sweep back past the hip, tuck
    // the toes underneath, then reach forward and flatten before contact.
    const sweep=u>0&&u<1?-.5*span*cos(PI*u)-.152*span*sin(tau*u):
      (p<.5?-p:1-p)*span/duty;
    const offset=cat?(front?-.096:-.032):0;
    target.copy(rest);
    target.z+=weight*(sweep+offset);
    target.y+=weight*height*arc;
    pitch.setFromAxisAngle(right,weight*arc*(.14+.39*cos(PI*u)));
    frame(hip,parent,origin);
    parent.multiply(thigh.copy(hip.quaternion).invert());
    const x=target.x-origin.x,z=target.z-origin.z;
    // At full extension bend the supporting hip instead of stretching a leg.
    return origin.y-target.y-sqrt(max(.0025,reach*reach-x*x-z*z));
  }

  function solve(drop:number){
    origin.y-=drop;
    axis.subVectors(target,origin);
    const d=max(.001,axis.length());
    axis.divideScalar(d);
    bend.copy(pole).addScaledVector(axis,-pole.dot(axis)).normalize();
    const along=(l*l+d*d-r*r)/(2*d);
    up.copy(axis).multiplyScalar(along).addScaledVector(bend,sqrt(max(0,l*l-along*along)));
    down.copy(axis).multiplyScalar(d).sub(up).normalize();
    thigh.setFromUnitVectors(a,up.normalize()).multiply(upper);
    shin.setFromUnitVectors(b,down).multiply(lower);
    hip.quaternion.copy(parent).invert().multiply(thigh);
    knee.quaternion.copy(thigh).invert().multiply(shin);
    paw.quaternion.copy(shin).invert().multiply(pitch).multiply(sole);
  }
  return {aim,solve};
}

export function createPetStride(id:string,root:T.Object3D,idleClip:T.AnimationClip,mixer:T.AnimationMixer){
  const cat=id==='Maodie',frog=id==='Naiwa',idle=mixer.clipAction(idleClip);
  idle.play();mixer.update(0);
  const changes=petChannels();
  function joint(name:string){
    const bone=part(root,name);
    changes.rotation(bone.quaternion);
    return bone;
  }
  const pos=changes.position(part(root,cat?'Root':'Pelvis').position);
  const hips=joint('Pelvis'),spine=joint('Spine'),chest=joint('Chest'),head=joint('Head');
  const limbs=['L','R'].map((side,i)=>{
    const pair={sign:i?-1:1,hind:leg(joint,side,cat)};
    if(cat)return {...pair,front:leg(joint,side,cat,true)};
    return {...pair,arm:joint('UpperArm'+side),elbow:joint('Forearm'+side),ear:!frog&&joint('Ear'+side)};
  });
  const tail=Array.from({length:cat?8:frog?0:5},(_,i)=>joint('Tail'+(cat?i:i+1)));
  const q=quat(),local=quat(),delta=quat(),angles=new T.Euler();
  function rotate(bone:T.Object3D,x:number,y:number,z:number){
    frame(bone.parent,q);
    delta.setFromEuler(angles.set(x,y,z,'YXZ'));
    local.copy(q).invert().multiply(delta).multiply(q);
    bone.quaternion.premultiply(local);
  }

  let phase=0,weight=0,pace=0,run=0,load=0,active=false;
  function restore(){
    if(active)changes.restore();
    active=false;
  }
  function update(dt:number,speed:number,turn:number){
    if(!dt&&active)return;
    restore();
    if(!idle.isRunning())idle.reset().play();
    mixer.update(dt);
    // The first push leans into travel. Braking lets the shoulders and tail
    // follow through even after the body has reached its stopping point.
    const pivot=Math.abs(turn);
    const accel=max(-1,min(1,(speed-pace)/3));
    load+=(accel-load)*(1-exp(-dt*14));
    pace+=(speed-pace)*(1-exp(-dt*18));
    run+=(smooth((speed-2.6)/4)-run)*(1-exp(-dt*8));
    weight+=(smooth(max(speed,pivot*1.15)/1.55)-weight)*(1-exp(-dt*(speed>pace?16:11)));
    if(weight<.001){weight=0;return}
    changes.capture();
    active=true;

    const hz=min(4.1,(frog?1.04:1.26)+.51*sqrt(pace)+.094*pace);
    phase=(phase+dt*hz*min(1,pace/1.1+pivot))%1;
    const stride=pace/(root.scale.x*hz);
    const span=min(stride*.54,cat?.24:frog?.224:.23);
    const duty=max(.5*(1-smooth((pace-2)/2.25)),span/max(.001,stride));
    const angle=tau*phase,c=cos(angle),s=sin(angle);
    const pulse=.5-.5*cos(2*angle-.36);
    const hop=frog?smooth(run/.78):0;
    const spring=pulse*(1-hop)+(.5-.5*cos(angle-.34))*hop;
    const sway=weight*c*(1-.8*hop);
    const twist=weight*s*(1-hop);
    const bank=turn*weight;
    const rise=cat?.028+.035*pulse:-.047+spring*(.034+.019*run+.047*hop);
    pos.y+=weight*(rise-.012*load);
    pos.x-=(frog?.03:.016)*sway;
    rotate(hips,cat?weight*(.045-.12*pulse):0,.12*twist,-.066*sway);
    rotate(spine,weight*(cat?-.065+.04*run+.036*load:.075+.165*run+.12*load-.19*hop*spring),
      -.19*twist+.13*bank,.12*sway-.17*bank);
    rotate(chest,weight*(cat?.11*(pulse-.5):.033*sin(2*angle)),.07*bank-.08*twist,-.07*bank);
    rotate(head,-weight*(.05+.12*run+.1*load),.12*twist+.18*bank,.13*bank-.05*sway);

    let drop=0;
    for(const pair of limbs){
      const {sign,hind}=pair;
      const offset=sign>0?0:.5-.46*hop;
      const height=.064+.021*run+.015*hop;
      drop=max(drop,hind.aim(phase+offset,duty,span,weight,height));
      if('front' in pair){
        drop=max(drop,pair.front.aim(phase+offset+.54+.15*(1-run),duty,span,weight,height));
      }else{
        const {arm,elbow,ear}=pair;
        const swing=weight*(sign*sin(angle-.22)*(1-hop)+hop*sin(angle+.45));
        rotate(arm,-(frog?.34:.65)*swing-.12*run*weight,0,sign*weight*(frog?.22:.08));
        rotate(elbow,-weight*(.15+.26*run)-.16*swing,0,0);
        if(ear)rotate(ear,weight*.098*sin(2*angle-.9),0,weight*sign*.1*run);
      }
    }
    pos.y-=drop;
    for(const pair of limbs){
      pair.hind.solve(drop);
      if('front' in pair)pair.front.solve(drop);
    }
    for(let i=0;i<tail.length;i++){
      const lag=angle-.43*i;
      rotate(tail[i],weight*((i===0?(cat?.71:.31):0)+.084*sin(2*lag-.65)+.054*load),
        weight*((cat?.22:.12)+.16*sin(lag)+.14*turn),0);
    }
  }
  function stop(){
    restore();idle.stop();
    weight=pace=run=load=phase=0;
  }
  return {update,stop,reset:stop};
}
