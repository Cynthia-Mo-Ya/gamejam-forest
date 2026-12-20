import * as T from './vendor/three.module.min.js';

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};

// Render-only denim reactions.  Gameplay owns hit timing, displacement and
// flight height; this remembers every local transform it changes so an
// interrupted reaction cannot leave a bear, or its carried tool, distorted.
export function bearHitReaction(actor){
  const names=['Head','Neck','UpperArm_L','UpperArm_R','FrontPaw_L','FrontPaw_R'];
  const bones=names.map(name=>actor.getObjectByName(name)).filter(Boolean)
    .map(bone=>({bone,base:new T.Quaternion()}));
  const find=name=>bones.find(part=>part.bone.name===name)?.bone;
  const left=find('UpperArm_L'),right=find('UpperArm_R');
  const leftPaw=find('FrontPaw_L'),rightPaw=find('FrontPaw_R');
  const neck=find('Neck'),head=find('Head');
  const baseScale=actor.scale.clone(),basePosition=actor.position.clone(),baseRotation=actor.rotation.clone();
  const star=new T.Shape();
  for(let i=0;i<10;i++){
    const a=(i/5+.5)*Math.PI,r=i%2?.065:.155;
    star[i?'lineTo':'moveTo'](r*Math.cos(a),r*Math.sin(a));
  }
  const geometry=new T.ExtrudeGeometry(star,{depth:.025,bevelEnabled:false});
  const gold=new T.MeshBasicMaterial({color:0xffd347});
  const stars=new T.Group();
  actor.parent.add(stars);
  for(let i=0;i<3;i++)stars.add(new T.Mesh(geometry,gold));
  stars.visible=false;
  let applied=false;

  function restore(){
    if(!applied)return;
    for(const part of bones)part.bone.quaternion.copy(part.base);
    actor.scale.copy(baseScale);
    actor.position.copy(basePosition);
    actor.rotation.copy(baseRotation);
    stars.visible=false;
    applied=false;
  }
  function capture(){
    for(const part of bones)part.base.copy(part.bone.quaternion);
    baseScale.copy(actor.scale);basePosition.copy(actor.position);baseRotation.copy(actor.rotation);
    applied=true;
  }
  function rotate(bone,axis,amount){bone?.rotateOnAxis(axis,amount)}
  const x=new T.Vector3(1,0,0),y=new T.Vector3(0,1,0),z=new T.Vector3(0,0,1);

  function apply(b){
    const kind=b.denimHit,time=Number(b.denimTime)||0,duration=Number(b.denimDuration)||0;
    if(!kind||time<=0||duration<=0)return;
    capture();
    const elapsed=clamp(duration-time,0,duration),age=elapsed/duration;
    if(kind==='clamp'){
      // First quarter-second: two jaws compress the silhouette and pop both
      // paws up. The rest is a short dazed collapse which eases back upright.
      const pinch=smooth(elapsed/.12)*smooth((.39-elapsed)/.15);
      const faint=smooth(clamp((elapsed-.25)/.22))*smooth(clamp((duration-elapsed)/.22));
      actor.scale.x*=1-.24*pinch;
      actor.scale.z*=1-.32*pinch;
      actor.scale.y*=1+.19*pinch-.22*faint;
      rotate(left,x,-.72*pinch-.32*faint);rotate(right,x,-.72*pinch-.32*faint);
      rotate(leftPaw,z,.31*pinch);rotate(rightPaw,z,-.31*pinch);
      rotate(neck,z,.36*faint);rotate(head,z,.22*faint);
      actor.rotation.z+=.25*faint;
      stars.visible=true;
      stars.children.forEach((o,i)=>{
        const a=i*Math.PI*2/3+elapsed*6.8;
        o.position.set(.68*Math.cos(a),2.08+.11*Math.sin(a*2)-.48*faint,.84+.5*Math.sin(a));
        o.rotation.set(-.42,-.5*Math.sin(a),a);
        o.scale.setScalar(smooth((elapsed-.09)/.18)*smooth(time/.23));
      });
    }else if(kind==='spin'){
      // Position and height are supplied by simulation.  This only gives the
      // airborne body its tumble, then a small, visible landing rebound.
      const airborne=smooth(clamp(age/.63));
      const landing=smooth(clamp((age-.63)/.18));
      const localYaw=(b.denimYaw??b.yaw??0)-(b.yaw??0);
      const tilt=Math.sin(airborne*Math.PI);
      actor.rotation.z+=Math.sin(localYaw)*.46*tilt;
      actor.rotation.x-=Math.cos(localYaw)*.55*tilt;
      actor.rotation.y+=Math.PI*2*airborne;
      const bounce=Math.sin(clamp((age-.63)/.37)*Math.PI)*Math.exp(-3.2*landing);
      actor.position.y+=.12*bounce;
      actor.scale.y*=1-.14*bounce;
      actor.scale.x*=1+.09*bounce;
      rotate(neck,x,.28*Math.sin(age*Math.PI*5)*(1-landing));
    }else if(kind==='gas'){
      // A quick choke: shoulders hunch, paws fan the air and the head shakes.
      const cough=Math.sin(age*Math.PI);
      rotate(left,x,-.5*cough);rotate(right,x,-.5*cough);
      rotate(leftPaw,z,.22*cough);rotate(rightPaw,z,-.22*cough);
      rotate(neck,z,.12*cough*Math.sin(age*Math.PI*3));
      rotate(head,y,.26*cough*Math.sin(age*Math.PI*5));
      actor.position.y+=.035*Math.sin(age*Math.PI*4)*cough;
    }
  }
  return {restore,apply};
}
