import * as T from '../../vendor/three.module.min.js';
import {random} from '../random.ts';

const {sin,cos,PI}=Math,tau=2*PI;
// Painted at startup. The cut face is a continuous spiral, and the sides are
// strands compressed around the roll. The two marks are pictures, not type.
export function paint(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d')!,r=random(127);
  const fill=(color:string,...args:[number,number,number,number])=>{c.fillStyle=color;c.fillRect(...args)};
  const line=(color:string,w:number,points:number[][])=>{
    c.beginPath();c.strokeStyle=color;c.lineWidth=w;
    for(const [x,y] of points)c.lineTo(x,y);
    c.stroke();
  };
  const circle=(x:number,y:number,radius:number,color:string)=>{
    c.fillStyle=color;c.beginPath();c.arc(x,y,radius,0,tau);c.fill();
  };
  fill('white',0,0,1024,1024);
  c.lineCap='round';
  c.save();c.beginPath();c.rect(0,0,512,512);c.clip();
  fill('#efaa34',0,0,512,512);
  function curve(start:number,end:number,drift:number){
    const n=Math.ceil(60*(end-start));
    return Array.from({length:n+1},(_,i)=>{
      const a=start+(end-start)*i/n;
      const d=2+a*6.92+drift+sin(3*a+.24*a)*2+sin(7*a)*1.3;
      return [256+d*cos(a),256+d*sin(a)];
    });
  }
  for(const [offset,width,tint] of [[0,18,'#ca7622'],[-3,9,'#a55718'],[10,10,'#ffd35c'],[9,4,'#ffe599']] as const)
    line(tint,width,curve(.08,41,offset));
  const straw=['#fff5b4','#ffde67','#98410c','#ffe594','#ea881c','#ffbb34'];
  for(let i=0;i<2700;i++){
    const a=40*Math.sqrt(r());
    line(straw[i%6]+'99',.8+r()*3.8,curve(a,a+(5+r()*56)/(a*7+10),r()*43-21));
  }
  circle(256,256,6,'#87431e');c.restore();
  fill('#efa52e',0,512,512,456);
  for(let i=0;i<1740;i++){
    const x=6+r()*500,y=512+r()*390;
    c.strokeStyle=straw[i%6]+(i<500?'6d':'aa');c.lineWidth=1+r()*(i<500?14:3);
    const h=9+r()*72,dx=r()*14-7;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+dx*.6+3,y+h*.6,x+dx,y+h);c.stroke();
  }
  // Board grain and bark share a sheet but run in different directions.
  for(const bark of [false,true]){
    c.save();c.translate(512,bark?256:0);c.beginPath();c.rect(0,0,512,256);c.clip();
    fill(bark?'#b46a3e':'#f2debe',0,0,512,256);
    for(let j=0;j<235;j++){
      const p=r()*256,a=r()*464,n=1+r()*15;
      const pts=[];
      for(let i=0;i<25;i++){
        const x=a+i*n,y=p+3.4*sin(.033*x+p)+13*sin(p*.02)*Math.exp(-((x-241)**2)/3200);
        pts.push(bark?[y*2,x*.65]:[x,y]);
      }
      line(j%3?'#42191339':'#ffffef49',r()*(bark?12:4)+.55,pts);
    }
    if(!bark)for(let j=3;j>0;j--){
      c.beginPath();c.ellipse(236,152,j*12,j*3,.13,0,tau);c.fillStyle='#521e1388';c.fill();
    }
    c.restore();
  }
  fill('#f7cb87',512,512,256,256);
  for(let j=110;j>0;j-=11+r()*6){
    const ring=Array.from({length:97},(_,i)=>{
      const a=tau*i/96,d=j*(1+.043*sin(4*a)+.055*cos(3*a+j*.033));
      return [640+d*cos(a)+5-j*.05,639+d*sin(a)];
    });
    line('#d8863a',4,ring);line('#a35128',1.2,ring);
  }
  for(const a of [1.5,3.1,5.25])line('#713315',3,[125,106,99,72].map((d,i)=>[640+d*cos(a),640+d*sin(a)+i%2*4]));
  const ink='#472c22', gold='#ffc142';
  fill(gold,768,512,256,256);
  c.save();c.translate(893,645);c.rotate(-.48);
  fill(ink,-83,2,125,17);fill(ink,4,-40,44,51);fill(ink,42,-15,28,26);
  fill(gold,13,-32,24,17);fill(ink,-77,-23,72,20);
  for(const x of [-51,43]){circle(x,17,19,ink);circle(x,17,8,gold)}
  c.restore();
  line(ink,13,[[800,728],[986,630]]);
  // Three sawn logs and a pair of inward-facing chevrons.
  fill('#285651',512,768,490,198);
  for(const [x,y] of [[717,900],[797,900],[757,835]]){
    circle(x,y,43,ink);circle(x,y,35,'#ffe39b');circle(x,y,24,'#bf7136');
    circle(x,y,18,'#f5b960');circle(x,y,8,'#8a421d');
  }
  for(const k of [-1,1])for(const i of [0,1]){
    const x=757+k*(190-i*55);
    line('#ffe7ab',19,[[x,819],[x-k*36,865],[x,911]]);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}
