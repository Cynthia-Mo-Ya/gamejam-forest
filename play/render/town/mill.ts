import type {Valley} from '../../data/valley.ts';
import * as T from '../../vendor/three.module.min.js';
import {batchRigid} from '../batch.ts';
import {millSite,bellSite} from '../../../packages/world/town-collision.ts';
import {elevation} from '../../../packages/gameplay/mountain.ts';

// The roadside bell faces the last uphill straight. Its three strokes share
// the refuge timer with the audible strikes, including when sound is muted.
export function millBell(scene:T.Scene,layout:Valley){
  const site=bellSite(layout),tower=new T.Group(),bell=new T.Group(),frame=new T.Group();
  const {PI,sin}=Math;
  const iron=0x263a39,wood=0x95502e,edge=0x542c1b,brass=0xffb734,cream=0xffe8aa,red=0xc44127;
  tower.position.set(site.x-96,elevation(site.x,site.y),site.y-64);
  tower.rotation.y=site.yaw;tower.name='Mill_WarningBell';
  scene.add(tower);tower.add(frame,bell);
  function part(parent:T.Object3D,shape:T.BufferGeometry,color:number,x:number,y:number,z:number){
    const o=new T.Mesh(shape,new T.MeshLambertMaterial({color}));
    o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;parent.add(o);
    return o;
  }
  const box=(c:number,x:number,y:number,z:number,w:number,h:number,d:number)=>part(frame,new T.BoxGeometry(w,h,d),c,x,y,z);
  for(const side of [-1,1]){
    const x=side*site.post;
    box(wood,x,1.91,0,.35,3.92,.35);
    box(iron,x,.21,0,.53,.58,.53);
    for(const y of [.52,1.36,3.15])box(iron,x,y,0,.41,.18,.41);
    for(const y of [.69,.92])box(brass,x,y,0,.36,.12,.36);
    box(edge,x*.8,3.37,0,.2,.96,.24).rotation.z=side*.77;
    box(red,x*.67,4.27,0,2.19,.18,1.5).rotation.z=-side*.33;
    box(edge,x*.67,4.15,0,2.23,.14,1.58).rotation.z=-side*.33;
    for(let j=0;j<4;j++)
      box(red,x*.67,4.38,-.68+j*.45,2.19,.08,.065).rotation.z=-side*.33;
  }
  box(wood,0,3.74,0,3.8,.32,.42);
  box(iron,0,4.68,0,.25,.19,1.68);
  box(edge,0,1.11,.23,3.42,.88,.16);
  box(cream,0,1.11,.33,3.28,.79,.06);
  box(0x305445,0,1.11,.37,3.19,.7,.05);
  if(typeof document!=='undefined'){
    const c=document.createElement('canvas');c.width=512;c.height=128;
    const ctx=c.getContext('2d')!;
    ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#ffe7a4';
    ctx.font='900 104px "Microsoft YaHei",sans-serif';
    ctx.fillText('驱 熊 钟',256,66);
    const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
    const text=new T.Mesh(new T.PlaneGeometry(2.64,.66),new T.MeshBasicMaterial({map:texture,alphaTest:.4}));
    text.position.set(0,1.11,.404);frame.add(text);
  }
  bell.position.set(0,3.63,0);
  const rows=[[.12,-1.19],[.64,-1.46],[.78,-1.44],[.78,-1.32],[.62,-1.15],
    [.54,-.9],[.51,-.55],[.42,-.39],[.22,-.3],[.12,-.18],[.12,0]];
  part(bell,new T.LatheGeometry(rows.map(([r,y])=>new T.Vector2(r,y)),20),brass,0,0,0);
  for(const [r,y] of [[.55,-.87],[.61,-1.14],[.79,-1.42]]){
    part(bell,new T.TorusGeometry(r,.038,5,20),0xaf541b,0,y,0).rotation.x=PI/2;
  }
  part(bell,new T.CylinderGeometry(.055,.055,.42,8),iron,0,-1.39,0);
  part(bell,new T.IcosahedronGeometry(.17,1),iron,0,-1.62,0);
  part(bell,new T.TorusGeometry(.19,.055,6,16),iron,0,-.15,0);
  batchRigid(frame);batchRigid(bell);
  const waves:T.Mesh<T.RingGeometry,T.MeshBasicMaterial>[]=[];
  for(const side of [-1,1])for(const i of [0,1]){
    const w=new T.Mesh(new T.RingGeometry(1,1.1,16,1,-.55,1.1),
      new T.MeshBasicMaterial({color:i?cream:brass,transparent:true,depthWrite:false}));
    w.rotation.z=side===1?0:PI;w.position.set(0,2.67,.62);
    waves.push(w);tower.add(w);
  }
  return (time:number,visible:boolean)=>{
    tower.visible=visible;
    if(!visible)return;
    const t=2.8-time,energy=time?Math.min(1,time/1.5):0;
    bell.rotation.z=sin(t*PI/.52)*.54*energy;
    for(const [j,w] of waves.entries()){
      const p=(t/.52+1-.24*(j%2))%1;
      w.visible=energy>0;w.scale.setScalar(1.07+p*1.36);
      w.material.opacity=energy*(1-p*p);
    }
  };
}

// Local +Z faces the scale, +X faces drivers arriving from the valley.
export function weighStation(layout:Valley){
  const site=millSite(layout),g=new T.Group(),mats=new Map<number,T.MeshLambertMaterial>();
  g.name='WeighStation';
  const cream=0xffe2ab,iron=0x364549,brass=0xf2ab47,pine=0xd39752;
  const timber=0x79452c,edge=0x512e21,cedar=0xab5d34,red=0xb6412c;
  const green=0x21534a,sea=0x29736a;
  const {sin,cos,PI,hypot}=Math;
  function part(geo:T.BufferGeometry,color:number,x:number,y:number,z:number,rx=0,ry=0,rz=0){
    if(!mats.has(color))mats.set(color,new T.MeshLambertMaterial({color}));
    const o=new T.Mesh(geo,mats.get(color));
    o.position.set(x,y,z);o.rotation.set(rx,ry,rz);
    o.castShadow=o.receiveShadow=true;g.add(o);
    return o;
  }
  const box=(c:number,x:number,y:number,z:number,w:number,h:number,d:number,...r:number[])=>part(new T.BoxGeometry(w,h,d),c,x,y,z,...r);
  const cyl=(c:number,x:number,y:number,z:number,r:number,h:number,axis=1,n=16)=>part(new T.CylinderGeometry(r,r,h,n),c,x,y,z,
    axis===2?PI/2:0,0,axis===0?PI/2:0);
  const half=site.width/2;
  box(iron,0,.12,0,site.width,.35,site.depth);
  for(let j=0;j<25;j++)box(j%3?pine:cedar,(j-12)*.414,.332,0,.406,.11,3.96);
  // Counter, milled wallboards, paired iron shoes and three trusses.
  for(let j=0;j<16;j++){
    const y=.48+j*.225;
    box([cedar,0x915037,0x995537][j%3],0,y,-1.84,10.3,.216,.15);
    if(j<4){
      box(j%2?green:sea,-2.44,y,1.82,5.25,.211,.17);
      box(j%2?timber:cedar,2.56,y,1.82,4.88,.211,.17);
    }
  }
  box(edge,0,1.275,1.7,10.42,.182,.6);
  box(pine,0,1.383,1.7,10.48,.068,.62);
  for(const side of [-1,1]){
    for(let j=0;j<14;j++)box(j%2?cedar:0xa15e35,side*5.08,.45+j*.25,0,.12,.245,3.74);
    box(edge,0,3.96,side*1.8,10.98,.27,.27);
    for(const u of [-4.99,.07,4.99]){
      box(cedar,u,2.23,side*1.8,.317,3.85,.34);
      box(iron,u,.49,side*1.8,.361,.49,.383);
      for(const y of [.65,1.66,3.44]){
        box(iron,u,y,side*1.8,.36,.166,.38);
        cyl(brass,u,y,side*2.004,.055,.05,2,8);
      }
      for(const sign of [-1,1])if(Math.abs(u+sign)<5.24)
        box(timber,u+.55*sign,3.4,side*1.78,.181,1.48,.22,0,0,-sign*.79);
    }
  }
  // Sheet-metal roof with standing seams and individual fascia layers.
  for(const side of [-1,1]){
    const a=side*Math.atan2(1.57,2.66),width=hypot(1.57,2.66);
    box(red,0,4.773,side*1.33,11.45,.186,width,a);
    for(let i=-10;i<=10;i++)box(0xdb5933,i*.55,4.864,side*1.33,.048,.095,width,a);
    box(edge,0,3.895,side*2.65,11.58,.235,.222);
    box(0xf49b52,0,4.04,side*2.67,11.67,.105,.248);
    for(const end of [-1,1]){
      box(cream,end*5.744,4.724,side*1.33,.15,.273,width+.154,a);
      box(timber,end*5.04,4.713,side*.82,.252,.221,2.13,side*.71);
    }
    box(timber,side*5.04,3.93,0,.31,.27,4.75);
    cyl(iron,side*3.77,3.51,1.61,.039,.81);
    cyl(iron,side*3.77,3.13,1.61,.273,.136);
    cyl(0xffd174,side*3.77,2.944,1.61,.15,.304);
    cyl(iron,side*3.77,2.767,1.61,.175,.069);
  }
  cyl(0x962e1c,0,5.586,0,.16,11.81,0);
  // The striped flue is visible from the last straight on the approach.
  for(let i=0;i<8;i++)cyl(i%2?cream:red,-3.47,4.92+.53*i,-.86,.495-.016*i,.54,1,20);
  for(let i=0;i<4;i++)cyl(iron,-3.47,5.19+1.06*i,-.86,.526-.031*i,.089,1,20);
  cyl(iron,-3.47,8.946,-.86,.508,.21);
  cyl(edge,-3.47,9.064,-.86,.395,.031);
  // Sawblade rosettes on the end gables.
  for(const sign of [-1,1]){
    const x=sign*(half+.31);
    cyl(iron,x,4.369,0,1.122,.33,0,40);
    cyl(brass,x+sign*.177,4.369,0,1.013,.112,0,40);
    cyl(green,x+sign*.244,4.369,0,.92,.058,0,40);
    for(let j=0;j<18;j++){
      const a=j*PI/9;
      box(cream,x+sign*.302,4.369+.68*cos(a),.68*sin(a),.08,.218,.171,a+.53);
    }
    cyl(cream,x+sign*.307,4.369,0,.663,.116,0,40);
    cyl(cedar,x+sign*.381,4.369,0,.38,.08,0,26);
    cyl(brass,x+sign*.439,4.369,0,.243,.061,0,18);
    cyl(edge,x+sign*.48,4.369,0,.102,.064,0,10);
    for(let i=0;i<3;i++)box(iron,sign*5.169,2.17,i*.76-.76,.136,1.64,.702);
    for(let i=0;i<3;i++)box(0x548b84,sign*5.25,2.17,i*.76-.76,.06,1.439,.6);
    box(cream,sign*5.294,2.17,0,.114,.089,2.424);
    box(pine,sign*5.24,1.361,0,.34,.121,2.527);
  }
  // End-grain rings and two steel stops keep the wood stack in the bay.
  for(let row=0;row<3;row++)for(let i=0;i<6-row;i++){
    const x=.78+.70*i+.35*row,y=1.765+.617*row,z=1.782+.066*sin(i+row*5);
    cyl(i%2?edge:timber,x,y,z-1.38,.35,2.76,2);
    for(const [j,r] of [.307,.23,.198,.101,.063].entries())
      cyl(j%2?cedar:pine,x,y,z+.006+j*.005,r,.022,2,18);
  }
  for(const x of [.37,4.693]){
    box(iron,x,2.159,1.94,.142,1.55,.23);
    box(brass,x,2.801,1.94,.158,.148,.251);
  }
  for(let i=0;i<3;i++){
    const x=-3.85+i*.85;
    box(cedar,x,1.79,1.25,.82,.75,.7);
    for(const h of [1.536,2.082])box(pine,x,h,1.625,.803,.085,.078);
    box(pine,x,1.83,1.656,.83,.089,.065,0,0,.612);
  }
  box(green,-1.11,1.642,1.509,.633,.432,.648);
  cyl(iron,-1.11,1.959,1.597,.342,.401,2,30);
  cyl(cream,-1.11,1.959,1.814,.296,.05,2,30);
  box(red,-1.07,2.052,1.859,.039,.23,.035,0,0,-.46);
  cyl(brass,-1.11,1.959,1.907,.057,.066,2);
  box(iron,-1.11,2.332,1.591,.857,.081,.75);
  box(timber,0,4.45,2.63,4.92,1.27,.27);
  box(cream,0,4.45,2.794,4.74,1.115,.075);
  box(green,0,4.45,2.848,4.62,1.013,.061);
  for(const sign of [-1,1])for(const s of [-1,1])cyl(brass,sign*2.129,4.45+s*.358,2.892,.059,.056,2,8);
  batchRigid(g);
  if(typeof document!=='undefined'){
    const c=document.createElement('canvas');c.width=512;c.height=128;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='#ffe6ad';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='900 94px "Microsoft YaHei",sans-serif';ctx.fillText('收 木 场',256,65);
    const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
    const lettering=new T.Mesh(new T.PlaneGeometry(3.85,.985),new T.MeshBasicMaterial({map:texture,alphaTest:.33}));
    lettering.position.set(0,4.45,2.888);g.add(lettering);
  }
  g.position.set(site.x-96,elevation(site.x,site.y),site.y-64);g.rotation.y=-PI/2;
  return g;
}
