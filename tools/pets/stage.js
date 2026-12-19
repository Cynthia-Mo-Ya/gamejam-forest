// The trunk, chips and shadows only exist in the inspection scene.
import * as T from '../../play/vendor/three.module.min.js';
const {sin,cos,PI,sqrt,max,min}=Math;
const TAU=PI*2;
function texture(fn,n=512){
 const cv=document.createElement('canvas');cv.width=cv.height=n;
 const ctx=cv.getContext('2d');ctx.scale(n,n);fn(ctx);
 const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 return map;
}
function wood(){
 let seed=143;
 const ran=()=>((seed=seed*16807%2147483647)-1)/2147483646;
 return texture(c=>{
   c.fillStyle='#865335';c.fillRect(0,0,1,1);
   for(let i=0;i<=19;i++){
     const x=i/18-.029,y=ran();
     c.fillStyle=['#a46a45','#b77e4f','#b0794d','#b98053','#a56e47'][i%5];
     c.beginPath();c.moveTo(x,0);c.lineTo(x+.057,0);c.lineTo(x+.057,1);c.lineTo(x,1);
     c.bezierCurveTo(x+.01,.71,x-.011,.55,x,.35);c.closePath();c.fill();
     c.fillStyle='#6a392c66';c.beginPath();c.moveTo(x,0);
     c.lineTo(x+.001,.22);c.lineTo(x+.006,.29);c.lineTo(x+.002,.28);
     c.lineTo(x+.003,.68);c.lineTo(x-.002,1);c.lineTo(x-.004,.83);c.lineTo(x-.002,.13);
     c.closePath();c.fill();
     for(let j=0;j<11;j++){
        const a=x+.05*ran(),b=ran()*1.3-.15;
        c.beginPath();c.moveTo(a,b);
        c.quadraticCurveTo(a+.01*ran(),b+.052,a,b+.19*ran()+.07);
        c.quadraticCurveTo(a-.006*ran(),b+.051,a,b);
        c.fillStyle=ran()>.55?'#ffdc8b2b':'#55231a23';c.fill();
     }
     if(i%3===1){
       c.beginPath();c.ellipse(x+.028,.23+y*.61,.011,.028,.08,0,TAU);
       c.strokeStyle='#67321d61';c.lineWidth=.0022;c.stroke();
       c.beginPath();c.ellipse(x+.028,.23+y*.61,.006,.016,.1,0,TAU);
       c.fillStyle='#6334226e';c.fill();
     }
   }
   const shade=c.createLinearGradient(0,0,0,1);
   shade.addColorStop(0,'#ffd07733');shade.addColorStop(.5,'#94471f04');shade.addColorStop(1,'#43271979');
   c.fillStyle=shade;c.fillRect(0,0,1,1);
 },1024);
}
export function stage(scene,radius){
 const ground=texture(c=>{
   const gr=c.createRadialGradient(.5,.5,0,.5,.5,.5);
   gr.addColorStop(0,'#3a241d');gr.addColorStop(.5,'#3a241d88');gr.addColorStop(1,'#3a241d00');
   c.fillStyle=gr;c.fillRect(0,0,1,1);
 },128);
 function shadow(parent,w,h,opacity,x=0,z=0){
   const sh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:ground,transparent:true,depthWrite:false,opacity,side:T.DoubleSide}));
   sh.position.set(x,.002,z);sh.rotation.x=-PI/2;parent.add(sh);return sh;
 }
 const petShadow=shadow(scene,.87,.82,.31);
 const shade=shadow(scene,.52,.52,.37);
 const trunk=new T.Group();scene.add(trunk);
 const woodGroup=new T.Group();trunk.add(woodGroup);
 const bark=new T.MeshStandardMaterial({map:wood(),roughness:1});
 const cut=new T.MeshStandardMaterial({map:texture(c=>{
   c.fillStyle='#e9b764';c.fillRect(0,0,1,1);
   for(let i=0;i<7;i++){
     c.beginPath();c.ellipse(.479,.52,.02+i*.067,.023+i*.069,.4,0,TAU);
     c.lineWidth=.017;c.strokeStyle='#c38041bf';c.stroke();
   }
   c.beginPath();c.arc(.5,.5,.48,0,TAU);c.lineWidth=.05;c.strokeStyle='#fcd18c';c.stroke();
 })});
 const mesh=(g,m,p)=>{const ob=new T.Mesh(g,m);p.add(ob);return ob};
 const wall=mesh(new T.CylinderGeometry(radius,radius,1,48,1,false),[bark,cut,bark],woodGroup);
 wall.position.y=.5;
 shadow(trunk,1.08,.92,.36,0,.035);
 shadow(trunk,.75,.73,.65);
 const stem=(r,h,top,bottom,y)=>{
   const x=mesh(new T.CylinderGeometry(top*r,bottom*r,h,48),[bark,cut,bark],woodGroup);
   x.position.y=y;
 };
 stem(radius,.012,.957,1,1.006);stem(radius,.106,1,1.115,.053);
 const leafMat=[0x84964a,0x78904e,0xabc65d,0xa9b655].map(color=>new T.MeshStandardMaterial({color,roughness:.93}));
 for(let i=0;i<9;i++){
    const angle=i*TAU/9+.05;
    if(cos(angle)<-.74)continue;
    for(let j=0;j<5;j++){
       const sc=.048+.021*sin(i*1.21+j*1.727),alpha=angle+(j-2)*.122;
       const part=mesh(new T.SphereGeometry(1,6,4),leafMat[(j+i)%4],trunk);
       part.position.set(.284*sin(alpha),sc*.46,.284*cos(alpha));
       part.rotation.set(.45*cos(alpha)+.33*(j-2),alpha,-.57*sin(alpha),'YXZ');
       part.scale.set(sc*.36,sc,sc*.23);
    }
 }
 const flecks=new T.Group();trunk.add(flecks);
 const chipMats=[0xe4a052,0xf2ce7b,0xbb7336,0xf4bd68].map(color=>new T.MeshStandardMaterial({color}));
 for(let i=0;i<12;i++)mesh(new T.DodecahedronGeometry(1,0),chipMats[i%4],flecks);
 return function place(d,t,isWork,tree){
    trunk.visible=tree;
    trunk.position.z=radius+d.surfaceZ;woodGroup.scale.y=d.log;
    const center=d.center.getWorldPosition(new T.Vector3());
    const fall=max(0,center.y-d.base);
    petShadow.position.z=center.z;
    petShadow.material.opacity=d.fly?.14:.29-.13*min(1,fall*3);
    shade.position.z=center.z;
    shade.material.opacity=d.fly?0:.46*max(0,1-6*fall);
    if(!tree)return;
    const hit=d.hits.filter(m=>m.time<=t+.000001).pop();
    flecks.visible=!!(isWork&&hit&&t-hit.time<.46);
    if(!flecks.visible)return;
    const start=hit.time;
    flecks.children.forEach((mesh,i)=>{
      const dt=t-start-(i%3)*.012;
      const phi=i*2.4,startZ=-sqrt(radius**2-hit.x**2);
      const v=.6+.42*cos(phi*1.62);
      const y=hit.y+dt*(1.45*sin(phi)+.55)-4.905*dt*dt;
      mesh.visible=dt>=0&&dt<.45&&y>.008;
      mesh.position.set(hit.x+1.12*dt*cos(phi),y,startZ-.006-v*dt);
      mesh.rotation.set(20*dt+phi,17*dt,phi+dt*4);
      const s=(.02+.006*sin(phi))*min(1,(.45-dt)*7);
      mesh.scale.set(s*.7,s*.28,s*1.29);
    });
 };
}
