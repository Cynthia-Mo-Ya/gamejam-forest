import * as T from '../vendor/three.module.min.js';
import {beveledBox} from './beveled-box.ts';
import {batchRigid} from './batch.ts';

// A separate cockpit keeps geometry clear of the first-person near plane.
export function driverView(camera:T.PerspectiveCamera) {
  const cab=new T.Group();
  cab.name='Cab';
  camera.add(cab);
  const rust=0xa85229, tan=0xf3c788, dark=0x332221, rubber=0x221e1b, chrome=0xead9b2;
  function make(g:T.Group,geo:T.BufferGeometry,c:number,x:number,y:number,z:number){
    const o=new T.Mesh(geo,new T.MeshLambertMaterial({color:c}));
    o.position.set(x,y,z);
    g.add(o);return o;
  }
  function box(g:T.Group,c:number,x:number,y:number,z:number,w:number,h:number,d:number,r=0){
    return make(g,r?beveledBox(w,h,d,r):new T.BoxGeometry(w,h,d),c,x,y,z);
  }
  const fixed=new T.Group();cab.add(fixed);
  box(fixed,rust,0,-.68,-.94,3,.61,.41,.055);
  box(fixed,0x623f30,0,-.391,-.98,3,.052,.38,.02);
  box(fixed,tan,0,-.402,-1.12,3,.038,.105,.015);
  box(fixed,0x572b1c,0,-.49,-.82,1.3,.214,.16,.046);
  box(fixed,0xe39550,.012,-.508,-.737,1.26,.195,.03,.021);
  box(fixed,rubber,-.013,-.433,-.7,.489,.109,.139,.017);
  box(fixed,chrome,-.013,-.425,-.628,.435,.087,.016,.009);
  box(fixed,dark,-.013,-.425,-.616,.414,.069,.014,.008);
  for(let j=0;j<=24;j++){
    const h=j%4===0?.032:.014;
    box(fixed,0xffdc8d,j*.0155-.199,-.399-h*.5,-.608,.003,h,.003);
  }
  for(const x of [-.45,.43]){
    box(fixed,dark,x,-.488,-.715,.234,.094,.033,.014);
    for(let j=0;j<4;j++)box(fixed,0x724c35,x,-.519+.021*j,-.69,.211,.008,.02,.003);
  }
  for(let j=0;j<2;j++){
    const x=j?-.14:.62;
    const wiper=box(fixed,rubber,x,-.351,-1.039,.61,.015,.014,.005);
    wiper.rotation.z=-.048;
    box(fixed,dark,x-.14,-.365,-1.045,.32,.012,.019).rotation.z=.12;
  }
  batchRigid(fixed);
  const needle=box(cab,0xff5625,0,-.432,-.601,.006,.043,.004);
  needle.rotation.z=-.24;
  const wheel=new T.Group();wheel.position.set(-.1,-.459,-.505);cab.add(wheel);
  make(wheel,new T.TorusGeometry(.225,.023,10,48),0x754028,0,0,0);
  make(wheel,new T.TorusGeometry(.202,.005,6,48),0xb57441,0,0,0);
  box(wheel,dark,0,-.008,0,.419,.058,.032,.014);
  box(wheel,tan,0,0,.017,.16,.106,.052,.023);
  batchRigid(wheel);
  const posts:T.Group[]=[];
  for(const side of [-1,1]){
    const pillar=new T.Group();cab.add(pillar);
    box(pillar,0x935433,0,0,0,.128,1.85,.135,.02);
    box(pillar,tan,-side*.044,0,.027,.07,1.85,.093,.01);
    box(pillar,rubber,-side*.085,0,-.03,.024,1.85,.06,.008);
    pillar.rotation.z=side*.15;
    batchRigid(pillar);posts.push(pillar);
  }
  let lastYaw:number|null=null,turn=0;
  return (active:boolean,truck:{yaw:number;speed:number}|null|undefined,dt:number,passenger=false)=>{
    cab.visible=active&&!!truck;
    if(!active||!truck){lastYaw=null;return}
    wheel.visible=needle.visible=!passenger;
    fixed.position.x=passenger?-.68:0;
    const halfHeight=Math.tan(camera.fov*Math.PI/360);
    cab.scale.setScalar(.45);
    cab.position.y=(.70-halfHeight)*.43+.022;
    for(let j=0;j<2;j++)posts[j].position.set((j?1:-1)*halfHeight*camera.aspect*.947,0,-1);
    const steering=lastYaw===null?0:Math.max(-1,Math.min(1,(truck.yaw-lastYaw)/Math.max(.01,dt)));
    lastYaw=truck.yaw;
    turn+=(steering-turn)*(1-Math.exp(-dt*8));
    wheel.rotation.set(-.32,0,-turn*.74,'XYZ');
    needle.position.x=-.196+Math.min(1,Math.abs(truck.speed)/15)*.36;
  };
}
