import * as T from './vendor/three.module.min.js';
import {group,mesh,print,contact} from './cabin-kit.js';

const {sin,cos,PI}=Math;
const turn=PI*2;

function weave(c){
  const oat='#e8cca0',gold='#dca356',rust='#a04e32',pine='#35594c',wine='#733d2b';
  c.translate(512,768);
  c.scale(1,1.5);
  function path(color,points){
    c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    c.closePath();c.fillStyle=color;c.fill();
  }
  function disk(color,r){
    c.beginPath();c.arc(0,0,r,0,turn);c.fillStyle=color;c.fill();
  }
  function lozenge(color,x,y,r){
    path(color,[[x-r,y],[x,y-r],[x+r,y],[x,y+r]]);
  }
  function stepped(color,r){
    const points=[];
    for(let i=0;i<4;i++){
      for(let j=0;j<4;j++){
        const a=r*(1-.3*j),b=r*(.1+.3*j);
        const x=cos(i*PI/2),y=sin(i*PI/2);
        if(j){
          const start=b-.3*r;
          points.push([x*a-y*start,y*a+x*start]);
        }
        points.push([x*a-y*b,y*a+x*b]);
      }
    }
    path(color,points);
  }
  // Nest bands of wool around a field of stepped diamonds.
  c.fillStyle=wine;c.fillRect(-512,-512,1024,1024);
  for(const [radius,color] of [[500,rust],[491,gold],[486,wine],[478,oat],[469,pine],
    [384,oat],[375,wine],[368,gold],[364,rust],[321,wine],[310,gold],[303,pine]])disk(color,radius);
  for(let i=0;i<24;i++){
    c.save();c.rotate(i*turn/24);c.translate(0,-426);
    stepped(i%2?gold:oat,34);
    lozenge(rust,0,0,19);lozenge(oat,0,0,7);
    lozenge(oat,56,2,9);
    c.restore();
  }
  for(let i=0;i<84;i++){
    c.save();c.rotate(i*turn/84);
    path(i%3?gold:oat,[[-7,-347],[7,-347],[-2,-335],[-16,-335]]);
    c.restore();
  }

  // Keep the large shapes legible at walking height. Short horizontal
  // stitches break up the sun and a river runs down to the nearer hem.
  c.save();disk(oat,289);c.clip();
  c.save();c.translate(45,-124);c.scale(1,.88);disk('#eb8040',99);c.restore();
  for(let i=0;i<4;i++){
    c.fillStyle=oat;c.fillRect(-58,-141+i*23,210,2+i);
  }
  path('#dd9951',[[-303,0],[-215,-123],[-170,-102],[-135,-147],[67,-17],[180,-112],[296,-43],[299,159],[-303,159]]);
  path('#5b8371',[[-300,92],[-84,-167],[46,-23],[129,-98],[303,63],[294,198],[-299,198]]);
  path('#356959',[[-84,-167],[-61,-67],[-105,-7],[-78,-15],[-188,92],[152,118],[129,-98],[46,-23]]);
  path('#fff1cd',[[-162,-74],[-84,-167],[-18,-94],[-65,-116],[-80,-90],[-101,-121],[-125,-94],[-125,-104]]);
  path('#fff1cd',[[80,-54],[129,-98],[186,-45],[145,-63],[132,-53],[121,-74],[102,-56],[105,-67]]);
  path(pine,[[-303,60],[-204,15],[-56,66],[123,38],[300,14],[300,302],[-303,302]]);
  path('#e8bd74',[[-60,65],[60,84],[-46,130],[119,164],[-14,299],[-129,294],[47,175],[-119,126],[28,86]]);
  function fir(x,y,h){
    c.save();c.translate(x,y);c.scale(h,h);
    path(pine,[[0,-1],[-.21,-.59],[-.118,-.61],[-.32,-.29],[-.20,-.33],[-.39,0],[.39,0],[.20,-.33],[.32,-.29],[.118,-.61],[.21,-.59]]);
    c.restore();
  }
  fir(-206,57,162);fir(-131,62,112);fir(206,52,175);fir(117,72,107);
  for(const s of [-1,1]){
    lozenge(gold,161*s,136,9);
    lozenge(oat,121*s,181,6);
    lozenge(gold,115*s,-209,7);
  }
  c.restore();

  // The doorway end has been walked thin. Large wobbly stitches hold
  // together a tear and a scrap of checked fabric over the torn border.
  for(const [x,y,r] of [[-153,311,249],[61,-108,171],[374,-101,224]]){
    const light=c.createRadialGradient(x,y,4,x,y,r);
    light.addColorStop(0,'#e2bc80aa');light.addColorStop(1,'#e2bc8000');
    c.fillStyle=light;c.fillRect(x-r,y-r,r*2,r*2);
  }
  c.save();c.translate(-212,318);c.rotate(.43);
  path('#70432d',[[-88,-46],[91,-42],[96,45],[-61,58],[-91,30]]);
  path('#b16745',[[-88,-49],[88,-47],[90,41],[-61,54],[-88,28]]);
  for(let x=-75;x<88;x+=15){
    c.fillStyle='#ffdd9f40';c.fillRect(x,-45,7,84);
    c.fillStyle=oat;c.fillRect(x,-53+sin(x),4,13);c.fillRect(x,41-x*.076,4,12);
  }
  for(let y=-40;y<38;y+=12){
    c.fillStyle='#49291b32';c.fillRect(-84,y,172,4);
    c.fillStyle=oat;
    for(const x of [-94,83])c.fillRect(x,y,13,3);
  }
  c.restore();
  c.save();c.translate(388,-106);c.rotate(-.18);
  path('#4d3425',[[-95,0],[-27,-7],[0,-1],[41,-13],[95,-8],[37,-3],[-5,9],[-28,1]]);
  for(let i=-4;i<=4;i++){
    const x=i*17,y=-i*1.6;
    path(oat,[[x-5,y-13],[x+1,y-11],[x+6,y+12],[x,y+12]]);
  }
  c.restore();

  // Shade individual warp and weft threads, including slight dye variation.
  for(let i=-512;i<512;i+=3){
    c.fillStyle='#55251c26';c.fillRect(i,-512,1,1024);
    c.fillStyle='#fff4cb23';c.fillRect(i+1,-512,1,1024);
    c.fillStyle='#54231620';c.fillRect(-512,i,1024,.7);
    c.fillStyle='#fff7dd1e';c.fillRect(-512,i+1,1024,.7);
  }
  let seed=201;
  const thread=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let j=0;j<5600;j++){
    c.fillStyle=j%2?'#69251824':'#fffcdd30';
    c.fillRect(thread()*1024-512,thread()*1024-512,thread()*28+2,.85);
  }
}

export function rug(parent){
  // Local +Z runs towards the door so the landscape faces the arriving player.
  const g=group(parent,'CabinRug',0,0,.68);
  g.rotation.y=PI/2;
  contact(g,0,.002,0,4.05,6.33,.83);
  const fabric=new T.CylinderGeometry(1,1,.02,96);
  const {position,uv}=fabric.attributes;
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+.5*position.getX(i),.5-.5*position.getZ(i));
  const face=mesh(g,fabric,print(1024,1536,weave),0,.012,0);
  face.scale.set(2.63*.64,1,2.63);
  face.castShadow=false;

  // Two cords cross over and under one another along the bound edge.
  for(const side of [-1,1]){
    const points=[];
    for(let i=0;i<216;i++){
      const a=turn*i/216,r=2.593+.022*side*sin(36*a);
      points.push(new T.Vector3(.64*r*cos(a),.019+.006*side*cos(36*a),r*sin(a)));
    }
    const curve=new T.CatmullRomCurve3(points,true);
    const cord=mesh(g,new T.TubeGeometry(curve,216,.013,5,true),side>0?0xc59156:0x863d29);
    cord.scale.y=.83;cord.position.y=.003;cord.castShadow=false;
  }
}
