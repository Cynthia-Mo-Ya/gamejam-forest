import * as T from '../../vendor/three.module.min.js';
import {fixture,group,mesh,box,board,lathe,rod,wood,print,contact,floor} from './cabin-kit.ts';

const {oak,honey,walnut,edge}=wood;
const teal=0x215955,cream=0xffedc1,iron=0x473733;

function rag(g:T.Object3D){
  const cloth=print(128,128,c=>{
    c.fillStyle='#dbbf8b';c.fillRect(0,0,128,128);
    c.fillStyle='#406045';
    for(const x of [6,13,112,119])c.fillRect(x,0,3,128);
    c.fillStyle='#61380b65';
    for(const [x,y,r] of [[36,62,21],[59,49,13],[83,56,3],[73,66,5],[38,102,9],[97,16,5]]){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    c.fillStyle='#65362035';
    for(let i=0;i<128;i+=4)c.fillRect(0,i,128,1);
  });
  const geo=new T.PlaneGeometry(.247,.346,12,9);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=-p.getY(i);
    const crease=Math.sin(65*x+8*z+Math.sin(16*z));
    p.setXYZ(i,x+.013*Math.cos(27*z),.013*(1+crease),z+.013*Math.sin(67*x)+.008*Math.cos(41*z));
  }
  geo.computeVertexNormals();
  mesh(g,geo,cloth,.347,.892,.224).rotation.y=.46;
}

function mug(parent:T.Object3D){
  const g=group(parent,'BreakfastMug',-.32,.89,.14);
  g.rotation.y=-.4;
  contact(g,0,.002,0,.285,.272,.72);
  lathe(g,cream,0,0,0,[[.07,0],[.081,.009],[.085,.027],[.086,.166],
    [.081,.166],[.079,.018],[0,.018]],20);
  const rim=lathe(g,teal,0,0,0,[[.086,.147],[.091,.155],[.091,.167],[.081,.17],[.078,.16],[.08,.15]],20);
  // The enamel has flaked off the bent lip, exposing rusty iron.
  const p=rim.geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    if(p.getZ(i)<-.068&&p.getX(i)>.01)p.setY(i,p.getY(i)-.011);
  }
  rim.geometry.computeVertexNormals();
  for(const [a,y,r] of [[2.71,.146,.017],[2.57,.132,.011],[2.6,.103,.006],[3.55,.074,.013]]){
    const x=Math.sin(a),z=Math.cos(a);
    rod(g,iron,[.08*x,y,.08*z],[.086*x,y,.086*z],r);
  }
  lathe(g,teal,0,0,0,[[.085,.028],[.086,.039]],20);
  mesh(g,new T.TorusGeometry(.049,.012,6,12,Math.PI),teal,-.08,.089,0).rotation.z=Math.PI/2;
}

function crate(g:T.Object3D){
  contact(g,0,floor+.003,0,.746,.719,.71);
  for(const s of [-1,1]){
    for(const t of [-1,1])board(g,walnut,.162*s,(floor+.419)/2,.162*t,.064,.419-floor,.064,.006);
    for(let i=0;i<3;i++){
      board(g,i===1?edge:oak,0,.035+.155*i,.21*s,.445,.128,.033,.005);
      board(g,i===2?honey:oak,.21*s,.023+.166*i,0,.033,.124,.389,.005);
    }
    board(g,honey,0,.184,.229*s,.534,.059,.021,.004).rotation.z=.671*s;
    for(const t of [-1,1])rod(g,iron,[.158*t,.184+.126*t*s,.23*s],[.158*t,.184+.126*t*s,.24*s],.012);
  }
  for(let i=-1;i<=1;i++)board(g,i?oak:0xe1a359,i*.162,.438,0,.156,.044,.48,.005);
}

function stump(g:T.Object3D){
  contact(g,0,floor+.003,0,.71,.717,.69);
  mesh(g,new T.CylinderGeometry(.219,.24,.456-floor,16),bark(),0,(.456+floor)/2,0);
  mesh(g,new T.CylinderGeometry(.203,.203,.015,16),honey,0,.4525,0);
  for(const r of [.028,.066,.114,.167]){
    const ring=mesh(g,new T.RingGeometry(r-.009,r,18),0xb5632f,.012-r*.15,.4606,-.008);
    ring.rotation.x=-Math.PI/2;ring.scale.x=.926;
  }
  board(g,walnut,.126,.4603,.051,.129,.001,.009,0).rotation.y=-.54;
}

function bark(){
  return print(256,128,c=>{
    c.fillStyle='#6d351a';c.fillRect(0,0,256,128);
    for(let i=0;i<16;i++){
      c.fillStyle=['#a45629','#874324','#72371d','#92532e'][i%4];
      c.fillRect(i*16,0,14,128);
      c.fillStyle='#542e19';c.fillRect(i*16+6,i*29%98,2,18+i%5*7);
    }
  });
}

// Seven bad bricks and a dog-eared book do the work of one good leg.
function brickStack(parent:T.Object3D){
  const g=group(parent,'CabinBrickLeg',.39,floor,-.351);
  let y=0;
  for(const [i,[x,z,angle]] of [[0,0,.08],[.035,-.018,-.25],[-.034,.019,.63],
    [-.061,.026,-.16],[-.013,.057,-.79],[.031,.024,.34],[.014,-.022,-.177]].entries()){
    const brick=box(g,[0xb54a28,0xe67942,0x9d3c22,0xd8582d][i%4],x,y+.048,z,.312,.096,.173,.013);
    brick.rotation.y=angle;
    // A chipped brick needs flat normals on each newly broken facet.
    brick.geometry=brick.geometry.toNonIndexed();
    const p=brick.geometry.attributes.position;
    for(let k=0;k<p.count;k++){
      if(p.getX(k)>.13&&p.getY(k)>.032&&p.getZ(k)<-.052)
        p.setX(k,p.getX(k)-.029);
    }
    brick.geometry.computeVertexNormals();
    y+=.096;
    if(i===2){
      const book=group(g,'CabinBookShim',-.012,y,.015);
      book.rotation.y=.28;
      for(const h of [.007,.093])box(book,teal,0,h,0,.323,.014,.224,.004);
      box(book,0xe6bf78,0,.05,0,.302,.074,.202,.004);
      box(book,teal,0,.05,.099,.323,.1,.024);
      box(book,0x96462b,.058,.051,-.122,.036,.005,.058,0);
      y+=.1;
    }
  }
  const shim=.773-floor-y;
  board(g,honey,.018,y+shim/2,.006,.193,shim,.192,.005).rotation.y=.44;
}

export function dining(parent:T.Object3D){
  const g=fixture(parent,'Table');
  contact(g,0,floor+.004,0,1.58,1.31,.7);
  for(const [x,z,w,color,tilt] of [[-.44,-.396,.064,walnut,.083],[-.44,.398,.092,oak,-.062],[.434,.39,.057,0x507267,-.129]]){
    board(g,color,x,(.786+floor)/2,z,w,.79-floor,w,.007).rotation.z=tilt;
  }
  brickStack(g);
  for(const x of [-.432,.428])board(g,walnut,x,.797,.03,.179,.048,.95,.006);
  for(const [i,color] of [0x9e5d32,0xd99050,0xb77140,oak,0xad6032].entries()){
    board(g,color,0,.855,(i-2)*.22,1.26-(i%3)*.012,.07,.22,.007);
  }
  // Split at the front edge, stitched back together with a nailed-off scrap.
  const patch=group(g,'CabinTablePatch',.186,.891,-.301);
  patch.rotation.y=-.34;
  board(patch,0xe2a45f,0,.007,0,.113,.014,.348,.004);
  for(const z of [-.117,.114])rod(patch,iron,[0,.013,z],[0,.016,z],.014);
  rag(g);
  mug(g);
  crate(fixture(parent,'StoolWest'));
  stump(fixture(parent,'StoolEast'));
}
