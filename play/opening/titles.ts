type Pen=CanvasRenderingContext2D;
import {ellipse} from './props.ts';
const {sin,cos,PI,max,min}=Math;
const sat=(x:number)=>min(1,max(0,x)),smooth=(x:number)=>x*x*(3-2*x);
function type(c:Pen,str:string,x:number,y:number,size:number,fill:string,border:string,w=5){
  c.lineJoin='round';c.textBaseline='middle';c.textAlign='center';
  c.font='700 '+size+'px "PingFang SC","Sarasa UI SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  if(w>0){c.strokeStyle=border;c.lineWidth=w;c.strokeText(str,x,y)}
  c.fillStyle=fill;c.fillText(str,x,y);
}
function star(c:Pen,x:number,y:number,r:number){
  c.save();c.translate(x,y);c.scale(r,r);
  c.beginPath();c.moveTo(0,-1);
  for(let i=0;i<4;i++){c.quadraticCurveTo(.07,-.07,1,0);c.rotate(PI/2)}
  c.fillStyle='#fff4a7';c.fill();c.restore();
}
function sunlight(c:Pen,x:number,y:number,r:number,inside:string){
  const hue=c.createRadialGradient(x,y,0,x,y,r);hue.addColorStop(0,inside);hue.addColorStop(1,'#ffc16a00');
  c.fillStyle=hue;c.fillRect(0,0,1600,900);
}
function burst(c:Pen,t:number,n=58){
  c.save();c.translate(800,450);
  for(let i=0;i<n;i++){
    const a=i*2.39996,u=(1000+i*.7549-t*3.2)%1;
    const d=345+u*405,dx=cos(a)*1.77,dy=sin(a);
    c.beginPath();c.moveTo(d*dx,d*dy);c.lineTo(994*dx-7*dy,994*dy+7*dx);
    c.lineTo(994*dx+7*dy,994*dy-7*dx);c.fillStyle='#fff6db';c.fill();
  }
  c.restore();
}
function leaf(c:Pen,x:number,y:number,angle:number,k:number,color:string){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(k,k);
  c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(2,-31,54,-23);
  c.quadraticCurveTo(44,16,0,0);c.fillStyle=color;c.fill();
  c.beginPath();c.moveTo(1,0);c.lineTo(42,-18);c.lineTo(13,0);
  c.fillStyle='#35491a68';c.fill();c.restore();
}
function logo(c:Pen,t:number,wordmark:HTMLCanvasElement[]){
  const landing=smooth(sat(t/.22)),glow=smooth(sat((t-.29)/.18));
  c.save();
  c.fillStyle='rgba(24,27,12,'+landing*.31+')';c.fillRect(0,0,1600,900);
  c.translate(795,380+3*sin(t*4));
  c.rotate(-.025);
  for(const [i,ink] of wordmark.entries()){
    const at=t-i*.115;
    if(at<=0)continue;
    const drop=sat(at/.225),spring=sin(PI*sat((at-.225)/.23));
    const size=.567*(1+.055*spring+.012*t);
    c.save();
    c.globalAlpha=smooth(sat(at/.13));
    // Meet at the baseline without passing 发柴 through the first line.
    c.translate(0,(i?565:-780)*(1-drop)**3+6*spring);
    c.scale(size,size*(1-.10*spring));
    c.shadowColor='#21150988';c.shadowOffsetY=12;c.shadowBlur=21;
    c.drawImage(ink,-1020,-490,2035,1095);
    c.restore();
  }
  c.globalAlpha=glow;
  leaf(c,315,29,-1.8+sin(t*4)*.08,1.07,'#82bc39');
  leaf(c,315,29,-.18+sin(t*3)*.07,1.38,'#c3ef68');
  for(const [x,y] of [[-538,-69],[385,-167],[517,94],[-359,110]])star(c,x,y,15+10*sin(t*6+x));
  c.restore();
  const v=smooth(sat((t-.42)/.24));
  c.save();c.globalAlpha=v;
  type(c,'送床上门，送熊上天。',810,747-17*v,46,'#fff9dc','#352312',9);c.restore();
}
function heart(c:Pen,x:number,y:number,k:number){
  c.save();c.translate(x,y);c.rotate(-.16);c.scale(k,k);
  c.beginPath();c.moveTo(0,30);c.bezierCurveTo(-81,-19,-21,-57,0,-21);
  c.bezierCurveTo(21,-57,81,-19,0,30);c.closePath();c.lineWidth=6;c.strokeStyle='#fff0cb';c.stroke();c.fillStyle='#f46062';c.fill();
  c.restore();
}
export function finish(c:Pen,t:number,focus:number,wordmark:HTMLCanvasElement[]){
  const u=(a:number,b:number)=>sat((t-a)/(b-a)),e=(a:number,b:number)=>smooth(u(a,b));
  const opacity=(v:number,run:()=>void)=>{if(v<=0)return;c.save();c.globalAlpha=min(1,v);run();c.restore()};
  const fade=(v:number,color='#241508')=>opacity(v,()=>{c.fillStyle=color;c.fillRect(0,0,1600,900)});
  if(t>=37.5)sunlight(c,241,15,997,'#ffe8ad66');
  const shade=c.createRadialGradient(802,405,focus?232:255,800,420,923);
  shade.addColorStop(0,'#2a160600');shade.addColorStop(1,focus?'#1a100ca8':'#31190948');
  c.fillStyle=shade;c.fillRect(0,0,1600,900);
  if(t<0)fade(1-e(-3,-2.78),'#140f09');
  if(t>=0&&t<3.3){
    for(let i=0;i<4;i++){
      const p=sat((t-.52-i*.49)/1.05);
      if(p===0||p===1)continue;
      opacity(sin(p*PI)**.5,()=>heart(c,733+(i%2?-1:1)*(235+99*p+17*sin(10*p)),360-237*p,.49+.54*p));
    }
  }
  if(t>=7.7&&t<8.75)star(c,1170,351,max(0,33-132*Math.abs(t-8.16)));
  if(t>=14.84&&t<15.78){
    const p=u(14.84,15.72);
    for(const [x,y,r] of [[1181,210,48],[1100,146,31],[401,233,22]])star(c,x, y-36*p,r*sin(p*PI));
  }
  const caption=(str:string,a:number,b:number,sz=50)=>opacity(e(a,a+.105)*(1-e(b-.11,b)),()=>{
    c.shadowColor='#24130790';c.shadowBlur=6;c.shadowOffsetY=5;
    type(c,str,800,800,sz,'#fff9ed','#26170e',8);
  });
  caption('快冬眠了，护林员岩背想换张床。',.18,3.24);
  caption('豆豆的冰箱，昨天就空了。',5.95,8.7);
  caption('买不起斧头……',13.43,14.81);
  caption('那就用手！',14.81,16.27,57);
  if(t>=21.05&&t<22.65){
    opacity(.21*e(21.05,21.4),()=>burst(c,t,68));
    caption('还让不让熊睡了？！',21.14,22.62,59);
  }
  if(t>=22.65&&t<27.6)opacity(.13+.13*e(25.2,26.96),()=>burst(c,t,38));
  caption('砍树的，站住！',22.73,24.36,58);
  if(t>=30.44&&t<31.3)opacity(.69*e(30.43,30.72)*(1-e(30.81,31.29)),()=>burst(c,t,74));
  fade(.74*max(0,1-Math.abs(t-30.76)/.09),'#fff7aa');
  if(t>=31.67&&t<31.94){
    const p=t-31.67;
    opacity(.68*(1-e(31.78,31.94)),()=>{
      for(let i=0;i<14;i++){
        const x=745+cos(i*2.4)*(180+p*980),y=707+sin(i*2.4)*30-p*312;
        ellipse(c,x,y,42+p*151,22+p*111,'#d5b480');
      }
    });
  }
  if(t>=36.53&&t<37.5){
    const bounce=.98+.16*sin(PI*u(36.53,36.86));
    c.save();c.translate(1116,208);c.rotate(.17);c.scale(bounce,bounce);
    type(c,'？！',0,0,105,'#fff4a4','#592e18',12);c.restore();
  }
  caption('我把客户顶飞了？！',36.07,37.47,56);
  if(t>=37.5)logo(c,t-37.5,wordmark);
}
