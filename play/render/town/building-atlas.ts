import * as T from '../../vendor/three.module.min.js';
import {random} from '../random.ts';
import {shopTiles} from './shop-surfaces.ts';

const {sin,PI}=Math;
export type Patch=[x:number,y:number,width:number,height:number];
export const white:Patch=[956,980,1,1], concrete:Patch=[535,531,195,196], cloth:Patch=[754,522,248,219];
export const planks:Patch=[774,771,44,234];
// Lower left of the existing atlas. Leave a gutter around each mipmapped face.
export const flagstones:Patch[]=[[8,520,240,112],[264,520,240,112],[8,648,240,112],[264,648,240,112]];
let grain:T.CanvasTexture|undefined;
export function woodAtlas(){
  return grain??=drawAtlas();
}
function bridgeFinishes(c:CanvasRenderingContext2D){
  const r=random(721);
  function patch([x,y,w,h]:Patch,base:string,paint:(width:number,height:number)=>void){
    c.save();c.translate(x,y);
    c.fillStyle=base;c.fillRect(-6,-6,w+12,h+12);
    c.beginPath();c.rect(0,0,w,h);c.clip();
    paint(w,h);c.restore();
  }
  function facet(color:string,...points:[number,number][]){
    c.fillStyle=color;c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    c.fill();
  }
  for(const tile of flagstones)patch(tile,'#b3aba0',(w,h)=>{
    // Uneven split edges, with a pale sun-facing bevel and a recessed joint.
    const a=4+r()*10,b=5+r()*7,d=4+r()*9;
    facet('#fffdf4',[1,a],[a,1],[w-b,1],[w-1,b],[w-1,h-5],[w-d,h-1],[6,h-1],[1,h-8]);
    facet('#c9c6be',[2,h-7],[w-7,5],[w-b,1],[w-1,b],[w-1,h-5],[w-d,h-1],[6,h-1]);
    facet('#edece7',[5,a],[a,5],[w-b,4],[w-6,b],[w-5,h-10],[w-d-4,h-6],[8,h-5],[4,h-10]);
    for(let i=0;i<75;i++){
      const x=r()*w,y=r()*h,l=4+r()**3*59;
      facet(i%2?'#62574c10':'#ffffff57',[x,y],[x+l*.4,y-l*.25],[x+l,y-l*.18],[x+l*.65,y+l*.13]);
    }
    for(let i=0;i<120;i++){
      c.fillStyle=i%3?'#82756430':'#ffffffad';
      c.fillRect(w*r(),h*r(),1+4*r(),1+1.5*r());
    }
  });
}
function drawAtlas(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d')!,r=random(47);
  const fill=(color:string|CanvasGradient,...rect:Patch)=>{c.fillStyle=color;c.fillRect(...rect)};
  fill('#fff',0,0,1024,1024);
  // Four wide planks with growth rings diverted around a knot or two.
  for(let i=0;i<4;i++){
    c.save();c.translate(0,i*128);c.beginPath();c.rect(0,0,1024,128);c.clip();
    const shade=c.createLinearGradient(0,0,0,128);
    for(const [k,v] of [[0,'#65524a'],[.063,'#c7b8a8'],[.16,'#f0e6d8'],[.89,'#fff9ef'],[.94,'#fffffa'],[1,'#896f5b']] as const)shade.addColorStop(k,v);
    fill(shade,0,0,1024,128);
    const knot=120+r()*784,y=24+r()*80;
    for(let j=0;j<146;j++){
      const len=48+r()*940,left=r()*(1120-len)-48,row=r()*144-8;
      c.lineWidth=.4+r()*2.2;
      c.strokeStyle=r()>.4?'#62361d18':'#fffce74d';c.beginPath();
      for(let x=left;x<left+len;x+=6){
        const warp=(row-y)*.79*Math.exp(-((x-knot)**2/3700+(row-y)**2/484));
        c.lineTo(x,row+warp+1.9*sin(x*.017+row*.09)+1.3*sin(x*.032+i)+r()*.6);
      }
      c.stroke();
    }
    for(let k=3;k;k--){
      c.fillStyle='#4828142d';c.beginPath();c.ellipse(knot,y,k*7,k*2.7,-.067,0,PI*2);c.fill();
    }
    for(let j=0;j<120;j++)fill('#3d241717',1024*r(),128*r(),3+r()*38,.5+r());
    c.restore();
  }
  // Cast concrete on the garage apron. Keep the joints in the geometry.
  fill('#eeeae4',525,521,215,216);
  for(let i=0;i<3300;i++){
    fill(i%3?'#766e6028':'#ffffff78',528+r()*205,524+r()*206,1+r()*2.6,.6+r()*1.7);
  }
  fill('#f7dfbd',750,516,264,227);
  for(let i=0;i<12;i++){
    fill('#c74927a6',750+i*23,514,12,228);
    fill('#ae391c94',750,515+i*23,262,12);
  }
  for(let i=0;i<12;i++){
    fill('#eaddcc',774,768+i*20,44,20);
    fill('#9e8a76',774,768+i*20,44,4);
    fill('#fffdfa',774,785+i*20,44,2);
  }
  bridgeFinishes(c);
  shopTiles(c,random(253));
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}
