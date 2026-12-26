import * as T from '../../vendor/three.module.min.js';
import {batchRigid} from '../batch.js';
import {tool,toolMaterials} from '../tools.js';
import {meshResources,releaseModel} from '../release-view.js';
import {sideCut} from '../landscape/side-cut.js';
import {strokes} from '../../../packages/gameplay/harvest.ts';
import {glove,snapPose} from '../../../packages/gameplay/snap.ts';

function subdivide(points,faces){
  const vertices=points.map(()=>new T.Vector3()),counts=new Uint8Array(points.length);
  const edges=new Map(),quads=[];
  for(const face of faces){
    const center=new T.Vector3();
    for(const index of face)center.add(points[index]);
    center.divideScalar(face.length);
    const middle=vertices.push(center)-1;
    const sides=face.map((index,corner)=>{
      const next=face[(corner+1)%face.length];
      const key=Math.min(index,next)*points.length+Math.max(index,next);
      if(!edges.has(key)){
        const midpoint=points[index].clone().add(points[next]).multiplyScalar(.25);
        edges.set(key,vertices.push(midpoint)-1);
      }
      const edge=edges.get(key);
      vertices[edge].addScaledVector(center,.25);
      vertices[index].add(center).add(points[next]);
      counts[index]++;
      return edge;
    });
    face.forEach((index,corner)=>quads.push([index,sides[corner],middle,sides.at(corner-1)]));
  }
  counts.forEach((count,index)=>{
    vertices[index].multiplyScalar(1/(count*count)).addScaledVector(points[index],1-2/count);
  });
  return [vertices,quads];
}

function handGeometry(spread=null,closed=false){
  const gripping=spread!==null;
  const points=[],faces=[];
  function ring(center,first,second,notched=false){
    const origin=new T.Vector3(...center),width=new T.Vector3(...first),depth=new T.Vector3(...second);
    return Array.from({length:8},(_,side)=>{
      if(notched&&side===2)return null;
      const angle=side*Math.PI/4;
      const point=origin.clone().addScaledVector(width,Math.cos(angle)).addScaledVector(depth,Math.sin(angle));
      return points.push(point)-1;
    });
  }
  function join(start,end){
    for(let side=0;side<8;side++){
      const next=(side+1)%8;
      const face=[start[side],start[next],end[next],end[side]];
      if(!face.includes(null))faces.push(face);
    }
  }
  const diagonal=gripping?spread*Math.SQRT1_2:0;
  const palm=gripping?[
    ring([.039,.068,.119+spread],[.012,.056,0],[0,0,.057]),
    ring([.102+diagonal,.018,.086+diagonal],[.018,.156,0],[.07,0,.07],true),
    ring([.13+spread,0,-.006],[0,.16,0],[.085,0,0]),
    ring([.09+diagonal,0,-.09-diagonal],[0,.154,0],[.052,0,-.052]),
    ring([0,-.003,-.116-spread],[0,.144,0],[0,0,-.073]),
    ring([-.081-diagonal,-.013,-.081-diagonal],[0,.127,0],[-.047,0,-.047]),
    ring([-.097-spread,-.032,-.022],[0,.099,0],[-.053,0,0]),
    ring([-.084-spread,-.045,.018],[0,.059,0],[-.034,0,.012])
  ]:closed?[
    ring([.021,-.218,0],[0,0,-.078],[-.10,0,0]),
    ring([.017,-.14,0],[0,0,-.086],[-.12,0,0],true),
    ring([.003,-.049,-.016],[0,0,-.121],[-.154,0,0]),
    ring([.002,.044,-.023],[0,0,-.137],[-.16,0,0]),
    ring([.003,.117,-.024],[0,0,-.112],[-.146,0,0]),
    ring([.005,.142,-.023],[0,0,-.062],[-.099,0,0])
  ]:[
    ring([.021,-.218,0],[0,0,-.078],[-.10,0,0]),
    ring([.017,-.14,0],[0,0,-.083],[-.121,0,0],true),
    ring([.009,-.016,0],[0,0,-.098],[-.146,0,0]),
    ring([.005,.116,-.008],[0,0,-.082],[-.14,0,0]),
    ring([-.035,.195,-.026],[0,0,-.06],[-.107,0,0]),
    ring([-.067,.226,-.045],[0,0,-.024],[-.047,0,0])
  ];
  const [start,mid,end]=palm;
  const socket=[start[2],start[3],mid[3],end[3],end[2],end[1],mid[1],start[1]];
  if(gripping){
    palm.unshift(
      ring([-.096-diagonal,.046,.081+diagonal],[-.006,.025,0],[-.016,0,.021]),
      ring([-.058,.077,.109+spread],[-.011,.051,0],[-.015,0,.049])
    );
  }
  for(let index=1;index<palm.length;index++)join(palm[index-1],palm[index]);
  faces.push(palm[0].slice().reverse(),palm.at(-1));
  const branch=gripping?[
    ring([.157+diagonal,-.08,.122+diagonal],[-.095,0,.095],[-.05,-.119,-.05]),
    ring([.173+diagonal,-.136,.143+diagonal],[-.078,0,.078],[-.047,-.092,-.047]),
    ring([.184+diagonal,-.165,.158+diagonal],[-.057,0,.057],[-.03,-.054,-.03])
  ]:closed?[
    ring([-.151,-.049,-.069],[-.054,-.037,-.008],[-.025,.025,.056]),
    ring([-.122,-.008,-.137],[-.043,.001,-.038],[-.018,.049,.022]),
    ring([-.055,.015,-.157],[-.006,.01,-.031],[-.007,.03,.011])
  ]:[
    ring([-.182,-.027,0],[-.052,-.045,0],[0,0,.064]),
    ring([-.209,.052,-.006],[-.047,-.017,0],[0,0,.046]),
    ring([-.218,.084,-.013],[-.019,-.003,0],[0,0,.022])
  ];
  join(socket,branch[0]);
  for(let index=1;index<branch.length;index++)join(branch[index-1],branch[index]);
  faces.push(branch.at(-1));
  const [vertices,quads]=subdivide(...subdivide(points,faces));
  const geometry=new T.BufferGeometry().setFromPoints(vertices);
  geometry.setIndex(quads.flatMap(([first,second,third,last])=>[first,second,third,first,third,last]));
  geometry.computeVertexNormals();
  return geometry;
}

const openHand=handGeometry(),pinch=handGeometry(-.015),grip=handGeometry(.002);
const fist=handGeometry(null,true);
openHand.morphAttributes.position=[fist.attributes.position];
openHand.morphAttributes.normal=[fist.attributes.normal];

function mitten(parent,material,side,geometry=openHand){
  const hand=new T.Group();parent.add(hand);hand.scale.x=side;
  hand.name=side===1?'RightHand':'LeftHand';
  const mesh=new T.Mesh(geometry,material);
  mesh.castShadow=mesh.receiveShadow=true;hand.add(mesh);
  return hand;
}

export function createHandPoses(parent,characterColor,toolModels,size=.27){
  const skin=new T.MeshStandardMaterial({roughness:.84});
  skin.color=characterColor;
  const root=new T.Group(),mount=new T.Group(),cache=new Map();
  parent.add(root);root.add(mount);root.scale.setScalar(size);
  const free=mitten(root,skin,-1);
  const bark=new T.Vector3(),knuckle=new T.Vector3(),guard=new T.Quaternion();
  const straight=new T.Quaternion().setFromEuler(new T.Euler(-.87,.53,.31,'YXZ'));
  let tuck=0;
  function punch(hand,side,amount,reach,breath,bob,lowering){
    const weight=1-(1-amount)**2;
    hand.children[0].morphTargetInfluences[0]=Math.min(1,weight*1.6);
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
  function equip(level){
    const item=level?batchRigid(tool(level,toolModels)):new T.Group();
    if(!level){
      mitten(item,skin,1);
    }else if(level===1){
      for(const side of [-1,1]){
        const hand=mitten(item.getObjectByName(side===1?'RightLoop':'LeftLoop'),skin,side,pinch);
        hand.position.set(side*.199,-.175,0);hand.scale.multiplyScalar(.88);
        hand.rotation.set(0,-side*.12,side*.10,'ZYX');
      }
    }else if(level===4||level===7){
      const right=mitten(item.getObjectByName('RearGrip'),skin,1,pinch);
      right.scale.setScalar(.56);
      right.rotation.set(0,-1.32,level===7?1.31:1.13,'ZXY');
      const left=mitten(item.getObjectByName('FrontGrip'),skin,-1,pinch);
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
  function update(state,swing,bob,time,visible){
    root.visible=visible;
    // A switch to bare hands can happen with both arms already lowered.
    // Keep the mount in sync even when the body supplies the visible hands.
    const level=state.axe,hands=cache.get(level)??equip(level),item=hands.item;
    if(item.parent!==mount){mount.clear();mount.add(item)}
    if(!visible)return;
    const snap=level===glove.level&&state.snapTime?snapPose(state.snapTime):null;
    if(snap)swing=snap.amount;
    const boxing=level===glove.level&&!snap;
    const stroke=boxing&&state.stroke?.tool===glove.level?state.stroke:null;
    const phase=stroke?1-state.swing/stroke.duration:0;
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
    free.children[0].morphTargetInfluences[0]=0;
    if(!level){
      mount.position.set(0,0,0);mount.rotation.set(0,0,0);mount.scale.setScalar(1);
      const left=state.punchSide===-1;
      const returning=state.previousPunch?Math.sin(Math.PI*state.previousPunch/state.swingDuration):0;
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
    const {scale,position,rotation,travel,turn}=poses[level];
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
      free.children[0].morphTargetInfluences[0]=close;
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
    releaseModel(root,meshResources(toolModels,shared));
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
