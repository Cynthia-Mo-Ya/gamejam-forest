import * as T from '../../vendor/three.module.min.js';
import {batchRigid} from '../batch.ts';
import {tool,toolMaterials} from '../equipment/tools.ts';
import {includeGloveShapes} from '../equipment/gauntlet.ts';
import {meshResources,releaseModel} from '../release-view.ts';
import {sideCut} from './side-cut.ts';
import {strokes} from '../../../packages/gameplay/harvest.ts';
import {glove,snapPose} from '../../../packages/gameplay/snap.ts';

import {mitten,openHand,pinch,grip} from './mitten.ts';
import {part} from '../model.ts';
import type {GameState,Swing} from '../../../packages/simulation/state.ts';

export type HandPose=Partial<Pick<GameState,'axe'|'swing'|'swingPoint'|'aimPoint'|'snapTime'|
  'previousPunch'|'punchSide'|'swingDuration'|'pitch'>>&{
  stroke?:Pick<Swing,'saw'|'hit'|'ending'|'frozen'|'tool'|'duration'|'landed'|'cutTime'|'contact'>|null;
};
type Frame=T.Object3D&{aspect:number};
type Equipment={item:T.Group;left:T.Object3D;right?:T.Object3D;cuff?:T.Object3D};

export function createHandPoses(parent:Frame,characterColor:T.Color,toolModels:T.Object3D,size=.27){
  const skin=new T.MeshStandardMaterial({roughness:.84});
  skin.color=characterColor;
  const root=new T.Group(),mount=new T.Group(),cache=new Map<number,Equipment>();
  parent.add(root);root.add(mount);root.scale.setScalar(size);
  const free=mitten(root,skin,-1);
  const bark=new T.Vector3(),knuckle=new T.Vector3(),guard=new T.Quaternion();
  const straight=new T.Quaternion().setFromEuler(new T.Euler(-.87,.53,.31,'YXZ'));
  let tuck=0;
  function closeHand(hand:T.Object3D,amount:number){
    const palm=hand.children[0];
    if(palm instanceof T.Mesh&&palm.morphTargetInfluences)palm.morphTargetInfluences[0]=amount;
  }
  function punch(hand:T.Object3D,side:number,amount:number,reach:number,breath:number,bob:number,lowering:number){
    const weight=1-(1-amount)**2;
    closeHand(hand,Math.min(1,weight*1.6));
    hand.position.set(side*(.46-.405*weight)*reach,
      ((side===1?-.25:-.275)-lowering)*(1-weight)-.027*weight+breath+.015*bob,-.73-.24*weight);
    // Keep the knuckles on the near surface. The closed fist extends
    // another .156 local units beyond the palm at full flexion.
    if(tuck){
      hand.position.z+=T.MathUtils.lerp(.195*tuck,Math.max(0,1.126+bark.z),weight);
      hand.position.y+=.073*tuck*(1-weight);
      hand.position.x+=tuck*weight*(T.MathUtils.clamp(bark.x,-.3,.3)-side*.077);
      hand.position.y+=tuck*weight*(T.MathUtils.clamp(bark.y,-.45,.45)+.026);
    }
    hand.rotation.set(-.37-.59*weight-.45*lowering*(1-weight),side*(.32-.44*weight),side*(.58-.14*weight));
    hand.scale.setScalar(.535+.39*weight);
    hand.scale.x*=side;
  }
  function equip(level:number){
    const item=level?batchRigid(tool(level,toolModels)):new T.Group();
    if(!level){
      mitten(item,skin,1);
    }else if(level===1){
      for(const side of [-1,1]){
        const hand=mitten(part(item,side===1?'RightLoop':'LeftLoop'),skin,side,pinch);
        hand.position.set(side*.199,-.175,0);hand.scale.multiplyScalar(.88);
        hand.rotation.set(0,-side*.12,side*.10,'ZYX');
      }
    }else if(level===4||level===7){
      const right=mitten(part(item,'RearGrip'),skin,1,pinch);
      right.scale.setScalar(.56);
      right.rotation.set(0,-1.32,level===7?1.31:1.13,'ZXY');
      const left=mitten(part(item,'FrontGrip'),skin,-1,pinch);
      left.scale.multiplyScalar(.54);
      left.rotation.set(level===7?-.3:.06,.24,level===7?.08:-.28);
    }else if(!item.userData.replacesHand){
      const right=mitten(item,skin,1,grip);
      right.position.y=.15;
      if(level===3){
        right.position.x=.009;
        right.rotation.y=-.13;
        right.scale.set(1.05,1,.96);
      }
    }
    const hands={item,left:item.getObjectByName('LeftHand')||free,right:item.getObjectByName('RightHand'),cuff:item.getObjectByName('WristSocket')};
    cache.set(level,hands);return hands;
  }
  function update(state:HandPose,swing:number,bob:number,time:number,visible:boolean){
    root.visible=visible;
    // A switch to bare hands can happen with both arms already lowered.
    // Keep the mount in sync even when the body supplies the visible hands.
    const level=state.axe??0,hands=cache.get(level)??equip(level),item=hands.item;
    if(item.parent!==mount){mount.clear();mount.add(item)}
    if(!visible)return;
    const snap=level===glove.level&&state.snapTime?snapPose(state.snapTime):null;
    if(snap)swing=snap.amount;
    const boxing=level===glove.level&&!snap;
    const stroke=boxing&&state.stroke?.tool===glove.level?state.stroke:null;
    const phase=stroke?1-(state.swing??0)/stroke.duration:0;
    const ease=T.MathUtils.smoothstep;
    const close=stroke?ease(phase,0,.25)*(1-ease(phase,.67,1)):swing;
    item.userData.swing?.(boxing?close:state.stroke?.ending?0:swing,time,snap?.release,boxing);
    const shears=level===1,motor=level===4||level===7;
    // Measure in the same shoulder frame that drives the wrist IK.
    // Keep the tool and hands at their authored size, even at point blank.
    const point=state.stroke?.hit?.point??state.swingPoint??state.aimPoint;
    tuck=0;
    if(point&&!snap){
      root.worldToLocal(bark.copy(point));
      bark.z=Math.min(-.39,bark.z);
      tuck=1-T.MathUtils.smoothstep(-bark.z,.57,1.20);
    }
    const reach=Math.min(1,parent.aspect/1.45),breath=.006*Math.sin(time*2.6);
    const pitch=state.pitch??0;
    // Keep the wrists near the lower edge, with a little more room for tool grips.
    const lift=level?.07:.045;
    const lowering=.154+(pitch<0?lift*Math.tanh(3.1*pitch):.118*Math.tanh(4.8*pitch));
    free.visible=!shears&&!motor;
    closeHand(free,0);
    if(!level){
      mount.position.set(0,0,0);mount.rotation.set(0,0,0);mount.scale.setScalar(1);
      const left=state.punchSide===-1;
      const returning=state.previousPunch?Math.sin(Math.PI*state.previousPunch/(state.swingDuration||.32)):0;
      punch(free,-1,left?swing:returning,reach,breath,-bob,lowering);
      punch(item.children[0],1,left?returning:swing,reach,breath,bob,lowering);
      return hands;
    }
    const lateral=!!strokes[level]&&level!==glove.level,withdraw=lateral&&!motor;
    free.position.set((-.46+(withdraw?-.035:.045)*swing)*reach,
      -.275-lowering+breath-.018*bob-(withdraw?.14:0)*swing,-.73+(withdraw?.14:-.06)*swing);
    free.position.z+=.195*tuck;free.position.y+=.073*tuck;
    free.scale.setScalar(.535);free.scale.x*=-1;
    free.rotation.set(-.37-.45*lowering-.25*swing,-.32,-.58-.16*swing);
    const {scale,position,rotation,travel,turn}=poses[level]!;
    if(boxing){
      // The shoulder leads the straight punch. Bring the cuff back to guard
      // while the fingers are still closed, opening only on recovery.
      const extension=stroke?ease(phase,.13,stroke.contact)*(1-ease(phase,stroke.contact+.075,.93)):swing;
      const pull=stroke?ease(phase,0,.14)*(1-ease(phase,.14,stroke.contact)):0;
      const size=scale*.81*Math.min(1,.65+reach*.4);
      mount.scale.setScalar(size);
      mount.position.set((position[0]+.11*pull)*reach,position[1]+breath+.015*bob-lowering*1.24+.12*pull+.07*tuck,
        -.73+.14*pull+.21*tuck);
      mount.rotation.set(rotation[0]-.39*lowering-.18*pull,rotation[1],rotation[2]+pull*.27);
      guard.copy(mount.quaternion);
      mount.quaternion.slerpQuaternions(guard,straight,extension);
      if(point)bark.set(T.MathUtils.clamp(bark.x,-.3,.3),T.MathUtils.clamp(bark.y,-.58,.55),Math.max(-1.48,bark.z));
      else bark.set(.035,-.06,-1.15);
      knuckle.set(-.015,.298,-.054).applyQuaternion(straight).multiplyScalar(size);
      mount.position.lerp(bark.sub(knuckle),extension);
      closeHand(free,close);
      free.position.y+=.14*close;free.position.z+=.10*close;
      return hands;
    }
    if(lateral){
      mount.scale.setScalar(scale*.81*Math.min(1,.65+reach*.4));
      mount.position.set(position[0]*reach,position[1]+breath+.015*bob-lowering*(motor?.87:1),-.73);
      mount.rotation.set(rotation[0]-.32*lowering*(motor?.87:1),rotation[1],rotation[2]);
      const progress=state.swing==null?Math.asin(swing)/Math.PI:1-state.swing/(state.stroke?.duration??.32);
      mount.position.z+=.21*tuck;
      mount.position.y+=.073*tuck;
      sideCut(mount,state,reach,progress,tuck);
      return hands;
    }
    if(!turn||!travel)throw Error('工具缺少手部轨迹 '+level);
    const restDrop=lowering*(level===glove.level?1.24:motor?.87:1)*(1-.92*swing);
    mount.scale.setScalar(scale*(.81+.13*swing)*Math.min(1,.65+reach*.4));
    mount.position.set((position[0]+travel[0]*swing)*reach,
      position[1]+breath+.015*bob+travel[1]*swing-restDrop,-.73+travel[2]*swing);
    mount.rotation.set(rotation[0]+turn[0]*swing-.32*restDrop,rotation[1],rotation[2]+turn[1]*swing);
    if(shears&&tuck){
      const close=T.MathUtils.smoothstep(swing,0,1);
      mount.position.z+=T.MathUtils.lerp(.29*tuck,Math.max(0,1.218+bark.z),close);
      mount.position.x+=close*tuck*(T.MathUtils.clamp(bark.x,-.3,.3)-.066);
      mount.position.y+=close*tuck*(T.MathUtils.clamp(bark.y,-.45,.45)-.153);
    }
    if(level===glove.level){
      const flick=swing*(snap?.release||0);
      mount.rotation.y+=1.62*swing-.34*flick;
      mount.rotation.z-=.24*flick;
      mount.position.y+=.036*flick;
    }
    return hands;
  }
  update.dispose=()=>{
    // Only one tool is mounted. Include the unequipped ones in the same
    // pass so their shared skin material gets disposed exactly once.
    for(const {item} of cache.values())if(!item.parent)mount.add(item);
    const shared=new Set([openHand,pinch,grip,...toolMaterials]);
    const borrowed=meshResources(toolModels,shared);
    includeGloveShapes(borrowed);
    releaseModel(root,borrowed);
    cache.clear();
  };
  return update;
}

const poses=[
  null,
  {scale:.67,position:[.273,-.29],rotation:[-.39,-.13,.08],travel:[-.12,.115,-.18],turn:[-.28,.13]},
  {scale:.75,position:[.406,-.33],rotation:[-.34,-.32,.2]},
  {scale:.69,position:[.368,-.303],rotation:[-.21,-.57,-.28]},
  {scale:.626,position:[.474,-.242],rotation:[-.045,-.48,-.21]},
  {scale:.712,position:[.407,-.23],rotation:[-.58,-.24,.32]},
  {scale:.79,position:[.342,-.165],rotation:[-.46,-.27,.28],travel:[-.142,.08,-.096],turn:[-.05,.08]},
  {scale:.632,position:[.45,-.253],rotation:[-.04,-.45,-.23]},
];
