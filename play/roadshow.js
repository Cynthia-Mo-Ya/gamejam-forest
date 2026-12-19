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

function childDog(){
  const g=new T.Group();g.name='Roadshow_DogTrouble';
  const skin=mat(0xf3af7e),shirt=mat(0x3a7d73),shorts=mat(0x294753),hair=mat(0x472d25),fur=mat(0xc87942),dark=mat(0x322820),sole=mat(0x28302f),stripe=mat(0xffdfa4);
  const kid=new T.Group(),dog=new T.Group(),leftLeg=new T.Group(),rightLeg=new T.Group(),leftArm=new T.Group(),rightArm=new T.Group();g.add(kid,dog);kid.add(leftLeg,rightLeg,leftArm,rightArm);
  ball(kid,skin,0,1.43,0,.29);ball(kid,hair,0,1.59,-.05,.30);box(kid,shirt,0,1.03,0,.48,.52,.30);box(kid,shorts,0,.72,0,.45,.24,.28);
  for(let i=-2;i<=2;i++)ball(kid,hair,i*.105,1.51,-.255+.014*i*i,.10);
  for(const [leg,x] of [[leftLeg,-.14],[rightLeg,.14]]){leg.position.set(x,.64,0);cylinder(leg,skin,0,-.21,0,.075,.43);box(leg,sole,0,-.46,.09,.20,.10,.38)}
  for(const [arm,x] of [[leftArm,-.30],[rightArm,.30]]){arm.position.set(x,1.15,.02);cylinder(arm,shirt,0,-.15,0,.105,.35);ball(arm,skin,0,-.38,.02,.10)}
  ball(dog,fur,0,.38,0,.31);ball(dog,fur,.32,.51,.10,.20);ball(dog,dark,.48,.50,.14,.06);
  for(const x of [-.15,.15])for(const z of [-.16,.16])cylinder(dog,dark,x,.18,z,.05,.30);
  for(const z of [-.09,.13]){const ear=ball(dog,dark,.28,.67,z,.09);ear.rotation.z=z<0?.42:-.42}
  for(const z of [-.13,.13])ball(dog,stripe,.15,.43,z,.055);
  const tail=cylinder(dog,dark,-.29,.53,-.03,.045,.42,[0,0,-.9]);
  for(const x of [-.11,.11])ball(kid,dark,x,1.45,.26,.034);
  ball(kid,skin,0,1.36,.28,.051);
  for(const z of [-.075,.20])ball(dog,dark,.43,.56,z,.035);
  g.userData.animate=(time,near)=>{
    // Tug on the cuff, chase down the verge, then trot back to reset.
    const cycle=(time%4.6)/4.6;
    const tug=cycle<.3?sin(cycle*PI/.3):0;
    const chase=Math.max(0,(cycle-.3)/.7);
    const run=sin(chase*PI)**2,pace=near?(.24+.76*run):0;
    dog.position.x=.53-.08*tug-1.97*run;
    dog.rotation.y=PI+.19*sin(time*8)*pace;
    dog.position.y=Math.abs(sin(time*9))*.14*pace;
    kid.rotation.y=-1.1*run+.6*tug;
    kid.rotation.z=-.16*tug+.08*sin(time*9)*pace;
    kid.position.x=-.21+.05*tug-2.5*run;
    kid.position.y=-.1+Math.abs(sin(time*6))*.22*pace;
    leftLeg.rotation.x=sin(time*12)*.65*pace;rightLeg.rotation.x=-sin(time*12)*.65*pace;
    leftArm.rotation.x=-sin(time*12)*.62*pace;rightArm.rotation.x=sin(time*12)*.62*pace;
    leftLeg.position.y=.64+Math.abs(sin(time*12))*.045*pace;rightLeg.position.y=.64+Math.abs(sin(time*12+PI))*.045*pace;
    tail.rotation.z=-.9+.55*sin(time*12)*pace;
  };
  return batchRigid(g,new Set([tail]));
}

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
  const models={sheep:sheepDuel(),dog:childDog()},scenes=[];
  for(const model of Object.values(models)){model.visible=false;scene.add(model)}
  const seed=Math.floor(Math.random()*1000000);
  let time=0,lastTrip=NaN;
  const reset=trip=>{
    scenes.length=0;
    for(const spec of roadshowPlan(layout.edges.FT.path,trip+seed)){
      const model=models[spec.kind],point=route(spec.at);model.visible=false;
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
  },events:()=>scenes.map(event=>({kind:event.kind,...event.point})),sign:{x:signPoint.x,y:signPoint.y}};
}
