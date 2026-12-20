import * as T from './vendor/three.module.min.js';
import {group,mesh,box,contact,printedMap,floor} from './cabin-kit.js';
import {woodAtlas} from './carpentry.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';

const {PI,sin,cos}=Math;
const enamel=(color,metalness=0)=>new T.MeshStandardMaterial({color,metalness,roughness:.43});
const paint=color=>new T.MeshBasicMaterial({color});
function oval(g,m,x,y,z,w,h=w,d=w){
  const o=mesh(g,new T.SphereGeometry(1,14,9),m,x,y,z);
  o.scale.set(w,h,d);return o;
}
function rod(g,m,a,b,r){
  const p=new T.Vector3(...a),q=new T.Vector3(...b),axis=q.clone().sub(p);
  const o=mesh(g,new T.CylinderGeometry(r,r,axis.length(),10),m,...p.lerp(q,.5));
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());return o;
}
function print(w,h,draw){
  const map=printedMap(w,h,draw);
  return map?new T.MeshBasicMaterial({map,side:T.DoubleSide}):paint(0xffe4ad);
}
function adArtwork(c){
  const ink='#183f38',brown='#4d2f21',red='#bd3620',gold='#f2ad37',cream='#fff1c6';
  let seed=763;
  const random=()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
  const fill=color=>{c.fillStyle=color;c.fill()};
  const stroke=(color,w)=>{c.lineWidth=w;c.strokeStyle=color;c.stroke()};
  function path([x,y,...v],color,edge,w=5){
    c.beginPath();c.moveTo(x,y);
    for(let j=0;j<v.length;j+=2)c.lineTo(v[j],v[j+1]);
    if(color){c.closePath();fill(color)}
    if(edge)stroke(edge,w);
  }
  function disc(x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,2*PI);fill(color);
  }
  function star(x,y,r,col){
    path([x,y-r,x+r*.26,y-r*.22,x+r,y,x+r*.26,y+r*.22,x,y+r,x-r*.26,y+r*.22,x-r,y,x-r*.26,y-r*.22],col);
  }
  function text(str,x,y,w,size,col,weight=0){
    c.save();
    c.fillStyle=c.strokeStyle=col;
    c.font='400 '+size+'px DoudouKuaile, "PingFang SC", "Microsoft YaHei", sans-serif';
    c.textBaseline='middle';c.textAlign='center';
    c.translate(x,y);c.scale(w/c.measureText(str).width,1);
    if(weight){c.lineWidth=weight;c.strokeText(str,0,0)}
    c.fillText(str,0,0);
    c.restore();
  }
  c.lineJoin=c.lineCap='round';
  const paper=c.createRadialGradient(650,460,150,650,460,950);
  paper.addColorStop(0,'#fff0bd');paper.addColorStop(.83,'#efd194');paper.addColorStop(1,'#c8864e');
  c.fillStyle=paper;c.fillRect(0,0,1440,1040);
  // A stamped two-colour border. Off-register shadows and ink scuffs
  // let the thumbnail and the close-up read as the same paper prop.
  for(const [n,w] of [[35,10],[53,3]]){
    path([n,n,1440-n,n,1440-n,1040-n,n,1040-n,n,n],null,ink,w);
  }
  for(const side of [-1,1]){
    for(const y of [112,128])path([720+side*310,y,720+side*540,y],null,ink,5);
    star(720+side*280,121,23,red);
    star(720+side*563,121,13,ink);
  }
  text('豆 豆 家 具 厂',720,125,453,73,ink,1);
  // Sign-painter's chunky shadow below the headline.
  text('急招伐木工',722,315,1188,240,'#b87a3b',9);
  text('急招伐木工',719,304,1188,240,cream,15);
  text('急招伐木工',719,304,1188,240,ink,4);
  for(const side of [-1,1]){
    for(const y of [-1,0,1])path([720+side*641,295+29*y,720+side*611,295+17*y],null,red,9);
  }
  // Letterpress landscape and a speeding logging rig.
  c.save();c.translate(1080,672);c.rotate(-.06);
  disc(38,-36,161,gold);
  for(let j=0;j<4;j++){
    const y=-33+j*29;path([-126,y,210,y],null,'#f9d78b',8+j);
  }
  const pine=(x,y,h,color)=>{
    for(let j=0;j<3;j++){
      const w=h*(.14+j*.042),z=y-h+j*h*.21;
      path([x,z,x+w,z+h*.45,x-w,z+h*.45],color);
    }
    path([x,y-h*.18,x,y],null,color,11);
  };
  pine(-141,-7,143,'#628362');pine(-198,18,192,ink);pine(-233,32,111,ink);
  pine(187,11,196,'#5e7952');pine(229,42,175,ink);
  const outline=(p,col)=>path(p,col,brown,7);
  for(const [dy,dx] of [[-100,-124],[-62,-148],[-22,-135]]){
    outline([dx,dy-21,75,dy-21,75,dy+21,dx,dy+21],dy===-62?'#a45432':'#bd6e37');
    path([dx+13,dy-10,49,dy-10],null,'#e4984c',5);
    path([dx+60,dy+9,33,dy+9],null,brown,3);
    for(const [r,col] of [[24,brown],[17,'#ecbe72'],[10,'#bb6536'],[5,'#f0bd70']])disc(dx,dy,r,col);
  }
  for(const x of [-97,22]){
    path([x,-125,x,17],null,ink,14);path([x-3,-123,x-3,1],null,'#4f8975',4);
  }
  outline([-197,-4,86,-4,96,39,-197,39],red);
  path([-192,10,86,10],null,'#faaa41',7);
  outline([88,32,88,-135,176,-135,220,-39,253,-24,253,39,88,39],red);
  outline([110,-117,167,-117,197,-46,110,-46],cream);
  disc(141,-76,29,gold);disc(151,-81,5,ink);disc(162,-78,4,ink);
  path([147,-69,153,-65,159,-68],null,brown,3);
  path([82,-136,182,-136],null,brown,15);path([82,-139,182,-139],null,cream,6);
  path([115,-19,139,-19],null,brown,7);path([232,6,249,6],null,cream,18);
  path([241,33,267,33],null,ink,12);
  for(const x of [-152,-79,123,194]){
    for(const [r,col] of [[37,brown],[26,ink],[17,cream],[8,'#9e643a']])disc(x,49,r,col);
  }
  path([-280,86,247,86],null,ink,9);path([-127,104,150,104],null,ink,4);
  for(const [x,y,r] of [[-207,37,13],[-239,44,18],[-261,23,10]]){
    disc(x,y,r,cream);c.beginPath();c.arc(x,y,r,PI*.3,PI*1.7);stroke(ink,3);
  }
  star(200,-166,24,red);star(236,-194,11,red);
  c.restore();
  c.save();c.translate(447,574);c.rotate(-.053);
  path([-355,-104,363,-102,342,-5,360,106,-354,103,-334,1],'#89351f');
  path([-355,-114,363,-112,342,-15,360,96,-354,93,-334,-9],red);
  text('年入百万',0,-5,608,164,cream,4);c.restore();
  for(const x of [192,700]){
    disc(x,765,42,brown);disc(x,761,39,gold);disc(x,761,30,'#e98928');
    text('¥',x,768,37,50,cream);
  }
  text('日结现钱',446,769,367,91,red,2);
  path([99,859,1341,859],null,ink,5);
  text('工具自备  ·  生死自负',720,926,754,68,brown);
  for(const x of [248,1192])for(let j=-1;j<=1;j++){
    path([x+32*j-9,938,x+32*j+9,901],null,red,13);
  }
  for(let i=0;i<31000;i++){
    c.fillStyle=i%2?'#9b471931':'#fff9d22e';
    c.fillRect(random()*1440,random()*1040,random()*4,random()*2+.5);
  }
  // Faded folds and the soft occlusion around the thumb tacks.
  for(const x of [477,966]){
    const fold=c.createLinearGradient(x-21,0,x+26,0);
    for(const [p,color] of [[0,'#744d2600'],[.4,'#70431921'],[.48,'#fffadc36'],[1,'#fffdd800']])fold.addColorStop(p,color);
    c.fillStyle=fold;c.fillRect(x-21,0,47,1040);
  }
  for(const x of [74,1366]){
    const grad=c.createRadialGradient(x+9,104,0,x+9,104,48);
    grad.addColorStop(.12,'#4c2619a8');grad.addColorStop(1,'#51250400');
    c.fillStyle=grad;c.fillRect(x-42,50,100,108);
  }
}
function poster(parent){
  const g=group(parent,'CabinRecruitPoster',4.75,2.04,-5.575);
  g.rotation.z=.016;
  const page=new T.PlaneGeometry(2.16,1.56,32,24);
  const p=page.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i);
    const tip=Math.max(0,x-y-1.56);
    p.setXYZ(i,x-.89*tip*tip+.002*cos(24*y),y+.64*tip*tip+.003*sin(25*x),
      .009*cos(7*x)+.004*sin(12*y)+.035*(.78-y)**2+.006*cos(19*x)+tip*tip);
  }
  page.computeVertexNormals();
  mesh(g,page,print(1440,1040,adArtwork),0,0,0);
  const red=enamel(0xc13d1c),gold=enamel(0xffaf41,.26);
  for(const x of [-.97,.97]){
    rod(g,gold,[x,.655,-.02],[x,.655,.038],.017);
    oval(g,red,x,.655,.044,.039,.039,.029);
    oval(g,paint(0xffebb8),x-.01,.664,.071,.008);
  }
}

// Sample the cabin's existing planks along the length of each rail. The
// cabinet and the hinged door each keep a single draw call for all wood.
function joinery(parent){
  const xyz=[],normal=[],uv=[],colors=[];
  const geometry=new T.BufferGeometry();
  const map=typeof document==='undefined'?null:woodAtlas();
  mesh(parent,geometry,new T.MeshStandardMaterial({map,vertexColors:true,roughness:.82}),0,0,0);
  let n=0;
  function board(color,x,y,z,w,h,d,r=.014){
    const g=new RoundedBoxGeometry(w,h,d,1,r);
    const a=g.attributes,c=new T.Color(color);
    const row=(n++%4)*128;
    for(let i=0;i<a.position.count;i++){
      const nx=a.normal.getX(i),ny=a.normal.getY(i),nz=a.normal.getZ(i);
      let u=a.uv.getX(i),v=a.uv.getY(i);
      const span=Math.abs(nx)>.5?d:w;
      if((Math.abs(ny)>.5?d:h)>span)[u,v]=[v,u];
      uv.push(.015+.97*u,1-(row+4+v*120)/1024);
      xyz.push(x+a.position.getX(i),y+a.position.getY(i),z+a.position.getZ(i));
      normal.push(nx,ny,nz);
      const edge=.95+ny*.17+nx*.09;
      colors.push(c.r*edge,c.g*edge,c.b*edge);
    }
  }
  function finish(){
    for(const [name,list,size] of [['position',xyz,3],['normal',normal,3],['uv',uv,2],['color',colors,3]]){
      geometry.setAttribute(name,new T.Float32BufferAttribute(list,size));
    }
  }
  return {board,finish};
}

// Matte liner with baked shelf shadows. The vertical lines double as
// shallow ribs in the tin, picked out by the light from the open door.
function lining(){
  if(typeof document==='undefined')return enamel(0xe6d2a5);
  const printed=print(256,512,c=>{
    c.fillStyle='#f6e3bf';c.fillRect(0,0,256,512);
    for(let x=15;x<256;x+=28){
      c.fillStyle='#77532d22';c.fillRect(x,0,2,512);
      c.fillStyle='#fffcee59';c.fillRect(x+2,0,3,512);
    }
    for(const y of [0,108,289,427]){
      const grad=c.createLinearGradient(0,y-6,0,y+76);
      grad.addColorStop(0,'#56290cb8');grad.addColorStop(.35,'#713d1e53');grad.addColorStop(1,'#714b3100');
      c.fillStyle=grad;c.fillRect(0,y-6,256,82);
    }
    const grad=c.createLinearGradient(0,0,256,0);
    for(const [p,v] of [[0,'#613314ad'],[.17,'#61331410'],[.42,'#61331400'],[.8,'#61331410'],[1,'#613314b0']])grad.addColorStop(p,v);
    c.fillStyle=grad;c.fillRect(0,0,256,512);
  });
  return new T.MeshStandardMaterial({map:printed.map,roughness:.93});
}

function supper(g){
  // Thick glazed earthenware with a double slip band, set at an angle
  // on a slatted shelf. Leave the ribs legible even in the wide shot.
  const plate=group(g,'CabinPlate',0,1.081,.178);
  plate.rotation.x=.17;
  const glaze=enamel(0x40736b),lip=enamel(0xffe3aa),foot=enamel(0x825233);
  const base=new T.CylinderGeometry(.166,.15,.044,32);
  const p=base.attributes.position;
  for(let i=0;i<p.count;i++){
    if(p.getY(i)>0)p.setY(i,p.getY(i)-Math.tan(plate.rotation.x)*p.getZ(i));
  }
  base.computeVertexNormals();
  mesh(g,base,foot,0,1.0445,.178);
  contact(g,0,1.0235,.178,.84,.604,.8);
  function pottery(m,profile){
    const shape=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),48);
    mesh(plate,shape,m,0,0,0).scale.z=.74;
  }
  pottery(foot,[[0,-.018],[.22,-.018],[.258,.001],[.335,.04],[.339,.055]]);
  pottery(lip,[[.339,.055],[.336,.062],[.324,.064],[.319,.061]]);
  pottery(glaze,[[.319,.061],[.30,.049],[.268,.022],[.232,.007],[0,.007]]);
  pottery(lip,[[.296,.047],[.288,.04]]);
  const shadow=enamel(0x233d3c),bone=enamel(0xffedbd),ivory=enamel(0xfff9de),edge=enamel(0xcc945b);
  const fish=group(plate,'CabinFishBones',0,.025,0);
  fish.rotation.y=-.10;
  function silhouette(points,m){
    const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
    const relief=new T.ExtrudeGeometry(shape,{depth:.012,bevelSegments:2,bevelSize:.003,bevelThickness:.002});
    mesh(fish,relief,m,0,0,0).rotation.x=-PI/2;
    mesh(fish,new T.ShapeGeometry(shape),shadow,.005,-.017,.007).rotation.x=-PI/2;
  }
  // A forked caudal fin, six tapering pairs of bones and an empty eye.
  silhouette([[-.159,0],[-.25,.084],[-.232,.006],[-.253,-.077]],bone);
  for(const s of [-1,1])rod(fish,edge,[-.179,.014,0],[-.227,.014,.04*s],.003);
  for(let i=0;i<6;i++){
    const x=-.119+i*.042,h=.041+i*.009;
    for(const s of [-1,1]){
      rod(fish,shadow,[x+.007,-.014,.006],[x-.034,-.014,.006+s*h],.011);
      rod(fish,ivory,[x,0,0],[x-.038,.002,s*h],.009);
      oval(fish,ivory,x-.038,.002,s*h,.009);
    }
  }
  rod(fish,bone,[-.189,.004,0],[.144,.004,0],.014);
  silhouette([[.12,-.083],[.155,-.092],[.209,-.069],[.251,-.025],[.186,-.018],[.25,.017],[.214,.066],[.159,.088],[.12,.081]],ivory);
  oval(fish,edge,.174,.013,-.032,.029,.005,.029);
  oval(fish,shadow,.174,.016,-.032,.022,.005,.022);
  for(const s of [-1,1])rod(fish,bone,[.164,.021,-.032+s*.011],[.184,.021,-.032-s*.011],.003);
}

function overdueBill(door){
  const paper=print(360,398,c=>{
    c.fillStyle='#ffe8b5';c.fillRect(0,0,360,398);
    c.fillStyle='#752c17';c.textAlign='center';c.font='92px DoudouKuaile, sans-serif';c.fillText('欠费单',180,152);
    c.fillStyle='#b28759';
    for(let i=0;i<4;i++)c.fillRect(38,181+39*i,285-i%2*59,8);
    c.save();c.translate(237,300);c.rotate(-.23);
    c.strokeStyle=c.fillStyle='#bb321f';c.lineWidth=9;c.strokeRect(-90,-45,180,90);
    c.font='66px DoudouKuaile, sans-serif';c.fillText('催缴',0,24);c.restore();
  });
  const page=new T.PlaneGeometry(.367,.406,8,10);
  const p=page.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i);
    p.setZ(i,.19*(.2-y)**2+.006*Math.cos(25*x));
  }
  page.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({map:paper.map||null,roughness:.95,side:T.DoubleSide});
  mesh(door,page,mat,.456,-.035,.196).rotation.z=-.117;
  mesh(door,new T.PlaneGeometry(.367,.406),enamel(0x663716),.475,-.059,.179).rotation.z=-.117;
  oval(door,enamel(0xa93921),.467,.136,.215,.033,.033,.026);
  oval(door,enamel(0xe9955a),.461,.145,.239,.007);
}

function fridge(parent){
  const g=group(parent,'CabinFridge',1.3,0,4.68);
  g.rotation.y=PI;
  const door=group(g,'CabinFridgeDoor',-.604,1.067,.552);
  const {board,finish}=joinery(g),front=joinery(door);
  const oak=0xc87b41,edge=0x8c4e2d,walnut=0x67351f,honey=0xe4a25d;
  const tin=enamel(0xe2cda4),cream=enamel(0xffedc7);
  const brass=enamel(0xf4b751,.14),aged=enamel(0xa76b38,.14),iron=enamel(0x512f1f,.14);
  // Solid plinth and a shallow overhanging lid above a timber frame.
  contact(g,0,floor+.004,.021,2.28,1.98,.79);
  board(walnut,0,1.06,-.47,1.18,1.79,.119);
  for(const s of [-1,1]){
    for(const z of [-.389,.425]){
      board(walnut,.477*s,.104+floor/2,z,.164,.208-floor,.158,.022);
      board(edge,.477*s,.057,z,.184,.048,.181);
    }
    board(edge,.537*s,1.06,.012,.135,1.79,1.057);
    for(let i=0;i<4;i++)board(i%2?oak:0xb96d39,.602*s,1.065,-.299+.22*i,.022,1.50,.218,.006);
    for(const z of [-.472,.463])board(oak,.581*s,1.06,z,.071,1.782,.154);
    for(const y of [.244,1.864])board(honey,.593*s,y,0,.043,.118,.876);
    box(g,tin,s*.462,1.064,.054,.041,1.58,.916);
    box(g,cream,s*.461,1.064,.52,.043,1.58,.027);
  }
  for(const y of [.183,1.948]){
    board(walnut,0,y,0,1.26,.106,1.11,.023);
    board(oak,0,y+.046,.003,1.276,.037,1.133);
    board(honey,0,y+.067,.004,1.239,.012,1.117,.005);
  }
  mesh(g,new T.PlaneGeometry(.914,1.596),lining(),0,1.064,-.389);
  for(const y of [.273,1.865])box(g,tin,0,y,.054,.925,.073,.925);
  for(const y of [.529,1.00,1.55]){
    for(const s of [-1,1])board(edge,s*.414,y-.056,.05,.058,.065,.863);
    for(let i=0;i<7;i++)board(i%2?oak:0xb66b38,0,y,-.303+.121*i,.88,.045,.099,.007);
    board(edge,0,y-.009,.467,.897,.075,.066);
    board(honey,0,y+.012,.499,.874,.014,.013,.005);
  }
  board(walnut,0,.294,.426,.886,.037,.154);
  board(oak,0,.348,.462,.88,.102,.071);
  box(g,aged,0,.351,.502,.22,.055,.017);
  box(g,brass,0,.347,.517,.154,.015,.049);
  finish();
  supper(g);

  // A pair of inset panels with raised beading, held by two strap hinges.
  const plank=front.board;
  plank(walnut,.604,0,.042,1.167,1.672,.114);
  for(const side of [-1,1]){
    plank(oak,.604+side*.511,0,.146,.148,1.669,.111);
    plank(edge,.604+side*.44,0,.172,.025,1.608,.058);
  }
  for(const y of [-.762,.327,.762])plank(oak,.604,y,.144,.891,.138,.109);
  for(const [y,h] of [[-.217,.952],[.544,.297]]){
    plank(walnut,.604,y,.112,.881,h,.053);
    for(let i=0;i<4;i++)plank(i%2?0xc87e44:0xd58b45,.304+i*.20,y,.151,.196,h-.054,.039,.009);
    for(const s of [-1,1]){
      plank(honey,.604+s*.41,y,.173,.024,h-.05,.032,.009);
      plank(honey,.604,y+s*(h/2-.032),.173,.823,.024,.032,.008);
    }
  }
  // Glazed milk-coloured door liner, bare bottle rail and old brass rivets.
  box(door,tin,.604,0,-.021,.973,1.535,.039,.019);
  box(door,cream,.604,0,-.043,.899,1.455,.017,.007);
  for(const y of [-.625,.185]){
    plank(edge,.604,y,-.101,.83,.043,.146);
    plank(oak,.604,y+.016,-.174,.83,.069,.036);
    for(const x of [.206,1.002]){
      plank(oak,x,y+.076,-.105,.035,.167,.143);
      oval(door,brass,x,y+.11,-.181,.016);
    }
    rod(door,brass,[.206,y+.117,-.155],[1.002,y+.117,-.155],.011);
  }
  front.finish();
  for(const y of [-.561,.562]){
    rod(g,iron,[-.604,1.067+y-.105,.552],[-.604,1.067+y+.105,.552],.031);
    for(const side of [-1,1])oval(g,brass,-.604,1.067+y+.095*side,.552,.034);
    box(door,aged,.021,y,.114,.057,.086,.231);
    box(door,aged,.112,y,.204,.201,.089,.037);
    box(door,brass,.10,y,.221,.175,.045,.016);
    oval(door,aged,.224,y,.211,.054,.054,.018);
    for(const x of [.054,.145,.225])oval(door,iron,x,y,.229,.012);
  }
  for(const y of [-.106,.177]){
    oval(door,iron,1.028,y,.209,.069,.074,.022);
    oval(door,brass,1.028,y,.221,.051,.059,.022);
    rod(door,aged,[1.028,y,.228],[1.028,y,.302],.026);
    oval(door,brass,1.028,y,.302,.041);
  }
  rod(door,aged,[1.028,-.106,.302],[1.028,.177,.302],.033);
  rod(door,brass,[1.028,-.057,.302],[1.028,.129,.302],.037);
  for(const y of [-.07,.14])rod(door,iron,[1.028,y-.006,.302],[1.028,y+.006,.302],.04);
  overdueBill(door);
}

export function cabinStoryProps(g){
  poster(g);
  fridge(g);
}
