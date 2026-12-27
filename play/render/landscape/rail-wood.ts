import {random} from '../random.ts';
import * as T from '../../vendor/three.module.min.js';

// A single sheet for the whole pass. Grain runs left to right on each log,
// wrapping across the short dimension. Keep gutters for the lower mip levels.
export const pole=[12,12,1000,254], trunk=[12,292,1000,442];
export const sign=[282,770,728,242], cut=[12,770,242,242];
const {sin,cos,PI}=Math;
let sheet:T.CanvasTexture|undefined;
export function railWood(){
  if(typeof document==='undefined')return null;
  if(sheet)return sheet;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d')!;
  const rand=random(9089);
  const fill=(color:string,...r:[number,number,number,number])=>{c.fillStyle=color;c.fillRect(...r)};
  const path=(points:number[][],color:string,width?:number)=>{
    c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    if(width){c.lineWidth=width;c.strokeStyle=color;c.stroke()}
    else {c.fillStyle=color;c.fill()}
  };
  function tile([x,y,w,h]:number[],color:string,draw:(w:number,h:number)=>void){
    c.save();c.translate(x,y);c.beginPath();c.rect(-10,-10,w+20,h+20);c.clip();
    fill(color,-10,-10,w+20,h+20);
    draw(w,h);
    c.restore();
  }
  fill('#985632',0,0,1024,1024);

  // Long peeled fibres bend around the whorls. Paint broad bands first so
  // the grain still reads as timber at the size of a few pixels in a turn.
  function grain(w:number,h:number,bark:boolean){
    const knots=bark?[[268,84,32,18],[752,191,36,24],[492,361,28,18]]:
      [[237,35,25,11],[705,81,27,12],[405,155,34,14],[835,215,19,9]];
    function flow(x:number,y:number){
      let v=y+2.2*sin(.021*x+sin(2*PI*y/h)*2.5)+1.5*sin(.034*x+.2);
      for(const [u,t,a,b] of knots){
        const d=y-t;
        v+=d*1.66*Math.exp(-(((x-u)/(2.2*a))**2+(d/(1.6*b))**2));
      }
      return v;
    }
    function streak(x:number,y:number,length:number,depth:number,color:string){
      const steps=Math.max(3,Math.ceil(length/12)),p=[],q=[];
      for(let i=0;i<=steps;i++){
        const t=i/steps,u=x+t*length,v=flow(u,y)+rand()*1.2;
        p.push([u,v]);q.push([u,v+depth*Math.min(1,5*t,5-5*t)*(.7+.45*rand())]);
      }
      path(p.concat(q.reverse()),color);
    }
    const tones=bark?['#492219a6','#6027139c','#fca35566','#eb824754','#64321fbd']:
      ['#72301563','#9a4e256b','#ffdda166','#ffd5839c','#8b461f70'];
    for(let i=0;i<(bark?155:80);i++)
      streak(rand()*1300-390,rand()*(h+48)-30,110+rand()*560,3+rand()*(bark?23:11),tones[i%5]);
    for(let i=0;i<490;i++)
      streak(rand()*1210-175,rand()*(h+20)-10,17+rand()**2*410,rand()*(bark?6:3)+.6,i%3?'#40170450':'#ffe0a675');
    for(const [x,y,a,b] of knots){
      c.save();c.translate(x,y);c.rotate(rand()*.22-.11);
      const phase=rand()*2*PI;
      for(const [f,color] of [[1.32,'#602a1885'],[1.17,'#f6bd74bf'],[.97,'#8a4224'],[.79,'#be743f'],[.5,'#582816']] as const){
        path(Array.from({length:32},(_,i)=>{
          const t=i*PI/16,r=f*(1+.13*sin(3*t+phase)+.04*cos(6*t));
          return [a*(r*cos(t)+.47*(1-f)),b*r*sin(t)];
        }),color);
      }
      path([[-a*2.15,-2],[-.4*a,1],[0,-3],[.46*a,-2],[1.7*a,2],[.36*a,1],[-a*.14,3]],'#482116da');
      c.restore();
    }
    // Tapered drying checks with a highlight on the upper lip.
    for(let i=0;i<(bark?45:19);i++){
      const x=rand()*1070-80,y=rand()*h,l=46+rand()**2*203;
      const pts=[0,.18,.31,.35,.61,.8,1].map((k,j)=>[x+l*k,flow(x+l*k,y)+(j===3?3:rand()*2)]);
      path(pts,'#ffcf886e',bark?5:3);
      path([...pts,...pts.slice(1,-1).reverse().map(([u,v])=>[u,v+(bark?5:2.9)])],'#39170fbd');
    }
    if(bark){
      // Remnants of vermilion paint under the sawn top.
      fill('#e14d21dd',923,-10,58,h+20);
      for(let i=0;i<105;i++)fill(i%3?'#792f1e84':'#ffaf5388',915+rand()*49,rand()*h,4+rand()*22,1+rand()*3);
    }
    // Feather the seam where both edges of the sheet meet under the log.
    const [x,y]=bark?trunk:pole;
    c.save();c.resetTransform();
    for(let i=0;i<10;i++){
      c.globalAlpha=1-i/10;
      c.drawImage(canvas,x,y+h-1-i,w,1,x,y+i,w,1);
    }
    c.globalAlpha=1;
    c.drawImage(canvas,x,y+h-10,w,10,x,y-10,w,10);
    c.drawImage(canvas,x,y,w,10,x,y+h,w,10);
    c.restore();
  }
  tile(pole,'#cf8745',(w,h)=>grain(w,h,false));
  tile(trunk,'#9e5028',(w,h)=>grain(w,h,true));
  tile(cut,'#eeb569',()=>{
    for(let r=7;r<139;r+=11+rand()*10){
      const ring=Array.from({length:81},(_,i)=>{
        const a=i*PI/40,d=r*(1+.045*cos(3*a+.01*r)+.023*sin(6*a));
        return [113+d*cos(a),126+d*sin(a)];
      });
      path(ring,'#ffe1a1',6);path(ring,'#934623',3.3);
    }
    for(const a of [.37,2.42,4.8]){
      path([127,102,91,72,a<1?39:68].map((r,i)=>[121+r*cos(a)+i%2*4,121+r*sin(a)]),'#74371a',4);
    }
  });
  tile(sign,'#f9e7b8',(w,h)=>{
    for(let i=0;i<220;i++){
      const x=rand()*w-76,y=rand()*h;
      fill(i%3?'#aa603129':'#fffdea9f',x,y,7+rand()*192,rand()*2.9);
    }
    for(const y of [0,h]){
      for(let i=0;i<60;i++)fill('#b4794166',rand()*w,y-rand()*5,rand()*55,rand()*9);
    }
    // Painted recesses in the plank around the four nail heads.
    for(const x of [46,w-46])for(const y of [34,h-34]){
      for(const [r,dy,color] of [[12,2,'#fffbcd'],[11,0,'#72401d'],[8,0,'#4d3c31'],[4,-2,'#b99c75']] as const){
        c.beginPath();c.ellipse(x,y+dy,r*1.6,r,0,0,2*PI);c.fillStyle=color;c.fill();
      }
    }
  });
  sheet=new T.CanvasTexture(canvas);
  sheet.name='MountainRail_Grain';
  sheet.colorSpace=T.SRGBColorSpace;sheet.anisotropy=4;
  return sheet;
}
