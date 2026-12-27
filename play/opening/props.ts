import * as T from '../vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../vendor/RoundedBoxGeometry.js';
const {PI,cos,sin}=Math;
type Paint=number|T.MeshStandardMaterial|T.MeshBasicMaterial;
type Pen=CanvasRenderingContext2D;
type Ink=string|CanvasGradient;
export function piece(g:T.Object3D,geo:T.BufferGeometry,mat:Paint,x=0,y=0,z=0){
  const obj=new T.Mesh(geo,typeof mat==='number'?new T.MeshStandardMaterial({color:mat,roughness:.68}):mat);
  obj.castShadow=obj.receiveShadow=true;
  g.add(obj);obj.position.set(x,y,z);return obj;
}
function box(g:T.Group,color:Paint,x:number,y:number,z:number,w:number,h:number,d:number,r=.015){return piece(g,new RoundedBoxGeometry(w,h,d,3,r),color,x,y,z)}
function oval(g:T.Group,mat:Paint,x:number,y:number,z:number,w:number,h=w,d=w){
  const o=piece(g,new T.SphereGeometry(1,18,12),mat,x,y,z);o.scale.set(w,h,d);return o;
}
const ink='#39261e',red='#d9502d',vanilla='#fff7dd';
export function rect(c:Pen,x:number,y:number,w:number,h:number,r:number|number[],fill:Ink){
  c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
export function ellipse(c:Pen,x:number,y:number,w:number,h:number,f:Ink){
  c.fillStyle=f;c.beginPath();c.ellipse(x,y,w,h,0,0,PI*2);c.fill();
}
export function txt(c:Pen,s:string,x:number,y:number,size:number,color:string,align:CanvasTextAlign='center',weight=700){
  c.fillStyle=color;c.font=weight+' '+size+'px "PingFang SC","Sarasa UI SC","Microsoft YaHei",sans-serif';
  c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y);
}
const path=(c:Pen,d:string,color:string)=>{c.fillStyle=color;c.fill(new Path2D(d))};
function heart(c:Pen,x:number,y:number,r:number){
  c.save();c.translate(x,y);c.scale(r/100,r/100);
  path(c,'M0 84 C-135 -7 -55 -91 0 -40 C55 -91 135 -7 0 84','#f86970');c.restore();
}
function bed(c:Pen){
  ellipse(c,300,381,211,34,'#d9a16f');
  for(const [x,y] of [[122,151],[284,104],[290,227],[475,181]]){
    rect(c,x-10,y,20,168,5,'#814126');ellipse(c,x,y,15,16,'#ba6a38');
    ellipse(c,x-5,y-5,4,5,'#ffcc81');
  }
  path(c,'M120 170Q180 66 285 123L285 225 120 278Z','#a4532a');
  path(c,'M137 180Q182 101 270 133L270 220 137 257Z','#e29145');
  path(c,'M118 235L285 192 476 248 292 335Z','#fff7e9');
  path(c,'M119 235L293 306 477 248 477 301 292 378 119 294Z','#ffe7bd');
  for(let i=0;i<2;i++){
    c.save();c.translate(184+i*70,214-i*22);c.rotate(-.22);
    rect(c,-36,-26,73,54,17,'#e5af99');rect(c,-37,-30,73,49,17,'#fff8e3');c.restore();
  }
  path(c,'M176 262L354 211 472 246 322 340 225 341 176 316Z','#ed7892');
  path(c,'M177 263L356 205 380 213 197 275 197 325 177 315Z','#ffbbca');
  path(c,'M111 284L289 348 475 279 475 315 292 397 110 324Z','#884321');
  path(c,'M111 284L289 348 289 365 111 301Z','#c66f33');
  path(c,'M277 275L489 209 489 311 277 396Z','#9c522a');
  path(c,'M300 287L468 235 468 298 300 365Z','#df8542');
  for(const [x,y] of [[286,256],[478,196]]){
    rect(c,x-10,y,20,400-y-(x===478?73:0),6,'#884522');ellipse(c,x,y,18,18,'#b75a26');
    ellipse(c,x-5,y-6,6,5,'#ffc165');
  }
  heart(c,384,292,33);
  for(const [x,y] of [[175,98],[368,140],[420,99]]){
    c.save();c.translate(x,y);c.scale(.45,.45);heart(c,0,0,47);c.restore();
  }
}
function paw(c:Pen,x:number,y:number,r:number,fill:Ink){
  c.save();c.translate(x,y);c.scale(r/52,r/52);
  ellipse(c,0,14,27,21,fill);
  for(const [x,y] of [[-32,0],[-15,-23],[12,-24],[32,-2]])ellipse(c,x,y,9,12,fill);
  c.restore();
}
// Match the voice memo on the buyer's order to the transcript on the
// worker's phone. The factory routes it without disclosing the worker.
function memo(c:Pen,x:number,y:number,color:string){
  for(const [i,h] of [9,23,35,15,29,11,21,37,18,10].entries())
    rect(c,x+i*8,y-h/2,5,h,2.5,color);
}
function screen(c:Pen,mode:number,confirm:boolean){
  const pine='#20483e',lime='#f3dc96';
  rect(c,0,0,600,970,48,vanilla);
  rect(c,0,0,600,129,[48,48,0,0],pine);
  rect(c,235,14,130,25,16,'#121717');
  for(let i=0;i<4;i++)rect(c,42+10*i,32-4*i,7,6+4*i,3,vanilla);
  rect(c,506,18,46,22,5,vanilla);rect(c,509,21,40,16,4,pine);rect(c,512,24,27,10,1,vanilla);
  txt(c,['豆豆家具厂','我的订单','配送留言','豆豆家具厂'][mode],300,86,52,vanilla);
  if(mode===2){
    rect(c,28,158,544,144,25,'#f6e1ba');
    c.save();c.translate(30,151);c.scale(.31,.31);bed(c);c.restore();
    txt(c,'实木公主床',209,207,45,ink,'left');txt(c,'订单  0001',211,258,30,'#815034','left',500);
    ellipse(c,90,397,58,58,'#483023');paw(c,90,399,54,lime);
    txt(c,'买家 · 岩背',174,396,55,ink,'left');
    rect(c,26,485,548,276,36,'#ffe0a1');
    path(c,'M70 490L95 455L143 504Z','#ffe0a1');
    txt(c,'师傅，小心那黄的！',313,567,55,ink);
    txt(c,'他拿腚撞熊！',317,677,75,'#ac351f');
    memo(c,118,839,pine);
    txt(c,'熊语已转文字',223,839,42,pine,'left',600);
  }else{
    rect(c,30,151,540,327,36,'#f6dfbb');c.save();c.translate(22,88);c.scale(.93,.93);bed(c);c.restore();
    txt(c,'实木公主床',300,542,65,ink);
    if(mode===3){
      txt(c,'缺 1 根原木',300,639,62,red);
      txt(c,'工具自备',300,728,55,ink);
    }else if(mode===1){
      txt(c,'订单 0001',300,624,39,'#865e45');
      memo(c,88,716,pine);
      txt(c,'给送货师傅',195,716,51,pine,'left');
    }else{
      txt(c,'冬眠特大号  ·  粉色',300,630,40,'#80543a');
      txt(c,confirm?'订单 0001':'买家 · 岩背',300,724,48,pine);
    }
    rect(c,47,789,506,121,60,confirm?'#26724e':'#c94322');
    const labels=[['立即购买','下单成功'],['催单并留言','已发送'],[],['接单赚 100 金币','已接单']];
    txt(c,labels[mode][Number(confirm)],300,847,mode===3&&!confirm?52:62,vanilla);
  }
  rect(c,214,934,172,10,10,'#785340');
}

export function phone(scene:T.Object3D,compact=false){
  const g=new T.Group();scene.add(g);
  const cover=box(g,0xf19439,0,0,0,.59,.934,.098,.047);
  box(g,0x231c20,0,0,.034,.565,.914,.068,.032);
  const screenMat=new T.MeshBasicMaterial({transparent:true,alphaTest:.41,toneMapped:false});
  const display=piece(g,new T.PlaneGeometry(.536,.872),screenMat,0,0,.069);display.castShadow=false;
  // The phone shows one page at a time. Keep the canvas and texture bound
  // across shots, redrawing only when the page or button state changes.
  // The mobile film is at most 432 px high. A 970 px page still exceeds
  // twice that height and avoids uploading 9.3 MB on every button change.
  const scale=compact?1:2;
  let page=-1,map:T.CanvasTexture<HTMLCanvasElement>|undefined;
  function prepare(mode=0,pressed=false){
    const next=2*mode+Number(pressed);
    if(next===page&&map)return map;
    if(!map){
      const canvas=document.createElement('canvas');
      canvas.width=600*scale;canvas.height=970*scale;
      map=new T.CanvasTexture(canvas);
      map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      screenMat.map=map;
    }
    const c=map.image.getContext('2d')!;
    c.save();c.scale(scale,scale);
    if(page!==-1)c.clearRect(0,0,600,970);
    screen(c,mode,pressed);
    c.restore();
    if(page!==-1)map.needsUpdate=true;
    page=next;
    return map;
  }
  const ears=new T.Group();g.add(ears);
  for(let i=0;i<2;i++){
    box(g,0x853819,-.297,.2-.124*i,-.004,.014,.09,.043,.005);
    oval(ears,0xf48e36,(i?1:-1)*.204,.44,-.002,.074,.073,.042);
    oval(ears,0xb04e28,(i?1:-1)*.204,.44,-.038,.042,.041,.009);
  }
  box(g,0x532f26,.166,.29,-.052,.197,.233,.036,.025);
  for(const q of [-1,1]){
    oval(g,0x111b26,.17,.29+.05*q,-.073,.049,.049,.008);
    oval(g,0x9acee2,.157,.293+.05*q,-.082,.016,.016,.006);
  }
  for(const [x,y,r] of [[0,-.05,.071],[-.09,-.002,.024],[-.043,.031,.027],[.035,.032,.027],[.09,-.002,.025]])oval(g,0x713c30,x,y,-.05,r,r*.89,.008);
  const tapper=new T.Group();g.add(tapper);
  oval(tapper,0x342b28,.35,-.29,.156,.19,.15,.12);
  const claw=piece(tapper,new T.ConeGeometry(.053,.26,12),0xecc998,.185,-.305,.119);
  claw.rotation.z=1.88;
  for(const [x,y] of [[.33,-.175],[.39,-.397]])oval(tapper,0x43352d,x,y,.154,.118,.084,.09);
  const grip=new T.Group();g.add(grip);
  const palm=oval(grip,0x382723,-.368,-.376,-.047,.167,.252,.111);
  const thumb=oval(grip,0x51382c,-.312,-.275,.098,.081,.158,.079);
  thumb.rotation.z=-.37;
  const nail=piece(grip,new T.ConeGeometry(.036,.119,9),0xefcd9d,-.253,-.092,.123);
  nail.rotation.z=-.28;
  return {g,prepare,set(mode:number,pressed=false,push=-1,held=false){
    g.visible=true;prepare(mode,pressed);
    const yellow=mode>=2;
    cover.material.color.setHex(yellow?0x60c3ae:0xf19439);ears.visible=!yellow;
    grip.visible=held;nail.visible=!yellow;
    palm.material.color.setHex(yellow?0xf8b015:0x382723);
    thumb.material.color.setHex(yellow?0xffc527:0x51382c);
    claw.visible=!yellow;
    for(const part of tapper.children)if(part!==claw&&part instanceof T.Mesh)part.material.color.setHex(yellow?0xffc527:0x372a25);
    tapper.visible=push>=0;tapper.position.set(.27*(1-push)-(yellow?.17*push:0),-.14*(1-push),.10*(1-push));
  }};
}
export function scenery(scene:T.Object3D,compact=false){
  const rock=new T.Group();scene.add(rock);const stone=piece(rock,new T.DodecahedronGeometry(.32,0),0x7a6754);
  stone.scale.set(1,.72,1.15);stone.rotation.set(.14,.78,.26);
  // Each bee has five ellipsoids. Animate all 24 with one geometry and
  // instance buffer, including the independent left and right wing beats.
  const bee=new T.Object3D(),colors:T.Color[]=[];
  function part(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    const o=new T.Object3D();
    o.position.set(x,y,z);o.scale.set(w,h,d);
    bee.add(o);colors.push(new T.Color(color));
  }
  part(0xfbb22d,0,0,0,.075,.044,.045);
  part(0x352114,-.013,0,0,.026,.046,.047);
  part(0x31221f,.058,0,0,.033,.041,.044);
  for(const s of [-1,1])part(0xfff9df,0,.037,.038*s,.048,.016,.06);
  const bees=new T.InstancedMesh(new T.SphereGeometry(1,compact?8:18,compact?6:12),
    new T.MeshStandardMaterial({roughness:.68}),24*colors.length);
  for(let i=0;i<bees.count;i++)bees.setColorAt(i,colors[i%colors.length]);
  bees.castShadow=!compact;bees.receiveShadow=true;
  bees.frustumCulled=false;
  scene.add(bees);
  const hive=new T.Group();scene.add(hive);
  for(let i=-3;i<=3;i++){
    const r=.43-.031*i*i;
    oval(hive,i%2?0xea9533:0xffb53a,0,i*.121,0,r,.161,r);
  }
  oval(hive,0x4b280f,.1,-.096,.388,.12,.097,.042);
  const branch=piece(hive,new T.CylinderGeometry(.078,.135,2.4,9),0x754126,-.66,.55,0);
  branch.rotation.z=1.61;
  const support=piece(hive,new T.CylinderGeometry(.142,.211,7.2,11),0x693717,-1.66,-.29,0);
  support.rotation.z=.048;
  for(let i=0;i<9;i++){
    const leaves=piece(hive,new T.DodecahedronGeometry(.69,0),[0x588239,0x79953c,0x82a444][i%3],
      -1.76+cos(i*2.42),1.8+i*.12,sin(i*2.42));
    leaves.scale.set(1.5,.92,1.45);
  }
  function swarm(t:number){
    if(!bees.visible)return;
    let index=0;
    for(let i=0;i<24;i++){
      bee.position.set(.8*sin(i*3.2+t*5)+.22*i,.62*cos(i*4.2+t*6)+sin(10*t+i)*.12,1.23*sin(i*35+t*4));
      bee.rotation.set(.13*sin(t*11+i),.45*cos(t*7+i),.25*cos(t*9+i));
      for(const j of [3,4])bee.children[j].rotation.x=(j===3?-1:1)*(.72+.8*sin(t*70+i));
      bee.updateMatrixWorld();
      for(const part of bee.children)bees.setMatrixAt(index++,part.matrixWorld);
    }
    bees.instanceMatrix.needsUpdate=true;
  }
  return {rock,bees,hive,swarm};
}
