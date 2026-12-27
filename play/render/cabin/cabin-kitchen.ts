import * as T from '../../vendor/three.module.min.js';
import {fixture,board,box,contact,floor,group,lathe,mesh,metal,oval,rod,wood,print} from './cabin-kit.ts';

const {PI}=Math,{oak,honey,edge,walnut}=wood;
const cream=0xffedc5,teal=0x346862,iron=metal(0x313942),brass=metal(0xba7e41);
const enamel=metal(0xe2c59e),copper=metal(0x9d562d);

// Off-centre flakes of enamel reveal an oxidised edge and dark iron.
function chip(g:T.Object3D,x:number,y:number,z:number,size:number,angle=0){
  const shape=new T.Shape([[-1,-.09],[-.73,.54],[-.23,.4],[.1,.59],[.37,.29],[.96,.21],
    [.76,-.28],[.24,-.34],[-.11,-.64],[-.66,-.5]].map(([a,b])=>new T.Vector2(a,b)));
  const base=group(g,'EnamelWear',x,y,z);
  base.rotation.set(0,PI+angle,.18,'YXZ');
  for(const [m,k] of [[0x904c2e,1],[iron,.67]] as const){
    mesh(base,new T.ShapeGeometry(shape),m,0,0,k<1?.001:0).scale.set(k*size,k*size,1);
  }
}

function kettle(parent:T.Object3D){
  const g=group(parent,'CabinKettle',-4.18,1.065,4.86);
  g.rotation.y=-.24;
  const red=metal(0xa54428);
  lathe(g,red,0,0,0,[[.145,0],[.192,.026],[.223,.077],[.224,.174],[.21,.225],[.159,.28],[.117,.29]],24);
  lathe(g,iron,0,.012,0,[[.18,0],[.206,.017],[.207,.034]],24);
  for(const [a,y,r] of [[.53,.122,.042],[.33,.081,.014],[-.79,.156,.024]]){
    chip(g,-.225*Math.sin(a),y,-.225*Math.cos(a),r,a);
  }
  lathe(g,iron,0,.279,0,[[.159,0],[.165,.017],[.101,.03],[0,.034]],24);
  lathe(g,red,0,.294,0,[[.16,0],[.11,.022],[.03,.026]],24);
  lathe(g,walnut,0,.316,0,[[.024,0],[.045,.032],[.043,.05],[0,.055]],12);
  // A tapered swept spout. Bend the successive rings out from the body,
  // leaving a rolled edge and a dark opening at the tip.
  const spout=new T.CylinderGeometry(.044,.087,.226,14,6,true);
  const p=spout.attributes.position;
  for(let i=0;i<p.count;i++){
    const t=p.getY(i)/.226+.5;
    p.setX(i,p.getX(i)+.176+.16*t+.021*Math.sin(2*PI*t));
  }
  spout.computeVertexNormals();
  mesh(g,spout,red,0,.21,0);
  lathe(g,iron,.336,.319,0,[[.043,0],[.055,.011],[.043,.016],[.036,.012]]);
  mesh(g,new T.CylinderGeometry(.038,.04,.005,14),iron,.336,.327,0);
  for(const s of [-1,1]){
    rod(g,iron,[s*.176,.226,0],[s*.258,.238,0],.041);
    rod(g,brass,[s*.258,.238,0],[s*.267,.24,0],.023);
    rod(g,iron,[s*.239,.24,0],[s*.239,.337,0],.018);
  }
  mesh(g,new T.TorusGeometry(.239,.018,7,18,PI),iron,0,.337,0);
  mesh(g,new T.TorusGeometry(.239,.031,8,8,1.24),walnut,0,.337,0).rotation.z=(PI-1.24)/2;
}

function stove(parent:T.Object3D){
  const s=group(parent,'CabinRange',-3.97,0,4.87);
  for(const x of [-.51,.51])for(const z of [-.353,.353]){
    lathe(s,iron,x,floor,z,[[.09,0],[.086,.056],[.061,.071],[.077,.172],[.092,.206]],10);
  }
  box(s,iron,0,.149,0,1.312,.085,.969,.026);
  box(s,enamel,0,.552,.029,1.274,.782,.911,.038);
  box(s,iron,0,.986,0,1.36,.108,1.04,.022);
  box(s,iron,0,.929,-.444,1.28,.068,.105);
  for(const [x,y,r] of [[.528,.223,.061],[.597,.277,.015],[-.56,.862,.042],
    [-.577,.809,.017],[.373,.52,.025]])chip(s,x,y,-.428,r);
  // Removable iron rings on a wood-burning cooktop.
  for(const [x,r] of [[-.21,.292],[.386,.21]]){
    for(let i=0;i<3;i++){
      const radius=r*(1-.28*i);
      mesh(s,new T.CylinderGeometry(radius,radius,.011,20),
        i===1?iron:metal(0x505455),x,1.045+.007*i,-.01);
    }
  }
  box(s,iron,-.141,.652,-.431,.793,.435,.067,.032);
  box(s,metal(0x505860),-.141,.652,-.466,.701,.344,.03,.015);
  box(s,iron,-.141,.652,-.481,.622,.274,.021);
  for(const y of [.53,.765])rod(s,brass,[-.506,y-.051,-.47],[-.506,y+.051,-.47],.024);
  rod(s,copper,[.162,.639,-.481],[.162,.639,-.5],.034);
  rod(s,brass,[.162,.639,-.50],[.297,.701,-.50],.017);
  box(s,iron,-.141,.312,-.429,.793,.167,.056);
  for(let i=-3;i<=3;i++)box(s,0x151920,-.141+i*.087,.313,-.46,.049,.099,.009,0);
  for(const y of [.36,.723]){
    rod(s,iron,[.425,y,-.416],[.425,y,-.452],.096);
    rod(s,brass,[.425,y,-.452],[.425,y,-.479],.064);
    box(s,walnut,.425,y,-.488,.031,.095,.027).rotation.z=y-.58;
  }
  kettle(parent);
}

function pump(parent:T.Object3D){
  const g=group(parent,'CabinPump',-2.43,1.04,5.204);
  lathe(g,teal,0,0,0,[[.129,0],[.129,.026],[.094,.048],[.065,.128],[.066,.21],
    [.084,.23],[.084,.398],[.101,.417],[.089,.441],[.065,.449],[0,.449]]);
  for(const y of [.241,.372])lathe(g,brass,0,y,0,[[.086,0],[.087,.018]]);
  rod(g,iron,[0,.428,0],[0,.513,0],.029);
  const pipe=new T.CatmullRomCurve3([[0,.322,0],[.02,.319,-.126],[.084,.316,-.24],
    [.104,.306,-.284],[.104,.243,-.296]].map(p=>new T.Vector3(...p)));
  mesh(g,new T.TubeGeometry(pipe,10,.043,10),teal);
  lathe(g,brass,.104,.228,-.296,[[.052,0],[.051,.037],[.04,.044]]);
  rod(g,iron,[.104,.228,-.296],[.104,.243,-.296],.037);
  // Pump lever, fulcrum, pivot pin and wooden hand grip.
  rod(g,teal,[.046,.399,.008],[.136,.501,.008],.028);
  rod(g,iron,[.139,.503,.008],[-.127,.538,-.024],.023);
  rod(g,brass,[.132,.502,-.034],[.132,.502,.046],.026);
  rod(g,walnut,[-.109,.535,-.024],[-.224,.548,-.04],.032);
}

function basin(parent:T.Object3D){
  const g=group(parent,'CabinSink',-2.02,0,4.78);
  // The exposed front apron and inset basin share the slab's top plane.
  box(g,cream,0,.884,-.355,1.12,.312,.15,.04);
  box(g,cream,0,.988,.332,1.12,.104,.104,.019);
  for(const s of [-1,1])box(g,cream,s*.5075,.916,0,.105,.248,.56,.017);
  box(g,0xeacc9e,0,.77,0,.956,.058,.594,.024);
  box(g,0xeacc9e,0,.887,.304,.96,.202,.052);
  mesh(g,new T.CylinderGeometry(.065,.066,.011,16),iron,.187,.802,.045);
  for(let i=-1;i<=1;i++)box(g,brass,.187,.81,.045+i*.023,.104,.006,.007,0);
  pump(parent);
}

function dishes(g:T.Object3D){
  // A single plate and a mug with the enamel chipped off its rim.
  contact(g,.048,.168,4.706,.55,.49,.69);
  lathe(g,cream,.048,.165,4.706,[[.104,0],[.132,.012],[.23,.057],[.218,.069],[.144,.034],[0,.034]],18);
  lathe(g,teal,.048,.165,4.706,[[.231,.055],[.232,.063],[.22,.074],[.211,.067]],18);
  const mug=group(g,'CabinMug',-.28,.536,4.683);
  contact(mug,0,.003,0,.49,.48,.69);
  lathe(mug,enamel,0,0,0,[[.102,0],[.132,.021],[.134,.229],[.121,.229],[.117,.028],[0,.028]]);
  lathe(mug,teal,0,0,0,[[.137,.209],[.138,.234],[.118,.234]]);
  chip(mug,0,.209,-.138,.026);
  chip(mug,-.051,.177,-.124,.011,.393);
  mesh(mug,new T.TorusGeometry(.076,.018,6,12,PI),teal,-.12,.124,0).rotation.z=PI/2;
}

// One door has gone missing. A patched tea towel hangs on twine
// between two old nails, with a torn hem exposing the cupboard below.
function curtain(g:T.Object3D){
  const cloth=print(384,192,c=>{
    c.fillStyle='#ecd39e';c.fillRect(0,0,384,192);
    c.fillStyle='#ae352766';
    for(let i=0;i<384;i+=38){
      c.fillRect(i,0,14,192);c.fillRect(0,i,384,14);
    }
    c.fillStyle='#702f1e73';c.fillRect(0,20,384,4);c.fillRect(0,175,384,3);
    c.translate(127,114);c.rotate(-.19);
    c.fillStyle='#53716a';c.fillRect(-45,-34,90,68);
    c.strokeStyle='#f3d493';c.lineWidth=3;c.setLineDash([8,5]);c.strokeRect(-40,-29,80,58);
  });
  const shape=new T.PlaneGeometry(1,1,48,6);
  const {position:p,uv}=shape.attributes;
  const top=(u:number)=>.745-.084*u;
  for(let i=0;i<p.count;i++){
    const u=uv.getX(i),v=1-uv.getY(i);
    const torn=.142*Math.max(0,1-16*Math.abs(u-.729))+.087*Math.max(0,1-25*Math.abs(u-.833));
    const hem=.523+.011*Math.cos(33*u)-torn;
    p.setXYZ(i,-3.092+u*(.92+.092*v),top(u)-.04-v*hem,
      4.414+.038*Math.sin(PI*10*u+.67*v)*(.66+.34*v));
  }
  shape.computeVertexNormals();
  mesh(g,shape,cloth);
  rod(g,honey,[-3.168,.752,4.41],[-2.006,.646,4.41],.01);
  for(const [x,y] of [[-3.168,.752],[-2.006,.646]]){
    rod(g,iron,[x,y,4.515],[x,y,4.381],.014);
    oval(g,iron,x,y,4.378,.023,.023,.009);
  }
  for(let i=0;i<6;i++){
    const u=i/5;
    mesh(g,new T.TorusGeometry(.038,.009,5,10),copper,-3.092+.92*u,top(u)-.028,4.414).rotation.y=PI/2;
  }
}

function cupboards(g:T.Object3D){
  board(g,walnut,-1.385,(floor+.139)/2,4.94,3.679,.139-floor,.788);
  board(g,edge,-1.385,.124,4.895,3.768,.082,.908);
  for(const x of [-3.216,-.746,.45])board(g,edge,x,.547,4.895,.105,.788,.902);
  board(g,walnut,-1.362,.547,5.306,3.691,.782,.078);
  // Stop the centre rails below the sink bowl. Only the two shoulders
  // extend all the way up to support the counter on either side.
  board(g,walnut,-2.007,.449,4.589,2.374,.58,.122);
  board(g,oak,-.145,.503,4.895,1.189,.066,.902);
  board(g,honey,-.145,.504,4.447,1.116,.04,.027,.008);
  curtain(g);
  const x=-1.414;
  board(g,oak,x,.434,4.485,1.164,.544,.096,.019);
  board(g,edge,x,.434,4.433,1.064,.434,.026);
  for(const [i,color] of [0xa56342,0x827253,0xc5854c].entries())
    board(g,color,x+(i-1)*.331,.434,4.418,.324,.4,.025,.006);
  // Salvaged plank across the split door, still held with its old nails.
  const brace=group(g,'CabinRepair',x+.026,.43,4.386);
  brace.rotation.z=.263;
  board(brace,0xd79658,0,0,0,.981,.128,.04,.006);
  for(const [u,v] of [[-.418,.015],[-.355,-.02],[-.027,.012],[.407,.021],[.362,-.017]]){
    rod(brace,iron,[u,v,-.017],[u,v,-.026],.015);
  }
  const knob=x-.442;
  rod(g,copper,[knob,.548,4.412],[knob,.548,4.384],.049);
  oval(g,walnut,knob,.548,4.377,.041,.041,.026);
  for(const y of [.29,.58])box(g,iron,x+.559,y,4.413,.092,.054,.029,.008);
  for(const [x,w] of [[-2.883,.624],[-1.143,.652]]){
    board(g,oak,x,.829,4.514,w,.222,.134);
  }
  dishes(g);
}

function bracketShelf(parent:T.Object3D,key:string){
  const g=fixture(parent,key);
  board(g,walnut,0,2.118,0,1.29,.114,.57,.022);
  for(const x of [-.469,.469]){
    board(g,walnut,x,1.855,.25,.117,.56,.142);
    board(g,oak,x,2.024,.003,.12,.079,.534);
    board(g,oak,x,1.87,.04,.087,.089,.463).rotation.x=.714;
    rod(g,brass,[x,1.666,.17],[x,1.666,.154],.022);
  }
  return g;
}

function shelves(parent:T.Object3D){
  const g=bracketShelf(parent,'Shelf');
  // Old kerosene lamp. The cage protects the curved glass and the loop
  // stands clear of the shade against the window trim.
  const lamp=group(g,'CabinLantern',-.294,2.175,0);
  contact(lamp,0,.002,0,.49,.49);
  lathe(lamp,teal,0,0,0,[[.143,0],[.177,.023],[.169,.103],[.091,.144],[0,.144]]);
  lathe(lamp,brass,0,.026,0,[[.181,0],[.18,.028]]);
  const glass=new T.MeshStandardMaterial({color:0xffcf6d,emissive:0xfaa339,emissiveIntensity:.78});
  lathe(lamp,glass,0,0,0,[[.09,.134],[.133,.186],[.135,.252],[.102,.412]]);
  lathe(lamp,teal,0,0,0,[[.111,.396],[.163,.417],[.164,.439],[.093,.481],[.081,.544],[0,.544]]);
  lathe(lamp,brass,0,.514,0,[[.094,0],[.098,.02],[0,.052]]);
  for(const s of [-1,1]){
    rod(lamp,iron,[s*.141,.084,0],[s*.179,.272,0],.017);
    rod(lamp,iron,[s*.179,.272,0],[s*.146,.428,0],.017);
    const wire=[[.094,.118,-.088],[.075,.175,-.129],[0,.263,-.148],
      [-.069,.347,-.12],[-.106,.427,-.091]].map(([x,y,z])=>new T.Vector3(x*s,y,z));
    mesh(lamp,new T.TubeGeometry(new T.CatmullRomCurve3(wire),12,.009,5),copper);
    rod(lamp,iron,[s*.15,.438,0],[s*.145,.583,0],.013);
  }
  mesh(lamp,new T.TorusGeometry(.145,.013,5,14,PI),iron,0,.583,0);

  // A dented empty tin with a folded lip and two pressed ribs.
  const tin=group(g,'CabinTin',.268,2.175,.012);
  const zinc=metal(0x9b9480);
  contact(tin,0,.002,0,.48,.44);
  const shell=lathe(tin,zinc,0,0,0,[[.133,0],[.15,.012],[.15,.028],[.14,.036],
    [.14,.083],[.147,.096],[.14,.104],[.14,.17],[.14,.216],[.147,.226],[.14,.234],
    [.14,.277],[.15,.283],[.15,.298],[.132,.298],[.13,.026],[0,.026]],20);
  const v=shell.geometry.attributes.position;
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
    if(z<0)v.setZ(i,z+.053*Math.exp(-((x+.04)**2+(y-.171)**2)/.004));
  }
  shell.geometry.computeVertexNormals();
  lathe(tin,copper,0,.011,0,[[.151,0],[.151,.015]]);
  chip(tin,.044,.055,-.134,.022,-.314);
}

export function kitchen(g:T.Object3D){
  shelves(g);
  contact(g,-2.065,floor+.004,4.87,5.17,1.04,.66);
  // Keep the free butcher block level with the stove and sink rim.
  for(const [x,w] of [[-2.935,.71],[-.47,1.98]]){
    for(let i=-1;i<=1;i++)board(g,i?oak:0xe39751,x,.99,4.87+i*.347,w,.1,.346,.009);
    board(g,honey,x,.957,4.362,w,.026,.024,.008);
  }
  board(g,oak,-2.02,.99,5.277,1.12,.1,.226,.008);
  stove(g);
  cupboards(g);
  basin(g);
}
