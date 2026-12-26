import * as T from '../vendor/three.module.min.js';

const paint=(color,metalness=.04,roughness=.62)=>new T.MeshStandardMaterial({color,metalness,roughness});
const steel=paint(0xb2bdc2,.28,.4),silver=paint(0xdee3e1,.28,.4),iron=paint(0x536067,.28,.4);
const red=paint(0xd44631),wood=paint(0xbb713b),chain=paint(0x393e40,.28,.4);
export const toolMaterials=[steel,silver,iron,red,wood,chain];

function group(parent,name,x=0,y=0,z=0){
  const part=new T.Group();
  part.name=name;part.position.set(x,y,z);parent.add(part);
  return part;
}

function mesh(parent,shape,material,x=0,y=0,z=0){
  const part=new T.Mesh(shape,material);
  part.position.set(x,y,z);
  part.castShadow=part.receiveShadow=true;
  parent.add(part);
  return part;
}

function pin(parent,material,x,y,radius,depth){
  const part=mesh(parent,new T.CylinderGeometry(radius,radius,depth,24),material,x,y);
  part.rotation.x=Math.PI/2;
}

function contour(rows){
  const path=new T.Shape();
  path.moveTo(...rows[0]);
  for(const row of rows.slice(1)){
    if(row.length===4)path.quadraticCurveTo(...row);
    else path.lineTo(...row);
  }
  path.closePath();
  return path;
}

function plate(parent,material,outline,depth,bevel=.003,hole){
  const shape=contour(outline);
  if(hole){
    const rim=contour(hole).getPoints(10);
    if(T.ShapeUtils.isClockWise(rim))rim.reverse();
    shape.holes.push(new T.Path(rim));
  }
  const geometry=new T.ExtrudeGeometry(shape,{depth,curveSegments:10,bevelEnabled:bevel>0,
    bevelSize:bevel,bevelThickness:bevel,bevelSegments:3});
  return mesh(parent,geometry,material,0,0,-depth/2);
}

function shears(parent){
  const pivot=group(parent,'Shears',0,.19);
  const levers=[];
  for(const side of [-1,1]){
    const lever=group(pivot,side===1?'RightLoop':'LeftLoop',0,0,side*.014);
    levers.push(lever);
    const arm=group(lever,'Blade');
    arm.scale.x=side;
    plate(arm,steel,[[.11,-.072],[.028,.038],[.003,.535],[-.003,.56,-.016,.541],
      [-.047,.466,-.057,.036],[-.038,-.021],[.062,-.103]],.021,.002);
    plate(arm,silver,[[.027,.044],[.002,.538],[-.006,.51],[.011,.044]],.026,0);
    const opening=[[.064,-.113],[.089,-.072,.134,-.096],[.18,-.121,.169,-.211],
      [.157,-.301,.096,-.293],[.032,-.286,.043,-.18],[.047,-.136,.064,-.113]];
    plate(arm,red,[[.023,-.051],[.059,-.027],[.105,-.04],[.23,-.042,.217,-.201],
      [.209,-.352,.09,-.342],[-.016,-.334,-.002,-.177],[.002,-.115,.029,-.082]],
      .036,.011,opening);
  }
  pin(pivot,iron,0,0,.034,.067);
  pin(pivot,silver,0,0,.026,.074);
  return amount=>{
    const angle=.009+.325*(1-amount);
    levers[0].rotation.z=-angle;levers[1].rotation.z=angle;
  };
}

function axe(parent){
  plate(parent,wood,[[-.051,-.044],[-.029,.06],[-.047,.35,-.037,.682],[.028,.682],
    [.023,.46,.039,.301],[.032,.043,.071,-.015],[.068,-.034],[.005,-.056,-.051,-.044]],.067,.012);
  plate(parent,iron,[[.103,.486],[.096,.652],[-.139,.654],[-.217,.654,-.318,.683],
    [-.364,.546,-.288,.391],[-.171,.494,-.085,.488]],.113,.009);
  plate(parent,steel,[[-.313,.685],[-.364,.546,-.286,.384],[-.258,.406],
    [-.325,.547,-.28,.674]],.129,.002);
}

function handsaw(parent){
  const blade=[[-.213,.385],[-.922,.334],[-.943,.333,-.945,.306],[-.94,.237]];
  for(let tooth=0;tooth<17;tooth++){
    const base=-.94+tooth*.041,level=.237-tooth*.006;
    blade.push([base+.03,level-.034],[base+.041,level-.006]);
  }
  blade.push([-.217,.13]);
  plate(parent,steel,blade,.026,.001);
  const opening=[[-.173,.262],[-.146,.322,-.089,.302],[-.04,.282,-.04,.216],
    [-.038,.054,-.089,.046],[-.164,.026,-.175,.091]];
  plate(parent,wood,[[-.248,.114],[-.25,.385],[-.086,.422],[.073,.411,.063,.316],
    [.038,.28],[.039,.04],[.085,-.012],[.076,-.047],[-.146,-.034],[-.236,.009,-.248,.114]],.073,.011,opening);
  for(const height of [.173,.326])pin(parent,iron,-.219,height,.014,.098);
}

function chainBar(parent,electric){
  const bar=group(parent,'GuideBar',-.038,-.066,electric?-.056:-.111);
  const length=electric?.494:.612,radius=electric?.046:.053;
  const rail=width=>[[.018,width],[-length,width],[-length-width,width,-length-width,0],
    [-length-width,-width,-length,-width],[.018,-width]];
  plate(bar,chain,rail(radius),.019,.002);
  plate(bar,steel,rail(radius-.006),.025,.001);
  pin(bar,iron,-length,0,.012,.03);
  const arc=radius*Math.PI,perimeter=2*(length+arc),count=Math.round(perimeter/.028);
  const links=new T.InstancedMesh(new T.BoxGeometry(.017,.012,.031),chain,count);
  group(bar,'Chain').add(links);
  const transform=new T.Matrix4();
  let stationary=false;
  return (amount,time)=>{
    if(!amount&&stationary)return;
    stationary=!amount;
    const advance=amount>0?(time*12)%1:0;
    for(let index=0;index<count;index++){
      const offset=(index+advance)*perimeter/count;
      const lower=offset>=length+arc;
      const along=lower?offset-length-arc:offset;
      const angle=Math.max(0,along-length)/radius;
      const horizontal=Math.min(length,along)+radius*Math.sin(angle);
      const vertical=radius*Math.cos(angle);
      transform.makeRotationZ(angle).setPosition(lower?horizontal-length:-horizontal,lower?-vertical:vertical,0);
      links.setMatrixAt(index,transform);
    }
    links.instanceMatrix.needsUpdate=true;
  };
}

function imported(parent,models,level){
  const part=models.getObjectByName('Forestry'+level).clone();
  part.castShadow=part.receiveShadow=true;
  parent.add(part);
  return part;
}

function powerSaw(parent,models,electric){
  const rig=group(parent,'Saw');
  rig.scale.setScalar(1.42);
  const body=group(rig,'Housing',-.389,.043,electric?.059:.021);
  imported(body,models,electric?7:4);
  const front=electric?[.123,-.012,.134]:[-.008,-.036,.176];
  group(body,'FrontGrip',...front);
  group(body,'RearGrip',.389,electric?-.021:-.04,electric?-.059:-.021);
  return chainBar(body,electric);
}

function cleaver(parent,models){
  const blade=group(parent,'WristBlade');
  imported(blade,models,5);
  group(blade,'WristSocket',.013,-.127,0);
  return amount=>{blade.rotation.z=.17*amount;blade.position.y=.035*amount};
}

function insetGem(color){
  const vertices=[],colors=[];
  const gold=new T.Color(0xc8ae77),rim=new T.Color(0x574839),stone=new T.Color(color);
  const sides=10;
  const point=(index,radius,depth)=>{
    const angle=index*Math.PI*2/sides;
    return [Math.cos(angle)*radius,Math.sin(angle)*radius,depth];
  };
  function face(first,second,third,tint,gain){
    vertices.push(...first,...second,...third);
    for(let corner=0;corner<3;corner++)colors.push(tint.r*gain,tint.g*gain,tint.b*gain);
  }
  const rings=[[1.2,-.48],[1.2,.035],[1.06,.20],[.96,.20],[.88,.14],[.64,.41]];
  for(let index=0;index<sides;index++){
    for(let band=0;band<rings.length-1;band++){
      const base=point(index,...rings[band]),next=point(index+1,...rings[band]);
      const inner=point(index,...rings[band+1]),far=point(index+1,...rings[band+1]);
      const tint=[rim,gold,gold,rim,stone][band];
      face(base,next,inner,tint,band===4?.55:1);
      face(next,far,inner,tint,band===4?1.25:1);
    }
    face(point(index,...rings.at(-1)),point(index+1,...rings.at(-1)),[0,0,.41],stone,1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

function brushedGold(){
  const size=128,grain=new Uint8Array(size*size*4);
  let seed=8271;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  for(let row=0;row<size;row++){
    let streak=0;
    for(let col=0;col<size;col++){
      const start=(row*size+col)*4;
      streak=.82*streak+13*(random()-.5);
      grain.fill(Math.min(255,226+streak+31*(random()-.5)),start,start+3);
      grain[start+3]=255;
    }
  }
  const texture=new T.DataTexture(grain,size,size);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.needsUpdate=true;
  return texture;
}

let goldTexture;
function gauntlet(parent,models){
  const armor=group(parent,'Gauntlet');
  const body=imported(armor,models,6);
  group(armor,'WristSocket',.012,-.242,0);
  body.material=body.material.clone();
  body.material.metalness=.36;
  body.material.roughness=.78;
  goldTexture??=brushedGold();
  body.material.map=goldTexture;
  body.material.color.setScalar(1.11);
  const geometry=body.geometry=body.geometry.clone();
  const rest=geometry.attributes.position;
  const uv=new T.BufferAttribute(new Float32Array(rest.count*2),2);
  for(let index=0;index<rest.count;index++){
    uv.setXY(index,(rest.getX(index)+.37*rest.getZ(index))*4,rest.getY(index)*5);
  }
  geometry.setAttribute('uv',uv);
  const thumbBase=new T.Vector3(-.105,.052,-.046);
  // Pinch, release and a separate four-finger fist. Each stone follows
  // the same deformation as its knuckle, including the wrapped thumb.
  const turns=[new T.Euler(0,-1.19,0,'YXZ'),new T.Euler(0,-.22,-.46,'YXZ'),
    new T.Euler(.12,-1.42,-.57,'YXZ')];
  const folded=new T.Vector3();
  function bend(point,phase,rotation){
    const {x,y,z}=point;
    if(x<-.113&&y>0&&y<.21){
      const weight=T.MathUtils.smoothstep(-x,.113,.164)*T.MathUtils.smoothstep(y,0,.10);
      folded.copy(point).sub(thumbBase).applyEuler(turns[phase]).add(thumbBase);
      if(!phase){folded.y+=.037;folded.x+=.011;folded.z-=.012}
      if(phase===2){folded.y+=.017;folded.x+=.03;folded.z-=.026}
      if(rotation)rotation.copy(turns[phase]);
      return point.lerp(folded,weight);
    }
    const distance=y-.18;
    if(distance<=0)return point;
    const index=phase===2?0:1-T.MathUtils.smoothstep(x,-.08,-.053);
    const middle=1-T.MathUtils.smoothstep(x,.021,.043);
    const curve=phase===2?T.MathUtils.lerp(14.6,12.4,middle):T.MathUtils.lerp(11.8,phase?13.7:9.25,middle);
    const angle=distance*curve;
    const radius=1/curve+z+.025+.054*middle*(distance/.28)**2;
    point.y=T.MathUtils.lerp(.18+Math.sin(angle)*radius,y,index);
    point.z=T.MathUtils.lerp(-.025-1/curve+Math.cos(angle)*radius,z+.08*distance,index);
    point.x-=distance*(index*.15+middle*(1-index)*(phase?.01:.09));
    if(rotation)rotation.x=-angle*(1-index);
    return point;
  }
  const point=new T.Vector3();
  geometry.morphAttributes.position=[];
  geometry.morphAttributes.normal=[];
  for(const phase of [0,1,2]){
    const positions=rest.clone();
    for(let index=0;index<rest.count;index++){
      bend(point.fromBufferAttribute(rest,index),phase);
      positions.setXYZ(index,point.x,point.y,point.z);
    }
    const bent=new T.BufferGeometry().setIndex(geometry.index).setAttribute('position',positions);
    bent.computeVertexNormals();
    geometry.morphAttributes.position.push(positions);
    geometry.morphAttributes.normal.push(bent.attributes.normal);
  }
  body.updateMorphTargets();
  const stones=[],inlay=paint(0xffffff,.12,.72);
  inlay.vertexColors=true;
  for(const [x,y,z,size,color] of [
    [-.004,.108,.081,.05,0x207f63],[-.097,.238,.019,.021,0xb7292a],
    [-.015,.254,.03,.022,0x215eae],[.067,.241,.017,.021,0x784298],
    [.131,.205,-.012,.017,0xe7ae20],[-.175,.135,-.055,.018,0xdc601c]
  ]){
    const socket=group(armor,'Socket',x,y,z);
    socket.scale.set(.91*size,1.09*size,size);
    mesh(socket,insetGem(color),inlay);
    const start=socket.position.clone();
    const poses=turns.map((_,phase)=>{
      const rotation=new T.Euler();
      const position=bend(start.clone(),phase,rotation);
      return {position,rotation:new T.Quaternion().setFromEuler(rotation)};
    });
    stones.push({socket,start,poses});
  }
  const neutral=new T.Quaternion();
  return (amount,time,release=0,fist=false)=>{
    const hold=fist?0:amount*(1-release),flick=fist?0:amount*release;
    body.morphTargetInfluences[0]=hold;
    body.morphTargetInfluences[1]=flick;
    body.morphTargetInfluences[2]=fist?amount:0;
    for(const {socket,start,poses:[before,after,closed]} of stones){
      if(fist){
        socket.position.lerpVectors(start,closed.position,amount);
        socket.quaternion.slerpQuaternions(neutral,closed.rotation,amount);
        continue;
      }
      socket.position.copy(start).multiplyScalar(1-amount)
        .addScaledVector(before.position,hold).addScaledVector(after.position,flick);
      socket.quaternion.slerpQuaternions(before.rotation,after.rotation,release);
      socket.quaternion.slerp(neutral,1-amount);
    }
  };
}

const builders=[null,shears,axe,handsaw,(parent,models)=>powerSaw(parent,models,false),cleaver,gauntlet,
  (parent,models)=>powerSaw(parent,models,true)];

export function tool(level=1,models){
  const model=new T.Group();
  model.name='Tool_'+level;
  model.userData.replacesHand=level===5||level===6;
  const animate=builders[level]?.(model,models);
  model.userData.swing=(amount,time=0,release=0,fist=false)=>animate?.(T.MathUtils.clamp(amount,0,1),time,release,fist);
  model.userData.swing(0);
  return model;
}
