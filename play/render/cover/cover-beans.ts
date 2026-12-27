import type {Rig} from '../../data/scene-types.ts';
import {characterSkin,part} from '../model.ts';
import * as T from '../../vendor/three.module.min.js';
import {copySkin} from '../actors/copy-skin.ts';

const {sin,cos,sqrt,max}=Math;
const vec=()=>new T.Vector3(), quat=()=>new T.Quaternion();

// Solve each two-joint chain in bind space. The final point is the palm
// centre or ankle. A small amount of reach keeps the grip fixed at full swing.
function limb(root:T.Object3D,side:string,leg:boolean,hips:T.Vector3,scale:number,inverse:T.Quaternion){
  const bone=(name:string)=>part(root,side+name);
  const top=bone(leg?'UpperLeg':'UpperArm'),mid=bone(leg?'LowerLeg':'ForeArm'),end=bone(leg?'Foot':'Hand');
  const origin=top.getWorldPosition(vec()).sub(hips);
  const base=top.parent!.getWorldQuaternion(quat()).invert();
  const upper=top.getWorldQuaternion(quat()),lower=mid.getWorldQuaternion(quat());
  const axis=(q:T.Quaternion)=>vec().set(0,1,0).applyQuaternion(q);
  const u=axis(upper),v=axis(lower),foot=end.getWorldQuaternion(quat());
  const a=mid.position.y,b=end.position.y,palm=leg?0:.085;
  const dir=vec(),bend=vec(),delta=vec(),q1=quat(),q2=quat();
  return (x:number,y:number,z:number,px:number,py:number,pz:number,yaw=0)=>{
    dir.set(x,y,z).sub(root.position).applyQuaternion(inverse).divideScalar(scale).sub(hips).sub(origin);
    const d=max(.001,dir.length());dir.divideScalar(d);
    bend.set(px,py,pz).applyQuaternion(inverse);
    bend.addScaledVector(dir,-bend.dot(dir)).normalize();
    const reach=max(1,d/(a+b+palm));
    mid.position.y=a*reach;end.position.y=(b+palm)*reach-palm;
    const along=(d*d+(a*a-(b+palm)**2)*reach*reach)/(2*d);
    const height=sqrt(max(0,(a*reach)**2-along*along));
    delta.copy(dir).multiplyScalar(along).addScaledVector(bend,height);
    q1.setFromUnitVectors(u,delta.normalize()).multiply(upper);
    delta.copy(dir).multiplyScalar(d-along).addScaledVector(bend,-height);
    q2.setFromUnitVectors(v,delta.normalize()).multiply(lower);
    top.quaternion.multiplyQuaternions(base,q1);
    mid.quaternion.multiplyQuaternions(q1.invert(),q2);
    if(leg)end.quaternion.set(0,sin(yaw/2),0,cos(yaw/2)).multiply(foot).premultiply(inverse).premultiply(q2.invert());
  };
}

export interface Spots {
  leftX:number;leftY:number;leftZ:number;
  rightX:number;rightY:number;rightZ:number;
}

export function coverBeans(parent:T.Group,playerAsset:Rig){
  const sphere=new T.SphereGeometry(1,16,10);
  const ink=new T.MeshPhysicalMaterial({
    color:0x201311,roughness:.36,specularIntensity:.56,clearcoat:.13,clearcoatRoughness:.30
  });
  const red=0xff4136,blue=0x479cff,yellow=0xffbf16;
  function bean(name:string,color:number,scale:number,phase:number){
    const root=copySkin(playerAsset.scene),body=characterSkin(root);
    root.name=name;
    // The in-game wardrobe may have added morphs to the shared geometry.
    body.updateMorphTargets();
    body.material=new T.MeshPhysicalMaterial({
      color,roughness:.38,clearcoat:.12,clearcoatRoughness:.26,
      sheen:.42,sheenColor:0xffefde,sheenRoughness:.55
    });
    body.castShadow=body.receiveShadow=true;
    // Thicken the silhouette across each limb without scaling the child
    // joints. copySkin gives each actor independent inverse bind matrices.
    const wide=new T.Matrix4().makeScale(1.38,1,1.38);
    body.skeleton.bones.forEach((bone,i)=>{
      if(/(UpperArm|ForeArm|UpperLeg|LowerLeg)$/.test(bone.name))
        body.skeleton.boneInverses[i].premultiply(wide);
    });
    root.updateMatrixWorld(true);
    const hips=part(root,'Hips').getWorldPosition(vec()),inverse=quat();
    const head=part(root,'Head'),rest=head.quaternion.clone(),nod=new T.Euler();
    const pair=[-1,1].map(s=>{
      const eye=new T.Mesh(sphere,ink);
      eye.position.set(.079*s,.19,-.297);
      eye.rotation.set(.31,-.24*s,0);
      head.add(eye);return eye;
    });
    const hand=limb(root,'Right',false,hips,scale,inverse),other=limb(root,'Left',false,hips,scale,inverse);
    const foot=limb(root,'Right',true,hips,scale,inverse),far=limb(root,'Left',true,hips,scale,inverse);
    for(const side of ['Right','Left']){
      const shoe=new T.Mesh(sphere,body.material);
      shoe.castShadow=shoe.receiveShadow=true;
      shoe.scale.set(.085,.115,.075);
      shoe.position.set(0,.027,.005);
      part(root,side+'Foot').add(shoe);
    }
    root.scale.setScalar(scale);parent.add(root);
    function pose(t:number,x:number,y:number,z:number,pitch:number,yaw:number,roll:number,look=0,turn=0){
      root.rotation.set(pitch,yaw,roll,'ZYX');
      inverse.copy(root.quaternion).invert();
      root.position.copy(hips).multiplyScalar(-scale).applyQuaternion(root.quaternion);
      root.position.x+=x;root.position.y+=y;root.position.z+=z;
      head.quaternion.setFromEuler(nod.set(look,turn,0)).premultiply(rest);
      const blink=Math.min(1,.08+Math.abs((t+phase)%(3.6+phase*.2)-.1)*12);
      for(const eye of pair)eye.scale.set(.035,.078*blink,.023);
    }
    return {pose,hand,other,foot,far};
  }
  const peek=bean('Peek',red,.76,.55),rest=bean('Rest',yellow,.60,2.1),push=bean('Push',blue,.73,1.1);
  const hang=bean('Swing',red,.68,1.6),hold=bean('Hold',blue,.62,3.2),wave=bean('Wave',yellow,.86,2.6);
  const speakers=[vec(),vec()];
  return (t:number,{leftX:l,leftY:g,leftZ:k,rightX:r,rightY:h,rightZ:f}:Spots,dz=0,zoom=0,hover=-1)=>{
    const lean=.5+.5*sin(1.72*t+.4),breath=sin(2.4*t);
    peek.pose(t,l-.299,g+.455+.024*breath,k-.12,0,.47,.14+.33*lean,.12,.13*lean);
    peek.hand(l-.15,g+.58,k+.24,-1,-1,1);
    peek.other(l-.10,g+.80,k+.23,1,0,0);
    peek.foot(l-.34,g+.03,k-.09,-1,0,1,.42);
    peek.far(l-.09,g+.03,k-.12,1,0,1,.72);

    // Follow the upper plank, lifting slightly over the fixed post on press.
    rest.pose(t,-1.51,2.885+.008*breath+max(0,-.32*dz),.075+dz,1.43+.056*breath,1.23,0,.81+.12*sin(1.48*t),-.24);
    rest.hand(-1.04,2.70,.265+dz,-1,0,1);
    rest.other(-.84,2.79,-.06+dz,1,0,-1);
    rest.foot(-1.78,2.69+.05*sin(3*t),.16+dz,-1,0,1,1.2);
    rest.far(-1.85,2.82-.05*sin(3*t),-.18+dz,-1,0,-1,1.45);

    const effort=sin(3.5*t);
    push.pose(t,-1.94+.033*effort,.36+.025*effort,.63-.03*effort,.87+.08*effort,2.625,0,.23);
    push.hand(-1.295,.585,.206,.5,-1,1);
    push.other(-1.49,.64,.035,-1,-1,0);
    push.foot(-1.84,.06,1.02,1,0,-1,2.32);
    push.far(-2.29,.06,.82,0,0,-1,2.46);

    // The blue bean follows the red bean's foot with a slight pendulum lag.
    const sway=1-.52*zoom;
    const a=.245+.14*sway*sin(2.08*t),b=.145+.226*sway*sin(2.08*t-.73);
    const redLook=hover===0?zoom:0,blueLook=hover===1?zoom:0;
    const x=2.02+.775*sin(a),y=2.8-.775*cos(a),kick=.055*sin(4.16*t);
    hang.pose(t,x,y,.086,0,-.12+.49*zoom,a,.1+.14*zoom,.12*breath+.16*redLook);
    hang.hand(1.86,2.815,.032,-1,0,0);
    hang.other(2.18,2.815,.032,1,0,0);
    const fx=x-.085+.39*sin(a)+kick,fy=y-.412*cos(a);
    hang.foot(fx,fy,.135,0,0,1,-.2);
    hang.far(x+.145+.46*sin(a)-kick,y-.38*cos(a),.08,1,0,1,.4);
    const bx=fx+.205+.657*sin(b),by=fy-.703*cos(b);
    hold.pose(t,bx,by,.18,0,-.22+.52*zoom,b,.29+.05*zoom,.06*breath+.16*blueLook);
    hold.hand(fx,fy-.023,.155,-1,0,0);
    hold.other(bx+.37-.25*sin(b),by+.47+.095*sin(5*t)+blueLook*.11,.22,1,-1,0);
    hold.foot(bx-.11+.39*sin(b),by-.367,.26,-1,0,1,-.45);
    hold.far(bx+.16+.39*sin(b),by-.33+.036*breath,.19,1,0,1,.5);
    speakers[0].set(x-.22*sin(a),y+.21,.13);
    speakers[1].set(bx-.21*sin(b),by+.21,.22);

    const salute=sin(6.8*t)*(.68+.32*sin(t*2));
    wave.pose(t,r,h+.084,f,-.43,-.78,.06*breath,-.11+.08*breath,-.13);
    wave.hand(r-.425+.127*salute-.08*zoom,h+1.02-.065*salute*salute-.48*zoom,f+.095,-1,0,0);
    wave.other(r+.44,h+.099,f-.04,1,0,-1);
    wave.foot(r-.55,h+.07,f+.27,0,1,0,-.95);
    wave.far(r-.16,h+.07,f+.48,0,1,0,-.28);
    return speakers;
  };
}
