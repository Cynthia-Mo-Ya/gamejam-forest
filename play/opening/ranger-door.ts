import type {Mark,Lens} from './shot.ts';
import {random} from '../render/random.ts';
import {part} from '../render/model.ts';
type Pen=CanvasRenderingContext2D;
type Random=()=>number;
type Draw=(c:Pen,r:Random)=>void;
// The gate sits inside the mouth of the gameplay den. Only the opening shot
// uses it, so the interior camera and the playable walk-through remain clear.
import * as T from '../vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../vendor/RoundedBoxGeometry.js';
import {piece,txt,ellipse,rect} from './props.ts';

function paint(w:number,h:number,draw:Draw){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d')!;
  draw(c,random(72));
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return map;
}

function cedar(c:Pen,r:Random){
  c.fillStyle='#d38851';c.fillRect(0,0,1024,1024);
  for(let i=0;i<880;i++){
    const x=r()*1024,p=r()*5;
    c.beginPath();
    for(let j=0;j<=64;j++){
      const y=j*16,u=x+6*Math.sin(y*.009+p)+.9*Math.cos(y*.022+x);
      c.lineTo(u+24*Math.exp(-(((y-410)/72)**2)-((u-490)/31)**2)*Math.sign(u-490),y);
    }
    c.lineWidth=.5+11*r()**6;c.strokeStyle=r()<.45?'#74240514':'#ffd49919';c.stroke();
  }
  for(let k=3;k;k--)ellipse(c,490,410,k*4,k*11,k===2?'#cd7543':'#874126');
  const v=c.createLinearGradient(0,0,0,1024);
  v.addColorStop(0,'#3910018a');v.addColorStop(.25,'#39100100');
  v.addColorStop(.8,'#39100100');v.addColorStop(1,'#39100185');
  c.fillStyle=v;c.fillRect(0,0,1024,1024);
}

function forestSign(c:Pen,r:Random){
  const cream='#fff0b3',gold='#efb459',pine='#184c41';
  rect(c,0,0,1536,416,36,'#1a322c');
  rect(c,10,10,1516,396,31,gold);rect(c,21,21,1494,374,25,pine);
  // A little national-park emblem stamped into the enamel.
  const fir=(x:number,y:number,s:number,fill:string)=>{
    c.save();c.translate(x,y);c.scale(s,s);c.fillStyle=fill;
    c.fill(new Path2D('M0 -115 L53 -29 L34 -29 L72 35 L46 35 L91 99 L13 99 L13 120 L-13 120 L-13 99 L-91 99 L-46 35 L-72 35 L-34 -29 L-53 -29Z'));
    c.restore();
  };
  ellipse(c,223,207,136,136,gold);ellipse(c,223,207,128,128,'#143332');
  ellipse(c,265,153,34,34,'#ffad4c');
  fir(268,219,.64,'#95bc82');fir(191,210,.84,cream);
  rect(c,403,81,6,254,3,gold);
  for(const [i,ch] of [...'护林员之家'].entries()){
    const x=550+i*205;
    txt(c,ch,x,217,184,'#0c291f','center',800);txt(c,ch,x,208,184,cream,'center',800);
  }
  c.globalCompositeOperation='source-atop';
  for(let i=0;i<24000;i++){
    c.fillStyle=i%2?'#080d0c17':'#fee6af16';c.fillRect(r()*1536,r()*416,1+r()*3,1+r()*2);
  }
}

export function rangerDoor(scene:T.Scene,props:T.Group){
  const cave=part(scene,'Hollow_Den'),door=new T.Group();
  door.name='Ranger_Home';door.visible=false;
  door.position.copy(cave.position);door.position.z+=3.83;props.add(door);
  const iron=0x38312d,wax=0xf1b450,trim=0x6e351d;
  const board=(g:T.Group,m:number,x:number,y:number,z:number,w:number,h:number,d:number,r=.018)=>piece(g,new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z);
  function rod(g:T.Group,col:number,a:Mark,b:Mark,r:number){
    const u=new T.Vector3(...a),v=new T.Vector3(...b),mid=u.clone().lerp(v,.5);
    const pipe=piece(g,new T.CylinderGeometry(r,r,u.distanceTo(v),9),col,...mid.toArray());
    pipe.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.sub(u).normalize());return pipe;
  }
  const bolt=(g:T.Group,x:number,y:number,z:number,size=.035)=>rod(g,wax,[x,y,z],[x,y,z+.018],size);
  const wood=paint(1024,1024,cedar);
  function plank(x:number,y:number,z:number,w:number,h:number,color:number,depth=.1){
    const geo=new RoundedBoxGeometry(w,h,depth,2,.017);
    const uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*w/3+(.5+x/6)*(1-w/3));
    return piece(door,geo,new T.MeshStandardMaterial({map:wood,color,roughness:.78}),x,y,z);
  }
  // Recessed backing for the porch, sealed against the stone returns.
  board(door,0x3f2015,0,1.55,-.24,7.3,4.7,.22);
  for(const side of [-1,1]){
    for(let i=0;i<6;i++)
      plank(side*(1.79+i*.323),1.51,-.077,.318,4.65,i%2?0x8b766b:0x80746f);
    board(door,trim,side*1.53,1.22,.08,.24,3.03,.34,.048);
    board(door,0xc68140,side*1.53,1.25,.23,.148,2.96,.09);
  }
  board(door,0x3f2015,0,1.15,-.07,2.91,2.7,.153);
  for(let i=-4;i<=4;i++){
    const x=i*.311,h=2.42+Math.sqrt(1.44**2-x*x)*.46;
    plank(x,(h-.2)*.5,.069,.308,h+.2,i%3?0xffedd4:0xf7dcc0);
  }
  const arch=new T.Shape();
  arch.moveTo(-1.64,2.4);arch.bezierCurveTo(-1.41,3.72,1.41,3.72,1.64,2.4);
  arch.lineTo(1.39,2.4);arch.bezierCurveTo(1.14,3.32,-1.14,3.32,-1.39,2.4);arch.closePath();
  piece(door,new T.ExtrudeGeometry(arch,{depth:.325,bevelSegments:2,bevelThickness:.022,bevelSize:.024}),trim,0,0,-.09);
  const crown=new T.CubicBezierCurve3(...[[-1.52,2.4,.256],[-1.29,3.51,.256],[1.29,3.51,.256],[1.52,2.4,.256]].map(x=>new T.Vector3(...x)));
  piece(door,new T.TubeGeometry(crown,28,.066,8),0xc68140);
  for(const y of [.38,2.36]){
    board(door,iron,-1.102,y,.158,.806,.115,.072);
    board(door,iron,-1.398,y,.229,.09,.216,.108);
    for(const x of [-1.27,-1.04,-.805])bolt(door,x,y,.194,.026);
  }
  board(door,iron,1.096,.78,.169,.234,.41,.08,.04);
  rod(door,wax,[1.096,.873,.181],[1.096,.873,.32],.059);
  piece(door,new T.TorusGeometry(.122,.027,8,26),wax,1.096,.758,.30);
  for(const i of [0,1])board(door,0x996247,0,-.168-i*.133,.31+i*.6,3.53+i*.46,.42,.63,.055);
  // Hooded porch lamps. Only the glass emits, leaving the valley lights alone.
  for(const side of [-1,1]){
    const x=side*2.05;
    board(door,iron,x,1.72,.042,.23,.31,.172);
    rod(door,iron,[x,1.77,.1],[x,1.77,.38],.039);
    piece(door,new T.CylinderGeometry(.076,.256,.166,8),0x234032,x,1.696,.38);
    piece(door,new T.CylinderGeometry(.168,.13,.355,8),
      new T.MeshStandardMaterial({color:0xffcf68,emissive:0xffae36}),x,1.452,.38);
    piece(door,new T.CylinderGeometry(.176,.09,.109,8),iron,x,1.222,.38);
    for(let j=0;j<6;j++){
      const u=Math.cos(j*Math.PI/3),v=Math.sin(j*Math.PI/3);
      rod(door,iron,[x+.18*u,1.625,.38+.18*v],[x+.14*u,1.26,.38+.14*v],.015);
    }
  }

  const plate=new T.Group();plate.position.set(0,1.86,.22);plate.rotation.z=-.02;door.add(plate);
  board(plate,0x492516,0,0,0,2.46,.735,.13,.052);
  board(plate,0xcc8239,0,0,.065,2.393,.674,.06,.033);
  const enamel=paint(1536,416,forestSign);
  piece(plate,new T.PlaneGeometry(2.322,.629),new T.MeshStandardMaterial({
    map:enamel,alphaTest:.5,emissiveMap:enamel,emissive:0xffffff,emissiveIntensity:.32,roughness:.73
  }),0,0,.099);
  rod(plate,iron,[0,.79,-.108],[0,.79,-.01],.029);
  bolt(plate,0,.79,-.01,.052);
  for(const side of [-1,1]){
    rod(plate,0xe1b675,[0,.812,-.037],[side*.846,.323,-.037],.02);
    for(const y of [-.232,.232])bolt(plate,side*1.07,y,.1,.023);
  }

  const {x,y,z}=door.position;
  return (...args:[time:number,lens:Lens]|[null])=>{
    const [time,lens]=args;
    door.visible=time!=null;
    if(time===null)return;
    const t=Math.min(1,time/2.81),s=1-(1-t)**2*(1+1.47*t);
    const d=12.26*Math.pow(2.72/12.26,s);
    lens([x-1.98+1.91*s,y+3.66-1.96*s,z+d],[x,y+1.86+1.03*(1-s)**2,z+.25],43-5.1*s);
  };
}
