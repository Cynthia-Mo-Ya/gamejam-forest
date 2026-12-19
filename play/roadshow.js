import * as T from './vendor/three.module.min.js';
import {batchRigid} from './batch.js';

// Small authored roadside moments.  They are deliberately outside the drivable
// road envelope: their job is to reward looking out of the cab, not to become
// an extra obstacle on a chase line.
const {sin,cos,PI,hypot}=Math;
const world=(x,y,h)=>new T.Vector3(x-96,h,y-64);
const mat=(color,rough=.72)=>new T.MeshStandardMaterial({color,roughness:rough,metalness:0});
const add=(g,geo,material,x,y,z,rot)=>{
  const m=new T.Mesh(geo,material);m.position.set(x,y,z);
  if(rot)m.rotation.set(...rot);m.castShadow=m.receiveShadow=true;g.add(m);return m;
};
const ball=(g,material,x,y,z,r)=>add(g,new T.SphereGeometry(r,12,8),material,x,y,z);
const box=(g,material,x,y,z,w,h,d)=>add(g,new T.BoxGeometry(w,h,d),material,x,y,z);
const cylinder=(g,material,x,y,z,r,h,rot=[0,0,0])=>add(g,new T.CylinderGeometry(r*.82,r,h,10),material,x,y,z,rot);

function pathSampler(path){
  const segments=[];let length=0;
  for(let i=1;i<path.length;i++){
    const [x,y]=path[i-1],[u,v]=path[i],dx=u-x,dy=v-y,m=hypot(dx,dy);
    if(!m)continue;segments.push({x,y,dx,dy,m,start:length});length+=m;
  }
  return distance=>{
    const at=Math.max(0,Math.min(distance,length));
    const s=segments.find(part=>part.start+part.m>=at)||segments.at(-1);
    const q=(at-s.start)/s.m;
    return {x:s.x+s.dx*q,y:s.y+s.dy*q,heading:Math.atan2(s.dx,s.dy),length};
  };
}

const seeded=seed=>()=>((seed=Math.imul(seed>>>0,1664525)+1013904223)>>>0)/4294967296;

// This is deliberately pure so a trip can choose its roadside moments once,
// and the renderer can query the same plan on every frame without reshuffling.
export function roadshowPlan(path,trip=0){
  const route=pathSampler(path),r=seeded(0x5eed123+trip*977),slots=[.28,.69];
  const kinds=r()>.5?['sheep','dog']:['dog','sheep'];
  return kinds.map((kind,index)=>{
    const wobble=(r()-.5)*.085,point=route(route(0).length*(slots[index]+wobble));
    return {kind,at:point.length*(slots[index]+wobble),side:(r()>.5?1:-1)*(9.5+r()*.85),delay:r()*.46,point};
  });
}

// A full run covers the mountain road and the five shop stretches.  `chainAt`
// is an authored metre marker along the continuous drive and is useful both
// for playtest notes and for keeping the longest quiet section short.
const routeSlots=[
  // Fractions retain a readable rhythm when the mountain is re-authored.
  // The compact v07 mountain needs three FT moments and two T1 moments.
  ['FT',.23,'sheep', 1],['FT',.54,'dog',-1],['FT',.83,'geese',1],
  ['T1',.30,'beaver', 1],['T1',.71,'squirrel',-1],
  ['12',.48,'geese', 1],['23',.46,'dog', 1],
  ['34',.48,'beaver',-1],['45',.46,'squirrel',-1]
];
export function roadshowRoutePlan(edges,trip=0,seed=0){
  const r=seeded(0x71a7+trip*131+seed*17),lengths={},starts={};let total=0;
  for(const id of ['FT','T1','12','23','34','45']){
    starts[id]=total;lengths[id]=pathSampler(edges[id].path)(0).length;total+=lengths[id];
  }
  const animals=['sheep','dog','geese','beaver','squirrel'],shift=Math.floor(r()*animals.length);
  const events=routeSlots.map(([edge,slot,baseKind,side],index)=>{
    const sampler=pathSampler(edges[edge].path),wobble=(r()-.5)*.075;
    const at=lengths[edge]*(slot+wobble),point=sampler(at);
    const kind=animals[(animals.indexOf(baseKind)+shift)%animals.length];
    const clearance=edges[edge].width/2+2.45+r()*.7;
    return {edge,kind,at,side:side*clearance,delay:r()*.46,point,chainAt:starts[edge]+at,index};
  });
  return {events,total,starts,lengths};
}

export function roadshowCoverage(edges,trip=0,seed=0){
  const plan=roadshowRoutePlan(edges,trip,seed);
  // Segment ends are the mill and the five shop forecourts.  They are already
  // intentional visual landmarks, so measure boredom gaps between them too.
  const anchors=[0,...Object.entries(plan.starts).map(([edge,start])=>start+plan.lengths[edge])];
  const marks=[...anchors,...plan.events.map(event=>event.chainAt)].sort((a,b)=>a-b);
  return {...plan,maxGap:Math.max(...marks.slice(1).map((mark,index)=>mark-marks[index]))};
}

function placard(text){
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=224;
  const c=canvas.getContext('2d');
  c.fillStyle='#143f37';c.strokeStyle='#ffe09b';c.lineWidth=14;
  c.beginPath();c.roundRect(14,14,740,196,28);c.fill();c.stroke();
  c.fillStyle='#fff0c0';c.textAlign='center';c.textBaseline='middle';
  c.font='bold 75px "Microsoft YaHei",sans-serif';c.fillText(text,384,112);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({map:texture,roughness:.58});
}

function mountainSign(){
  const g=new T.Group();g.name='Roadshow_MountainTimberSign';
  const pine=mat(0x724323),cream=mat(0xffdda0),orange=mat(0xd95a2f),iron=mat(0x2b3938,.42);
  for(const x of [-2.45,2.45]){
    cylinder(g,pine,x,1.75,0,.18,3.5);
    cylinder(g,cream,x,3.38,0,.23,.14);
  }
  box(g,placard('上山 · 收木场'),0,3.25,.08,5.85,1.55,.16);
  // A physical arrow underneath makes the fork legible before the text can be read.
  const arrow=new T.Shape();arrow.moveTo(-1.45,0);arrow.lineTo(.56,0);arrow.lineTo(.56,-.38);arrow.lineTo(1.65,.34);arrow.lineTo(.56,1.05);arrow.lineTo(.56,.67);arrow.lineTo(-1.45,.67);arrow.closePath();
  const mesh=new T.Mesh(new T.ExtrudeGeometry(arrow,{depth:.10,bevelEnabled:true,bevelSize:.04,bevelThickness:.04,bevelSegments:2}),orange);
  mesh.position.set(.31,1.23,.18);mesh.rotation.z=PI/2;mesh.scale.setScalar(.59);mesh.castShadow=true;g.add(mesh);
  for(const x of [-2.45,2.45])ball(g,iron,x,.16,.02,.24);
  return g;
}

function sheep(color){
  const g=new T.Group(),wool=mat(color),face=mat(0x4a3830),hoof=mat(0x312726),bell=mat(0xf2ae38,.35),pink=mat(0xe99a9d);
  ball(g,wool,0,.73,0,.52);ball(g,wool,.36,.81,.13,.34);ball(g,face,.58,.83,.16,.22);
  for(const x of [-.25,.22])for(const z of [-.28,.25])cylinder(g,hoof,x,.25,z,.075,.40);
  for(const z of [-.10,.13]){ball(g,face,.68,.99,z,.07);ball(g,pink,.74,.76,z,.05)}
  for(const z of [-.22,.25]){const horn=cylinder(g,face,.44,1.13,z,.045,.29,[0,0,.54]);horn.rotation.y=z*.8}
  ball(g,bell,.43,.57,.20,.085);return batchRigid(g);
}

function sheepDuel(){
  const g=new T.Group();g.name='Roadshow_SheepDuel';
  const left=sheep(0xf1ead0),right=sheep(0xd5c4a6),dust=[];
  left.position.set(-.92,0,0);right.position.set(.92,0,0);right.rotation.y=PI;g.add(left,right);
  const dustMat=new T.MeshBasicMaterial({color:0xf0c37e,transparent:true,opacity:.42,depthWrite:false});
  for(let i=0;i<7;i++){const d=new T.Mesh(new T.CircleGeometry(.11+i*.025,8),dustMat.clone());d.rotation.x=-PI/2;d.position.set((i-3)*.16,.017,(i%2-.5)*.24);g.add(d);dust.push(d)}
  g.userData.animate=(time,near)=>{
    const phase=(sin(time*2.2)+1)*.5;
    left.position.x=-.92+.42*phase;right.position.x=.92-.42*phase;
    left.rotation.z=.11*sin(time*4.4);right.rotation.z=-.11*sin(time*4.4);
    for(const [i,d] of dust.entries()){d.visible=near&&phase>.68;d.scale.setScalar(.65+phase*.9+sin(time*6+i)*.16)}
  };
  return g;
}

function dogModel(){
  const g=new T.Group(),fur=mat(0xc87942),dark=mat(0x322820),cream=mat(0xffd59d),spot=mat(0x74422e);
  ball(g,fur,0,.38,0,.34);ball(g,cream,.28,.51,.10,.22);ball(g,dark,.48,.50,.14,.06);
  for(const x of [-.16,.16])for(const z of [-.17,.17])cylinder(g,dark,x,.18,z,.055,.32);
  for(const z of [-.11,.14]){const ear=ball(g,dark,.25,.69,z,.095);ear.rotation.z=z<0?.45:-.45;ball(g,dark,.39,.60,z,.034)}
  ball(g,spot,-.07,.48,-.31,.11);
  const tail=cylinder(g,dark,-.31,.53,-.03,.05,.45,[0,0,-.95]);
  g.userData.tail=tail;return batchRigid(g,new Set([tail]));
}

function raccoonFishDog(){
  const g=new T.Group();g.name='Roadshow_RaccoonFishDog';
  const gray=mat(0x7d8580),mask=mat(0x263235),cream=mat(0xe8d6b7),fish=mat(0x55b7c0,.4),orange=mat(0xe89a3c),dog=dogModel();
  const raccoon=new T.Group(),arms=new T.Group(),tail=new T.Group();g.add(raccoon,dog);raccoon.add(arms,tail);
  ball(raccoon,gray,0,.54,0,.34);ball(raccoon,gray,.30,.72,.10,.24);ball(raccoon,mask,.43,.75,.11,.15);ball(raccoon,cream,.48,.63,.12,.065);
  for(const x of [-.14,.14])for(const z of [-.16,.16])cylinder(raccoon,mask,x,.20,z,.05,.31);
  for(const z of [-.09,.13])ball(raccoon,mask,.36,.91,z,.055);
  for(let i=0;i<4;i++)ball(tail,i%2?mask:gray,-.31-i*.09,.54,-.04,.12);
  const fin=box(arms,fish,.17,.58,.18,.50,.12,.08);ball(arms,orange,-.13,.58,.18,.11);ball(arms,orange,.47,.58,.18,.11);
  raccoon.position.x=-.7;dog.position.x=.88;dog.rotation.y=PI;
  g.userData.animate=(time,near)=>{
    const cycle=(time%5.6)/5.6,leap=sin(Math.max(0,(cycle-.18)/.65)*PI)**2,pace=near?1:0;
    raccoon.position.x=-.70+1.5*leap; raccoon.position.y=.33*leap*pace;raccoon.rotation.z=.15*sin(time*9)*pace;
    dog.position.x=.88-1.25*leap;dog.position.y=Math.abs(sin(time*13))*.13*leap*pace;
    dog.rotation.y=PI+.16*sin(time*13)*pace;dog.userData.tail.rotation.z=-.95+.6*sin(time*13)*pace;
    arms.rotation.z=-.42-.36*sin(time*7)*pace;tail.rotation.z=.35*sin(time*9)*pace;fin.rotation.z=.16*sin(time*8);
  };
  return batchRigid(g,new Set([raccoon,dog,arms,tail]));
}

function beaverShow(){
  const g=new T.Group();g.name='Roadshow_BeaverLog';
  const fur=mat(0x805039),belly=mat(0xe3ae75),dark=mat(0x36271f),teeth=mat(0xffe7c4),wood=mat(0x9b5a31);
  const beaver=new T.Group(),tail=new T.Group(),paw=new T.Group();g.add(beaver);beaver.add(tail,paw);
  ball(beaver,fur,0,.42,0,.39);ball(beaver,fur,.28,.58,.10,.25);ball(beaver,belly,.18,.39,.27,.19);
  ball(beaver,dark,.48,.58,.12,.055);for(const z of [-.10,.13])ball(beaver,fur,.22,.80,z,.09);
  box(beaver,teeth,.49,.46,.13,.11,.10,.05);box(tail,dark,-.37,.28,0,.48,.07,.30);
  for(const x of [-.16,.16])cylinder(beaver,dark,x,.18,.07,.055,.27);
  ball(paw,fur,.32,.32,.23,.09);ball(paw,fur,.05,.32,.23,.09);
  const log=cylinder(g,wood,1.05,.31,0,.21,1.15,[0,0,PI/2]);
  for(const x of [.54,1.56])ball(g,belly,x,.31,0,.22);
  g.userData.animate=(time,near)=>{const pace=near?1:0;log.rotation.x=time*1.9*pace;paw.rotation.z=.45*sin(time*5)*pace;tail.rotation.z=.16*sin(time*7)*pace;beaver.position.y=Math.abs(sin(time*5))*.04*pace;};
  return batchRigid(g,new Set([beaver,tail,paw,log]));
}

function squirrelShow(){
  const g=new T.Group();g.name='Roadshow_SquirrelAcorns';
  const fur=mat(0xce7a39),belly=mat(0xf3c98b),dark=mat(0x3b3027),nut=mat(0xac6d31),branch=mat(0x74452c);
  const squirrel=new T.Group(),tail=new T.Group();g.add(squirrel);squirrel.add(tail);
  cylinder(g,branch,.25,.22,0,.10,3.2,[0,0,PI/2]);
  ball(squirrel,fur,0,.49,0,.23);ball(squirrel,fur,.20,.64,.08,.16);ball(squirrel,belly,.13,.45,.18,.11);
  for(const z of [-.07,.10])ball(squirrel,dark,.31,.68,z,.035);
  ball(tail,fur,-.24,.71,-.02,.27);ball(tail,fur,-.43,.94,-.02,.19);ball(tail,fur,-.55,1.08,-.02,.12);
  for(const x of [-.7,.72]){ball(g,nut,x,.43,.10,.11);box(g,dark,x,.52,.10,.12,.05,.12)}
  g.userData.animate=(time,near)=>{const pace=near?1:0,jump=(sin(time*2.1)+1)*.5;squirrel.position.x=-.25+jump*.7;squirrel.position.y=sin(time*2.1)**2*.42*pace;tail.rotation.z=.33*sin(time*6)*pace;};
  return batchRigid(g,new Set([squirrel,tail]));
}

function gooseShow(){
  const g=new T.Group();g.name='Roadshow_GeeseParade';
  const white=mat(0xf4ead8),beak=mat(0xe4a039),dark=mat(0x283338),foot=mat(0xe68e39);
  const goose=offset=>{const bird=new T.Group(),left=new T.Group(),right=new T.Group();g.add(bird);bird.add(left,right);bird.position.set(offset,0,0);ball(bird,white,0,.47,0,.32);cylinder(bird,white,.20,.73,.05,.095,.48,[0,0,-.32]);ball(bird,white,.32,.99,.08,.15);ball(bird,beak,.46,.98,.08,.08);for(const x of [-.12,.12])for(const z of [-.12,.12])cylinder(bird,foot,x,.17,z,.04,.30);box(left,white,0,.56,-.25,.48,.08,.22);box(right,white,0,.56,.25,.48,.08,.22);return {bird,left,right};};
  const birds=[goose(-.45),goose(.45)];
  g.userData.animate=(time,near)=>{const pace=near?1:0;for(const [i,b] of birds.entries()){b.bird.position.x=(i?-.2:.2)+sin(time*1.6+i)*.55;b.bird.position.y=Math.abs(sin(time*5+i))*.04*pace;b.left.rotation.x=.72*sin(time*5+i)*pace;b.right.rotation.x=-.72*sin(time*5+i)*pace;}};
  return batchRigid(g,new Set(birds.flatMap(b=>[b.bird,b.left,b.right])));
}

const eventModel={sheep:sheepDuel,dog:raccoonFishDog,beaver:beaverShow,squirrel:squirrelShow,geese:gooseShow};

function putAt(group,point,side,ground){
  // heading is atan2(east,south).  This is the true road normal in map space.
  const normal={x:-cos(point.heading),y:sin(point.heading)};
  const x=point.x+normal.x*side,y=point.y+normal.y*side;
  group.position.copy(world(x,y,ground(x,y)));
  group.rotation.y=point.heading-PI/2+(side>0?PI:0);
  group.scale.setScalar(1.48);
  return {x,y};
}

export function createRoadshow(scene,layout,ground){
  const route=pathSampler(layout.edges.FT.path),sign=mountainSign();
  // Keep the fork signage close to F even when the mountain segment changes.
  const signPoint=route(8);
  // The first straight runs east.  Rotate the board back toward approaching
  // players, then place it on the north shoulder beyond the 7m road edge.
  sign.rotation.y=signPoint.heading+PI;sign.position.copy(world(signPoint.x,signPoint.y-8.5,ground(signPoint.x,signPoint.y-8.5)));scene.add(sign);
  const scenes=[];
  const seed=Math.floor(Math.random()*1000000);
  let time=0,lastTrip=NaN;
  const reset=trip=>{
    for(const old of scenes)scene.remove(old.model);
    scenes.length=0;
    const plan=roadshowRoutePlan(layout.edges,trip,seed);
    for(const spec of plan.events){
      const model=eventModel[spec.kind]();model.visible=false;scene.add(model);
      const point=pathSampler(layout.edges[spec.edge].path)(spec.at);
      const event={...spec,model,point:putAt(model,point,spec.side,ground),started:false};scenes.push(event);
    }
  };
  return {update(state,dt){
    time+=Math.min(.12,Math.max(0,dt||0));
    const trip=state.trips||0;if(trip!==lastTrip){lastTrip=trip;reset(trip)}
    for(const event of scenes){
      const near=hypot(state.x-event.point.x,state.y-event.point.y)<38;
      if(near&&!event.started){event.started=true;event.startedAt=time;}
      event.model.visible=near;
      const elapsed=Math.max(0,time-(event.startedAt??time)-event.delay);
      event.model.userData.animate?.(elapsed,near&&elapsed>0);
    }
  },events:()=>scenes.map(event=>({kind:event.kind,edge:event.edge,chainAt:event.chainAt,...event.point})),sign:{x:signPoint.x,y:signPoint.y}};
}
