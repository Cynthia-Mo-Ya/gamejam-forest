import * as T from '../../vendor/three.module.min.js';
import {floor,fixture,group,mesh,box,board,lathe,contact,metal,wood,rod,oval} from './cabin-kit.ts';

const {PI,sin}=Math;
const {oak,edge,walnut,honey}=wood;
const brass=metal(0x976344),iron=metal(0x413832),teal=0x48756b,ivory=0xffe2a0;

function chair(parent:T.Object3D){
  const g=fixture(parent,'Chair'),cloth=0x667c70;
  contact(g,0,floor+.004,.01,2.56,2.34,.92);
  for(const x of [-.552,.552])for(const z of [-.50,.49])
    board(g,walnut,x,(floor+.26)/2,z,.12,.26-floor,.12);
  box(g,cloth,0,.397,0,1.395,.36,1.288,.088);
  box(g,cloth,0,.91,.52,1.42,.83,.30,.124);
  box(g,cloth,0,.662,-.145,1.015,.226,1.03,.10);
  for(const x of [-.608,.608])box(g,cloth,x,.707,-.069,.24,.5,1.17,.11);
}

const bindings=[0x395952,0xad4c35,0x39495b,0xaf7339,0x798661];
function book(g:T.Object3D,x:number,y:number,z:number,w:number,h:number,index:number,angle=0){
  const v=group(g,'Volume',x,y,z),cover=bindings[index];
  v.rotation.z=angle;
  box(v,0xffdda1,0,0,.012,w-.017,h-.024,.334,0);
  for(const side of [-1,1])box(v,cover,side*(w/2-.006),0,0,.013,h,.37,0);
  box(v,cover,0,0,-.176,w,h,.05,.022);
  for(const k of [-1,1])box(v,honey,0,k*(h*.5-.051),-.201,w*.83,.014,.006,0);
  if(index%2){
    box(v,ivory,0,.012,-.201,w*.667,.105,.007,0);
    for(let j=0;j<2;j++)box(v,edge,0,j*.032,-.206,w*.439,.009,.006,0);
  }else box(v,brass,0,.065,-.202,.052,.052,.006,0).rotation.z=PI/4;
}

// A cable spool pulled up beside the chair, with an enamel saucer and
// the stub of a candle. No extra light pass is needed.
function sideTable(parent:T.Object3D){
  const g=fixture(parent,'SideTable');
  contact(g,0,floor+.003,0,1.19,1.19,.83);
  lathe(g,edge,0,floor,0,[[.312,0],[.334,.017],[.334,.074],[.306,.09],[0,.09]],20);
  lathe(g,oak,0,.023,0,[[.156,0],[.156,.462]],16);
  for(let i=0;i<7;i++){
    const loop=mesh(g,new T.TorusGeometry(.165,.024,5,16),i%2?0xad803e:0xbf9456,0,.084+i*.044,0);
    loop.rotation.x=PI/2+.041*sin(i*.7);
  }
  lathe(g,oak,0,.478,0,[[0,0],[.311,0],[.335,.017],[.335,.067],[.315,.074],[0,.074]],24);
  for(let i=0;i<6;i++)oval(g,iron,.24*sin(i*PI/3),.553,.24*Math.cos(i*PI/3),.018,.005,.018);
  lathe(g,teal,0,.554,0,[[.089,0],[.155,.023],[.159,.041],[.14,.041],[.115,.019],[0,.019]],20);
  lathe(g,ivory,0,.574,0,[[.076,0],[.077,.035],[.059,.058],[.062,.176],[.045,.155],[0,.154]]);
  for(let i=0;i<3;i++)oval(g,0xffedc0,.056*sin(i*2),.634,-.053*Math.cos(i*2),.022,.056+.023*i,.022);
  rod(g,iron,[0,.728,0],[.008,.768,0],.008);
  const flame=new T.MeshStandardMaterial({color:0xffdf74,emissive:0xff8c1f,emissiveIntensity:1.8});
  lathe(g,flame,0,.751,0,[[0,0],[.026,.019],[.032,.042],[.021,.067],[0,.119]],9).rotation.z=.139;
}

function tinCan(g:T.Object3D){
  const p=group(g,'Can',-.511,1.158,0);
  lathe(p,0x68706a,0,0,0,[[.127,0],[.143,.018],[.143,.272],[.153,.283],[.133,.287],[.128,.247],[0,.247]],16);
  for(const y of [.044,.199,.23])lathe(p,iron,0,y,0,[[.143,0],[.149,.005],[.144,.013]],16);
  lathe(p,0xb84627,0,.062,0,[[.145,0],[.145,.128]],16);
  lathe(p,walnut,0,.254,0,[[.132,0],[0,0]],16);
  // Just one forlorn seedling.
  rod(p,0x66793a,[0,.235,0],[.041,.491,0],.011);
  for(const s of [-1,1]){
    const leaf=oval(p,s===1?0x829641:0x527249,.032+s*.084,.463+s*.041,0,.119,.036,.059);
    leaf.rotation.z=.369;
  }
}

// A pair of salvaged apple crates makes a low, open divider. The skewed
// upper box and diagonal back brace read from both sides of the room.
function bookcase(parent:T.Object3D){
  const g=fixture(parent,'Bookcase');
  contact(g,0,floor+.004,0,2.41,1.12,.87);
  for(let row=0;row<2;row++){
    const crate=group(g,'Crate',row===1?.04:0,floor+row*.605,0);
    crate.rotation.y=row===1?-.042:.016;
    for(const s of [-1,1]){
      board(crate,row?0xa16a3d:oak,0,.3025+s*.273,0,1.724,.059,.504,.008);
      for(const t of [-1,1])board(crate,edge,.795*s,.305,.202*t,.085,.492,.082,.009);
      for(let i=0;i<3;i++)
        board(crate,i===row?0x9e7954:oak,.84*s,.144+.159*i,0,.047,.145,.493,.005);
      board(crate,0xb77842,0,.303+.141*s,.233,1.65,.125,.033,.008);
    }
    const brace=board(crate,row?0xa06137:0x885539,0,.301,.257,1.59,.103,.027,.004);
    brace.rotation.z=row?.277:-.277;
    for(const x of [-.795,.795])for(const y of [.098,.493])oval(crate,iron,x,y,-.247,.014,.014,.009);
    if(row===0){
      book(crate,.55,.272,0,.169,.427,0);
      book(crate,.326,.253,-.01,.149,.366,1,-.3);
      book(crate,-.31,.118,-.033,.116,.446,3,PI/2);
      book(crate,-.267,.227,-.012,.099,.37,2,PI/2);
    }else{
      book(crate,-.598,.292,-.022,.137,.446,4,.304);
      book(crate,.337,.131,-.019,.14,.378,0,PI/2);
    }
  }
  tinCan(g);
}

export function readingNook(g:T.Object3D){
  chair(g);sideTable(g);bookcase(g);
}
