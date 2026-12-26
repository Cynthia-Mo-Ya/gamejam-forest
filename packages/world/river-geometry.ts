import type {Terrain,RiverStone} from './layout.ts';
import type {Geography,Ground} from '../core/geography.ts';
import * as T from '../../play/vendor/three.module.min.js';
import {riverX,riverBed,smooth} from '../gameplay/travel.ts';

const {cos,sin,PI,abs,min,max}=Math;
export const rng=(seed:number)=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

// Keep detailed sampling local to the river, regardless of valley width.
// These same bounds map terrain shadows and the water's surface ripples.
export function riverBounds(layout:{river_axis:number[][]}){
  const xs=layout.river_axis.map(point=>point[0]);
  return [Math.floor(min(...xs))-10,Math.ceil(max(...xs))+10];
}
export function rowStep(y:number,mobile:boolean){
  return mobile&&(y<89||y>=113)?1:.5;
}

export function bedSampler(layout:Geography,mobile:boolean):Ground{
  // Match the diagonals of the triangulated terrain, including touch's
  // coarser north/south sampling. Small gravel hugs the slope at every vertex.
  const sample:Ground=(x,y)=>riverBed(abs(x-riverX(layout,y)),y,layout);
  return (x,y)=>{
    const dz=rowStep(y,mobile);
    const x0=Math.floor(x*2)*.5;
    const y0=Math.floor(y/dz)*dz;
    const u=(x-x0)*2,v=(y-y0)/dz;
    const e=sample(x0+.5,y0),s=sample(x0,y0+dz);
    return u+v<1 ? sample(x0,y0)*(1-u-v)+e*u+s*v:
      sample(x0+.5,y0+dz)*(u+v-1)+e*(1-v)+s*(1-u);
  };
}

// The large stones come first in the render batch. A separate builder with
// the same seed can reproduce just those surfaces without generating gravel.
export function stoneBuilder(layout:Geography,mobile=false,gravelBed?:Ground){
  const rockBed=bedSampler(layout,false);
  const palette=[0x9f8975,0x84786c,0x728181,0xc7ae8c,0x696973,0x988470,0x857366,0xbc8054];
  let tone:T.Color|undefined;
  const randShape=rng(205);
  return (b:RiverStone,positions:number[],indices:number[],colors?:number[])=>{
    const {x,y,angle,rx,rz,top,small}=b;
    const rand=rng(Math.floor(randShape()*4294967296));
    const bed=small&&gravelBed?gravelBed:rockBed;
    const floorY=bed(x,y);
    const c=cos(angle),s=sin(angle),bottom=min(floorY-.19*rx,top-rx*.91);
    const base=positions.length/3, n=small?(mobile?5:6):14;
    // A tilted crown, worn shoulders, chipped rim and a deeply buried foot.
    const rings=small?[[.0,.67],[.64,1],[.97,.59]]:
      [[0,1.12],[.24,1.14],[.52,1],[.74,.93],[.89,.78],[.98,.55],[1,.22]];
    const skew=rand()*.33-.17,lean=rand()*.24-.12,slope=rand()*.34-.17;
    // Deep-water outcrops flare towards the riverbed. Keep the upper
    // outline intact so the waterline still matches the collision hull.
    const flare=small?0:min(1.28,max(0,(top-bottom)/rx-1.19)*.65);
    const power=.60+.33*rand();
    const shape=(v:number)=>Math.sign(v)*Math.pow(abs(v),power);
    const profile=Array.from({length:n},(_,j)=>{
      const a=(j+rand()*.34)*PI*2/n,r=.87+.24*rand();
      return [shape(cos(a))*r,shape(sin(a))*r,.86+.25*rand()];
    });
    // Consume the same random samples even when building faces without colour.
    const tint=palette[Math.floor(rand()*palette.length)];
    if(colors){
      (tone??=new T.Color()).set(tint);
      if(b.ford)tone.lerp(new T.Color(0xc7996b),.36);
    }
    for(const [k,[t,r]] of rings.entries())for(let j=0;j<n;j++){
      const [u,v,variation]=profile[j];
      const foot=flare*(1-smooth((t-.05)/.72));
      const dx=(u*(r+foot)*(.965+.065*rand())+skew*(t-2.1*foot))*rx;
      const dz=(v*(r+.86*foot)*(.965+.065*rand())+lean*(t-2.2*foot))*rz;
      let h=bottom+(top-bottom)*t+rx*(slope*u*r+(.086*rand()-.043));
      const px=x+dx*c-dz*s,py=y+dz*c+dx*s;
      if(small)h+=(bed(px,py)-floorY)*(1-.48*t);
      else if(k===0)h=min(h,bed(px,py)-.08);
      positions.push(px-96,h,py-64);
      const f=variation*(.44+.66*t)*(.94+.12*rand());
      if(colors&&tone)colors.push(tone.r*f,tone.g*f,tone.b*f);
      if(k){
        const a=base+k*n+j,b=base+k*n+(j+1)%n;
        indices.push(a-n,a,b,b,b-n,a-n);
      }
    }
    if(colors&&tone&&b.paint?.all){
      const {tint,mix}=b.paint.all;
      const target=new T.Color(tint);
      for(let j=base*3;j<colors.length;j+=3){
        tone.fromArray(colors,j);
        const shade=(tone.r+tone.g+tone.b)/3;
        tone.lerp(target.clone().multiplyScalar(Math.min(1.6,.18+shade*4)),mix/100).toArray(colors,j);
      }
    }
    const last=base+(rings.length-1)*n;
    for(let i=1;i<n-1;i++)indices.push(last,last+i+1,last+i);
  };
}

export function riverRockFaces(layout:Terrain,visit:(stone:RiverStone,positions:number[],indices:number[])=>void){
  const build=stoneBuilder(layout);
  for(const stone of layout.stones??[]){
    const positions:number[]=[],indices:number[]=[];
    build(stone,positions,indices);
    // Quantize to the render buffer before translating back to map metres.
    for(let i=0;i<positions.length;i+=3){
      positions[i]=Math.fround(positions[i])+96;
      positions[i+1]=Math.fround(positions[i+1]);
      positions[i+2]=Math.fround(positions[i+2])+64;
    }
    visit(stone,positions,indices);
  }
}
