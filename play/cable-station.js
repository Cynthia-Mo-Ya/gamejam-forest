import * as T from './vendor/three.module.min.js';
import {batchRigid} from './batch.js';
import {stationPosts,terminal} from './cable-plan.js';

const {PI,hypot,cos,sin}=Math;
const wood=0x984c2b,oak=0xbf7642,edge=0x623421,iron=0x283d3f,steel=0x577175;
const gold=0xffb842,cream=0xffe3a7,moss=0x176359,red=0xc94226;
const sides=[-1,1];

function signFace(text){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=200;
  const c=canvas.getContext('2d');
  c.fillStyle='#11453f';c.fillRect(0,0,1024,200);
  c.strokeStyle='#ffc458';c.lineWidth=5;c.strokeRect(9,9,1006,182);
  c.fillStyle='#fff0c5';
  c.font='bold 124px "Microsoft YaHei",sans-serif';
  c.textAlign='center';c.textBaseline='middle';
  c.fillText(text,592,107,720);
  // A suspended cabin with cream windows.
  c.lineWidth=8;c.lineCap='round';c.strokeStyle='#ffdea1';
  c.beginPath();c.moveTo(45,58);c.lineTo(184,31);c.moveTo(114,45);c.lineTo(114,82);c.stroke();
  c.fillStyle='#ff773c';c.beginPath();c.roundRect(52,71,125,88,20);c.fill();
  c.fillStyle='#ffebb8';
  for(const x of [64,99,134])c.fillRect(x,85,30,40);
  c.fillRect(199,48,4,104);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.MeshBasicMaterial({map});
}

// Treat each column, gable and piece of overhead machinery as a unit. A
// foreground cutaway never removes the far half of the station or the deck.
function stationView(root,parts){
  root.updateMatrixWorld(true);
  const bounds=parts.map(part=>new T.Box3().setFromObject(part).expandByScalar(.32));
  const ray=new T.Ray(),hit=new T.Vector3();
  return (eye,target)=>{
    let distance=0;
    if(eye){
      ray.origin.copy(eye);
      ray.direction.copy(target).sub(eye);
      distance=ray.direction.lengthSq();
      ray.direction.normalize();
    }
    for(let i=0;i<parts.length;i++){
      const b=bounds[i];
      parts[i].visible=!eye||(!b.containsPoint(eye)&&
        (!ray.intersectBox(b,hit)||eye.distanceToSquared(hit)>=distance));
    }
  };
}

export function buildTerminal(parent,point,ground,mountain){
  const root=new T.Group(),parts=[],mats=new Map(),wheels=[];
  root.name=mountain?'Cable_Mountain_Terminal':'Cable_Valley_Terminal';
  const h=ground(point.x,point.y);
  root.position.set(point.x-96,h,point.y-64);
  parent.add(root);
  const {halfWidth:width,halfDepth:depth,postX,postZ,foot,ropeHeight,lane}=terminal;
  const roof=mountain?red:moss,seam=mountain?0xf06833:0x358979;
  function section(name,cutaway=true){
    const g=new T.Group();
    g.name='Cable_'+name;
    root.add(g);
    if(cutaway)parts.push(g);
    return g;
  }
  function part(g,geo,color,x,y,z){
    if(!mats.has(color))mats.set(color,new T.MeshLambertMaterial({color}));
    const mesh=new T.Mesh(geo,mats.get(color));
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=true;
    g.add(mesh);
    return mesh;
  }
  function box(g,c,x,y,z,w,height,d,angle=0){
    const mesh=part(g,new T.BoxGeometry(w,height,d),c,x,y,z);
    mesh.rotation.z=angle;
    return mesh;
  }
  function disc(g,c,x,y,z,r,d,n=12){
    const o=part(g,new T.CylinderGeometry(r,r,d,n),c,x,y,z);
    o.rotation.x=PI/2;
    return o;
  }
  function rail(g,c,x1,y1,x2,y2,z,height,d){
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
      const nail=disc(deck,iron,s*(width-.36),.006,z,.029,.007,6);
      nail.rotation.x=0;
    }
  }
  for(const s of sides){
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
    box(g,steel,x,.2,z,foot,.42,foot);
    box(g,iron,x,.48,z,.64,.25,.64);
    box(g,wood,x,2.98,z,.47,4.92,.47);
    for(const a of sides)box(g,oak,x+a*.2,2.95,z+f*.237,.055,4.9,.024);
    for(const y of [.68,1.07,4.18,5.12]){
      box(g,iron,x,y,z,.53,.157,.53);
      disc(g,gold,x,y,z+f*.275,.055,.04,6);
    }
    // Lower chevron paint, bolted knee brace and a cage lantern.
    for(let i=0;i<3;i++)box(g,i===1?cream:roof,x,1.36+.21*i,z,.485,.212,.485);
    if(!mountain&&s!==f){
      // Bind the outboard leg to the inner post under the eave. A single
      // long knee brace and lantern serve each pair at the valley end.
      const gap=Math.abs(x)-postX;
      for(const y of [1.07,4.18,5.43])
        box(g,iron,x-f*gap/2,y,z,gap+.54,.17,.55);
      return;
    }
    rail(g,oak,x,4.18,x-s*(mountain?1.38:3.6),5.48,z,.28,.3);
    const a=x-s*.67;
    box(g,iron,a,4.2,z+f*.24,.075,1.48,.086);
    part(g,new T.CylinderGeometry(.13,.36,.22,12),iron,a,3.57,z+f*.24);
    part(g,new T.CylinderGeometry(.218,.175,.46,10),0xffda6a,a,3.235,z+f*.24);
    part(g,new T.CylinderGeometry(.23,.23,.085,10),iron,a,3,z+f*.24);
    for(const u of sides)box(g,iron,a+u*.17,3.22,z+f*.35,.028,.43,.038);
  });

  const rise=2.78,span=6.64,ridge=8.34,eave=ridge-rise;
  const sheet=hypot(span,rise),tilt=Math.atan2(rise,span);
  const canopy=section('Canopy');
  for(const s of sides){
    const x=s*span/2,y=ridge-rise/2;
    const sill=section('Tie_'+s);
    box(sill,edge,s*postX,5.47,0,.36,.37,11.14);
    for(const z of [-lane,lane])box(sill,iron,s*postX,5.81,z,.41,.78,.46);
    box(canopy,wood,x,y-.12,0,sheet,.26,11.98,-s*tilt);
    box(canopy,roof,x,y+.05,0,sheet+.14,.17,12.16,-s*tilt);
    for(let j=-10;j<=10;j++)
      box(canopy,seam,x,y+.16,j*.59,sheet+.08,.085,.068,-s*tilt);
    box(canopy,edge,s*span,eave-.08,0,.19,.27,12.28);
    box(canopy,gold,s*span,eave+.065,0,.22,.07,12.31);
    for(let j=-4;j<=4;j++)box(canopy,oak,s*5.89,5.57,j*1.23,1.4,.18,.16,-s*tilt);
  }
  disc(canopy,iron,0,ridge+.09,0,.19,12.47);
  for(const f of sides){
    const g=section(f===1?'Entrance':'Rear'),z=f*postZ;
    // Front and back trusses have separate sight-line bounds.
    box(g,edge,0,5.44,z,12.25,.42,.47);
    box(g,oak,0,5.51,z+f*.23,12.34,.2,.12);
    for(let j=-12;j<=12;j++){
      const x=j*.435,l=2.45-Math.abs(x)*rise/span;
      box(g,j%3?wood:oak,x,5.56+l*.5,z,.424,l,.18);
    }
    for(const s of sides){
      box(g,edge,s*span/2,ridge-rise/2-.2,f*6.04,sheet+.21,.36,.18,-s*tilt);
      box(g,cream,s*span/2,ridge-rise/2-.12,f*6.145,sheet+.18,.14,.09,-s*tilt);
      rail(g,oak,0,5.51,s*2.61,6.94,z+f*.135,.17,.18);
      rail(g,edge,s*postX,5.51,s*2.61,6.94,z+f*.17,.19,.18);
      box(g,iron,s*postX,5.45,z+f*.217,.63,.54,.17);
      for(const side of sides)disc(g,gold,s*postX+side*.16,5.46,z+f*.31,.057,.06,6);
    }
    // Raised clock on the king post, with a rim, wooden hands and hour studs.
    const face=z+f*.45;
    disc(g,edge,0,6.98,face,.935,.55,32);
    disc(g,gold,0,6.98,face+f*.295,.85,.1,32);
    disc(g,cream,0,6.98,face+f*.35,.736,.052,32);
    for(let j=0;j<12;j++){
      const a=PI*j/6;
      box(g,iron,.61*sin(a),6.98+.61*cos(a),face+f*.385,.047,j%3?.093:.15,.026,-a);
    }
    rail(g,iron,0,6.98,-.36,7.19,face+f*.42,.092,.06);
    rail(g,iron,0,6.98,.41,7.31,face+f*.43,.066,.07);
    disc(g,red,0,6.98,face+f*.49,.102,.088);
    if(f<0)continue;
    const name=mountain?'山顶双缆站':'木屋到站';
    const plate=new T.Group();
    plate.name=mountain?'Cable_Mountain_Sign':'Cable_Valley_Sign';
    plate.userData.label=name;
    g.add(plate);
    for(const s of sides)box(plate,iron,s*2.19,5.69,z+.62,.105,.56,.94);
    box(plate,edge,0,5.38,5.96,6.15,1.36,.21);
    box(plate,gold,0,5.38,6.077,5.99,1.21,.075);
    box(plate,iron,0,5.38,6.122,5.86,1.13,.03);
    if(typeof document!=='undefined'){
      const face=new T.Mesh(new T.PlaneGeometry(5.86,1.13),signFace(name));
      face.position.set(0,5.38,6.14);
      plate.add(face);
    }
  }

  // Each independent line runs to the underside of a grooved sheave.
  // The axle and hangers stay still as the rim turns with the cable.
  const dir=mountain?-1:1,r=.77;
  for(const s of sides){
    const g=section(s<0?'Passenger_Drive':'Freight_Drive'),z=s*lane;
    const y=ropeHeight+r;
    box(g,edge,0,6.07,z,10.73,.31,.39);
    for(const side of sides){
      box(g,steel,0,5.81,z+side*.29,.24,1.44,.13);
      box(g,iron,0,6.05,z+side*.22,.59,.43,.27);
    }
    disc(g,iron,0,y,z,.165,.91);
    disc(g,gold,0,y,z,.094,.94,8);
    const wheel=new T.Group();
    wheel.name='Cable_Sheave';wheel.position.set(0,y,z);g.add(wheel);wheels.push(wheel);
    for(const side of sides){
      part(wheel,new T.TorusGeometry(r,.077,6,32),gold,0,0,side*.132);
    }
    part(wheel,new T.TorusGeometry(r-.047,.079,6,32),iron,0,0,0);
    disc(wheel,red,0,0,0,.247,.39);
    for(let i=0;i<4;i++)box(wheel,red,0,0,0,1.47,.103,.19,i*PI/4);
    for(const dist of [2.72,4.86]){
      const x=dir*dist;
      box(g,steel,x,5.38,z,.15,1.48,.25);
      disc(g,iron,x,ropeHeight+.218,z,.232,.37);
      disc(g,gold,x,ropeHeight+.218,z,.147,.403);
      disc(g,iron,x,ropeHeight+.218,z,.06,.42,8);
    }
  }
  batchRigid(root);
  const view=stationView(root,parts);
  return {ground:h,view(eye,target,travel=0){
    view(eye,target);
    for(const w of wheels)w.rotation.z=-travel/r;
  }};
}
