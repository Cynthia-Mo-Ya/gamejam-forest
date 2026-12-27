import * as T from '../../vendor/three.module.min.js';
import {mergeGeometries,mergeGroups} from '../../vendor/BufferGeometryUtils.js';
import {plankInk} from '../../ui/cover-ink.ts';

const {sin,cos,PI}=Math;
const turn=2*PI;
// Insets traced in the original 330 × 66 artwork. Leave a couple of pixels
// inside the alpha edge for mipmaps, then roll the bevel out to the silhouette.
const outlines=[
  [[11,41],[13,31],[18,20],[24,16],[34,14],[104,10],[192,7],[266,5],[288,6],[298,10],[304,17],[307,24],[304,29],[307,34],[305,42],[299,48],[289,52],[268,54],[174,55],[94,57],[37,60],[21,59],[15,54],[11,47]],
  [[9,37],[11,26],[16,21],[24,17],[47,14],[107,8],[189,7],[281,6],[298,9],[307,15],[311,22],[308,27],[312,34],[311,41],[305,48],[293,53],[263,55],[182,56],[102,59],[31,60],[20,58],[13,52],[9,45]]
];
function add(parent:T.Group,geometry:T.BufferGeometry,material:T.Material|T.Material[],x=0,y=0,z=0){
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
function plank(group:T.Group,row:number,edge:T.MeshStandardMaterial){
  const shape=new T.Shape(outlines[row].map(([x,y])=>new T.Vector2((x-165)*.01,(33-y)*.0124)));
  const geo=new T.ExtrudeGeometry(shape,{depth:.094,bevelThickness:.036,bevelSize:.025,bevelSegments:4});
  const {position,uv}=geo.attributes;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    uv.setXY(i,.5+x/3.3,.5+y/.82);
    // A slightly crowned cut face catches light across the grain.
    position.setZ(i,z-.11*y*y-.004*x*x);
  }
  geo.computeVertexNormals();
  const map=new T.CanvasTexture(plankInk(row));
  map.colorSpace=T.SRGBColorSpace;
  map.needsUpdate=true;
  const ink=new T.MeshStandardMaterial({map,roughness:.86,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.19});
  const [caps,sides]=geo.groups;
  // ExtrudeGeometry emits the back cap before the front cap.
  geo.clearGroups();
  geo.addGroup(0,caps.count/2,1);
  geo.addGroup(caps.count/2,caps.count/2,0);
  geo.addGroup(sides.start,sides.count,1);
  // Re-index the back and bevel together without touching the face UVs.
  add(group,mergeGroups(geo),[ink,edge],0,0,.11);
  return ink;
}

// The same growth variations carry along the length of the bark and around
// the end grain. Tilt the cuts toward the viewer, exposing the sawn ends.
function timber(parent:T.Group,x:number,y:number,z:number,length:number,radius:number,horizontal:boolean,seed:number,bark:T.MeshStandardMaterial,cut:T.MeshStandardMaterial){
  const sections=48,steps=18;
  const geo=new T.CylinderGeometry(radius,radius,length,sections,steps);
  const {position,uv}=geo.attributes;
  for(let i=0;i<position.count;i++){
    // Concentrate four mesh loops around the rounded lip of each end.
    const u=position.getY(i)/length;
    const t=horizontal ? .5*sin(PI*u) : u,a=Math.atan2(position.getX(i),position.getZ(i));
    const phase=13*a+seed+.42*sin(7*t+seed+3*a);
    const bulge=1+.032*sin(5*a+seed)+.017*cos(phase)+.012*sin(4*t+seed);
    const roll=horizontal?Math.min(1,(.5-Math.abs(u))*steps/3):1;
    const r=bulge*(.68+.32*sin(PI*.5*roll));
    // Recess the posts behind the sliding boards, leaving their feet round.
    const recess=horizontal?0:Math.min(1,Math.max(0,(t+.15)*12));
    const depth=position.getZ(i)*r;
    const tilt=horizontal?-1.28*t*depth:-.36*depth;
    position.setXYZ(i,position.getX(i)*r+.019*sin(5*t+seed),t*length+tilt,depth-.115*recess);
    if(i<(sections+1)*(steps+1))uv.setX(i,uv.getX(i)+seed*.19+.007*sin(7*t+seed+3*a));
  }
  geo.computeVertexNormals();
  // CylinderGeometry writes both cut ends consecutively.
  const [wall,top,bottom]=geo.groups;
  geo.clearGroups();
  geo.addGroup(wall.start,wall.count,0);
  geo.addGroup(top.start,top.count+bottom.count,1);
  const log=add(parent,geo,[bark,cut],x,y,z);
  if(horizontal){log.rotation.z=-PI/2;log.scale.z=.72}
  return log;
}
function wood(end:boolean){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle=end?'#e6a65b':'#9a5731';ctx.fillRect(0,0,256,256);
  ctx.lineCap='round';
  for(let i=0;i<(end?6:58);i++){
    const n=i+1;
    ctx.beginPath();
    for(let j=0;j<=96;j++){
      const t=j/96,a=t*turn,r=n*21+5*sin(a*3+n*.3)+2.8*cos(a*6);
      if(end)ctx.lineTo(123+r*cos(a),135+r*sin(a));
      else ctx.lineTo(n*4.4+2*sin(n)+3.5*sin(7*t+n*.37)+1.3*sin(11*t+n),256*t);
    }
    ctx.lineWidth=end?5:2.6+2.5*cos(n*13.7);
    ctx.strokeStyle=end?'#914417a0':i%3===0?'#501d0b45':'#fabb6645';ctx.stroke();
  }
  if(!end){
    // Split grain and tapered knots interrupt the long bark fibres.
    for(let i=0;i<24;i++){
      const x=(113*i)%256,y=(71*i)%256;
      ctx.beginPath();ctx.moveTo(x,y-35);
      ctx.quadraticCurveTo(x-10,y+5,x+2,y+21);
      ctx.quadraticCurveTo(x-4,y,x,y-35);
      ctx.fillStyle='#5521074a';ctx.fill();
      if(i%4===0){
        ctx.beginPath();ctx.ellipse(x+1,y,3,7,-.15,0,turn);
        ctx.fill();ctx.strokeStyle='#ffbe735c';ctx.lineWidth=2;ctx.stroke();
      }
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.wrapS=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({map,roughness:.91});
}
function binding(strands:T.BufferGeometry[],x:number,side:number){
  // Twist three strands around the same two coils, with a crossed return
  // behind the pole. The outer ridges cast their own shadows.
  for(let strand=0;strand<3;strand++){
    const points=[];
    for(let i=0;i<=240;i++){
      const t=i/240,a=turn*(2*t+.5),twist=turn*(22*t+strand/3);
      const r=.221+.026*cos(twist);
      points.push(new T.Vector3(x+r*sin(a),1.065+.192*t+.029*side*sin(a)+.026*sin(twist),r*cos(a)));
    }
    strands.push(new T.TubeGeometry(new T.CatmullRomCurve3(points),240,.031,6));
  }
}
interface Face {
  ink:T.MeshStandardMaterial;
  rim:T.MeshStandardMaterial;
  end:T.MeshStandardMaterial;
  bevel:T.MeshStandardMaterial;
  weight:number;
}

export function coverSign(parent:T.Group){
  const bark=wood(false),cut=wood(true);
  const hemp=new T.MeshStandardMaterial({color:0xe7ac58,roughness:.98});
  const strands:T.BufferGeometry[]=[];
  for(const side of [-1,1]){
    const x=side*1.30;
    timber(parent,x,1.33,0,2.94,.18,false,side,bark,cut);
    binding(strands,x,side);
  }
  add(parent,mergeGeometries(strands),hemp);
  timber(parent,1.78,2.8,0,.94,.053,true,3,bark,cut).scale.z=1;
  const faces:Face[]=[];
  const height=.752,top=2.8;
  const boards=[0,1].map(row=>{
    const board=new T.Group();
    board.position.y=top-height*(row+.5);
    parent.add(board);
    const rim=bark.clone(),end=cut.clone();
    const log=timber(board,0,0,.002,3.43+row*.045,.281,true,row+4,rim,end);
    log.rotation.z+=.018;
    log.scale.x=1.30;
    const bevel=new T.MeshStandardMaterial({color:0xc57b32,roughness:.82});
    faces.push({ink:plank(board,row,bevel),rim,end,bevel,weight:0});
    return board;
  });
  let previous=0;
  function update(time:number,hover:number,pressed:boolean,still:boolean,selected:number,zoom:number){
    const dt=Math.max(0,Math.min(.1,time-previous));previous=time;
    boards.forEach((board,i)=>{
      const {ink,rim,end,bevel}=faces[i];
      const active=i===hover,down=active&&pressed;
      const face=faces[i];
      face.weight+=((i===selected?1:0)-face.weight)*(still?1:1-Math.exp(-18*dt));
      const chosen=face.weight*zoom,dim=zoom-chosen;
      const accent=chosen+.36*Math.sin(PI*chosen);
      const target=.102*accent+(active?(down?-.048:.095-.06*chosen):0);
      board.position.z+=(target-board.position.z)*(still?1:1-Math.exp(-(down?40:18)*dt));
      const lift=board.position.z/.095;
      board.scale.set(1+.032*lift,1+.067*accent,1);
      ink.emissiveIntensity=Math.max(0,.19*(1-dim)+.18*lift);
      ink.color.setScalar(1+.13*lift-.73*dim);
      rim.color.setScalar(1-.62*dim);
      end.color.setScalar(1-.62*dim);
      bevel.color.set(0xc57b32).multiplyScalar(1+chosen-.62*dim);
    });
  }
  return {boards,update,top,height};
}
