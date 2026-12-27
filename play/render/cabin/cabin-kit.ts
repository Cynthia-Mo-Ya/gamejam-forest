import {fixtures} from '../../../packages/gameplay/cabin-layout.ts';
import * as T from '../../vendor/three.module.min.js';
import {beveledBox} from '../beveled-box.ts';
import {woodAtlas} from '../town/building-atlas.ts';

const {PI}=Math;
// The floorboards in carpentry.js sit just below the walking surface.
// Extend feet to the boards while keeping landing heights in local metres.
export const floor=.249-(.29+.012);
export const wood={oak:0xc87b41,edge:0x8c4e2d,walnut:0x67351f,honey:0xe4a25d};
const finishes=new Map<string,T.MeshStandardMaterial>();
function finish(color:number,roughness:number,metalness=0,map:T.Texture|null=null){
  const key=[color,roughness,metalness,map?.id].join('/');
  if(!finishes.has(key))finishes.set(key,new T.MeshStandardMaterial({color,roughness,metalness,map}));
  return finishes.get(key)!;
}
export const mat=(color:number)=>finish(color,.81);
export const metal=(color:number)=>finish(color,.36,.19);

export function group(parent:T.Object3D,name:string,x=0,y=0,z=0){
  const g=new T.Group();
  g.name=name;g.position.set(x,y,z);parent.add(g);
  return g;
}
export function fixture(parent:T.Object3D,key:string){
  const [x,z,,,,yaw=0]=fixtures[key];
  const g=group(parent,'Cabin'+key,x,0,z);
  g.rotation.y=yaw;
  return g;
}
export function mesh(parent:T.Object3D,geometry:T.BufferGeometry,material:T.Material|number,x=0,y=0,z=0){
  const o=new T.Mesh(geometry,typeof material==='number'?mat(material):material);
  o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;
  parent.add(o);return o;
}
export function box(g:T.Object3D,m:T.Material|number,x:number,y:number,z:number,w:number,h:number,d:number,r=.012){
  const geometry=r?beveledBox(w,h,d,r):new T.BoxGeometry(w,h,d);
  return mesh(g,geometry,m,x,y,z);
}

// Rounded props change scale and pose only. Batching reads these two unit
// spheres without editing the vertices or uploading the source meshes.
let bead:T.SphereGeometry|undefined,ball:T.SphereGeometry|undefined;
export function oval(g:T.Object3D,m:T.Material|number,x:number,y:number,z:number,w:number,h=w,d=w,detailed=false){
  const small=!detailed&&Math.max(w,h,d)<.07;
  const shape=small?(bead??=new T.SphereGeometry(1,8,5)):(ball??=new T.SphereGeometry(1,14,9));
  const o=mesh(g,shape,m,x,y,z);
  o.scale.set(w,h,d);return o;
}
export function rod(g:T.Object3D,m:T.Material|number,a:[number,number,number],b:[number,number,number],r:number,segments=r<.02?7:10){
  const p=new T.Vector3(...a),q=new T.Vector3(...b),axis=q.clone().sub(p);
  const o=mesh(g,new T.CylinderGeometry(r,r,axis.length(),segments),m,...p.lerp(q,.5));
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());return o;
}
export function lathe(g:T.Object3D,m:T.Material|number,x:number,y:number,z:number,profile:number[][],segments=16){
  return mesh(g,new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),segments),m,x,y,z);
}

// Select a plank by position. Orient the long grain along the rail or stile
// and leave a gutter so that the neighbouring plank doesn't bleed through.
export function board(g:T.Object3D,color:number,x:number,y:number,z:number,w:number,h:number,d:number,r=.014){
  const map=typeof document==='undefined'?null:woodAtlas();
  const o=box(g,finish(color,.81,0,map),x,y,z,w,h,d,r);
  const {uv,normal}=o.geometry.attributes;
  const row=Math.abs(Math.round(47*x+29*y+19*z))%4;
  for(let i=0;i<uv.count;i++){
    let u=uv.getX(i),v=uv.getY(i);
    const span=Math.abs(normal.getX(i))>.5?d:w;
    if((Math.abs(normal.getY(i))>.5?d:h)>span)[u,v]=[v,u];
    uv.setXY(i,.015+.97*u,1-(row*128+4+v*120)/1024);
  }
  return o;
}
export function printedMap(w:number,h:number,draw:(pen:CanvasRenderingContext2D)=>void){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d')!);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}
export function print(w:number,h:number,draw:(pen:CanvasRenderingContext2D)=>void){
  const map=printedMap(w,h,draw);
  return new T.MeshStandardMaterial({map,roughness:.93,side:T.DoubleSide});
}

let shade:T.CanvasTexture|null|undefined;
export function contact(parent:T.Object3D,x:number,y:number,z:number,w:number,d:number,opacity=.65){
  if(typeof document==='undefined')return;
  shade??=printedMap(64,64,c=>{
    const fade=c.createRadialGradient(32,32,0,32,32,32);
    fade.addColorStop(0,'#1c0e09');fade.addColorStop(.43,'#1c0e09c6');fade.addColorStop(1,'#1c0e0900');
    c.fillStyle=fade;c.fillRect(0,0,64,64);
  });
  const m=new T.MeshStandardMaterial({map:shade,transparent:true,opacity,depthWrite:false});
  const o=mesh(parent,new T.PlaneGeometry(w,d),m,x,y,z);
  o.rotation.x=-PI/2;o.castShadow=false;
}

// A turned ceramic lamp with a pleated silk shade and pull chain.
const brass=metal(0xffc16b),rim=metal(0xaa562c);
const light=new T.MeshStandardMaterial({color:0xffedb6,emissive:0xffb343,emissiveIntensity:.81,side:T.DoubleSide});
export function lamp(g:T.Object3D,x:number,y:number,z:number){
  const p=group(g,'CabinLamp',x,y,z);
  contact(p,0,.003,0,.55,.54);
  lathe(p,brass,0,0,0,[[.148,0],[.16,.018],[.159,.031],[.122,.051],[.11,.068],[0,.068]]);
  lathe(p,0xca4726,0,0,0,[[.087,.06],[.137,.105],[.144,.15],[.129,.201],[.058,.28],[.047,.329]]);
  lathe(p,brass,0,0,0,[[.048,.297],[.067,.319],[.069,.334],[.029,.357],[.023,.69],[0,.69]]);
  for(const h of [.139,.162])lathe(p,0xffd287,0,h,0,[[.145,0],[.144,.009]]);
  const shade=new T.CylinderGeometry(.145,.236,.29,48,1,true);
  const v=shade.attributes.position;
  for(let i=1;i<v.count;i++)if((i%49)%2)v.setXYZ(i,v.getX(i)*.93,v.getY(i),v.getZ(i)*.93);
  shade.computeVertexNormals();
  mesh(p,shade,light,0,.549,0).castShadow=false;
  for(const [h,r] of [[.405,.237],[.694,.15]]){
    lathe(p,rim,0,h,0,[[r-.026,-.011],[r,-.011],[r,.011],[r-.026,.011]],24);
    lathe(p,brass,0,h,0,[[r+.001,-.004],[r+.001,.004]],24);
  }
  mesh(p,new T.CylinderGeometry(.132,.132,.009,24),light,0,.689,0).castShadow=false;
  rod(p,brass,[0,.691,0],[0,.736,0],.02);
  oval(p,brass,0,.738,0,.036);
  rod(p,brass,[.149,.335,.023],[.149,.47,.023],.004);
  oval(p,brass,.149,.328,.023,.016,.024,.016);
}
