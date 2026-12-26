import * as T from '../../vendor/three.module.min.js';
import {stumpHeight} from '../../../packages/gameplay/harvest.ts';
import type {Tree} from '../../../packages/physics/timber-types.ts';
import {random} from '../random.ts';

const {sin,cos}=Math,tau=2*Math.PI;
export type Pair=[number,number];

export function logGeometry(pos:number[],uv:number[],color:number[],idx:number[]){
  const geo=new T.BufferGeometry();
  for(const [key,values,n] of [['position',pos,3],['uv',uv,2],['color',color,3]] as const)
    geo.setAttribute(key,new T.Float32BufferAttribute(values,n));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function topGeometry(outline:Pair[],level:number,seed:number,stump=true){
  const pos:number[]=[],uv:number[]=[],color:number[]=[],index:number[]=[],rand=random(seed);
  const count=outline.length, angle=rand()*tau;
  const point=([x,z]:Pair,scale:number,offset:number,value:number)=>{
    const v=pos.length/3;
    pos.push(x*scale,level+offset,z*scale);
    uv.push(.5+.493*scale*cos(Math.atan2(z,x)+angle),.5+.493*scale*sin(Math.atan2(z,x)+angle));
    color.push(value,value,value);
    return v;
  };
  const center=point([0,0],0,.003,1);
  for(let i=0;i<count;i++){
    const p=outline[i];
    const edge=rand();
    const j=point(p,.78,.006,.99);
    point(p,.916,.009+rand()*.008,1.06);
    point(p,1.006,.004+edge*.014,.47);
    point(p,1.016,-.013,.19);
    const next=1+4*((i+1)%count);
    index.push(center,next,j);
    for(let k=0;k<3;k++)index.push(j+k,next+k,j+k+1,next+k,next+k+1,j+k+1);
  }
  if(stump){
    for(let i=0;i<count;i++){
      if(rand()<.48)continue;
      const a=outline[i], b=outline[(i+1)%count];
      const j=point(a,.9,.009,.81);
      point(b,.94,.009,.93);
      point(a,.96,.025+rand()**2*.087,1.17);
      point(b,.99,.007,.45);
      index.push(j,j+1,j+2,j+1,j+3,j+2,j,j+2,j+3);
    }
  }
  return logGeometry(pos,uv,color,index);
}

// Clip the original trunk at each end of the free log. Keep the bark UVs
// and normals. Only the main trunk contributes to the ring of exposed wood.
export function clippedStem(g:T.BufferGeometry,height:number,outline?:Pair[]){
  const indices=g.index!.array,p=g.attributes.position.array;
  const inside=new Uint8Array(g.attributes.position.count);
  for(let i=0;i<inside.length;i++)inside[i]=Number(outline?p[3*i+1]<=height:p[3*i+1]>=height);

  // A triangle with two surviving corners becomes a quad. Size the final
  // buffers up front so felling several trees needs no per-face scratch arrays.
  let vertices=0,triangles=0;
  for(let i=0;i<indices.length;i+=3){
    const kept=inside[indices[i]]+inside[indices[i+1]]+inside[indices[i+2]];
    if(!kept)continue;
    vertices+=kept===2?4:3;
    triangles+=kept===2?2:1;
  }
  const result=new T.BufferGeometry();
  const Index=vertices>65535?T.Uint32BufferAttribute:T.Uint16BufferAttribute;
  const index=new Index(3*triangles,1);
  result.setIndex(index);
  const channels=['position','uv','color','normal'].map(key=>{
    const src=g.attributes[key],size=src.itemSize;
    if(!(src instanceof T.BufferAttribute))throw Error('切割树干需要独立的顶点缓冲区');
    const dst=new T.Float32BufferAttribute(vertices*size,size);
    result.setAttribute(key,dst);
    return {src:src.array,dst:dst.array,size};
  });
  let vertex=0,offset=0;
  for(let i=0;i<indices.length;i+=3){
    if(!(inside[indices[i]]||inside[indices[i+1]]||inside[indices[i+2]]))continue;
    const start=vertex;
    for(let j=0;j<3;j++){
      const a=indices[i+j],b=indices[i+(j+1)%3];
      if(inside[a]){
        for(const {src,dst,size} of channels){
          const from=a*size,to=vertex*size;
          for(let k=0;k<size;k++)dst[to+k]=src[from+k];
        }
        vertex++;
      }
      if(inside[a]===inside[b])continue;
      const y=p[3*a+1],t=(height-y)/(p[3*b+1]-y);
      for(const {src,dst,size} of channels){
        for(let k=0;k<size;k++){
          const value=src[a*size+k];
          dst[vertex*size+k]=value+t*(src[b*size+k]-value);
        }
      }
      // Keep full precision until the stump rim has been sorted and welded.
      if(outline&&i<g.userData.stemIndexCount){
        const x=p[3*a],z=p[3*a+2];
        outline.push([x+t*(p[3*b]-x),z+t*(p[3*b+2]-z)]);
      }
      vertex++;
    }
    for(let j=start+2;j<vertex;j++){
      index.array[offset++]=start;
      index.array[offset++]=j-1;
      index.array[offset++]=j;
    }
  }
  return result;
}

export function stumpGeometry(tree:Tree,geometry:T.BufferGeometry,scaleY:number){
  const outline:Pair[]=[],height=stumpHeight(tree)/scaleY;
  const root=clippedStem(geometry,height,outline);
  const rim=outline.sort((a,b)=>Math.atan2(a[1],a[0])-Math.atan2(b[1],b[0]))
    .filter(([x,z],i,a)=>!i||Math.hypot(x-a[i-1][0],z-a[i-1][1])>.003);
  return {root,top:topGeometry(rim,height,tree.index+7)};
}

// Only cut CPU buffers during wind-up. A cancelled swing never registers a
// mesh with the renderer. Choose materials at impact, after removing scars.
export function prepareCut(tree:Tree,{geometry,scaleY}:{geometry:T.BufferGeometry;scaleY:number}){
  const cut={...stumpGeometry(tree,geometry,scaleY),
    crown:clippedStem(geometry,(stumpHeight(tree)+2.36)/scaleY)};
  // Otherwise culling computes all three spheres on the impact frame.
  cut.root.computeBoundingSphere();
  cut.top.computeBoundingSphere();
  cut.crown.computeBoundingSphere();
  return cut;
}
