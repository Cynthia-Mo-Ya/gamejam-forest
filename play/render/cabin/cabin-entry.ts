import * as T from '../../vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../../vendor/RoundedBoxGeometry.js';
import {fixture,group,mesh,box,rod,oval,lathe,board,wood,metal,print,contact,floor} from './cabin-kit.ts';

const {oak,honey,walnut}=wood;
const brass=metal(0xf7b557),pine=0x284e45,leather=0x633320;

function buffaloCheck(c:CanvasRenderingContext2D){
  c.fillStyle='#e74426';c.fillRect(0,0,256,128);
  c.fillStyle='#211c23a2';
  for(let i=0;i<256;i+=32){
    c.fillRect(i,0,16,128);
    c.fillRect(0,i,256,16);
  }
  c.fillStyle='#ffd79431';
  for(let i=0;i<256;i+=4){
    c.fillRect(i,0,1,128);
    c.fillRect(0,i,256,1);
  }
}

function loggerCap(parent:T.Object3D){
  const g=group(parent,'CabinLoggerCap',-.63,.69,.016);
  g.rotation.y=-.27;
  contact(g,0,.003,0,.762,.685,.74);
  const wool=print(256,128,buffaloCheck),fleece=0xffe2ad;
  const crown=lathe(g,wool,0,0,0,[[.252,.015],[.269,.049],[.271,.131],
    [.261,.224],[.227,.306],[.171,.359],[.084,.392],[0,.399]],28);
  crown.scale.z=1.07;
  lathe(g,leather,0,0,0,[[.245,0],[.271,.013],[.273,.047],[.267,.052]],28).scale.z=1.07;
  oval(g,leather,0,.4,0,.031,.019,.031);
  // The folded fleece follows the brow. Two padded ear flaps tuck up
  // against the sides, each held by a tab and a brass snap.
  const brow=mesh(g,new T.BoxGeometry(.44,.18,.064,10,4,1),fleece,0,.125,.301);
  const pos=brow.geometry.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const a=x/.289,r=.301+z-.012*(y/.09)**4;
    pos.setXYZ(i,r*Math.sin(a),y*(1-.17*(x/.22)**8),r*Math.cos(a)-.301);
  }
  brow.geometry.computeVertexNormals();
  for(const s of [-1,1]){
    const flap=group(g,'CabinEarFlap',s*.262,.119,-.023);
    flap.rotation.z=.089*s;
    box(flap,fleece,0,0,0,.088,.235,.263,.043);
    box(flap,wool,.025*s,0,0,.058,.199,.221,.028);
    box(flap,leather,.053*s,.032,0,.021,.126,.072,.009);
    rod(flap,brass,[s*.061,.005,0],[s*.073,.005,0],.024);
  }
  // A pine sewn on the front patch.
  box(g,leather,0,.127,.331,.13,.129,.014,.007);
  const badge=[ [0,.051],[.032,.006],[.018,.006],[.045,-.027],
    [.008,-.027],[.008,-.047],[-.008,-.047],[-.008,-.027],[-.045,-.027],[-.018,.006],[-.032,.006] ];
  const tree=new T.Shape(badge.map(([x,y])=>new T.Vector2(x,y)));
  mesh(g,new T.ShapeGeometry(tree),honey,0,.128,.34);
}

function workBoots(g:T.Object3D){
  for(const s of [-1,1]){
    const boot=group(g,'CabinBoot',-.04+s*.219,floor,.116);
    boot.rotation.y=Math.PI-.11*s;
    contact(boot,0,.003,0,.64,.87,.58);
    const hide=s===1?0x834327:0x77533b;
    mesh(boot,new RoundedBoxGeometry(.341,.088,.536,2,.037),0x492c22,0,.044,0);
    box(boot,0xc68647,0,.09,0,.344,.039,.523,.018);
    mesh(boot,new RoundedBoxGeometry(.316,.17,.421,2,.062),hide,0,.174,.037);
    mesh(boot,new RoundedBoxGeometry(.331,.181,.204,2,.055),0x844027,0,.18,-.156);
    lathe(boot,hide,0,0,.084,[[.158,.17],[.135,.32],[.152,.51]],12);
    box(boot,walnut,0,.341,-.043,.153,.212,.057,.025);
    lathe(boot,walnut,0,0,.084,[[.153,.432],[.17,.45],[.17,.512],[.142,.515]],12);
    mesh(boot,new T.CylinderGeometry(.144,.144,.019,12),0x30262a,0,.484,.084);
    for(let i=0;i<(s===1?3:1);i++){
      const y=.282+i*.055;
      for(const k of [-1,1])rod(boot,brass,[k*.071,y,-.044],[k*.071,y,-.073],.017);
      rod(boot,0xffedc4,[-.073,y,-.071],[.073,y+.045,-.072],.009);
      rod(boot,0xffedc4,[.073,y,-.071],[-.073,y+.045,-.072],.009);
    }
  }
}

export function entryBench(parent:T.Object3D){
  const g=fixture(parent,'Entry');
  contact(g,0,floor+.003,0,2.6,1.23,.68);
  // Wide, clear boot bay between pegged trestles. Only the back stretcher
  // runs beneath the seat, behind the heels.
  for(let i=-1;i<=1;i++)board(g,i?oak:honey,0,.637,i*.258,2.05,.106,.254,.015);
  board(g,walnut,0,.566,0,1.94,.048,.675);
  board(g,honey,0,.598,.382,2,.019,.006,0);
  board(g,wood.edge,0,.171,-.296,1.698,.106,.069);
  for(const s of [-1,1]){
    const x=.84*s;
    board(g,oak,x,.441,0,.166,.181,.626,.018);
    board(g,wood.edge,x,.139,0,.104,.087,.553);
    for(const t of [-1,1]){
      const z=.249*t;
      board(g,pine,x,(.551+floor)/2,z,.145,.551-floor,.147,.019);
      board(g,walnut,x,floor+.041,z,.166,.082,.168);
      board(g,honey,x,.055,z,.151,.022,.153,.006);
    }
    box(g,leather,x,.441,.321,.085,.095,.018);
    rod(g,brass,[x,.441,.327],[x,.441,.346],.025);
    oval(g,walnut,x,.64,.379,.019,.019,.006);
  }
  loggerCap(g);
  workBoots(g);
}
