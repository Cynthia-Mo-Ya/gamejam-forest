import * as T from '../../vendor/three.module.min.js';
import {group,mesh,box,contact,printedMap,floor,oval as rounded,rod as cylinder} from './cabin-kit.ts';
import {woodAtlas} from '../town/building-atlas.ts';
import {beveledBox} from '../beveled-box.ts';
import {recruitPosterPixels,posterWidth,posterHeight} from '../recruit-poster.ts';

const {PI,sin,cos}=Math;
const enamel=(color:number,metalness=0)=>new T.MeshStandardMaterial({color,metalness,roughness:.43});
const paint=(color:number)=>new T.MeshBasicMaterial({color});
function oval(g:T.Object3D,m:T.Material|number,x:number,y:number,z:number,w:number,h=w,d=w){
  return rounded(g,m,x,y,z,w,h,d,true);
}
function rod(g:T.Object3D,m:T.Material|number,a:[number,number,number],b:[number,number,number],r:number){
  return cylinder(g,m,a,b,r,10);
}
function print(w:number,h:number,draw:(pen:CanvasRenderingContext2D)=>void){
  const map=printedMap(w,h,draw);
  return map?new T.MeshBasicMaterial({map,side:T.DoubleSide}):paint(0xffe4ad);
}
function* poster(parent:T.Object3D,image?:ImageData){
  const g=group(parent,'CabinRecruitPoster',4.75,1.964,-5.575);
  g.rotation.z=.012;
  const h=1.60,w=h*posterWidth/posterHeight;
  const page=new T.PlaneGeometry(w,h,40,52);
  const p=page.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),tip=Math.max(0,x-y-1.16);
    const seam=.009*Math.exp(-35*Math.abs(x))+.006*Math.exp(-35*Math.abs(y));
    p.setXYZ(i,x-.56*tip*tip+.002*cos(24*y),y+.48*tip*tip+.002*sin(25*x),
      .007*cos(9*x)+.004*sin(12*y)+.013*(h/2-y)**2+seam+tip*tip);
  }
  page.computeVertexNormals();
  let context:CanvasRenderingContext2D|undefined;
  const sheet=print(posterWidth,posterHeight,c=>{context=c});
  if(context)context.putImageData(image??(yield* recruitPosterPixels(context)),0,0);
  sheet.alphaTest=.45;
  mesh(g,page,sheet,0,0,0);
  const brass=enamel(0xb77c36,.38);
  for(const x of [-.50,.50]){
    rod(g,brass,[x,.75,-.02],[x,.75,.018],.009);
    oval(g,brass,x,.75,.021,.021,.021,.013);
  }
}

// Sample the cabin's existing planks along the length of each rail. The
// cabinet and the hinged door each keep a single draw call for all wood.
function joinery(parent:T.Object3D){
  const xyz:number[]=[],normal:number[]=[],uv:number[]=[],colors:number[]=[],indices:number[]=[];
  const geometry=new T.BufferGeometry();
  const map=typeof document==='undefined'?null:woodAtlas();
  mesh(parent,geometry,new T.MeshStandardMaterial({map,vertexColors:true,roughness:.82}),0,0,0);
  let n=0;
  function board(color:number,x:number,y:number,z:number,w:number,h:number,d:number,r=.014){
    const g=beveledBox(w,h,d,r);
    const a=g.attributes,c=new T.Color(color);
    const base=xyz.length/3;
    for(const index of g.index!.array)indices.push(base+index);
    const row=(n++%4)*128;
    for(let i=0;i<a.position.count;i++){
      const nx=a.normal.getX(i),ny=a.normal.getY(i),nz=a.normal.getZ(i);
      let u=a.uv.getX(i),v=a.uv.getY(i);
      const span=Math.abs(nx)>.5?d:w;
      if((Math.abs(ny)>.5?d:h)>span)[u,v]=[v,u];
      uv.push(.015+.97*u,1-(row+4+v*120)/1024);
      xyz.push(x+a.position.getX(i),y+a.position.getY(i),z+a.position.getZ(i));
      normal.push(nx,ny,nz);
      const edge=.95+ny*.17+nx*.09;
      colors.push(c.r*edge,c.g*edge,c.b*edge);
    }
  }
  function finish(){
    geometry.setIndex(indices);
    for(const [name,list,size] of [['position',xyz,3],['normal',normal,3],['uv',uv,2],['color',colors,3]] as const){
      geometry.setAttribute(name,new T.Float32BufferAttribute(list,size));
    }
  }
  return {board,finish};
}

// Matte liner with baked shelf shadows. The vertical lines double as
// shallow ribs in the tin, picked out by the light from the open door.
function lining(){
  if(typeof document==='undefined')return enamel(0xe6d2a5);
  const printed=print(256,512,c=>{
    c.fillStyle='#f6e3bf';c.fillRect(0,0,256,512);
    for(let x=15;x<256;x+=28){
      c.fillStyle='#77532d22';c.fillRect(x,0,2,512);
      c.fillStyle='#fffcee59';c.fillRect(x+2,0,3,512);
    }
    for(const y of [0,108,289,427]){
      const grad=c.createLinearGradient(0,y-6,0,y+76);
      grad.addColorStop(0,'#56290cb8');grad.addColorStop(.35,'#713d1e53');grad.addColorStop(1,'#714b3100');
      c.fillStyle=grad;c.fillRect(0,y-6,256,82);
    }
    const grad=c.createLinearGradient(0,0,256,0);
    for(const [p,v] of [[0,'#613314ad'],[.17,'#61331410'],[.42,'#61331400'],[.8,'#61331410'],[1,'#613314b0']] as const)grad.addColorStop(p,v);
    c.fillStyle=grad;c.fillRect(0,0,256,512);
  });
  return new T.MeshStandardMaterial({map:printed.map,roughness:.93});
}

function supper(g:T.Object3D){
  // Thick glazed earthenware with a double slip band, set at an angle
  // on a slatted shelf. Leave the ribs legible even in the wide shot.
  const plate=group(g,'CabinPlate',0,1.081,.178);
  plate.rotation.x=.17;
  const glaze=enamel(0x40736b),lip=enamel(0xffe3aa),foot=enamel(0x825233);
  const base=new T.CylinderGeometry(.166,.15,.044,32);
  const p=base.attributes.position;
  for(let i=0;i<p.count;i++){
    if(p.getY(i)>0)p.setY(i,p.getY(i)-Math.tan(plate.rotation.x)*p.getZ(i));
  }
  base.computeVertexNormals();
  mesh(g,base,foot,0,1.0445,.178);
  contact(g,0,1.0235,.178,.84,.604,.8);
  function pottery(m:T.Material|number,profile:number[][]){
    const shape=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),48);
    mesh(plate,shape,m,0,0,0).scale.z=.74;
  }
  pottery(foot,[[0,-.018],[.22,-.018],[.258,.001],[.335,.04],[.339,.055]]);
  pottery(lip,[[.339,.055],[.336,.062],[.324,.064],[.319,.061]]);
  pottery(glaze,[[.319,.061],[.30,.049],[.268,.022],[.232,.007],[0,.007]]);
  pottery(lip,[[.296,.047],[.288,.04]]);
  const shadow=enamel(0x233d3c),bone=enamel(0xffedbd),ivory=enamel(0xfff9de),edge=enamel(0xcc945b);
  const fish=group(plate,'CabinFishBones',0,.025,0);
  fish.rotation.y=-.10;
  function silhouette(points:number[][],m:T.Material|number){
    const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
    const relief=new T.ExtrudeGeometry(shape,{depth:.012,bevelSegments:2,bevelSize:.003,bevelThickness:.002});
    mesh(fish,relief,m,0,0,0).rotation.x=-PI/2;
    mesh(fish,new T.ShapeGeometry(shape),shadow,.005,-.017,.007).rotation.x=-PI/2;
  }
  // A forked caudal fin, six tapering pairs of bones and an empty eye.
  silhouette([[-.159,0],[-.25,.084],[-.232,.006],[-.253,-.077]],bone);
  for(const s of [-1,1])rod(fish,edge,[-.179,.014,0],[-.227,.014,.04*s],.003);
  for(let i=0;i<6;i++){
    const x=-.119+i*.042,h=.041+i*.009;
    for(const s of [-1,1]){
      rod(fish,shadow,[x+.007,-.014,.006],[x-.034,-.014,.006+s*h],.011);
      rod(fish,ivory,[x,0,0],[x-.038,.002,s*h],.009);
      oval(fish,ivory,x-.038,.002,s*h,.009);
    }
  }
  rod(fish,bone,[-.189,.004,0],[.144,.004,0],.014);
  silhouette([[.12,-.083],[.155,-.092],[.209,-.069],[.251,-.025],[.186,-.018],[.25,.017],[.214,.066],[.159,.088],[.12,.081]],ivory);
  oval(fish,edge,.174,.013,-.032,.029,.005,.029);
  oval(fish,shadow,.174,.016,-.032,.022,.005,.022);
  for(const s of [-1,1])rod(fish,bone,[.164,.021,-.032+s*.011],[.184,.021,-.032-s*.011],.003);
}

function overdueBill(door:T.Object3D){
  const paper=print(360,398,c=>{
    c.fillStyle='#ffe8b5';c.fillRect(0,0,360,398);
    c.fillStyle='#752c17';c.textAlign='center';c.font='92px DoudouKuaile, sans-serif';c.fillText('欠费单',180,152);
    c.fillStyle='#b28759';
    for(let i=0;i<4;i++)c.fillRect(38,181+39*i,285-i%2*59,8);
    c.save();c.translate(237,300);c.rotate(-.23);
    c.strokeStyle=c.fillStyle='#bb321f';c.lineWidth=9;c.strokeRect(-90,-45,180,90);
    c.font='66px DoudouKuaile, sans-serif';c.fillText('催缴',0,24);c.restore();
  });
  const page=new T.PlaneGeometry(.367,.406,8,10);
  const p=page.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i);
    p.setZ(i,.19*(.2-y)**2+.006*Math.cos(25*x));
  }
  page.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({map:paper.map||null,roughness:.95,side:T.DoubleSide});
  mesh(door,page,mat,.456,-.035,.196).rotation.z=-.117;
  mesh(door,new T.PlaneGeometry(.367,.406),enamel(0x663716),.475,-.059,.179).rotation.z=-.117;
  oval(door,enamel(0xa93921),.467,.136,.215,.033,.033,.026);
  oval(door,enamel(0xe9955a),.461,.145,.239,.007);
}

function* fridge(parent:T.Object3D){
  const g=group(parent,'CabinFridge',1.3,0,4.68);
  g.rotation.y=PI;
  const door=group(g,'CabinFridgeDoor',-.604,1.067,.552);
  const {board,finish}=joinery(g),front=joinery(door);
  const oak=0xc87b41,edge=0x8c4e2d,walnut=0x67351f,honey=0xe4a25d;
  const tin=enamel(0xe2cda4),cream=enamel(0xffedc7);
  const brass=enamel(0xf4b751,.14),aged=enamel(0xa76b38,.14),iron=enamel(0x512f1f,.14);
  // Solid plinth and a shallow overhanging lid above a timber frame.
  contact(g,0,floor+.004,.021,2.28,1.98,.79);
  board(walnut,0,1.06,-.47,1.18,1.79,.119);
  for(const s of [-1,1]){
    for(const z of [-.389,.425]){
      board(walnut,.477*s,.104+floor/2,z,.164,.208-floor,.158,.022);
      board(edge,.477*s,.057,z,.184,.048,.181);
    }
    board(edge,.537*s,1.06,.012,.135,1.79,1.057);
    for(let i=0;i<4;i++)board(i%2?oak:0xb96d39,.602*s,1.065,-.299+.22*i,.022,1.50,.218,.006);
    for(const z of [-.472,.463])board(oak,.581*s,1.06,z,.071,1.782,.154);
    for(const y of [.244,1.864])board(honey,.593*s,y,0,.043,.118,.876);
    box(g,tin,s*.462,1.064,.054,.041,1.58,.916);
    box(g,cream,s*.461,1.064,.52,.043,1.58,.027);
  }
  for(const y of [.183,1.948]){
    board(walnut,0,y,0,1.26,.106,1.11,.023);
    board(oak,0,y+.046,.003,1.276,.037,1.133);
    board(honey,0,y+.067,.004,1.239,.012,1.117,.005);
  }
  mesh(g,new T.PlaneGeometry(.914,1.596),lining(),0,1.064,-.389);
  for(const y of [.273,1.865])box(g,tin,0,y,.054,.925,.073,.925);
  for(const y of [.529,1.00,1.55]){
    for(const s of [-1,1])board(edge,s*.414,y-.056,.05,.058,.065,.863);
    for(let i=0;i<7;i++)board(i%2?oak:0xb66b38,0,y,-.303+.121*i,.88,.045,.099,.007);
    board(edge,0,y-.009,.467,.897,.075,.066);
    board(honey,0,y+.012,.499,.874,.014,.013,.005);
  }
  board(walnut,0,.294,.426,.886,.037,.154);
  board(oak,0,.348,.462,.88,.102,.071);
  box(g,aged,0,.351,.502,.22,.055,.017);
  box(g,brass,0,.347,.517,.154,.015,.049);
  finish();
  yield;
  supper(g);

  // A pair of inset panels with raised beading, held by two strap hinges.
  const plank=front.board;
  plank(walnut,.604,0,.042,1.167,1.672,.114);
  for(const side of [-1,1]){
    plank(oak,.604+side*.511,0,.146,.148,1.669,.111);
    plank(edge,.604+side*.44,0,.172,.025,1.608,.058);
  }
  for(const y of [-.762,.327,.762])plank(oak,.604,y,.144,.891,.138,.109);
  for(const [y,h] of [[-.217,.952],[.544,.297]]){
    plank(walnut,.604,y,.112,.881,h,.053);
    for(let i=0;i<4;i++)plank(i%2?0xc87e44:0xd58b45,.304+i*.20,y,.151,.196,h-.054,.039,.009);
    for(const s of [-1,1]){
      plank(honey,.604+s*.41,y,.173,.024,h-.05,.032,.009);
      plank(honey,.604,y+s*(h/2-.032),.173,.823,.024,.032,.008);
    }
  }
  // Glazed milk-coloured door liner, bare bottle rail and old brass rivets.
  box(door,tin,.604,0,-.021,.973,1.535,.039,.019);
  box(door,cream,.604,0,-.043,.899,1.455,.017,.007);
  for(const y of [-.625,.185]){
    plank(edge,.604,y,-.101,.83,.043,.146);
    plank(oak,.604,y+.016,-.174,.83,.069,.036);
    for(const x of [.206,1.002]){
      plank(oak,x,y+.076,-.105,.035,.167,.143);
      oval(door,brass,x,y+.11,-.181,.016);
    }
    rod(door,brass,[.206,y+.117,-.155],[1.002,y+.117,-.155],.011);
  }
  front.finish();
  yield;
  for(const y of [-.561,.562]){
    rod(g,iron,[-.604,1.067+y-.105,.552],[-.604,1.067+y+.105,.552],.031);
    for(const side of [-1,1])oval(g,brass,-.604,1.067+y+.095*side,.552,.034);
    box(door,aged,.021,y,.114,.057,.086,.231);
    box(door,aged,.112,y,.204,.201,.089,.037);
    box(door,brass,.10,y,.221,.175,.045,.016);
    oval(door,aged,.224,y,.211,.054,.054,.018);
    for(const x of [.054,.145,.225])oval(door,iron,x,y,.229,.012);
  }
  for(const y of [-.106,.177]){
    oval(door,iron,1.028,y,.209,.069,.074,.022);
    oval(door,brass,1.028,y,.221,.051,.059,.022);
    rod(door,aged,[1.028,y,.228],[1.028,y,.302],.026);
    oval(door,brass,1.028,y,.302,.041);
  }
  rod(door,aged,[1.028,-.106,.302],[1.028,.177,.302],.033);
  rod(door,brass,[1.028,-.057,.302],[1.028,.129,.302],.037);
  for(const y of [-.07,.14])rod(door,iron,[1.028,y-.006,.302],[1.028,y+.006,.302],.04);
  overdueBill(door);
}

export function* cabinStoryProps(g:T.Object3D,image?:ImageData){
  yield* poster(g,image);
  yield* fridge(g);
}
