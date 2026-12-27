import * as T from '../../vendor/three.module.min.js';
import {group,mesh,rod,box,print,wood} from './cabin-kit.ts';

const {sin,PI}=Math;
const sag=(x:number)=>.32*((x/1.67)**2-1);

// Sock, undershirt and rag share a single swatch sheet. The toe hole is
// cut into the silhouette, so you can see between the hanging threads.
function swatches(c:CanvasRenderingContext2D){
  const ink='#84543a',oat='#edd8aa';
  function rect(color:string,...args:[number,number,number,number]){c.fillStyle=color;c.fillRect(...args)}
  rect('#b2492c',0,0,240,384);
  for(const y of [33,51])rect(oat,0,y,240,8);
  rect('#ec9e4f',156,202,84,112);rect('#874736',0,196,69,97);
  rect('#d9ad73',0,15,240,7);
  rect(oat,240,0,288,384);
  for(const y of [28,84,285,292])rect('#b69564',240,y,288,3);
  for(let x=248;x<526;x+=6)rect('#9e794629',x,0,2,384);
  c.beginPath();c.moveTo(328,17);c.bezierCurveTo(332,122,432,122,441,17);
  c.strokeStyle=ink;c.lineWidth=8;c.stroke();
  for(const [x,y,r] of [[301,219,23],[326,232,12],[475,154,9]]){
    c.beginPath();c.arc(x,y,r,0,2*PI);c.fillStyle='#9f693343';c.fill();
  }
  c.save();c.translate(428,233);c.rotate(.19);
  rect('#517470',-34,-34,68,68);
  for(let i=-29;i<33;i+=11){
    rect('#f0e0a939',i,-34,5,68);rect('#321c1535',-34,i,68,5);
    for(const s of [-1,1]){
      rect('#725039',i,s*34-5,3,10);rect('#725039',s*34-5,i,10,3);
    }
  }
  c.restore();
  rect('#628071',528,0,240,384);
  for(let j=0;j<384;j+=26){
    rect('#ffefbe55',528+j,0,13,384);rect('#ffefbe55',528,j,240,13);
  }
  for(let j=0;j<768;j++){
    c.globalAlpha=.115+.085*sin(j*.115)+.025*sin(j*.91);
    rect('#402717',j,0,1,384);
  }
  c.globalAlpha=1;
}

export function laundry(parent:T.Object3D){
  const g=group(parent,'CabinLaundry',-6.28,2.62,.78);
  g.rotation.y=PI/2;
  for(const x of [-1.67,1.67]){
    box(g,wood.edge,x,0,-.131,.142,.177,.054);
    rod(g,wood.oak,[x,0,-.125],[x,0,.046],.036);
    rod(g,wood.walnut,[x,0,.026],[x,0,.058],.049);
  }
  const cord=new T.QuadraticBezierCurve3(new T.Vector3(-1.67,0,0),new T.Vector3(0,-.64,0),new T.Vector3(1.67,0,0));
  mesh(g,new T.TubeGeometry(cord,24,.013,6),0x77462d);
  const linen=print(768,384,swatches);
  function hang(x:number,offset:number,points:number[][],pins:number[],hole?:number[]){
    const shape=new T.Shape(points.map(([u,v])=>new T.Vector2(u,-v)));
    if(hole){
      const [u,v,r]=hole,tear=new T.Path();
      tear.absellipse(u,-v,r,r*.81,.15,2*PI+.15,false,.19);
      shape.holes.push(tear);
    }
    const geo=new T.ExtrudeGeometry(shape,{depth:.017,bevelSize:.005,bevelThickness:.004,bevelSegments:1,curveSegments:6});
    const {position:p,uv}=geo.attributes;
    for(let i=0;i<p.count;i++){
      const u=p.getX(i),v=p.getY(i);
      uv.setXY(i,(offset+u*360)/768,1-(20-v*360)/384);
      p.setXYZ(i,x+u,v+sag(x+u),p.getZ(i)+.009-v*(.036+.029*sin(u*32)));
    }
    geo.computeVertexNormals();
    mesh(g,geo,linen);
    for(const u of pins){
      const pin=group(g,'Clothespin',x+u,sag(x+u)+.026,.009);
      pin.rotation.z=.22*sin(13*(x+u));
      for(const s of [-1,1])box(pin,wood.honey,0,.01,.031*s,.04,.16,.023,.005).rotation.x=s*.077;
      rod(pin,0x583e2d,[-.026,.015,0],[.026,.015,0],.021);
      box(pin,0x765139,0,.014,.046,.043,.015,.01,0);
    }
  }
  hang(-.94,111,[[-.135,-.014],[.034,-.014],[.05,.484],[.227,.52],[.267,.56],[.267,.617],[.236,.654],
    [.17,.667],[-.127,.641],[-.148,.615],[-.164,.566],[-.139,.47]],[-.061],[.192,.593,.047]);
  hang(-.07,384,[[-.246,-.014],[-.141,-.014],[-.117,.101],[-.069,.162],[0,.192],[.065,.172],[.115,.109],[.144,-.014],
    [.239,-.014],[.226,.142],[.263,.242],[.32,.279],[.291,.516],[.329,.765],[.193,.773],[.067,.754],[-.13,.778],[-.314,.756],
    [-.282,.49],[-.316,.28],[-.257,.199],[-.233,.112]],[-.19,.19]);
  hang(.82,648,[[-.215,-.014],[.196,-.014],[.18,.358],[.076,.325],[-.215,.405],[-.178,.192]],[.12]);
}
