import type {ShopRoom} from './shop-kit.ts';
import * as T from '../../vendor/three.module.min.js';
import {rugDepth,rugU,rugTop,rugLength,rugWidth,wheelU,wheelDepth,wheelHeight,wheelRadius} from '../../../packages/gameplay/casino.ts';

const oak=0x96593c,walnut=0x613427,edge=0x3b211c,brass=0xbd9054;

// Only the wheel has a raised base. The entire rug remains walkable.
function pedestal(r:ShopRoom){
  const u=wheelU,v=wheelDepth,h=wheelHeight;
  const tier=(color:number,base:number,top:number,radius:number,end=radius)=>
    r.cyl(color,u,v,(base+top)/2,radius,top-base,'h',end,64);
  tier(edge,0,.09,1.29);
  tier(oak,.09,.16,1.29,1.21);
  tier(walnut,.16,h-.2,1.18,1.11);
  tier(brass,h-.2,h-.17,1.16);
  tier(oak,h-.17,h-.09,1.26,wheelRadius);
  tier(walnut,h-.09,h,wheelRadius);
  tier(brass,h,h+.012,wheelRadius-.014);
  tier(edge,h+.012,h+.025,wheelRadius-.038);
}

// One unbroken field, woven borders and a tree-ring motif in the centre.
function weave(){
  const canvas=document.createElement('canvas');
  const w=canvas.width=948,h=canvas.height=800;
  const c=canvas.getContext('2d')!;
  const sand='#d8af74',ink='#273d46';
  c.fillStyle='#416069';c.fillRect(0,0,w,h);
  for(const [inset,width,color] of [[7,14,ink],[16,4,sand],[39,38,'#344d53'],[63,6,sand],[72,3,ink],[85,2,'#98a093']] as const){
    c.strokeStyle=color;c.lineWidth=width;
    c.strokeRect(inset,inset,w-2*inset,h-2*inset);
  }
  function diamond(x:number,y:number){
    c.beginPath();c.moveTo(x-16,y);c.lineTo(x,y-11);c.lineTo(x+16,y);c.lineTo(x,y+11);
    c.closePath();c.stroke();c.fillRect(x-3,y-3,6,6);
  }
  c.lineWidth=3;c.fillStyle=c.strokeStyle=sand;
  for(const y of [40,h-40])for(let i=0;i<=22;i++)diamond(40+i*(w-80)/22,y);
  for(const x of [40,w-40])for(let i=1;i<18;i++)diamond(x,40+i*(h-80)/18);
  c.save();c.translate(w/2,h/2);
  c.strokeStyle='#a9a585';c.lineWidth=5;
  for(const radius of [27,51,74,105,124]){
    c.beginPath();
    for(let i=0;i<=96;i++){
      const a=i*Math.PI/48;
      const d=radius*(1+.058*Math.sin(3*a)+.044*Math.cos(5*a+radius/30));
      c.lineTo(d*Math.cos(a)-.08*(120-radius),d*Math.sin(a));
    }
    c.closePath();c.stroke();
  }
  c.lineWidth=7;c.beginPath();c.moveTo(110,70);c.lineTo(62,35);c.lineTo(48,37);c.stroke();
  c.restore();
  // Fine crosswise threads resolve up close and blend into a quiet field at distance.
  for(let y=0;y<h;y+=4){
    c.fillStyle='#120d0820';c.fillRect(0,y,w,1);
    c.fillStyle='#fff1ce1f';c.fillRect(0,y+1,w,1);
    for(let x=y%8;x<w;x+=8)c.fillRect(x,y+2,3,2);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

function stakeRug(r:ShopRoom){
  const w=rugWidth,d=rugLength;
  r.round(0x382d27,rugU,rugDepth,.005,w+.026,.01,d+.026,.005);
  const cloth=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshLambertMaterial(
    typeof document==='undefined'?{color:0x416069}:{map:weave()}));
  cloth.name='WovenRug';
  cloth.position.set(...r.at(rugU,rugDepth,rugTop));
  cloth.rotation.set(-Math.PI/2,r.front,0,'YXZ');
  cloth.receiveShadow=true;r.g.add(cloth);
  for(const side of [-1,1])for(let i=0;i<60;i++){
    const u=rugU+w*((i+.5)/60-.5);
    r.add(i%3?0xc9ad83:0xb5986d,u,rugDepth+side*(d/2+.063),.005,.048,.009,.13+.017*Math.sin(i*13));
  }
}

export function prizeShop(r:ShopRoom){
  pedestal(r);stakeRug(r);
}
