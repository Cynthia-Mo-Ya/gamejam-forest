import type {bridgePlan} from '../../../packages/world/town-collision.ts';
import {type Batch,type Facade,type Models} from './building-batch.ts';
import {white,flagstones} from './building-atlas.ts';

type Plan=ReturnType<typeof bridgePlan>;

function stoneBridge(f:Facade,detail:boolean,{post,length}:Plan){
  const stone=0x938d81,cap=0xbfb69f;
  const bays=6,step=(post*2)/bays;
  if(detail){
    for(let u=-post+.9;u<post;u+=1.8)f.box(u,1.08,0,.91,.14,.34,cap,flagstones[1]);
    return;
  }
  for(let i=0;i<=bays;i++){
    const u=-post+i*step;
    f.box(u,.36,0,.62,.54,.62,stone,flagstones[i%4]);
    f.box(u,.7,0,.79,.18,.77,cap,flagstones[2]);
  }
  // Break up the long parapet at the same scale as the paving.
  const span=(length-.65)/(2*bays);
  for(let i=0;i<2*bays;i++)f.box((i-bays+.5)*span,.91,0,span,.26,.30,stone,flagstones[i%4]);
}

function pavedDeck(b:Batch,deck:Facade,{width,length,end}:Plan){
  // A continuous bed under flush faces keeps the joints opaque from below.
  deck.box(0,-.065,0,width,.36,length,0x75695a);
  const rows=Math.round(length/.88),depth=length/rows;
  const cols=Math.round(width/1.75),span=width/cols;
  const limestone=[0xb3ae9f,0xbcb6a3,0xa4a79e,0xb5aa97,0xb3b3a9];
  for(let j=0;j<rows;j++){
    const d=(j+.5)*depth-end;
    const shift=j%2 ? .5 : 0;
    for(let i=0;i<cols+shift;i++){
      const left=Math.max(0,i-shift)*span,right=Math.min(cols,i+1-shift)*span;
      const u=(left+right-width)/2;
      const color=limestone[Math.floor(b.r()*limestone.length)];
      const face=flagstones[Math.floor(b.r()*flagstones.length)];
      deck.top(u,.125,d,right-left,depth,color,face,.94+.12*b.r());
    }
  }
}

export function crossing(b:Batch,names:Models,plan:Plan){
  for(const name of ['Bridge_NorthStone','Bridge_Freight'])if(names[name])names[name].visible=false;
  const {x,y,width,length,post,rail}=plan;
  const deck=b.facade(x,y,1,0);
  const sides=[-1,1].map(s=>b.facade(x,y+s*rail,0,-s));
  pavedDeck(b,deck,plan);
  for(const s of [-1,1]){
    deck.box(s*(width/2+.255),-.04,0,.61,.314,length,0x736659);
    deck.box(s*(width/2+.068),.181,0,.139,.115,length,0xb5a788);
  }
  for(let j=-3;j<=3;j++)deck.box(0,-.347,j*post/3,2*rail+.602,.205,.266,0x736659,white);
  for(const f of sides)stoneBridge(f,false,plan);
  const low=b.count();
  for(const f of sides)stoneBridge(f,true,plan);
  return low;
}
