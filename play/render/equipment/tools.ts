import * as T from '../../vendor/three.module.min.js';

import {gauntlet} from './gauntlet.ts';
import {group,mesh,paint,imported} from './parts.ts';

const steel=paint(0xb2bdc2,.28,.4),silver=paint(0xdee3e1,.28,.4),iron=paint(0x536067,.28,.4);
const red=paint(0xd44631),wood=paint(0xbb713b),chain=paint(0x393e40,.28,.4);
export const toolMaterials=[steel,silver,iron,red,wood,chain];

function pin(parent:T.Group,material:T.Material,x:number,y:number,radius:number,depth:number){
  const part=mesh(parent,new T.CylinderGeometry(radius,radius,depth,24),material,x,y);
  part.rotation.x=Math.PI/2;
}

type Outline=([number,number]|[number,number,number,number])[];
function contour(rows:Outline){
  const path=new T.Shape();
  path.moveTo(rows[0][0],rows[0][1]);
  for(const row of rows.slice(1)){
    if(row.length===4)path.quadraticCurveTo(...row);
    else path.lineTo(...row);
  }
  path.closePath();
  return path;
}

function plate(parent:T.Group,material:T.Material,outline:Outline,depth:number,bevel=.003,hole?:Outline){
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

function shears(parent:T.Group){
  const pivot=group(parent,'Shears',0,.19);
  const levers:T.Group[]=[];
  for(const side of [-1,1]){
    const lever=group(pivot,side===1?'RightLoop':'LeftLoop',0,0,side*.014);
    levers.push(lever);
    const arm=group(lever,'Blade');
    arm.scale.x=side;
    plate(arm,steel,[[.11,-.072],[.028,.038],[.003,.535],[-.003,.56,-.016,.541],
      [-.047,.466,-.057,.036],[-.038,-.021],[.062,-.103]],.021,.002);
    plate(arm,silver,[[.027,.044],[.002,.538],[-.006,.51],[.011,.044]],.026,0);
    const opening:Outline=[[.064,-.113],[.089,-.072,.134,-.096],[.18,-.121,.169,-.211],
      [.157,-.301,.096,-.293],[.032,-.286,.043,-.18],[.047,-.136,.064,-.113]];
    plate(arm,red,[[.023,-.051],[.059,-.027],[.105,-.04],[.23,-.042,.217,-.201],
      [.209,-.352,.09,-.342],[-.016,-.334,-.002,-.177],[.002,-.115,.029,-.082]],
      .036,.011,opening);
  }
  pin(pivot,iron,0,0,.034,.067);
  pin(pivot,silver,0,0,.026,.074);
  return (amount:number)=>{
    const angle=.009+.325*(1-amount);
    levers[0].rotation.z=-angle;levers[1].rotation.z=angle;
  };
}

function axe(parent:T.Group){
  plate(parent,wood,[[-.051,-.044],[-.029,.06],[-.047,.35,-.037,.682],[.028,.682],
    [.023,.46,.039,.301],[.032,.043,.071,-.015],[.068,-.034],[.005,-.056,-.051,-.044]],.067,.012);
  plate(parent,iron,[[.103,.486],[.096,.652],[-.139,.654],[-.217,.654,-.318,.683],
    [-.364,.546,-.288,.391],[-.171,.494,-.085,.488]],.113,.009);
  plate(parent,steel,[[-.313,.685],[-.364,.546,-.286,.384],[-.258,.406],
    [-.325,.547,-.28,.674]],.129,.002);
}

function handsaw(parent:T.Group){
  const blade:Outline=[[-.213,.385],[-.922,.334],[-.943,.333,-.945,.306],[-.94,.237]];
  for(let tooth=0;tooth<17;tooth++){
    const base=-.94+tooth*.041,level=.237-tooth*.006;
    blade.push([base+.03,level-.034],[base+.041,level-.006]);
  }
  blade.push([-.217,.13]);
  plate(parent,steel,blade,.026,.001);
  const opening:Outline=[[-.173,.262],[-.146,.322,-.089,.302],[-.04,.282,-.04,.216],
    [-.038,.054,-.089,.046],[-.164,.026,-.175,.091]];
  plate(parent,wood,[[-.248,.114],[-.25,.385],[-.086,.422],[.073,.411,.063,.316],
    [.038,.28],[.039,.04],[.085,-.012],[.076,-.047],[-.146,-.034],[-.236,.009,-.248,.114]],.073,.011,opening);
  for(const height of [.173,.326])pin(parent,iron,-.219,height,.014,.098);
}

function chainBar(parent:T.Group,electric:boolean){
  const bar=group(parent,'GuideBar',-.038,-.066,electric?-.056:-.111);
  const length=electric?.494:.612,radius=electric?.046:.053;
  const rail=(width:number):Outline=>[[.018,width],[-length,width],[-length-width,width,-length-width,0],
    [-length-width,-width,-length,-width],[.018,-width]];
  plate(bar,chain,rail(radius),.019,.002);
  plate(bar,steel,rail(radius-.006),.025,.001);
  pin(bar,iron,-length,0,.012,.03);
  const arc=radius*Math.PI,perimeter=2*(length+arc),count=Math.round(perimeter/.028);
  const links=new T.InstancedMesh(new T.BoxGeometry(.017,.012,.031),chain,count);
  group(bar,'Chain').add(links);
  const transform=new T.Matrix4();
  let stationary=false;
  return (amount:number,time:number)=>{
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

function powerSaw(parent:T.Group,models:T.Object3D|undefined,electric:boolean){
  const rig=group(parent,'Saw');
  rig.scale.setScalar(1.42);
  const body=group(rig,'Housing',-.389,.043,electric?.059:.021);
  imported(body,models,electric?7:4);
  const front:T.Vector3Tuple=electric?[.123,-.012,.134]:[-.008,-.036,.176];
  group(body,'FrontGrip',...front);
  group(body,'RearGrip',.389,electric?-.021:-.04,electric?-.059:-.021);
  return chainBar(body,electric);
}

function cleaver(parent:T.Group,models?:T.Object3D){
  const blade=group(parent,'WristBlade');
  imported(blade,models,5);
  group(blade,'WristSocket',.013,-.127,0);
  return (amount:number)=>{blade.rotation.z=.17*amount;blade.position.y=.035*amount};
}

type Swing=(amount:number,time:number,release:number,fist:boolean)=>void;
type Builder=(parent:T.Group,models?:T.Object3D)=>Swing|void;
const builders:(Builder|null)[]=[null,shears,axe,handsaw,(parent,models)=>powerSaw(parent,models,false),cleaver,gauntlet,
  (parent,models)=>powerSaw(parent,models,true)];

export function tool(level=1,models?:T.Object3D){
  const model=new T.Group();
  model.name='Tool_'+level;
  model.userData.replacesHand=level===5||level===6;
  const animate=builders[level]?.(model,models);
  const swing=(amount:number,time=0,release=0,fist=false)=>animate?.(T.MathUtils.clamp(amount,0,1),time,release,fist);
  model.userData.swing=swing;
  swing(0);
  return model;
}
