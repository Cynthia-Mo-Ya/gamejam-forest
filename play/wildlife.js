import * as T from "./vendor/three.module.min.js";
import {batchRigid} from "./batch.js";

const {sin,cos,PI,hypot}=Math;
const palette={deer:0xffedbc,fox:0xea6328,hare:0xe6e4ce,owl:0x855134};
const dark=0x382a28,cream=0xfff2d7,bronze=0xc28442;
const sphere=new T.SphereGeometry(1,16,10),fur=new Map();
function mesh(g,geo,color,x,y,z){
  if(!fur.has(color))fur.set(color,new T.MeshStandardMaterial({color,roughness:.84}));
  const obj=new T.Mesh(geo,fur.get(color));
  obj.position.set(x,y,z);obj.castShadow=obj.receiveShadow=true;g.add(obj);return obj;
}
function shape(g,tone,x,y,z,w,h,d,tilt=0){
  const o=mesh(g,sphere,tone,x,y,z);o.scale.set(w,h,d);o.rotation.z=tilt;return o;
}
function branch(g,from,to,w,tone=bronze){
  const a=new T.Vector3(...from),b=new T.Vector3(...to);
  const o=mesh(g,new T.CylinderGeometry(w*.63,w,a.distanceTo(b),9),tone,...a.clone().lerp(b,.5).toArray());
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize());
}
function creature(kind){
  const g=new T.Group(),c=palette[kind];
  const owl=kind==="owl",deer=kind==="deer",hare=kind==="hare";
  const h=deer?1.68:owl?1.06:hare?.75:.93,z=deer?.43:owl?.04:.18;
  if(deer){
    shape(g,c,0,1.01,0,.335,.425,.71);
    shape(g,c,0,1.3,.34,.215,.464,.234).rotation.x=.34;
    for(const s of [-1,1]){
      for(const j of [-1,1]){
        const x=s*.17,b=j*.37;
        branch(g,[x,1.06,b],[x,.16,b+j*.05],.095,c);
        shape(g,dark,x,.13,b+j*.05,.07,.116,.091);
      }
      for(let j=0;j<5;j++)shape(g,0xd38844,s*(.305-.011*j),1.13+.08*(j%2),-.085*j,.034,.044,.047);
      branch(g,[.12*s,h+.17,z],[s*.41,h+.71,z-.13],.064);
      branch(g,[.255*s,h+.41,z-.06],[.6*s,h+.58,z-.03],.047);
      branch(g,[.33*s,h+.57,z-.093],[.29*s,h+.81,z-.12],.041);
      branch(g,[.52*s,h+.54,z-.048],[.57*s,h+.7,z+.06],.033);
    }
  }else{
    shape(g,c,0,h-.34,0,.315,h-.3,.335);
    shape(g,cream,0,h-.4,.177,.21,(h-.27)*.73,.19);
    for(const s of [-1,1]){
      shape(g,owl?0x683e31:c,s*.272,h-.38,0,.105,.272,.196,s*.21);
      shape(g,owl?bronze:dark,.136*s,.09,.135,.103,.079,.177);
    }
    if(!owl&&!hare){
      shape(g,c,.4,.43,-.31,.194,.476,.205,-.85);
      shape(g,cream,.66,.66,-.31,.147,.235,.156,-.85);
    }
  }
  shape(g,c,0,h,z,.348,.307,.312);
  for(const s of [-1,1]){
    if(!owl){
      shape(g,c,s*.22,h+(hare?.422:.21),z-.046,.098,hare?.332:.215,.084,-s*(deer?.96:hare?.26:.53));
      shape(g,0xc46a50,s*.23,h+(hare?.43:.245),z+.027,.046,hare?.23:.119,.027,-s*(deer?.96:hare?.26:.53));
    }else{
      shape(g,dark,s*.216,h+.187,z,.105,.194,.104,-s*.72);
      shape(g,cream,s*.146,h,z+.19,.185,.187,.099);
      shape(g,0xeb9c30,s*.146,h,z+.273,.102,.1,.054);
    }
    shape(g,dark,s*.148,h+.015,z+.279,owl?.068:.037,owl?.071:.054,.059);
    shape(g,0xffffff,s*.146+.008,h+.039,z+.331,.014,.013,.009);
  }
  if(!owl)shape(g,cream,0,h-.094,z+.246,.18,.139,.18);
  shape(g,owl?0xe7841c:dark,0,h-.064,z+(owl?.325:.404),.061,owl?.092:.049,.069);
  return batchRigid(g);
}
function patch(kind){
  const g=new T.Group();
  if(kind==="owl")mesh(g,new T.CylinderGeometry(.32,.44,.78,13),0x6d4730,0,.35,0);
  for(let i=0;i<11;i++){
    const a=i*2.4,r=1.08+.41*sin(i*i),x=r*sin(a),z=r*cos(a),h=.24+.17*sin(a*3);
    if(kind==="fox"||kind==="hare"){
      shape(g,cream,x,h*.5,z,.064,h*.64,.069);
      shape(g,kind==="fox"?0xe6552f:0xf4bc42,x,h,z,.16,.112,.162);
      shape(g,cream,x+.052,h+.086,z+.026,.031,.033,.032);
    }else{
      shape(g,i%2?0x748674:0x77808a,x,.065,z,.24,.18,.16);
      for(const j of [-1,1])shape(g,i%2?0x62b69b:0x83cebf,x+j*.061,.16+h*.6,z,.06,h,.075,j*.34);
    }
  }
  return batchRigid(g);
}
export function wildlife(scene,s,ground){
  const models={},beds={};
  const gem=new T.Mesh(new T.OctahedronGeometry(.136),new T.MeshBasicMaterial({color:0xa3ffea}));
  const ring=new T.Mesh(new T.TorusGeometry(.244,.018,6,24),new T.MeshBasicMaterial({color:0xffe999}));
  gem.add(ring);
  const groups=s.encounters.map(p=>{
    const g=new T.Group(),k=p.kind;
    const animal=(models[k]??=creature(k)).clone(),bed=(beds[k]??=patch(k)).clone(),spark=gem.clone();
    g.name="ForestGift_"+k;g.add(animal,bed,spark);scene.add(g);
    g.position.set(p.x-96,ground(p.x,p.y),p.y-64);
    return {g,animal,spark,p};
  });
  return t=>{
    for(const {g,animal,spark,p} of groups){
      const x=s.x-p.x,z=s.y-p.y,d=hypot(x,z);
      g.visible=d<68;
      if(!g.visible)continue;
      const clock=t+p.x,hello=Math.max(0,1-d/9);
      animal.rotation.y=d<14?Math.atan2(x,z):p.x*.32;
      animal.rotation.x=.035*sin(clock*3)+.19*hello*Math.max(0,sin(clock*4));
      animal.position.y=(p.kind==="owl"?.73:0)+(p.kind==="hare"?.29:.048)*Math.max(0,sin(clock*4));
      animal.scale.y=1+.023*sin(clock*3);
      spark.visible=p.cooldown<=0;
      spark.rotation.y=t*2.4; spark.position.y=(p.kind==="deer"?3.14:p.kind==="owl"?2.55:1.91)+.12*sin(clock*3);
    }
  };
}
