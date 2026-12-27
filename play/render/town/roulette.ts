import type {ShopRoom} from './shop-kit.ts';
import * as T from '../../vendor/three.module.min.js';
import {batchRigid} from '../batch.ts';
import {bets,pockets,wheelDepth,wheelHeight,wheelU} from '../../../packages/gameplay/casino.ts';
import {wheelMotion} from '../../../packages/gameplay/roulette-motion.ts';

const {PI,sin,cos}=Math,tau=2*PI,step=tau/pockets.length;
const numbers=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
const dark=0x411e1b,mahogany=0x804432,gold=0xd09e56,light=0xe4c888,copper=0x9e643e;

const size=.063,bed=.163;

// The ball shares the room lights and the bowl's shadow map. Only the
// soft contact under the ball needs detail finer than the sun shadow texels.
function contactShadow(){
  const n=48,pixels=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const r2=((x+.5-n/2)**2+(y+.5-n/2)**2)/(n*n/4);
    pixels.set([255,255,255,Math.round(255*Math.max(0,1-r2)**3)],(y*n+x)*4);
  }
  const map=new T.DataTexture(pixels,n,n);
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  const m=new T.Mesh(new T.PlaneGeometry(size*3.4,size*3.4),
    new T.MeshBasicMaterial({map,color:0x200e06,transparent:true,depthWrite:false}));
  m.name='BallContact';
  return m;
}

// Only the numerals are ink. The rails, pocket floors and dividers have
// separate profiles and move together with the numbered rotor.
function printNumbers(){
  const atlas=document.createElement('canvas');
  atlas.width=1024;atlas.height=640;
  const c=atlas.getContext('2d')!,pos:number[]=[],uv:number[]=[],indices:number[]=[];
  c.fillStyle='#fff4d6';c.textAlign='center';c.textBaseline='middle';
  c.font='bold 93px system-ui,sans-serif';
  numbers.forEach((number,i)=>{
    const col=i%8,row=Math.floor(i/8);
    c.fillText(String(number),col*128+64,row*128+65,116);
    const a=step*i,base=pos.length/3;
    for(const [u,v] of [[0,0],[0,1],[1,1],[1,0]]){
      const radius=1.063-v*.142,side=(u-.5)*.149;
      pos.push(radius*cos(a)-side*sin(a),.183,radius*sin(a)+side*cos(a));
      uv.push((col+1-u)/8,1-(row+1-v)/5);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);
  const map=new T.CanvasTexture(atlas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(geo,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
}

export function createRoulette(r:ShopRoom){
  const root=new T.Group(),rim=new T.Group(),rotor=new T.Group();
  root.name='RouletteTable';rotor.name='Rotor';rim.name='Bowl';
  root.position.set(...r.at(wheelU,wheelDepth,wheelHeight));root.add(rim,rotor);
  const paints=new Map<number|string,T.MeshStandardMaterial>(),unitBox=new T.BoxGeometry(),bead=new T.SphereGeometry(1,12,8);
  function part(parent:T.Object3D,geo:T.BufferGeometry,color:number|string,x=0,y=0,z=0){
    if(!paints.has(color)){
      const metal=typeof color==='number'&&[gold,light,copper].includes(color);
      paints.set(color,new T.MeshStandardMaterial({color,metalness:metal?.22:.035,roughness:metal?.32:.49}));
    }
    const m=new T.Mesh(geo,paints.get(color));m.position.set(x,y,z);m.receiveShadow=true;
    parent.add(m);return m;
  }
  function turned(parent:T.Object3D,color:number,profile:number[][]){
    const points=profile.map(([x,y])=>new T.Vector2(x,y));
    return part(parent,new T.LatheGeometry(points,96),color);
  }
  function beadAt(parent:T.Object3D,color:number,a:number,radius:number,y:number,size:number){
    const m=part(parent,bead,color,radius*cos(a),y,radius*sin(a));
    m.scale.setScalar(size);return m;
  }
  function ring(parent:T.Object3D,color:number,radius:number,y:number,tube:number){
    const geo=new T.TorusGeometry(radius,tube,8,radius>.6?96:48).rotateX(-PI/2);
    part(parent,geo,color,0,y);
  }
  function bar(parent:T.Object3D,color:number,a:number,d:number,y:number,length:number,h:number,w:number){
    const m=part(parent,unitBox,color,d*cos(a),y,d*sin(a));m.rotation.y=-a;
    m.scale.set(length,h,w);return m;
  }
  // Stationary rosewood bowl with a banked ball track and brass deflectors.
  turned(rim,dark,[[.01,0],[1.414,0],[1.45,.033],[1.45,.132],[1.424,.146],[.01,.146]]);
  turned(rim,mahogany,[[1.42,.074],[1.438,.114],[1.436,.24],[1.416,.292],[1.374,.315],
    [1.308,.315],[1.277,.294],[1.267,.239],[1.212,.202],[1.08,.16],[1.065,.132]]);
  ring(rim,copper,1.438,.072,.021);ring(rim,gold,1.44,.207,.015);
  ring(rim,gold,1.385,.309,.015);ring(rim,light,1.308,.315,.009);
  ring(rim,copper,1.112,.169,.011);
  for(let i=0;i<48;i++){
    const a=tau*i/48;
    beadAt(rim,light,a,1.347,.318,.019);
    if(i%6===0){
      const b=bar(rim,gold,a,1.129,.184,.061,.029,.061);
      b.rotation.order='YXZ';b.rotation.y+=PI/4;
    }
  }
  // Individual enamel pockets have a lower bed than the numbered track.
  turned(rotor,dark,[[.01,.1],[1.08,.1],[1.08,.16],[.01,.16]]);
  const wedge=(inner:number,outer:number)=>new T.RingGeometry(inner,outer,4,1,-step*.491,step*.982).rotateX(-PI/2);
  const field=wedge(.693,.905),label=wedge(.902,1.078);
  pockets.forEach((id,i)=>{
    const a=i*step,color=bets[id].color;
    part(rotor,label,color,0,.181).rotation.y=-a;
    part(rotor,field,color,0,bed).rotation.y=-a;
    bar(rotor,gold,a+step/2,.799,.172,.215,.02,.01);
    bar(rotor,copper,a+step/2,.993,.179,.172,.01,.008);
  });
  ring(rotor,gold,1.077,.18,.009);ring(rotor,light,.906,.18,.012);
  ring(rotor,gold,.687,.205,.018);
  // Spun wooden cone, raised central axle, and four brass handles.
  turned(rotor,mahogany,[[.69,.15],[.69,.215],[.644,.225],[.432,.254],[.24,.297],[.01,.3]]);
  for(const radius of [.641,.59,.56,.451,.409,.383]){
    ring(rotor,radius===.641||radius===.409?gold:dark,radius,.225+(.641-radius)*.154,.006);
  }
  turned(rotor,gold,[[.29,.28],[.284,.311],[.236,.335],[.154,.342],[.114,.401],[.091,.425],[.083,.568],[0,.591]]);
  ring(rotor,copper,.22,.338,.025);ring(rotor,light,.104,.431,.014);
  for(let i=0;i<4;i++){
    const a=i*PI/2;
    bar(rotor,gold,a,.218,.496,.347,.052,.054);
    beadAt(rotor,light,a,.391,.496,.049);
    beadAt(rotor,copper,a,.145,.496,.039);
  }
  beadAt(rotor,gold,0,0,.59,.109);beadAt(rotor,light,0,0,.682,.04);
  batchRigid(rim);batchRigid(rotor);
  if(typeof document!=='undefined')rotor.add(printNumbers());

  // The dark pocket screens the warm ground bounce below the equator.
  const sphere=new T.SphereGeometry(size,32,20),normal=sphere.attributes.normal;
  const shade=[];
  for(let i=0;i<normal.count;i++){
    const ao=T.MathUtils.smoothstep(normal.getY(i),-.95,.65);
    const value=.22+.78*ao;
    shade.push(value,value,value);
  }
  sphere.setAttribute('color',new T.Float32BufferAttribute(shade,3));
  const ball=new T.Mesh(sphere,
    new T.MeshStandardMaterial({color:0xfff5de,roughness:.23,vertexColors:true}));
  ball.name='Pearl';ball.castShadow=ball.receiveShadow=true;
  const shadow=contactShadow();
  root.add(ball,shadow);
  const motion=wheelMotion(step,bed);
  function roll(t:number){
    const {angle,radius:d,bottom,rotor:turn}=motion.roll(t);
    rotor.rotation.y=-turn;
    ball.position.set(d*cos(angle),bottom+size,d*sin(angle));
    const ground=d<.906?bed:d<1.08?.181:.16+(d-1.08)*.318;
    const gap=Math.max(0,bottom-ground);
    shadow.rotation.set(-PI/2,d>1.08?-angle:0,d>1.08?Math.atan(.318):0,'YZX');
    shadow.position.set(ball.position.x,ground+.002,ball.position.z);
    shadow.scale.setScalar(1+gap*4);
    shadow.material.opacity=.83/(1+gap*28);
  }
  roll(0);
  return {root,begin:motion.begin,roll};
}
