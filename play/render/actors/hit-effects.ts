import {isSurface,part} from '../model.ts';
import type {ActorPose} from './actor-pose.ts';
import type {Bear} from '../../../packages/simulation/bear-state.ts';
import * as T from '../../vendor/three.module.min.js';
import {releaseModel} from '../release-view.ts';
import {bearSize} from '../../../packages/gameplay/bear-gait.ts';
import {reactions} from '../../../packages/gameplay/reactions.ts';

const amber=new T.Color(0xff841f),gold=new T.Color(0xffda48),ivory=new T.Color(0xfffbd9);
const white=new T.Color(0xffffff);
const rays=[.77,.45,.68,.5,.8,.49,.64,.4,.76,.5];

// Keep each burst outside the skeleton so it won't stretch with the pose.
// Mittens share the player's skin colour, but have their own material.
function hitBurst(scene:T.Scene,unit:T.Object3D,color:T.Color){
  const body=unit.getObjectByName('DoudouBody');
  const skin=body&&isSurface(body)&&'color' in body.material?body.material.color:undefined;
  const tints=new Map<T.Color,T.Color>();
  unit.traverse(node=>{
    if(!isSurface(node))return;
    const {material}=node;
    if(!('emissive' in material&&material.emissive instanceof T.Color))return;
    if(node instanceof T.SkinnedMesh||skin&&'color' in material&&material.color===skin){
      tints.set(material.emissive,material.emissive.clone());
    }
  });
  const geometry=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(rays.length*6*3),3).setUsage(T.DynamicDrawUsage);
  const colors=[];
  for(const length of rays){
    const edge=length>.6?gold:amber;
    for(const color of [ivory,edge,ivory,ivory,ivory,edge])colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute('position',positions);
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    toneMapped:false,side:T.DoubleSide,forceSinglePass:true});
  const burst=new T.Mesh(geometry,material);
  burst.name='HitBurst';
  burst.frustumCulled=false;
  burst.visible=false;
  scene.add(burst);
  let lit=false;
  function update(camera:T.Camera,elapsed:number,angle:number,brightness:number){
    burst.visible=elapsed>=0&&elapsed<.24;
    const flash=burst.visible?brightness:0;
    if(lit||flash)tints.forEach((base,tint)=>tint.copy(base).lerp(color,flash));
    lit=flash>0;
    if(!burst.visible)return false;
    burst.quaternion.copy(camera.quaternion);

    // A compact bright centre opens out into alternating long and short
    // tapered streaks. At the end their tips and tails meet.
    const t=Math.max(0,elapsed/.24),spread=1-(1-t)**3;
    material.opacity=1-t*t;
    for(let i=0;i<rays.length;i++){
      const a=i*Math.PI*2/rays.length+angle;
      const c=Math.cos(a),s=Math.sin(a),length=rays[i];
      const outer=length*(.61+.64*spread),inner=length*1.25*t;
      const mid=inner+(outer-inner)*.34,width=(1-t)*.078;
      const j=i*6;
      positions.setXYZ(j,c*inner,s*inner,0);
      positions.setXYZ(j+1,c*mid+s*width,s*mid-c*width,0);
      positions.setXYZ(j+2,c*outer,s*outer,0);
      positions.copyAt(j+3,positions,j);
      positions.copyAt(j+4,positions,j+2);
      positions.setXYZ(j+5,c*mid-s*width,s*mid+c*width,0);
    }
    positions.needsUpdate=true;
    return true;
  }
  function dispose(){
    tints.forEach((base,tint)=>tint.copy(base));
    releaseModel(burst);
  }
  return {burst,update,dispose};
}

export function stunStars(parent:T.Object3D){
  const star=new T.Shape();
  for(let i=0;i<10;i++){
    const a=(i/5+.5)*Math.PI,r=i%2?.065:.155;
    star[i?'lineTo':'moveTo'](r*Math.cos(a),r*Math.sin(a));
  }
  const geometry=new T.ExtrudeGeometry(star,{depth:.025,bevelEnabled:false});
  const gold=new T.MeshBasicMaterial({color:0xffd347});
  const stars=new T.Group();
  parent.add(stars);
  for(let i=0;i<3;i++)stars.add(new T.Mesh(geometry,gold));
  stars.visible=false;
  return stars;
}

export function bearImpact(scene:T.Scene,unit:T.Object3D){
  const {burst,update}=hitBurst(scene,unit,amber);
  return (b:Bear,camera:T.Camera,enabled:boolean)=>{
    const hit=b.followUp??b;
    const tool=hit.denimHit==='tool'||hit.denimHit==='log';
    const elapsed=enabled&&unit.visible&&(tool||hit.denimHit==='punch')&&hit.denimTime>0
      ?hit.denimDuration-hit.denimTime:Infinity;
    if(!update(camera,elapsed,tool?.32:.11,.31*Math.max(0,1-elapsed/.16)**2))return;
    const yaw=hit.denimYaw??b.yaw,size=bearSize(b.kind);
    const reach=size*(.83+.65*Math.abs(Math.cos(b.yaw-yaw)));
    burst.position.copy(unit.position);
    burst.position.x-=Math.cos(yaw)*reach;
    burst.position.z-=Math.sin(yaw)*reach;
    burst.position.y+=1.31*size;
    const range=camera.position.distanceTo(burst.position);
    burst.translateZ(Math.min(.16,range*.12));
    burst.scale.setScalar(Math.min(tool?1.18:1,range*.28));
  };
}

export function playerHitEffect(scene:T.Scene,unit:T.Object3D){
  const stars=stunStars(scene);
  const {burst,update,dispose}=hitBurst(scene,unit,white);
  const chest=part(unit,'Chest');
  let lastAge=Infinity,hand=1;
  function show(s:ActorPose|undefined,camera:T.PerspectiveCamera,enabled:boolean){
    // Use confirmed hit clocks, including the first beat of a fatal hit.
    // A warning, dodge, load change or health refill never starts a flash.
    let elapsed=Infinity,yaw=0;
    if(enabled&&s){
      if(s.defeat&&'elapsed' in s.defeat&&s.hp===0){
        elapsed=s.defeat.elapsed;
        yaw=s.yaw+Math.PI;
      }else if(s.bearRecoil){
        elapsed=s.bearRecoil.duration-s.bearRecoil.left;
        yaw=s.bearRecoil.yaw;
      }else if(s.reaction){
        elapsed=reactions[s.reaction.kind]?.duration-s.reaction.left;
        yaw=s.reaction.yaw;
      }
    }
    stars.visible=!!(enabled&&s?.thirdPerson!==false&&s?.reaction?.kind==='log'&&elapsed>=0&&s.reaction.left>0);
    if(stars.visible&&s?.reaction){
      stars.position.copy(unit.position);
      const scale=T.MathUtils.smoothstep(elapsed,0,.16)*T.MathUtils.smoothstep(s.reaction.left,0,.25);
      stars.children.forEach((star,i)=>{
        const a=i*Math.PI*2/3+elapsed*6.8;
        star.position.set(.47*Math.cos(a),1.92+.085*Math.sin(2*a),.47*Math.sin(a));
        star.quaternion.copy(camera.quaternion);
        star.rotateZ(a);
        star.scale.setScalar(.79*scale);
      });
    }
    if(s&&elapsed<lastAge)hand=Math.sin(s.yaw-yaw)<-.001?-1:1;
    lastAge=elapsed;
    const flash=.87*(1-T.MathUtils.smoothstep(elapsed,.015,.16));
    if(!update(camera,elapsed,.19,flash)||!s)return;
    if(s.thirdPerson===false){
      // Keep the spark next to the struck hand, clear of the bear's snout.
      // Choose a side once so a turn doesn't flip it across the reticle.
      const half=.42/camera.projectionMatrix.elements[5];
      const side=hand*Math.min(1,camera.aspect);
      burst.position.set(.69*half*side,-.73*half,-.42).applyQuaternion(camera.quaternion).add(camera.position);
      burst.scale.setScalar(.29*half);
      return;
    }
    chest.getWorldPosition(burst.position);
    burst.position.x-=.42*Math.cos(yaw);
    burst.position.z-=.42*Math.sin(yaw);
    burst.position.y+=.12;
    const range=camera.position.distanceTo(burst.position);
    burst.translateZ(Math.min(.24,range*.12));
    burst.scale.setScalar(Math.min(1,range*.28));
  }
  return {show,dispose(){
    releaseModel(stars);
    dispose();
  }};
}
