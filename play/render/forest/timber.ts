import * as T from '../../vendor/three.module.min.js';
import {releaseClone} from '../release-view.ts';
import {random} from '../random.ts';
import {barkTexture} from './needles.ts';

import type {Tree} from '../../../packages/physics/timber-types.ts';
import {logGeometry,topGeometry,clippedStem,stumpGeometry,type prepareCut,type Pair} from './cut-geometry.ts';
import type {Surface} from '../model.ts';
import {treeKind} from './tree-model.ts';

type Prepared=ReturnType<typeof prepareCut>;
export type TrunkView=T.Group & {children:Surface[]};
const {sin,cos,PI}=Math, tau=PI*2;
const surfaces=new Map<string,T.MeshStandardMaterial>();
const colors={
  birch:['#f1dfbd','#ffdc91','#d58d4a','#8a5427'],
  pine:['#925736','#ffcf81','#ce7438','#753e20'],
  oak:['#985732','#eec383','#aa612f','#643519'],
  maple:['#92492a','#f3b668','#ad4e2b','#532615']
};
// Different grain for each species: eccentric growth, uneven latewood bands,
// radial checks and a pale sapwood margin just inside the bark.
function crosscut(kind:string) {
  if(surfaces.has(kind))return surfaces.get(kind)!;
  const [,edge,heart,late]=colors[treeKind(kind)];
  if(typeof document==='undefined')return new T.MeshLambertMaterial({color:edge,vertexColors:true});
  const canvas=document.createElement('canvas');canvas.width=canvas.height=768;
  const c=canvas.getContext('2d')!,rand=random(kind.charCodeAt(0)*15+9);
  const grain=c.createRadialGradient(375,402,20,384,384,378);
  grain.addColorStop(0,heart);grain.addColorStop(.64,heart);
  grain.addColorStop(.81,edge);grain.addColorStop(1,edge);
  c.fillStyle=grain;c.fillRect(0,0,768,768);
  const ring=(r:number,a:number):Pair=>{
    const rad=r*(1+.05*sin(2*a+r*.004)+.037*cos(5*a+.4)+.015*cos(8*a+r*.014))
      +1.4*sin(a*13+r*.019)+.68*cos(a*21);
    return [384+rad*cos(a)-23*(1-r/374),384+rad*sin(a)+16*(1-r/374)];
  };
  function line(pts:Pair[],width:number,tint:string,alpha:number){
    c.beginPath();c.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);
    c.lineWidth=width;c.strokeStyle=tint;c.globalAlpha=alpha;c.stroke();
  }
  for(let r=13;r<415;r+=18+rand()*23){
    const pts=Array.from({length:201},(_,i)=>ring(r,tau*i/200));
    line(pts,11+rand()*7,edge,.48);
    line(pts,4+rand()*4.3,late,.30+rand()*.38);
    const a=rand()*tau;
    line(Array.from({length:47},(_,i)=>ring(r+4,a+i*.028)),1.8,'#fff1be',.47);
  }
  for(let i=0;i<320;i++){
    const a=tau*rand(),r=6+350*rand(),end=r+2+rand()*29;
    line([ring(r,a),ring(end,a)],1,rand()>.42?late:'#fff5ce',rand()*.18);
  }
  for(let i=0;i<5;i++){
    const a=(i+rand()*.7)*tau/5,jag=()=>rand()*.038-.019;
    const len=i===0?245:40+rand()*100;
    const pts=Array.from({length:10},(_,j)=>ring(412-len*j/9,a+jag()+j*.006));
    for(let j=1;j<pts.length;j++){
      const seg=pts.slice(j-1,j+1);
      line(seg,11-j,late,.84);
      line(seg,Math.max(.7,6-.58*j),'#3b1c11',.86);
    }
    line([pts[5],ring(388-len*.6,a-.038),ring(367-len*.66,a-.12)],2.5,late,.89);
  }
  for(let j=0;j<300;j++){
    const x=rand()*768,y=rand()*768;
    line([[x,y],[x+rand()*88,y+5]],rand()*1.8,'#fff8df',.13);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.86,side:T.DoubleSide});
  surfaces.set(kind,mat);return mat;
}

function mesh(group:T.Group,name:string,g:T.BufferGeometry,material:T.Material){
  const part=new T.Mesh(g,material);part.name=name;
  part.castShadow=part.receiveShadow=true;group.add(part);
  return part;
}

export function stumpFrom(tree:Tree,near:TrunkView,prepared?:Prepared){
  const group=new T.Group(),stem=near.children[0];
  group.name='Stump_'+tree.index;
  group.scale.copy(near.scale);group.quaternion.copy(near.quaternion);
  group.position.copy(near.parent!.position);
  const {root,top}=prepared??stumpGeometry(tree,stem.geometry,near.scale.y);
  mesh(group,'RootBark',root,stem.material);
  mesh(group,'EndGrain',top,crosscut(tree.kind));
  return group;
}

export function fallingCrown(near:TrunkView,base=0,prepared?:Prepared){
  const group=new T.Group(),upper=new T.Group();
  group.add(upper);upper.scale.copy(near.scale);upper.quaternion.copy(near.quaternion);
  upper.position.y=-base;
  const [stem,leaves]=near.children;
  const crownStem=prepared?.crown??clippedStem(stem.geometry,(base+2.36)/near.scale.y);
  const wood=mesh(upper,'UpperStem',crownStem,stem.material.clone());
  const crown=leaves.clone();
  crown.material=leaves.material.clone();
  if(!('isNodeMaterial' in crown.material&&crown.material.isNodeMaterial))crown.material.onBeforeCompile=leaves.material.onBeforeCompile;
  upper.add(crown);
  const align=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-PI/2);
  return {
    group,
    update(fall:NonNullable<Tree['fall']>){
      // A cut can outlive its fade (notably between film shots). At zero
      // opacity the crown would link two unused variants without alpha test.
      group.visible=fall.fade<1;
      if(!group.visible)return;
      const {x,y,height,rotation,axis}=fall.pose||fall.log;
      const t=fall.fade,fade=t*t*(3-2*t);
      group.position.set(x-96-1.2*axis.x,height-1.2*axis.y-2.65*t*t,y-64-1.2*axis.z);
      group.quaternion.fromArray(rotation).multiply(align);
      for(const part of [wood,crown]){
        const m=part.material;
        if(t>0&&!m.transparent){
          m.transparent=true;m.depthWrite=false;m.needsUpdate=true;
        }
        part.castShadow=fade<.25;
        m.opacity=1-fade;
        if(part===crown)m.alphaTest=leaves.material.alphaTest*m.opacity;
      }
    },
    dispose(){
      releaseClone(group);wood.geometry.dispose();wood.material.dispose();crown.material.dispose();
    }
  };
}

export function cutLog(kind='pine') {
  const log=new T.Group(),body=new T.Group();
  log.name='Timber_'+kind;log.add(body);body.rotation.z=PI/2;
  const pos:number[]=[],uv:number[]=[],color:number[]=[],idx:number[]=[],outline:Pair[]=[],sides=23,c=new T.Color(colors[treeKind(kind)][0]);
  for(let j=0;j<4;j++){
    for(let i=0;i<=sides;i++){
      const a=i*tau/sides;
      const r=.205*(1+.045*cos(5*a)+.026*sin(8*a));
      const x=r*cos(a), z=r*sin(a);
      if(!j&&i<sides)outline.push([x,z]);
      const n=pos.length/3;
      pos.push(x,-1.2+j*.8,z);
      uv.push(i/sides,j*.36);
      const value=.98+.14*sin(a*4+j*.17);
      color.push(c.r*value,c.g*value,c.b*value);
      if(i&&j)idx.push(n-sides-2,n-1,n,n-sides-2,n,n-sides-1);
    }
  }
  mesh(body,'LogBark',logGeometry(pos,uv,color,idx),
    new T.MeshLambertMaterial({map:barkTexture(kind==='birch'),vertexColors:true}));
  const end=mesh(body,'EndGrain',topGeometry(outline,1.2,813,false),crosscut(kind));
  const other=end.clone();other.scale.y=-1;body.add(other);
  return log;
}

// Every scar has a centre on the actual mesh in trunk-local coordinates.
// Nearby hits widen one wedge. A cut on the back cannot show through the front.
export function firewood(scene:T.Scene,original:T.Object3D|null|undefined,prototype:T.Group){
  if(original)original.visible=false;
  prototype.updateMatrixWorld(true);
  const transform=new T.Object3D(),base=new T.Matrix4();
  prototype.traverse(part=>{
    if(!(part instanceof T.Mesh))return;
    const logs=new T.InstancedMesh(part.geometry,part.material,9);
    logs.name='SplitFirewood';logs.castShadow=logs.receiveShadow=true;
    let i=0;
    for(let row=0;row<3;row++)for(let j=0;j<4-row;j++){
      transform.position.set(28-96,.3+.49*row,104+.55*j+.275*row-64);
      transform.rotation.x=i*2.14;
      transform.scale.set(4/2.4,.268/.205,.268/.205);
      transform.updateMatrix();
      logs.setMatrixAt(i++,base.multiplyMatrices(transform.matrix,part.matrixWorld));
    }
    scene.add(logs);
  });
}
