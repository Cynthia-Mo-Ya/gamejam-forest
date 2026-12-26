import type {HandPose} from './hands.ts';
import * as T from '../../vendor/three.module.min.js';
import {strokes,sawReleaseTime} from '../../../packages/gameplay/harvest.ts';

// In the grip frame the axe and wrist blade run up +Y. All three saws
// extend along -X. Each edge is a point on the working part of the tool.
type Vec=T.Vector3Tuple;
interface Path {edge:Vec;wind:Vec;back:Vec;bite:Vec;sweep:number;kick:number;closeYaw:number}
const paths:Record<number,Path>={
  2:{edge:[-.328,.535,0],wind:[.62,-.10,-.75],back:[-.71,-.97,-.14],bite:[-.34,-.65,.68],sweep:.48,kick:.30,closeYaw:.15},
  3:{edge:[-.65,.157,0],wind:[.58,-.16,-.73],back:[-.73,-1.44,-.06],bite:[-.98,-.39,-.11],sweep:.31,kick:.32,closeYaw:.38},
  7:{edge:[-1.08,-.10,.004],wind:[.61,-.145,-.72],back:[.42,-1.47,-.18],bite:[1.04,-.58,-.32],sweep:.3,kick:.25,closeYaw:.22},
  4:{edge:[-1.20,-.11,-.128],wind:[.65,-.16,-.77],back:[.48,-1.51,-.19],bite:[1.06,-.65,-.31],sweep:.33,kick:.23,closeYaw:.33},
  5:{edge:[-.165,.555,0],wind:[.65,-.06,-.73],back:[-.79,-.44,-.21],bite:[-.31,-.59,.78],sweep:.61,kick:.44,closeYaw:.16}
};
const ease=T.MathUtils.smoothstep;
const target=new T.Vector3(),edge=new T.Vector3(),wind=new T.Vector3(),along=new T.Vector3();
const swingStart=new T.Quaternion(),cut=new T.Quaternion(),euler=new T.Euler();

export function sideCut(mount:T.Object3D,state:HandPose,reach:number,progress:number,tuck=0){
  const id=state.axe??0,path=paths[id];
  const stroke=state.stroke;
  if(stroke?.ending){
    if(!state.swing)return;
    progress=stroke.frozen??progress;
  }
  if(!path||progress<=0||progress>=1)return;
  const contact=strokes[id].contact;
  const saw=strokes[id].saw;
  const windup=ease(progress,0,.22);
  const slice=ease(progress,.21,contact);
  const follow=ease(progress,contact+.045,saw?.77:.66);
  const recoil=ease(progress,.64,1);
  const weight=windup*(1-recoil)*(stroke?.ending?ease(state.swing??0,0,sawReleaseTime):1);
  const arc=1-.45*tuck;
  const hit=stroke?.hit?.point??state.swingPoint;
  if(hit){
    mount.parent!.worldToLocal(target.copy(hit));
    // Limit shoulder extension for high or very low hits.
    target.set(T.MathUtils.clamp(target.x,-.36,.36),T.MathUtils.clamp(target.y,-.64,.68),
      T.MathUtils.clamp(target.z,-1.55,-.39));
  }else target.set(0,0,-1.29);
  const scale=mount.scale.x*(1+.18*weight);
  mount.scale.setScalar(scale);
  swingStart.setFromEuler(euler.set(...path.back,'YXZ'));
  const [pitch,yaw,roll]=path.bite;
  // Turn the blade more parallel to the bark at close range, keeping
  // the grip to the side of the cut and clear of the camera.
  cut.setFromEuler(euler.set(pitch-.13*follow*arc,yaw+path.closeYaw*tuck+path.kick*follow*arc,roll-.10*follow,'YXZ'));

  // Pivot about the edge as the handle follows through. The hand saw
  // slides along its teeth, while a running chain feeds through the cut.
  edge.fromArray(path.edge);
  // The wrist blade extends and rotates within its own animated cuff.
  if(id===5){
    const blade=mount.getObjectByName('WristBlade');
    if(blade)edge.applyQuaternion(blade.quaternion).add(blade.position);
  }
  edge.applyQuaternion(cut).multiplyScalar(scale);
  target.sub(edge);
  target.x-=path.sweep*follow*arc;
  target.y-=(saw?.055:.19)*follow*arc;
  target.z+=(saw?.07:.215)*follow*arc;
  if(id===3){
    const cycle=stroke?.landed?(stroke.cutTime??0)/stroke.duration:T.MathUtils.clamp((progress-contact)/.39,0,1);
    const draw=Math.sin(Math.PI*2*cycle);
    target.addScaledVector(along.set(-1,0,0).applyQuaternion(cut),.145*draw*arc);
  }else if(saw){
    const time=stroke?.cutTime??0;
    target.y+=.008*Math.sin(progress*116+time*89)*slice;
    target.x-=.055*(1-Math.cos(time*11));
  }
  wind.fromArray(path.wind);
  wind.x*=(.38+.62*reach)*(1-.19*tuck);
  wind.z+=.16*tuck;
  wind.y+=.25*(target.y+.09);
  wind.lerp(target,slice);
  wind.x+=.115*Math.sin(slice*Math.PI)*arc;
  wind.y+=.08*Math.sin(slice*Math.PI)-.095*Math.sin(recoil*Math.PI);
  mount.position.lerp(wind,weight);
  mount.quaternion.slerp(swingStart.slerp(cut,slice),weight);
}
