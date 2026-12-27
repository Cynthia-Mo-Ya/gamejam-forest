import type {Ground} from '../../../packages/core/geography.ts';
import type {Point} from '../../../packages/core/math.ts';
import * as T from '../../vendor/three.module.min.js';
import {woodAtlas} from '../town/building-atlas.ts';
import {sheet} from '../town/shop-surfaces.ts';
import {nameboard} from './landmark-sign.ts';
import {batchRigid} from '../batch.ts';
import {stationPosts,terminal,valleyCanopy,stationRoof} from '../../../packages/gameplay/cable-plan.ts';

const {PI,hypot,cos,sin}=Math;
const wood=0xbb6a3a,oak=0xe5a25a,edge=0x7f4225,iron=0x263a39,steel=0x597374;
const gold=0xffb842,cream=0xffe3a7,red=0xc94226;
const sides=[-1,1];

const metal=new Set([iron,steel,gold,0xbc7530,0xffdc85,0xe04b29]);
const stone=[536,531,190,196],flat=[956,980,0,0];

type Block=T.BoxGeometry|T.CylinderGeometry|T.TorusGeometry;

// The roof panels, concrete pads, and sawn timber all live on the same
// surface sheet. Rotate grain along each face before rotating the truss.
function finish(geo:Block,c:number,x:number,y:number,z:number){
  const {uv,normal}=geo.attributes;
  const {width:w,height:h,depth:d}=geo instanceof T.BoxGeometry?geo.parameters:{width:0,height:0,depth:0};
  const seed=Math.abs(Math.round(x*13+y*23+z*19));
  const plank=[12,128*(seed%4)+3,1000,121];
  const tile=!w||metal.has(c)?flat:c===0xaaa392?stone:
    c===red&&w>5?sheet:plank;
  for(let i=0;i<uv.count;i++){
    let a=uv.getX(i),b=uv.getY(i);
    if(tile===plank){
      const across=Math.abs(normal.getX(i))>.5?d:w;
      const up=Math.abs(normal.getY(i))>.5?d:h;
      if(up>across)[a,b]=[b,a];
      if(seed%3===0)a=1-a;
    }else if(tile===sheet){
      [a,b]=[b,a];
    }
    uv.setXY(i,(tile[0]+a*tile[2])/1024,1-(tile[1]+b*tile[3])/1024);
  }
}

// Treat each column, gable and piece of overhead machinery as a unit. A
// foreground cutaway never removes the far half of the station or the deck.
function stationView(root:T.Group,parts:T.Group[]){
  root.updateMatrixWorld(true);
  const bounds=parts.map(part=>new T.Box3().setFromObject(part).expandByScalar(.32));
  const ray=new T.Ray(),hit=new T.Vector3();
  const station=new T.Box3();
  for(const box of bounds)station.union(box);
  let cut=false;
  function restore(){
    if(cut)for(const part of parts)part.visible=true;
    cut=false;
  }
  return (eye:T.Vector3|null,target:T.Vector3)=>{
    if(!eye)return restore();
    ray.origin.copy(eye);
    ray.direction.copy(target).sub(eye);
    const distance=ray.direction.lengthSq();
    ray.direction.normalize();
    // The camera usually cannot see a station between it and the avatar.
    // Restore any cutaway once when the sight line leaves the whole station.
    if(!station.containsPoint(eye)&&
       (!ray.intersectBox(station,hit)||eye.distanceToSquared(hit)>=distance))return restore();
    cut=true;
    for(let i=0;i<parts.length;i++){
      const b=bounds[i];
      parts[i].visible=!b.containsPoint(eye)&&
        (!ray.intersectBox(b,hit)||eye.distanceToSquared(hit)>=distance);
    }
  };
}

export function buildTerminal(parent:T.Object3D,point:Point,ground:Ground,mountain:boolean){
  const root=new T.Group(),parts:T.Group[]=[],mats=new Map<number,T.MeshLambertMaterial>(),wheels:T.Group[]=[];
  root.name=mountain?'Cable_Mountain_Terminal':'Cable_Valley_Terminal';
  const h=ground(point.x,point.y);
  root.position.set(point.x-96,h,point.y-64);
  parent.add(root);
  const {halfWidth:width,halfDepth:depth,postX,postZ,foot,ropeHeight,lane}=terminal;
  const {span,eave,rise}=mountain?
    {span:6.64,eave:5.56,rise:2.78}:valleyCanopy;
  const ridge=eave+rise;
  const atlas=typeof document==='undefined'?null:woodAtlas();
  const roof=red,seam=0xef6939;
  const cedar=mountain?0xa65535:0x906345;
  function section(name:string,cutaway=true){
    const g=new T.Group();
    g.name='Cable_'+name;
    root.add(g);
    if(cutaway)parts.push(g);
    return g;
  }
  function part(g:T.Group,geo:Block,color:number,x:number,y:number,z:number){
    if(!mats.has(color))mats.set(color,new T.MeshLambertMaterial({color,map:atlas}));
    finish(geo,color,x,y,z);
    const mesh=new T.Mesh(geo,mats.get(color));
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=true;
    g.add(mesh);
    return mesh;
  }
  function box(g:T.Group,c:number,x:number,y:number,z:number,w:number,height:number,d:number,angle=0){
    const mesh=part(g,new T.BoxGeometry(w,height,d),c,x,y,z);
    mesh.rotation.z=angle;
    return mesh;
  }
  function disc(g:T.Group,c:number,x:number,y:number,z:number,r:number,d:number,n=12){
    const o=part(g,new T.CylinderGeometry(r,r,d,n),c,x,y,z);
    o.rotation.x=PI/2;
    return o;
  }
  function rail(g:T.Group,c:number,x1:number,y1:number,x2:number,y2:number,z:number,height:number,d:number){
    box(g,c,(x1+x2)/2,(y1+y2)/2,z,hypot(x2-x1,y2-y1),height,d,Math.atan2(y2-y1,x2-x1));
  }

  // Recess the foundations to leave a flush drive-through threshold.
  const deck=section('Deck',false),pitch=depth*2/32;
  box(deck,edge,0,-.13,0,width*2,.2,depth*2);
  for(let i=0;i<32;i++){
    const z=(i-15.5)*pitch;
    const dye=[0xae7049,0xc18351,0xb77745,0xbd804d,0xaa6b42][i%5];
    const split=[-1.6,2.8,-3.3,1][i%4];
    for(const s of sides){
      const end=s*width;
      box(deck,dye,(end+split)/2,-.034,z,Math.abs(end-split)-.014,.076,pitch-.012);
      if(!mountain)continue;
      const nail=disc(deck,iron,s*(width-.36),.006,z,.029,.007,6);
      nail.rotation.x=0;
    }
  }
  if(mountain)for(const s of sides){
    box(deck,iron,s*(width-.12),.01,0,.18,.023,depth*2);
    box(deck,cream,s*2.03,.009,0,.095,.009,depth*2-.16);
    box(deck,iron,0,.008,s*5.16,8.6,.01,.36);
    for(let j=-7;j<=7;j++){
      const stripe=box(deck,gold,j*.56,.016,s*5.16,.31,.009,.36);
      stripe.rotation.y=-s*.39;
    }
    // White chevrons guide drivers into the centre of the open bay.
    for(const z of [3.95,3.45])box(deck,cream,s*.36,.016,z,.83,.009,.14).rotation.y=-s*.48;
  }

  stationPosts(mountain,(x,z,s,f)=>{
    const g=section('Post_'+s+'_'+f);
    box(g,0xaaa392,x,.18,z,foot,.38,foot);
    if(!mountain){
      // Pair the posts beside the road, keeping both cable lanes clear.
      box(g,cedar,x,(eave+.2)/2,z,.47,eave-.42,.47);
      if(s===f)rail(g,cedar,x,4.18,x-s*3.6,eave-.08,z,.31,.29);
      else box(g,edge,(x+f*postX)/2,eave-.28,z,Math.abs(x)-postX+.54,.29,.55);
      return;
    }
    box(g,steel,x,.38,z,.731,.08,.731);
    box(g,iron,x,.049,z,foot+.008,.103,foot+.008);
    box(g,iron,x,.48,z,.64,.25,.64);
    box(g,cedar,x,2.98,z,.47,4.92,.47);
    for(const y of [.579,1.234,1.888,4.27])box(g,0xbc7530,x,y,z,.52,.045,.52);
    for(const a of sides)box(g,oak,x+a*.2,2.95,z+f*.237,.055,4.9,.024);
    for(const y of [.68,1.07,4.18,5.12]){
      box(g,iron,x,y,z,.53,.157,.53);
      disc(g,steel,x,y,z+f*.269,.073,.026,8);
      disc(g,gold,x,y,z+f*.29,.048,.039,6);
      disc(g,0xbc7530,x,y,z-f*.274,.054,.037,6);
    }
    // Lower chevron paint, bolted knee brace and a cage lantern.
    for(let i=0;i<3;i++)box(g,i===1?cream:roof,x,1.36+.21*i,z,.485,.212,.485);
    const run=1.57;
    rail(g,wood,x,4.18,x-s*run,5.48,z,.34,.31);
    rail(g,oak,x,4.23,x-s*run,5.53,z+f*.16,.102,.038);
    for(const t of [.22,.76])disc(g,iron,x-s*run*t,4.18+1.3*t,z+f*.18,.059,.061,6);
    box(g,edge,x,5.09,z,.69,.29,.63);
    box(g,oak,x,5.217,z,.89,.125,.68);
    const a=x-s*.67;
    const hanger=4.18+1.3*.67/run;
    box(g,iron,a,(hanger+3.852)/2,z+f*.24,.062,hanger-3.852,.083);
    disc(g,iron,a,hanger,z+f*.212,.115,.168,10);
    disc(g,gold,a,hanger,z+f*.302,.052,.054,6);
    part(g,new T.TorusGeometry(.107,.029,4,12),0xbc7530,a,3.782,z+f*.24);
    part(g,new T.CylinderGeometry(.13,.36,.22,12),iron,a,3.57,z+f*.24);
    part(g,new T.CylinderGeometry(.36,.356,.042,12),gold,a,3.466,z+f*.24);
    part(g,new T.CylinderGeometry(.218,.175,.46,10),0xffda6a,a,3.235,z+f*.24);
    part(g,new T.CylinderGeometry(.23,.23,.085,10),iron,a,3,z+f*.24);
    part(g,new T.CylinderGeometry(.202,.082,.112,10),0xbc7530,a,2.91,z+f*.24);
    for(const u of sides)for(const v of sides)
      box(g,iron,a+u*.14,3.232,z+f*.24+v*.132,.038,.48,.038);
  });

  const slope=hypot(span,rise),tilt=Math.atan2(rise,span);
  const canopy=section('Canopy');
  for(const s of sides){
    const x=s*span/2,y=ridge-rise/2;
    const sill=section('Tie_'+s);
    box(sill,edge,s*postX,eave-.09,0,.36,.37,11.14);
    if(!mountain){
      for(let i=0;i<9;i++){
        const t=(i+.5)/9;
        box(canopy,i%3?0x615447:0x69594a,s*span*t,ridge-rise*t,0,slope/9-.008,valleyCanopy.thickness,2*valleyCanopy.depth,-s*tilt);
      }
      box(canopy,edge,s*span,eave-.08,0,.15,.21,11.33);
      continue;
    }
    for(const z of [-lane,lane])box(sill,iron,s*postX,5.81,z,.41,.78,.46);
    for(let j=0;j<15;j++){
      const t=(j+.5)/15;
      box(canopy,j%3?cedar:wood,s*span*t,ridge-rise*t-.12,0,slope/15-.006,.26,11.98,-s*tilt);
    }
    for(let j=-2;j<=2;j++)box(canopy,roof,x,y+.05,j*2.432,slope+.14,.17,2.432,-s*tilt);
    for(let j=-10;j<=10;j++)
      box(canopy,seam,x,y+.16,j*.608,slope+.08,.085,.068,-s*tilt);
    box(canopy,edge,s*span,eave-.08,0,.19,.27,12.28);
    box(canopy,gold,s*span,eave+.065,0,.22,.07,12.31);
    for(let j=-4;j<=4;j++)box(canopy,oak,s*5.89,5.57,j*1.23,1.4,.18,.16,-s*tilt);
  }
  if(!mountain)box(canopy,cedar,0,ridge+.06,0,.31,.17,11.4);
  else{
    disc(canopy,roof,0,ridge+.09,0,.205,12.48,16);
    for(let j=-3;j<=3;j++)disc(canopy,iron,0,ridge+.09,j*2.04,.222,.13,16);
  }
  for(const f of sides){
    const g=section(f===1?'Entrance':'Rear'),z=f*postZ;
    if(!mountain){
      box(g,edge,0,eave-.12,z,13,.37,.47);
      for(let j=-10;j<=10;j++){
        const x=j*.60,h=rise*(1-Math.abs(x)/span);
        box(g,j%3?cedar:0x986d4f,x,eave+h/2-.08,z,.588,h,.17);
      }
      for(const s of sides)
        box(g,edge,s*span/2,ridge-rise/2-.09,f*5.61,slope+.07,.24,.16,-s*tilt);
      continue;
    }
    disc(g,iron,0,ridge+.09,f*6.239,.218,.092,12);
    disc(g,gold,0,ridge+.09,f*6.293,.141,.04,12);
    disc(g,0xbc7530,0,ridge+.09,f*6.32,.076,.028,6);
    // Front and back trusses have separate sight-line bounds.
    box(g,edge,0,5.44,z,12.25,.42,.47);
    box(g,oak,0,5.51,z+f*.23,12.34,.2,.12);
    for(let j=-12;j<=12;j++){
      const x=j*.435,l=2.553-Math.abs(x)*rise/span;
      box(g,j%3?cedar:wood,x,5.56+l*.5,z,.425,l,.18);
      box(g,edge,x+.207,5.56+l*.5,z+f*.093,.029,l,.022);
    }
    for(const s of sides){
      box(g,edge,s*span/2,ridge-rise/2-.2,f*6.04,slope+.21,.36,.18,-s*tilt);
      box(g,cream,s*span/2,ridge-rise/2-.12,f*6.145,slope+.18,.15,.09,-s*tilt);
      box(g,oak,s*span/2,ridge-rise/2-.275,f*6.145,slope+.095,.147,.11,-s*tilt);
      box(g,roof,s*span/2,ridge-rise/2+.065,f*6.118,slope+.24,.184,.18,-s*tilt);
      // Projecting purlins with iron end plates under the deep overhang.
      for(const t of [.4,.71,.945]){
        const u=s*span*t,v=ridge-rise*t-.47;
        box(g,wood,u,v,z+f*.51,.357,.351,1.32,-s*tilt);
        box(g,iron,u,v,f*6.147,.367,.362,.16,-s*tilt);
        disc(g,steel,u,v,f*6.231,.103,.032,10);
        disc(g,gold,u,v,f*6.25,.065,.043,6);
      }
      rail(g,oak,0,5.51,s*2.61,6.94,z+f*.135,.17,.18);
      rail(g,edge,s*postX,5.51,s*2.61,6.94,z+f*.17,.19,.18);
      box(g,iron,s*postX,5.45,z+f*.217,.63,.54,.17);
      for(const side of sides)disc(g,gold,s*postX+side*.16,5.46,z+f*.31,.057,.06,6);
    }
    // A stepped enamel clock, cast brass bezel and recessed minute track.
    const face=z+f*.45;
    const dial=(color:number,r:number,d:number,offset:number)=>disc(g,color,0,6.98,face+f*offset,r,d,48);
    dial(edge,.925,.55,0);
    dial(iron,.91,.119,.31);
    dial(0xbc7530,.864,.084,.39);
    dial(cream,.762,.036,.436);
    part(g,new T.TorusGeometry(.812,.061,7,48),gold,0,6.98,face+f*.424);
    for(let j=0;j<60;j++){
      const a=PI*j/30,minor=j%5!==0,major=j%15===0,r=minor?.678:major?.593:.625;
      box(g,major?0xe04b29:iron,r*sin(a),6.98+r*cos(a),face+f*.465,
        minor?.017:major?.077:.046,minor?.046:major?.18:.13,.022,-a);
    }
    rail(g,iron,.067*f,6.94,-.38*f,7.21,face+f*.494,.1,.055);
    rail(g,iron,-.069*f,6.924,.443*f,7.34,face+f*.521,.065,.061);
    rail(g,0xe04b29,-.067*f,7.14,.191*f,6.46,face+f*.565,.022,.023);
    disc(g,red,0,6.98,face+f*.595,.108,.083,16);
    disc(g,0xffdc85,0,6.98,face+f*.642,.057,.031,12);
    if(f<0)continue;
    const name='山顶双缆站';
    const plate=new T.Group();
    plate.name='Cable_Mountain_Sign';
    plate.userData.label=name;
    g.add(plate);
    for(const s of sides){
      box(plate,iron,s*2.58,5.54,z+.55,.184,.56,.92);
      box(plate,0xbc7530,s*2.58,5.54,z+.848,.226,.64,.141);
    }
    const board=nameboard('summit',name,6.68,1.402);
    board.position.set(0,5.27,6.025);
    plate.add(board);
  }

  // Each independent line runs to the underside of a grooved sheave.
  // The axle and hangers stay still as the rim turns with the cable.
  const dir=mountain?-1:1,r=.77;
  for(const s of sides){
    const g=section(s<0?'Passenger_Drive':'Freight_Drive'),z=s*lane;
    const y=ropeHeight+r;
    // Recess the crossbeam and shorten the roller hangers under the lower
    // slope. The central axle stays exactly one wheel radius above the rope.
    const beamY=mountain?6.07:eave+.08;
    box(g,edge,0,beamY,z,10.73,.31,.39);
    for(const side of sides){
      box(g,steel,0,mountain?5.81:5.68,z+side*.29,.24,mountain?1.44:1.18,.13);
      box(g,iron,0,6.05,z+side*.22,.59,.43,.27);
    }
    disc(g,iron,0,y,z,.165,.91);
    disc(g,mountain?gold:steel,0,y,z,.094,.94,8);
    const wheel=new T.Group();
    wheel.name='Cable_Sheave';wheel.position.set(0,y,z);g.add(wheel);wheels.push(wheel);
    const rim=mountain?gold:steel,hub=mountain?red:iron;
    for(const side of sides){
      part(wheel,new T.TorusGeometry(r,.077,6,32),rim,0,0,side*.132);
    }
    part(wheel,new T.TorusGeometry(r-.047,.079,6,32),iron,0,0,0);
    disc(wheel,hub,0,0,0,.247,.39);
    for(let j=0;j<4;j++){
      const a=j*PI/2+.39;
      disc(wheel,rim,.19*cos(a),.19*sin(a),0,.029,.418,6);
    }
    for(let i=0;i<4;i++)box(wheel,hub,0,0,0,1.47,.103,.19,i*PI/4);
    for(const dist of [2.72,4.86]){
      const x=dir*dist;
      const roller=ropeHeight+.218;
      box(g,steel,x,mountain?5.38:(beamY+roller)/2,z,.15,mountain?1.48:beamY-roller,.25);
      disc(g,iron,x,ropeHeight+.218,z,.232,.37);
      disc(g,rim,x,ropeHeight+.218,z,.147,.403);
      disc(g,iron,x,ropeHeight+.218,z,.06,.42,8);
    }
  }
  batchRigid(root,new Set(),atlas);
  const view=stationView(root,parts),panel=!mountain&&stationRoof(point,h);
  let previous:number|undefined;
  return {ground:h,view(eye:T.Vector3|null,target:T.Vector3,travel=0){
    // A sloped roof's bounding box extends above a rider on the lower
    // slope. Keep the deck under their feet visible, even at the eave.
    const above=eye&&panel&&target.y>=panel.top(target.x+96,target.z+64)+.8;
    view(above?null:eye,target);
    if(previous!==travel){
      for(const w of wheels)w.rotation.z=-travel/r;
      previous=travel;
    }
  }};
}
