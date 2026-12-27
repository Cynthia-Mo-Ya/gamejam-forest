import type {Ground} from '../../../packages/core/geography.ts';
import * as T from '../../vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../../vendor/RoundedBoxGeometry.js';
import {beveledBox} from '../beveled-box.ts';
import {batchRigid} from '../batch.ts';
import {type cableTowers,terminal,towerFoot} from '../../../packages/gameplay/cable-plan.ts';

const {max,PI}=Math;
export type Gondola=ReturnType<typeof gondola>;
const M={dark:0x233e3c,rope:0x2e3431,brass:0xf2b14c,steel:0x57666a,red:0xc64b31,cream:0xf6e1b4,glass:0x9ed7d6};
type Finish=number|T.MeshLambertMaterial;
type Rotation=[]|[number,number,number];
const mat=(c:number,e:T.MeshLambertMaterialParameters={})=>new T.MeshLambertMaterial({color:c,...e});
function add(p:T.Group,g:T.BufferGeometry,c:Finish,x=0,y=0,z=0,r:Rotation=[]){
  const o=new T.Mesh(g,typeof c==='number'?mat(c):c);
  o.position.set(x,y,z);
  if(r.length)o.rotation.set(...r);
  o.castShadow=o.receiveShadow=true;
  p.add(o);
  return o;
}
const box=(p:T.Group,c:Finish,x:number,y:number,z:number,w:number,h:number,d:number)=>add(p,new T.BoxGeometry(w,h,d),c,x,y,z);
const cyl=(p:T.Group,c:Finish,x:number,y:number,z:number,r:number,h:number,n=8,rot:Rotation=[])=>add(p,new T.CylinderGeometry(r,r,h,n),c,x,y,z,rot);
export const worldPosition=(x:number,y:number,h=0)=>new T.Vector3(x-96,h,y-64);
function beam(p:T.Group,c:Finish,a:T.Vector3,b:T.Vector3,r=.12){
  const d=b.clone().sub(a),m=a.clone().add(b).multiplyScalar(.5);
  const o=cyl(p,c,m.x,m.y,m.z,r,d.length(),8);
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
  return o;
}
export function tower(parent:T.Group,{anchor,base}:ReturnType<typeof cableTowers>[number],ground:Ground,index:number){
  const g=new T.Group();
  g.name='Cable_Tower_'+index;g.userData.base=base;parent.add(g);
  const {leg,radius,reach,brace}=towerFoot;
  const {x,y}=base,h=ground(x,y);
  const top=worldPosition(anchor.x,anchor.y,max(ground(anchor.x,anchor.y)+24,28));
  // The two feet may land on different contours of the mountain.
  for(const side of [-1,1]){
    const u=x+side*leg,v=x+side*reach,floor=ground(u,y);
    beam(g,M.steel,worldPosition(u,y,floor-.1),worldPosition(u,y,h+12.8),radius);
    beam(g,M.steel,worldPosition(u,y,floor+.3),worldPosition(v,y,ground(v,y)),brace);
  }
  beam(g,M.steel,worldPosition(x-leg,y,h+12.8),worldPosition(x+leg,y,h+12.8),radius);
  beam(g,M.steel,worldPosition(x,y,h+12.8),top,.13);
  beam(g,M.brass,top.clone().add(new T.Vector3(0,0,-3.2)),top.clone().add(new T.Vector3(0,0,3.2)),.14);
  return top;
}

export function gondola(parent:T.Group,name:string,large:boolean){
  const root=new T.Group();
  root.name=name;
  parent.add(root);
  const floorY=.13-terminal.ropeHeight,w=large?5.6:2.1,d=large?3.35:1.72;
  const floor=add(root,beveledBox(w,.2,d,.07),M.dark,0,floorY,0);
  floor.name=name+'_Platform';
  box(root,M.steel,0,-.095,0,.73,.145,.22);
  for(const s of [-1,1]){
    cyl(root,M.brass,s*.24,0,0,.098,.25,10,[PI/2,0,0]);
  }
  const fixed=new Set([floor]);
  if(large){
    // Outboard ties leave the cab and its load clear of the hanger.
    box(root,M.dark,0,-.29,0,.22,.17,d);
    for(const side of [-1,1]){
      const z=side*(d/2-.065);
      box(root,M.brass,0,floorY+.13,z,w,.12,.12);
      for(const sign of [-1,1]){
        beam(root,M.steel,new T.Vector3(sign*.21,-.07,0),new T.Vector3(0,-.33,z),.064);
        beam(root,M.steel,new T.Vector3(0,-.33,z),new T.Vector3(sign*2.47,floorY+.1,z),.059);
        box(root,M.red,sign*2.48,floorY+.3,z,.18,.57,.18);
      }
      for(let i=-3;i<=3;i++)box(root,M.cream,i*.59,floorY,z+side*.076,.26,.105,.028);
    }
  }else{
    const glass=mat(M.glass,{transparent:true,opacity:.22,depthWrite:false});
    for(const side of [-1,1]){
      beam(root,M.steel,new T.Vector3(side*.23,-.14,0),new T.Vector3(side*.74,floorY+2.35,0),.07);
      const z=side*.794;
      box(root,M.red,0,floorY+.34,z,1.93,.51,.12);
      box(root,M.cream,0,floorY+.64,z,1.98,.145,.13);
      box(root,M.dark,0,floorY+.73,z,2,.043,.14);
      fixed.add(box(root,glass,0,floorY+1.42,z,1.86,1.29,.022));
      for(const x of [-.922,.922])cyl(root,M.dark,x,floorY+1.36,z,.057,1.55);
      box(root,M.red,side*.919,floorY+.34,0,.12,.51,1.52);
      box(root,M.cream,side*.919,floorY+.64,0,.13,.145,1.52);
    }
    add(root,new RoundedBoxGeometry(2.19,.26,1.89,2,.116),M.red,0,floorY+2.23,0);
    box(root,M.cream,0,floorY+2.106,0,2.14,.072,1.83);
    box(root,M.dark,0,floorY+2.4,0,1.72,.16,.28);
  }
  batchRigid(root,fixed);
  return {root,floorY,direction:new T.Vector3()};
}
// Only the cabin pivots move. Copy the already-batched parts, keeping
// the local player's current position and semi-trailer scale out of it.
export function copyGondola(parent:T.Group,name:string,source:Gondola){
  const root=new T.Group();
  root.name=name;
  for(const child of source.root.children){
    const part=child.clone();
    if(part.name===source.root.name+'_Platform')part.name=name+'_Platform';
    root.add(part);
  }
  parent.add(root);
  return {root,floorY:source.floorY,direction:new T.Vector3()};
}
export function rope(p:T.Group,curve:T.Curve<T.Vector3>,name:string){
  const o=add(p,new T.TubeGeometry(curve,256,.044,7,false),M.rope);
  o.name=name;
}
