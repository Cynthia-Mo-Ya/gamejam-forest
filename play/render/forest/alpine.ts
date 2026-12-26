import {rootGrid} from '../landscape/root-grid.ts';
import {touchScreen} from '../../runtime/viewport.ts';
import * as T from '../../vendor/three.module.min.js';

import type {Ground} from '../../../packages/core/geography.ts';
import type {Valley} from '../../data/valley.ts';
import {random} from '../random.ts';

interface Sector {
  group:T.Group;pieces:T.InstancedMesh[];cx:number;cy:number;count:number[];
}

// Small roadside ecosystems for the mountain climb. The plants are all
// geometry with vertex/instance colour, deliberately kept below the player's
// knees so they dress the road without creating gameplay obstacles.
const {sin,cos,PI,hypot,min,max}=Math;
const clamp=(x:number)=>max(0,min(1,x));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function sqrDistanceToSegment(x:number,y:number,a:number[],b:number[]){
  const dx=b[0]-a[0],dy=b[1]-a[1],q=dx*dx+dy*dy||1;
  const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/q);
  const px=a[0]+dx*t,py=a[1]+dy*t;
  return (x-px)**2+(y-py)**2;
}
function plantGeometry(){
  // Three folded leaves share one base, giving a fuller silhouette than a
  // billboard while keeping an individual clump under forty triangles.
  const p:number[]=[],c:number[]=[],i:number[]=[];
  const point=(x:number,y:number,z:number,r:number,g:number,b:number)=>{p.push(x,y,z);c.push(r,g,b);return p.length/3-1;};
  for(let petal=0;petal<3;petal++){
    const a=petal*PI*2/3,dx=cos(a),dz=sin(a),sideA=cos(a+1.24),sideZ=sin(a+1.24);
    const base=point(0,0,0,.32,.43,.19);
    const l=point(dx*.055,.23,dz*.055,.47,.69,.26);
    const ridge=point(dx*.18,.41,dz*.18,.73,.93,.39);
    const r=point(dx*.055+sideA*.075,.23,dz*.055+sideZ*.075,.37,.57,.22);
    const tip=point(dx*.33,.06,dz*.33,.64,.82,.31);
    i.push(base,l,r,l,r,ridge,l,ridge,tip,r,ridge,tip);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(c,3));
  g.setIndex(i);g.computeVertexNormals();return g;
}
function flowerGeometry(){
  const p:number[]=[],c:number[]=[],i:number[]=[];
  const point=(x:number,y:number,z:number,r:number,g:number,b:number)=>{p.push(x,y,z);c.push(r,g,b);return p.length/3-1;};
  const stemA=point(-.014,0,0,.2,.42,.14),stemB=point(.014,0,0,.28,.59,.16);
  const stemC=point(0,.58,0,.38,.72,.18);i.push(stemA,stemB,stemC);
  for(let k=0;k<5;k++){
    const a=k*PI*2/5, b=a+.52;
    const core=point(0,.58,0,1,.75,.2);
    const left=point(cos(a)*.14,.58,sin(a)*.14,1,.38,.52);
    const tip=point(cos((a+b)/2)*.22,.61,sin((a+b)/2)*.22,1,.68,.77);
    const right=point(cos(b)*.14,.58,sin(b)*.14,.94,.31,.43);
    i.push(core,left,tip,core,tip,right);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(c,3));
  g.setIndex(i);g.computeVertexNormals();return g;
}
function shrubGeometry(){
  const g=new T.IcosahedronGeometry(.58,1);
  const color=g.getAttribute('color')||new T.Float32BufferAttribute(g.getAttribute('position').count*3,3);
  if(!g.getAttribute('color'))g.setAttribute('color',color);
  for(let j=0;j<color.count;j++)color.setXYZ(j,.37+.12*(j%3),.57+.09*(j%4),.19+.06*(j%2));
  return g;
}
function rockGeometry(){
  const g=new T.DodecahedronGeometry(.32,0),p=g.getAttribute('position');
  for(let j=0;j<p.count;j++)p.setY(j,p.getY(j)*(p.getY(j)>0? .52:.25));
  p.needsUpdate=true;g.computeVertexNormals();return g;
}

export function alpine(scene:T.Scene,layout:Valley,ground:Ground,roots=rootGrid(layout)){
  const mobile=touchScreen();
  const paths=Object.entries(layout.edges)
    .filter(([key])=>['FT','T1','12','23','34','45'].includes(key))
    .flatMap(([,edge])=>edge.path.slice(1).map((p,index)=>[edge.path[index],p,edge.width||12] as const));
  if(!paths.length)return ()=>{};
  const blocks=Object.values(layout.buildings_minxy_maxxy||{});
  const important=['T','1','2','3','4','5','L','V','Y','I','Z'].map(k=>layout.nodes[k]).filter(Boolean);
  const roadDistance=(x:number,y:number)=>{
    let d=Infinity;
    for(const [a,b,w] of paths)d=min(d,Math.sqrt(sqrDistanceToSegment(x,y,a,b))-w*.5);
    return d;
  };
  const usable=(x:number,y:number)=>{
    // Derive the playable mountain bounds from the current layout. The old
    // hard-coded 512m valley left plants far beyond the new compact shops.
    if(x<218||x>layout.width-4||y<10||y>layout.height-4||roadDistance(x,y)<3.5)return false;
    if(roots.blocksPlant(x,y))return false;
    if(blocks.some(b=>x>b[0]-3&&x<b[2]+3&&y>b[1]-3&&y<b[3]+3))return false;
    if(important.some(n=>hypot(x-n.x,y-n.y)<13))return false;
    const h=ground(x,y);
    return Number.isFinite(h)&&h>-.1&&h<100&&hypot(ground(x+.7,y)-ground(x-.7,y),ground(x,y+.7)-ground(x,y-.7))<1.35;
  };
  const sectors=new Map<string,Sector>();
  const shapes=[plantGeometry(),flowerGeometry(),shrubGeometry(),rockGeometry()];
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const flowerMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const shrubMat=new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
  const rockMat=new T.MeshLambertMaterial({color:0xa77550,flatShading:true});
  const makeSector=(sx:number,sy:number)=>{
    const group=new T.Group();group.name=`Alpine_${sx}_${sy}`;
    const cap=mobile?36:54;
    const pieces=[
      new T.InstancedMesh(shapes[0],material,cap),
      new T.InstancedMesh(shapes[1],flowerMat,cap),
      new T.InstancedMesh(shapes[2],shrubMat,cap),
      new T.InstancedMesh(shapes[3],rockMat,cap),
    ];
    for(const mesh of pieces){mesh.castShadow=mesh===pieces[2];mesh.receiveShadow=true;group.add(mesh);}
    scene.add(group);const sector={group,pieces,cx:sx*32+16,cy:sy*32+16,count:[0,0,0,0]};sectors.set(`${sx}:${sy}`,sector);return sector;
  };
  const object=new T.Object3D(),colors=[new T.Color('#709b38'),new T.Color('#ff7a65'),new T.Color('#d85f8d'),new T.Color('#f5c94e'),new T.Color('#6f8437')];
  const place=(kind:number,x:number,y:number,scale:number,turn:number,color?:T.Color)=>{
    const sx=Math.floor(x/32),sy=Math.floor(y/32),sector=sectors.get(`${sx}:${sy}`)||makeSector(sx,sy);
    const slot=sector.count[kind];
    if(slot>=sector.pieces[kind].instanceMatrix.count)return;
    sector.count[kind]++;
    object.position.set(x-96,ground(x,y)+(kind===3?.018:0),y-64);
    object.rotation.set(0,turn,kind===3?.14*sin(turn*3):0);
    object.scale.set(scale,scale*(kind===1?1.25:kind===2?.82:1),scale);object.updateMatrix();
    sector.pieces[kind].setMatrixAt(slot,object.matrix);
    if(kind<3)sector.pieces[kind].setColorAt(slot,color||colors[slot%colors.length]);
  };
  const rand=random(9417);
  let placed=0,tries=0;
  // Sample beside the route instead of filling the whole mountain. Each stop
  // produces a readable cluster, with bare breathing room at the bends.
  while(placed<(mobile?120:210)&&tries++<2600){
    const segment=paths[(rand()*paths.length)|0],[a,b,w]=segment,t=rand();
    const dx=b[0]-a[0],dy=b[1]-a[1],len=hypot(dx,dy)||1;
    const side=rand()<.5?-1:1,offset=w*.5+3.2+rand()*8.4;
    const x=mix(a[0],b[0],t)-dy/len*offset*side+(rand()-.5)*2.2;
    const y=mix(a[1],b[1],t)+dx/len*offset*side+(rand()-.5)*2.2;
    if(!usable(x,y))continue;
    const roll=rand()*PI*2;
    place(0,x,y,.6+rand()*.78,roll,colors[(rand()*2)|0]);
    if(rand()<.68)place(0,x+(rand()-.5)*1.4,y+(rand()-.5)*1.4,.42+rand()*.55,roll+.9,colors[(rand()*3)|0]);
    if(rand()<.6){
      const hue=colors[1+(rand()*3|0)];
      for(let i=0;i<9;i++){
        const a=roll+i*2.4,r=.44*Math.sqrt(i);
        place(1,x+r*cos(a),y+r*sin(a),.58+rand()*.44,a,hue);
      }
    }
    if(rand()<.22)place(2,x+(rand()-.5)*2.5,y+(rand()-.5)*2.5,.38+rand()*.4,roll,colors[4]);
    if(rand()<.37)place(3,x+(rand()-.5)*2.4,y+(rand()-.5)*2.4,.32+rand()*.42,roll);
    placed++;
  }
  for(const sector of sectors.values())for(const mesh of sector.pieces){
    mesh.count=sector.count[sector.pieces.indexOf(mesh)];
    mesh.visible=mesh.count>0;
    mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
  // A sector remains visible long enough for the slanted chase camera to see
  // the next bend. This is a visibility toggle only, no geometry reallocates.
  return (camera:T.Camera)=>{
    const x=camera.position.x+96,y=camera.position.z+64,range=mobile?58:88;
    for(const sector of sectors.values()){
      const {cx,cy}=sector;
      sector.group.visible=(cx-x)**2+(cy-y)**2<range*range;
    }
  };
}
