import * as T from '../../vendor/three.module.min.js';
import {floor,fixture,group,mesh,rod,board,lathe,contact,print,metal,wood} from './cabin-kit.ts';

const {PI,sin,abs}=Math;
const {walnut,oak,honey}=wood;
const iron=metal(0x413529),rust=metal(0x98552c);

// A little field sketch, read from the stool. The old sheet has been
// folded in thirds and the corners have begun to come apart.
function trailMap(c:CanvasRenderingContext2D){
  const ink='#613c24',red='#bc4124',pine='#38614d';
  const stain=c.createRadialGradient(389,118,80,389,118,415);
  stain.addColorStop(0,'#ffdfa1');stain.addColorStop(.78,'#efc580');stain.addColorStop(1,'#b4743a');
  c.fillStyle=stain;c.fillRect(0,0,768,256);
  c.strokeStyle='#c99759';c.lineWidth=1;
  for(let x=0;x<768;x+=48)c.strokeRect(x,0,48,256);
  for(let y=0;y<256;y+=48)c.strokeRect(0,y,768,48);
  c.lineJoin=c.lineCap='round';
  const paint=(d:string,color:string,width?:number)=>{
    const p=new Path2D(d);
    if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke(p)}
    else{c.fillStyle=color;c.fill(p)}
  };
  const river='M331 -10 C371 66 282 119 335 147 S438 163 390 266';
  paint(river,'#476866',28);paint(river,'#80b5a6',22);
  const path='M132 176 Q136 96 206 100 T379 71 L510 93 573 171 678 142';
  paint(path,ink,12);paint(path,'#ffedbc',6);
  for(const [x,y] of [[79,69],[116,85],[175,55],[229,184],[282,159],[470,177],[498,207],[654,80],[700,103]]){
    c.save();c.translate(x,y);paint('M0 0 L0 15',ink,6);
    paint('M0 -39 L17 -12 L9 -12 L21 5 L-21 5 L-9 -12 L-16 -12Z',pine);
    c.restore();
  }
  paint('M102 177 h62 v38 h-62Z',ink);paint('M94 177 l39 -27 39 27Z',red);
  paint('M120 215 v-24 h19 v24Z','#ffdfad');
  paint('M306 65 L317 97 M357 53 L367 84',ink,6);
  paint('M557 150 L591 191 M554 192 L592 153',red,10);
  c.strokeStyle=ink;c.lineWidth=3;c.strokeRect(15,15,738,226);
  for(const x of [256,512]){
    c.fillStyle='#74371740';c.fillRect(x-6,0,6,256);
    c.fillStyle='#fff6c268';c.fillRect(x,0,5,256);
  }
  c.strokeStyle='#9554275e';c.lineWidth=6;
  c.beginPath();c.arc(673,205,53,.38,5.6);c.stroke();
}

function stationery(g:T.Object3D){
  const paper=group(g,'CabinTrailMap',-.46,1.117,.009);
  paper.rotation.y=PI+.07;
  const sheet=new T.PlaneGeometry(1.55,.546,54,18);
  const {position:p,uv}=sheet.attributes;
  for(let i=0;i<p.count;i++){
    const u=uv.getX(i),v=uv.getY(i),x=p.getX(i),y=p.getY(i);
    const tear=Math.max(0,1-abs(u-.741)*49);
    const tip=Math.max(0,u-v-.76);
    const rip=v===0?.012*sin(147*u)+.075*tear:0;
    const fold=.009*Math.cos(6*PI*u)**9;
    p.setXYZ(i,x+.013*sin(83*v)*(2*u-1)**12-1.3*tip*tip,
      y+rip+.007*sin(109*u)*(2*v-1)**10+1.05*tip*tip,
      .006+fold+.003*sin(29*x+11*y)+.053*(2*u-1)**14+1.9*tip*tip);
  }
  sheet.computeVertexNormals();
  mesh(paper,sheet,print(768,256,trailMap)).rotation.x=-PI/2;
  for(const x of [-.693,.693])contact(paper,x,-.004,0,.29,.56,.58);

  // An empty food tin and the last usable bit of pencil.
  const cup=group(g,'CabinPencils',1.14,1.11,-.03);
  contact(cup,0,.002,0,.38,.38,.72);
  const tin=metal(0x918572);
  lathe(cup,tin,0,0,0,[[.099,0],[.108,.015],[.108,.184],[.098,.192],[.09,.024],[0,.024]]);
  for(const y of [.013,.183])lathe(cup,rust,0,y,0,[[.11,-.008],[.114,0],[.112,.015],[.096,.017]]);
  for(const y of [.047,.066,.134])lathe(cup,tin,0,y,0,[[.108,0],[.113,.006],[.108,.012]]);
  mesh(cup,new T.CylinderGeometry(.097,.097,.012,16),0x463229,0,.194,0);
  const pencil=group(cup,'Pencil',-.048,.02,0);
  pencil.rotation.z=-.527;
  mesh(pencil,new T.CylinderGeometry(.021,.021,.268,6),0xd28c28,0,.134,0);
  lathe(pencil,0xf5cc89,0,.268,0,[[.021,0],[.006,.038]],6);
  lathe(pencil,iron,0,.306,0,[[.006,0],[0,.014]],6);
}

function bench(g:T.Object3D){
  contact(g,0,floor+.004,0,3.58,1.19,.5);
  // Three boards of different lengths, with a single level working surface.
  for(const [z,w,x,color] of [[-.244,3.04,0,0xa75b32],[0,2.98,.021,0xca8644],[.244,2.937,-.046,0x91704b]]){
    board(g,color,x,1.051,z,w,.118,.242,.011);
    for(const side of [-1,1])rod(g,iron,[side*1.326,1.101,z],[side*1.326,1.111,z],.016);
  }
  for(const side of [-1,1]){
    const x=side*1.326;
    for(const z of [-.235,.235]){
      const short=side>0&&z<0,base=floor+(short?.127:0);
      board(g,short?0x8c754d:walnut,x,(base+.997)/2,z,.151,.997-base,.143);
      contact(g,x,floor+.003,z,.5,.47,.52);
      if(short){
        // The short leg rests on two odd shims.
        board(g,oak,x-.028,floor+.034,z,.29,.068,.206).rotation.y=-.081;
        board(g,honey,x+.012,floor+.097,z+.006,.231,.06,.21).rotation.y=.124;
      }
    }
    board(g,0x794126,x,.283,0,.113,.11,.483);
  }
  board(g,walnut,0,.29,.244,2.692,.131,.098);
  board(g,0x75442f,0,.897,.248,2.67,.197,.111);
  board(g,0x935732,-.703,.883,-.239,1.167,.224,.102);
  board(g,0x76412a,.62,.883,-.239,1.32,.21,.102);
  const repair=group(g,'CabinApronPatch',-.142,.871,-.314);
  repair.rotation.z=-.097;
  board(repair,0xc79157,0,0,0,.894,.12,.047,.007);
  for(const [x,y] of [[-.388,-.021],[-.321,.019],[.347,-.012],[.394,.021]]){
    rod(repair,iron,[x,y,-.022],[x,y,-.032],.016);
  }
  board(g,0x97683e,-1.027,.645,-.18,.824,.109,.074).rotation.z=.755;
  for(const x of [-1.329,1.329])for(const y of [.808,.928]){
    rod(g,iron,[x,y,-.303],[x,y,-.316],.017);
  }
}

function stool(parent:T.Object3D){
  const stool=fixture(parent,'Stool');
  contact(stool,0,floor+.004,0,.96,.82,.62);
  for(const s of [-1,1]){
    for(const k of [-1,1]){
      board(stool,k===s?walnut:0x946337,s*.249,.19+floor/2,k*.172,.103,.374-floor,.102)
        .rotation.set(-.1*k,0,.12*s);
      rod(stool,iron,[s*.232,.451,k*.15],[s*.232,.461,k*.15],.015);
    }
    board(stool,walnut,s*.232,.329,0,.106,.084,.456);
    rod(stool,oak,[-.25,.12,s*.179],[.25,.12,s*.179],.027);
  }
  board(stool,0xa86438,0,.413,-.114,.72,.094,.332,.014);
  board(stool,0x916f49,.012,.413,.168,.687,.094,.224,.008);
}

export function mapDesk(parent:T.Object3D){
  const g=fixture(parent,'Desk');
  bench(g);
  stationery(g);
  stool(parent);
}
