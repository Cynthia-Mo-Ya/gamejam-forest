import * as T from '../../vendor/three.module.min.js';

import {random as sequence} from '../random.ts';
import {group,mesh,paint,imported} from './parts.ts';

function insetGem(color:number){
  const vertices:number[]=[],colors:number[]=[];
  const gold=new T.Color(0xc8ae77),rim=new T.Color(0x574839),stone=new T.Color(color);
  const sides=10;
  const point=(index:number,radius:number,depth:number):T.Vector3Tuple=>{
    const angle=index*Math.PI*2/sides;
    return [Math.cos(angle)*radius,Math.sin(angle)*radius,depth];
  };
  function face(first:T.Vector3Tuple,second:T.Vector3Tuple,third:T.Vector3Tuple,tint:T.Color,gain:number){
    vertices.push(...first,...second,...third);
    for(let corner=0;corner<3;corner++)colors.push(tint.r*gain,tint.g*gain,tint.b*gain);
  }
  const rings:[number,number][]=[[1.2,-.48],[1.2,.035],[1.06,.20],[.96,.20],[.88,.14],[.64,.41]];
  for(let index=0;index<sides;index++){
    for(let band=0;band<rings.length-1;band++){
      const base=point(index,...rings[band]),next=point(index+1,...rings[band]);
      const inner=point(index,...rings[band+1]),far=point(index+1,...rings[band+1]);
      const tint=[rim,gold,gold,rim,stone][band];
      face(base,next,inner,tint,band===4?.55:1);
      face(next,far,inner,tint,band===4?1.25:1);
    }
    face(point(index,...rings.at(-1)!),point(index+1,...rings.at(-1)!),[0,0,.41],stone,1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

function brushedGold(){
  const size=128,grain=new Uint8Array(size*size*4);
  const random=sequence(8271);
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

// Static deformation targets belong to the imported model. Only the actual
// morph weights and the six socket transforms vary between players.
type Stone={gem:T.BufferGeometry;size:number;start:T.Vector3;poses:{position:T.Vector3;rotation:T.Quaternion}[]};
const shapes=new WeakMap<T.BufferGeometry,{geometry:T.BufferGeometry;stones:Stone[]}>();

function gloveShape(source:T.BufferGeometry){
  const existing=shapes.get(source);
  if(existing)return existing;
  const geometry=source.clone();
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
  function bend(point:T.Vector3,phase:number,rotation?:T.Euler){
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
  const stones:Stone[]=[];
  for(const [x,y,z,size,color] of [
    [-.004,.108,.081,.05,0x207f63],[-.097,.238,.019,.021,0xb7292a],
    [-.015,.254,.03,.022,0x215eae],[.067,.241,.017,.021,0x784298],
    [.131,.205,-.012,.017,0xe7ae20],[-.175,.135,-.055,.018,0xdc601c]
  ]){
    const start=new T.Vector3(x,y,z);
    const poses=turns.map((_,phase)=>{
      const rotation=new T.Euler();
      const position=bend(start.clone(),phase,rotation);
      return {position,rotation:new T.Quaternion().setFromEuler(rotation)};
    });
    stones.push({gem:insetGem(color),size,start,poses});
  }
  const shape={geometry,stones};
  shapes.set(source,shape);
  function release(){
    source.removeEventListener('dispose',release);
    shapes.delete(source);
    geometry.dispose();
    for(const {gem} of stones)gem.dispose();
  }
  source.addEventListener('dispose',release);
  return shape;
}

export function includeGloveShapes(shared:Set<T.BufferGeometry|T.Material>){
  for(const item of shared){
    if(!(item instanceof T.BufferGeometry))continue;
    const shape=shapes.get(item);
    if(!shape)continue;
    shared.add(shape.geometry);
    for(const {gem} of shape.stones)shared.add(gem);
  }
}

let goldTexture:T.DataTexture|undefined;
export function gauntlet(parent:T.Group,models?:T.Object3D){
  const armor=group(parent,'Gauntlet');
  const body=imported(armor,models,6);
  group(armor,'WristSocket',.012,-.242,0);
  body.material=body.material.clone();
  body.material.metalness=.36;
  body.material.roughness=.78;
  goldTexture??=brushedGold();
  body.material.map=goldTexture;
  body.material.color.setScalar(1.11);
  const shape=gloveShape(body.geometry);
  body.geometry=shape.geometry;
  body.updateMorphTargets();
  const inlay=paint(0xffffff,.12,.72);
  inlay.vertexColors=true;
  const stones=shape.stones.map(({start,poses,size,gem})=>{
    const socket=group(armor,'Socket',start.x,start.y,start.z);
    socket.scale.set(.91*size,1.09*size,size);
    mesh(socket,gem,inlay);
    return {socket,start,poses};
  });
  const neutral=new T.Quaternion();
  const influences=body.morphTargetInfluences!;
  return (amount:number,_time:number,release=0,fist=false)=>{
    const hold=fist?0:amount*(1-release),flick=fist?0:amount*release;
    influences[0]=hold;
    influences[1]=flick;
    influences[2]=fist?amount:0;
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
