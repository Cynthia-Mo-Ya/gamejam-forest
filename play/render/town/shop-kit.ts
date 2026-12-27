import type {Shop} from './shop-models.ts';
import type {Valley} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import {isSurface} from '../model.ts';
import {touchScreen} from '../../runtime/viewport.ts';
import * as T from '../../vendor/three.module.min.js';
import {beveledBox} from '../beveled-box.ts';
import {batchRigid} from '../batch.ts';
import {entrances} from '../../../packages/gameplay/travel.ts';

const mobile=touchScreen();
const box=new T.BoxGeometry(),sphere=mobile?new T.SphereGeometry(1,8,5):new T.SphereGeometry(1,10,6);
const bead=mobile?new T.IcosahedronGeometry(1):new T.SphereGeometry(1,7,4);
const shapes=new Map<string,T.BufferGeometry>();
function cached(key:string,build:()=>T.BufferGeometry){
  if(!shapes.has(key))shapes.set(key,build());
  return shapes.get(key)!;
}

// Local metres, including the counter and fixture footprints in town-collision.
// u increases along the facade, v into the shop, h above the finished floor.
type Stamp={text:string;pos:[number,number,number];w:number;height:number;bg:number;ink:number;angle:number};
type Axis='u'|'v'|'h';
export type ShopRoom=ReturnType<typeof shopRoom>;

export function shopRoom(layout:Valley,kind:Shop['kind'],ground:Ground){
  const [x0,z0,x1,z1]=layout.buildings_minxy_maxxy[kind],west=kind!=='pets';
  const width=west?z1-z0:x1-x0,depth=west?x1-x0:z1-z0;
  const floor=ground((x0+x1)/2,(z0+z1)/2);
  const at=(u:number,v:number,h=0):[number,number,number]=>[x0-96+(west?v:width/2+u),floor+h,z0-64+(west?width/2+u:v)];
  const g=new T.Group(),paints=new Map<number,T.MeshLambertMaterial>(),signs:Stamp[]=[];
  const front=west?-Math.PI/2:Math.PI;
  function place(shape:T.BufferGeometry,color:number,u:number,v:number,h:number):T.Mesh<T.BufferGeometry,T.MeshLambertMaterial|T.MeshBasicMaterial>{
    if(!paints.has(color))paints.set(color,new T.MeshLambertMaterial({color}));
    const m=new T.Mesh(shape,paints.get(color)!);
    m.position.set(...at(u,v,h));m.receiveShadow=true;g.add(m);return m;
  }
  function add(color:number,u:number,v:number,h:number,w:number,high:number,d:number){
    const m=place(box,color,u,v,h);
    m.scale.set(west?d:w,high,west?w:d);
    return m;
  }
  function round(color:number,u:number,v:number,h:number,w:number,high:number,d:number,bevel=.04){
    const shape=cached([west,w,high,d,bevel].join('/'),()=>beveledBox(west?d:w,high,west?w:d,bevel));
    return place(shape,color,u,v,h);
  }
  function orb(color:number,u:number,v:number,h:number,a:number,b=a,c=a){
    const m=place(Math.max(a,b,c)<.13?bead:sphere,color,u,v,h);
    m.scale.set(west?c:a,b,west?a:c);
    return m;
  }
  const axisVector=(axis:Axis)=>axis==='h'?new T.Vector3(0,1,0):
    (axis==='v')===west?new T.Vector3(1,0,0):new T.Vector3(0,0,1);
  const up=axisVector('h');
  function cyl(color:number,u:number,v:number,h:number,r:number,len:number,axis:Axis='h',top=r,sides=12){
    if(sides===12)sides=r<.16?6:r<.35?9:12;
    const shape=cached('cyl/'+sides+'/'+(top/r),()=>new T.CylinderGeometry(top/r,1,1,sides));
    const m=place(shape,color,u,v,h);m.scale.set(r,len,r);
    if(axis!=='h')m.quaternion.setFromUnitVectors(up,axisVector(axis));
    return m;
  }
  function stick(color:number,u:number,v:number,h:number,U:number,V:number,H:number,r=.04){
    const dir=new T.Vector3(...at(U,V,H)).sub(new T.Vector3(...at(u,v,h)));
    const m=cyl(color,(u+U)/2,(v+V)/2,(h+H)/2,r,dir.length(),'h',r,7);
    m.quaternion.setFromUnitVectors(up,dir.normalize());return m;
  }
  function ring(color:number,u:number,v:number,h:number,r:number,tube:number,axis:Axis='v'){
    const steps=r<.15?10:r<.5?16:32;
    const shape=cached('ring/'+steps+'/'+tube/r,()=>new T.TorusGeometry(1,tube/r,5,steps));
    const m=place(shape,color,u,v,h);m.scale.setScalar(r);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),axisVector(axis));
    return m;
  }
  function sign(text:string,u:number,v:number,h:number,w:number,height:number,bg:number,ink:number,face:number|'back'|'front'='front'){
    signs.push({text,pos:at(u,v,h),w,height,bg,ink,angle:typeof face==='number'?face:face==='back'?front+Math.PI:front});
  }
  function finish(){
    // Static stock receives light through the windows. Only the shell casts
    // into the outdoor sun map. Ground contact is painted on the floor layer.
    batchRigid(g,new Set(g.children.filter(m=>isSurface(m)&&m.material.transparent)));
    if(signs.length&&typeof document!=='undefined')g.add(lettering(signs));
    g.name='Interior_'+kind;
    g.userData.anchor=new T.Vector3(...at(0,depth*.5,1.4));
    return g;
  }
  const title=layout.nodes[entrances[kind]].name;
  if(!title)throw Error('商店未命名 '+kind);
  return {kind,title,g,width,depth,front,at,add,round,orb,cyl,stick,ring,sign,finish};
}

// Print all the enamel labels for one shop in one draw.
function lettering(signs:Stamp[]){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=128*signs.length;
  const ctx=canvas.getContext('2d')!,positions:number[]=[],uv:number[]=[],index:number[]=[];
  const css=(color:number)=>'#'+new T.Color(color).getHexString();
  signs.forEach(({text,pos,w,height,bg,ink,angle},i)=>{
    ctx.save();ctx.translate(0,i*128);
    ctx.fillStyle=css(bg);ctx.fillRect(0,0,512,128);
    ctx.fillStyle=ctx.strokeStyle=css(ink);ctx.lineWidth=4;ctx.strokeRect(10,10,492,108);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='82px DoudouKuaile, "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(text,256,67,405);
    for(const x of [36,476]){ctx.beginPath();ctx.arc(x,64,6,0,Math.PI*2);ctx.fill();}
    ctx.restore();
    const base=i*4;
    for(const [s,t] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      positions.push(pos[0]+s*w/2*Math.cos(angle),pos[1]+t*height/2,pos[2]-s*w/2*Math.sin(angle));
      uv.push(s<0?.003:.997,1-(i+(t<0?.978:.022))/signs.length);
    }
    index.push(base,base+1,base+2,base,base+2,base+3);
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(index);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(geo,new T.MeshBasicMaterial({map}));
}
