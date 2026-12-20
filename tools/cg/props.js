import * as T from '../../play/vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../../play/vendor/RoundedBoxGeometry.js';
const {PI,cos,sin}=Math;
export function piece(g,geo,mat,x=0,y=0,z=0){
  const obj=new T.Mesh(geo,mat.isMaterial?mat:new T.MeshStandardMaterial({color:mat,roughness:.68}));
  obj.castShadow=obj.receiveShadow=true;
  g.add(obj);obj.position.set(x,y,z);return obj;
}
function box(g,color,x,y,z,w,h,d,r=.015){return piece(g,new RoundedBoxGeometry(w,h,d,3,r),color,x,y,z)}
function oval(g,mat,x,y,z,w,h=w,d=w){
  const o=piece(g,new T.SphereGeometry(1,18,12),mat,x,y,z);o.scale.set(w,h,d);return o;
}
const ink='#39261e',red='#d9502d',vanilla='#fff7dd';
export function rect(c,x,y,w,h,r,fill){
  c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
export function ellipse(c,x,y,w,h,f){
  c.fillStyle=f;c.beginPath();c.ellipse(x,y,w,h,0,0,PI*2);c.fill();
}
export function txt(c,s,x,y,size,color,align='center',weight=700){
  c.fillStyle=color;c.font=weight+' '+size+'px "PingFang SC","Sarasa UI SC","Microsoft YaHei",sans-serif';
  c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y);
}
const path=(c,d,color)=>{c.fillStyle=color;c.fill(new Path2D(d))};
function heart(c,x,y,r){
  c.save();c.translate(x,y);c.scale(r/100,r/100);
  path(c,'M0 84 C-135 -7 -55 -91 0 -40 C55 -91 135 -7 0 84','#f86970');c.restore();
}
function bed(c){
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
function paw(c,x,y,r,fill){
  c.save();c.translate(x,y);c.scale(r/52,r/52);
  ellipse(c,0,14,27,21,fill);
  for(const [x,y] of [[-32,0],[-15,-23],[12,-24],[32,-2]])ellipse(c,x,y,9,12,fill);
  c.restore();
}
// This is a film insert on the original tacked, curled paper. Reuse its
// printed edge, shadows, pin holes and folds, and match the order's picture.
export function flyer(scene){
  const poster=scene.getObjectByName('CabinRecruitPoster');
  const map=poster.children.find(o=>o.material?.map).material.map;
  const c=map.image.getContext('2d'),g=c.createLinearGradient(0,58,0,960);
  g.addColorStop(0,'#ffedc3');g.addColorStop(.59,'#fff3d4');g.addColorStop(1,'#f9da9e');
  const pine='#20483e',rust='#bb3c21',gold='#ffcc65';
  c.save();c.fillStyle=g;c.fillRect(110,53,1220,939);
  c.fillRect(73,164,1294,797);
  for(let i=0;i<2;i++){
    const x=i?1095:345;rect(c,x-181,118,362,6,3,pine);
    ellipse(c,x,121,11,11,rust);
  }
  txt(c,'松果家具厂',720,120,62,pine,'center',800);
  txt(c,'急招伐木工',720,313,214,pine);
  c.save();c.translate(411,598);c.rotate(-.049);
  rect(c,-275,-111,550,222,13,rust);
  txt(c,'日 结',0,-55,55,'#ffe6b7');txt(c,'100 金币',0,41,108,vanilla);
  c.restore();
  txt(c,'工具自备',419,834,107,rust);
  c.save();c.translate(710,366);c.scale(1.17,1.17);bed(c);c.restore();
  txt(c,'兼送货上门',1029,879,65,pine);
  for(let i=0;i<23000;i++){
    c.fillStyle=i%2?'#a0511a24':'#fffce93b';
    c.fillRect(81+(i*.61803398875%1)*1270,98+(i*.3713937%1)*876,(i%4)+1,1+i%2);
  }
  for(const x of [477,966]){
    const fold=c.createLinearGradient(x-19,0,x+21,0);
    for(const [p,color] of [[0,'#744d2600'],[.41,'#70431921'],[.48,'#fffadc36'],[1,'#fffdd800']])fold.addColorStop(p,color);
    c.fillStyle=fold;c.fillRect(x-20,54,42,936);
  }
  c.restore();map.needsUpdate=true;
}

// Match the voice memo on the buyer's order to the transcript on the
// worker's phone. The factory routes it without disclosing the worker.
function memo(c,x,y,color){
  for(const [i,h] of [9,23,35,15,29,11,21,37,18,10].entries())
    rect(c,x+i*8,y-h/2,5,h,2.5,color);
}
function screen(mode,confirm){
  const a=document.createElement('canvas');a.width=1200;a.height=1940;
  const c=a.getContext('2d');c.scale(2,2);
  const pine='#20483e',lime='#f3dc96';
  rect(c,0,0,600,970,48,vanilla);
  rect(c,0,0,600,129,[48,48,0,0],pine);
  rect(c,235,14,130,25,16,'#121717');
  for(let i=0;i<4;i++)rect(c,42+10*i,32-4*i,7,6+4*i,3,vanilla);
  rect(c,506,18,46,22,5,vanilla);rect(c,509,21,40,16,4,pine);rect(c,512,24,27,10,1,vanilla);
  txt(c,['松果家具厂','我的订单','配送留言','松果家具厂'][mode],300,86,52,vanilla);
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
  const map=new T.CanvasTexture(a);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

export function phone(scene){
  const g=new T.Group();scene.add(g);
  const cover=box(g,0xf19439,0,0,0,.59,.934,.098,.047);
  box(g,0x231c20,0,0,.034,.565,.914,.068,.032);
  const screenMat=new T.MeshBasicMaterial({map:screen(0,false),transparent:true,alphaTest:.41,toneMapped:false});
  const display=piece(g,new T.PlaneGeometry(.536,.872),screenMat,0,0,.069);display.castShadow=false;
  const pages=[screenMat.map,screen(0,true),screen(1,false),screen(1,true),screen(2,false),null,screen(3,false),screen(3,true)];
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
  return {g,set(mode,pressed,push=-1,held=false){
    g.visible=true;display.material.map=pages[mode*2+(pressed?1:0)];
    const yellow=mode>=2;
    cover.material.color.setHex(yellow?0x60c3ae:0xf19439);ears.visible=!yellow;
    grip.visible=held;nail.visible=!yellow;
    palm.material.color.setHex(yellow?0xf8b015:0x382723);
    thumb.material.color.setHex(yellow?0xffc527:0x51382c);
    claw.visible=!yellow;
    for(const piece of tapper.children)if(piece!==claw)piece.material.color.setHex(yellow?0xffc527:0x372a25);
    tapper.visible=push>=0;tapper.position.set(.27*(1-push)-(yellow?.17*push:0),-.14*(1-push),.10*(1-push));
  }};
}
export function scenery(scene){
  const rock=new T.Group();scene.add(rock);const stone=piece(rock,new T.DodecahedronGeometry(.32,0),0x7a6754);
  stone.scale.set(1,.72,1.15);stone.rotation.set(.14,.78,.26);
  const bees=new T.Group();scene.add(bees);
  for(let i=0;i<24;i++){
    const bee=new T.Group();bees.add(bee);
    oval(bee,0xfbb22d,0,0,0,.075,.044,.045);
    oval(bee,0x352114,-.013,0,0,.026,.046,.047);
    oval(bee,0x31221f,.058,0,0,.033,.041,.044);
    for(const s of [-1,1])oval(bee,0xfff9df,0,.037,.038*s,.048,.016,.06);
  }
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
  const swarm=t=>bees.children.forEach((bee,i)=>{
    bee.position.set(.8*sin(i*3.2+t*5)+.22*i,.62*cos(i*4.2+t*6)+sin(10*t+i)*.12,1.23*sin(i*35+t*4));
    bee.rotation.set(.13*sin(t*11+i),.45*cos(t*7+i),.25*cos(t*9+i));
    for(const j of [3,4])bee.children[j].rotation.x=(j===3?-1:1)*(.72+.8*sin(t*70+i));
  });
  return {rock,bees,hive,swarm};
}
