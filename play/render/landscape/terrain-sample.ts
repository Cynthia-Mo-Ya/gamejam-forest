import type {TerrainInput} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import type {TerrainGrid} from '../../runtime/loading-steps.ts';
import * as T from '../../vendor/three.module.min.js';
import {riverX,riverBed,distances,onBridge} from '../../../packages/gameplay/travel.ts';
import {elevation} from '../../../packages/gameplay/mountain.ts';
import {cableStops,terminal} from '../../../packages/gameplay/cable-plan.ts';
import {riverBounds,rowStep} from '../../../packages/world/river-geometry.ts';

const {sin,cos,abs,min,max}=Math;
const clamp=(x:number)=>min(1,max(0,x));
// Local proximity for contact darkening and forest-floor clearings. Rendering
// samples only the 3x3 neighbouring cells, never the full list of trees.
function roots(layout:TerrainInput){
  const cells=new Map<number,TerrainInput['trees']>(),stride=Math.ceil(layout.width/4)+3;
  for(const tree of layout.trees){
    const ix=tree.x>>2,iy=tree.y>>2;
    for(let a=ix-1;a<=ix+1;a++)for(let b=iy-1;b<=iy+1;b++){
      const key=a+b*stride;
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key)!.push(tree);
    }
  }
  return (x:number,y:number)=>{
    const near=cells.get((x>>2)+stride*(y>>2));
    let dist=16;
    if(near)for(const tree of near){
      const r=((tree.x-x)**2+(tree.y-y)**2)/tree.scale**2;
      if(r<dist)dist=r;
    }
    return Math.sqrt(dist);
  };
}

export function field(layout:TerrainInput,ground:Ground){
  const stops=layout.cable?cableStops(layout):[];
  const rootDist=roots(layout),lane=distances(layout),blocks=Object.values(layout.buildings_minxy_maxxy);
  // Keep the approach clear between the street and the open showroom.
  const garage=layout.nodes.V;
  const forecourt=(x:number,y:number)=>garage&&x>=garage.x-5&&x<garage.x+9&&Math.abs(y-garage.y)<14;
  const shade=new T.Color('#46673a'),sun=new T.Color('#a7c957'),straw=new T.Color('#e6bd62');
  const dirt=new T.Color('#e8b378'),rut=new T.Color('#bb8051'),sand=new T.Color('#edbe82');
  const grass=new T.Color(),soil=new T.Color();
  const sample={grass,soil,y:0,cover:0,edge:0,center:0,root:0};
  const smooth=(t:number)=>(t=clamp(t),t*t*(3-2*t));
  return (x:number,y:number)=>{
    const d=abs(x-riverX(layout,y));
    const town=x>layout.nodes.T.x-12;
    const cabin=x>=13&&x<=27&&y>=89&&y<=101;
    const deck=onBridge(x,y,layout);
    const buildingBase=blocks.some(b=>x>b[0]&&x<b[2]&&y>b[1]&&y<b[3]);
    const bed=d<8.5?riverBed(d):
      buildingBase?elevation(x,y):
      cabin||deck?0:ground(x,y)-.055;
    const wave=.25*sin(.49*x+.18*y)+.23*cos(.37*y-.15*x)+.11*sin(.86*y+.41*x)+.14*sin(1.82*x-.59*y);
    const fleck=.065*sin(x*3.52+sin(3*y))+.068*cos(4.1*y-.74*x);
    const [distance,center]=lane(x,y),edge=distance+wave*.74+fleck*2.3;
    const root=rootDist(x,y);
    const woodland=smooth((85-y)/11)*smooth((126-x)/20);
    const litter=(1-smooth((root-.44+wave*.77+fleck*1.3)/1.9))*woodland;
    const verge=smooth((edge+.44)/1.32);
    const berm=smooth((d-7.4)/1.85);
    const pasture=clamp(.365+wave*.44+.16*sin(x*.11+y*.2)+fleck*.37+(y>86?.16:0)-.14*woodland);
    const body=.42+.17*sin(.71*x-.24*y)+.16*cos(.59*y+.32*x)+.1*sin(1.3*x+1.7*y)+fleck;
    const garden=town&&(forecourt(x,y)||blocks.some(b=>x>b[0]-4&&x<b[2]+4&&y>b[1]-4&&y<b[3]+4));
    const wall=blocks.some(b=>x>b[0]-.72&&x<b[2]+.72&&y>b[1]-.72&&y<b[3]+.72);
    const height=(.04+.96*smooth((body-.09)*2.1))*smooth((edge+.26)/1.1)*berm*(1-litter*.99);
    grass.copy(shade).lerp(sun,smooth(pasture*1.77)).lerp(straw,smooth((pasture-.44)*1.95));
    grass.multiplyScalar((.86+.21*body+.28*fleck)*(.62+.38*smooth(root/3)));
    const trail=abs(center-.96);
    soil.copy(dirt).lerp(rut,.22*clamp(1-trail/.4)+.24*smooth(edge+1.25));
    if(d<8.9)soil.lerp(sand,1-berm);
    if(!wall)soil.lerp(grass,verge*berm*(garden?.16:.89)*(.55+.45*smooth(body*1.3)));
    soil.lerp(rut,litter);
    soil.multiplyScalar((.45+.55*smooth(root/1.55))*(1-.3*litter));
    soil.multiplyScalar(1+.07*wave+fleck*.43-.29*height*verge);
    sample.y=bed;
    const platform=stops.some(p=>abs(x-p.x)<terminal.halfWidth+.48&&abs(y-p.y)<terminal.halfDepth+.48);
    sample.cover=wall||garden||deck||platform||d<7.75?0:height;
    if(abs(x-70)<4&&y>11&&y<23)sample.cover*=smooth((y-20)/3);
    sample.edge=platform?-2:edge;sample.center=center;sample.root=root;
    return sample;
  };
}

export function* sampleGrid(layout:Pick<TerrainInput,'width'|'height'|'river_axis'>,
                            mobile:boolean,sample:ReturnType<typeof field>){
  // Keep half-metre relief at the river and over the southern ramps on phones.
  const xs=[],ys=[],{width,height}=layout,[left,right]=riverBounds(layout);
  for(let x=0;x<=width;x+=mobile&&(x<left||x>=right)?1:.5)xs.push(x);
  for(let y=0;y<=height;y+=rowStep(y,mobile))ys.push(y);
  const count=xs.length*ys.length;
  const positions=new Float32Array(count*3),colors=new Float32Array(count*3);
  const path=new Float32Array(count*2);
  for(let i=0;i<count;i++){
    if(i%4096===0)yield;
    const x=xs[i%xs.length],y=ys[Math.floor(i/xs.length)];
    const f=sample(x,y);
    positions[3*i]=x-96;positions[3*i+1]=f.y;positions[3*i+2]=y-64;
    f.soil.toArray(colors,3*i);
    path[2*i]=min(5,f.center);path[2*i+1]=min(5,f.edge);
  }
  const cols=xs.length,rows=ys.length;
  const {indices,normals}=yield* gridFaces(cols,rows,positions);
  return {rows,cols,positions,colors,path,indices,normals};
}

// Match PlaneGeometry's winding and Three's area-weighted normals. Accumulate
// in index order so a transferred grid and the synchronous build agree.
function* gridFaces(cols:number,rows:number,positions:Float32Array){
  const Index=cols*rows>65535?Uint32Array:Uint16Array;
  const indices=new Index((cols-1)*(rows-1)*6),normals=new Float32Array(positions.length);
  const vertex=new T.Vector3(),ab=new T.Vector3(),cb=new T.Vector3();
  let k=0;
  function add(i:number){
    normals[i]+=cb.x;
    normals[i+1]+=cb.y;
    normals[i+2]+=cb.z;
  }
  function triangle(a:number,b:number,c:number){
    indices[k++]=a;indices[k++]=b;indices[k++]=c;
    vertex.fromArray(positions,b*3);
    ab.fromArray(positions,a*3).sub(vertex);
    cb.fromArray(positions,c*3).sub(vertex).cross(ab);
    add(a*3);add(b*3);add(c*3);
  }
  for(let y=0;y<rows-1;y++){
    if(y%8===0)yield;
    for(let x=0;x<cols-1;x++){
      const a=x+y*cols,b=a+cols;
      triangle(a,b,a+1);
      triangle(b,b+1,a+1);
    }
  }
  for(let i=0;i<normals.length;i+=3){
    if(i%49152===0)yield;
    vertex.fromArray(normals,i).normalize().toArray(normals,i);
  }
  return {indices,normals};
}

// Reuse the worker's buffers. The cliff skirt, understory and foot shadows
// also need the grid dimensions, including nonuniform mobile riverbank cells.
export function gridGeometry({width,height}:Pick<TerrainInput,'width'|'height'>,
                             {cols,rows,positions,colors,path,indices,normals}:TerrainGrid){
  const parameters={width,height,widthSegments:cols-1,heightSegments:rows-1};
  const geo=Object.assign(new T.BufferGeometry(),{parameters});
  geo.setIndex(new T.BufferAttribute(indices,1));
  geo.setAttribute('position',new T.BufferAttribute(positions,3));
  geo.setAttribute('normal',new T.BufferAttribute(normals,3));
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  geo.setAttribute('trail',new T.BufferAttribute(path,2));
  return geo;
}
