import type {Ground} from '../../../packages/core/geography.ts';
import type {Valley} from '../../data/valley.ts';
import {furnitureZone} from './furniture-batch.ts';
import {staged} from '../../runtime/loading-steps.ts';
import * as T from '../../vendor/three.module.min.js';
import {batchRigid} from '../batch.ts';
import {cabinStoryProps} from './cabin-props.ts';
import {floor,fixture,board,box,metal,rod,oval,wood,contact,print} from './cabin-kit.ts';
import {bed} from './cabin-bed.ts';
import {laundry} from './cabin-laundry.ts';
import {mapDesk} from './cabin-desk.ts';
import {dining} from './cabin-dining.ts';
import {readingNook} from './cabin-nook.ts';
import {entryBench} from './cabin-entry.ts';
import {kitchen} from './cabin-kitchen.ts';
import {rug} from './cabin-rug.ts';

function tartan(c:CanvasRenderingContext2D){
  c.fillStyle='#327567';c.fillRect(0,0,512,512);
  for(let i=0;i<2;i++){
    for(let u=0;u<512;u+=128){
      c.fillStyle='#1b383da0';c.fillRect(u,0,48,512);
      c.fillStyle='#fff3c961';c.fillRect(u+7,0,7,512);c.fillRect(u+33,0,7,512);
      c.fillStyle='#ffa143bc';c.fillRect(u+85,0,4,512);
    }
    for(let u=1;u<512;u+=4){
      c.fillStyle='#fff5d31a';c.fillRect(u,0,1,512);
      c.fillStyle='#22281c1e';c.fillRect(u+2,0,1,512);
    }
    c.translate(512,0);c.rotate(Math.PI/2);
  }
}

function blanketChest(parent:T.Object3D){
  const g=fixture(parent,'Chest');
  const {oak,honey,edge,walnut}=wood,brass=metal(0x87623d),copper=metal(0x5f4834),leather=0x592f24;
  contact(g,0,floor+.004,0,1.84,1.73,.84);
  board(g,walnut,0,.397,0,1.034,.592,.939);
  for(let i=0;i<3;i++){
    const y=.252+i*.169;
    for(const s of [-1,1]){
      board(g,i===1?0xb76734:oak,0,y,s*.474,1.027,.166,.042);
      board(g,i===1?edge:0xa95831,s*.517,y,0,.039,.166,.939);
    }
  }
  for(const s of [-1,1]){
    for(const t of [-1,1]){
      board(g,walnut,s*.445,.04,t*.395,.151,.19,.144,.023);
      box(g,copper,s*.471,.158,t*.472,.134,.103,.062);
      oval(g,brass,s*.471,.158,t*.504,.014,.014,.008);
    }
    // Recessed metal side grips and leather straps wrapping the lid.
    box(g,leather,s*.539,.468,0,.024,.184,.369);
    for(const t of [-1,1])rod(g,brass,[s*.54,.494,t*.133],[s*.58,.494,t*.133],.027);
    rod(g,copper,[s*.58,.494,-.14],[s*.58,.494,.14],.023);
    for(const t of [-1,1]){
      box(g,leather,s*.334,.49,t*.495,.094,.697,.037);
      for(const y of [.211,.569,.765])oval(g,brass,s*.334,y,t*.516,.014,.014,.008);
    }
  }
  board(g,walnut,0,.129,0,1.096,.078,1.014);
  board(g,walnut,0,.685,0,1.098,.067,1.015);
  board(g,oak,0,.769,0,1.105,.122,1.006,.025);
  board(g,honey,0,.838,0,1.12,.036,1.05);
  for(const s of [-1,1]){
    box(g,leather,s*.334,.85,0,.096,.026,1.045);
    box(g,copper,s*.334,.62,.516,.126,.128,.019);
    box(g,leather,s*.334,.62,.529,.083,.089,.012,.003);
    rod(g,brass,[s*.334-.066,.627,.54],[s*.334+.066,.627,.54],.015);
  }
  // The lock has gone missing. A strip of scrap wood holds the front together.
  const splint=board(g,0xdfa265,-.063,.458,.532,.856,.133,.043,.008);
  splint.rotation.z=-.26;
  for(const x of [-.367,.182,.283])oval(g,copper,x,.458-.26*(x+.063),.556,.021,.021,.009);
  box(g,0x3a2921,0,.73,.509,.158,.057,.02);
  // Keep the top of the folded blanket level with the walkable chest.
  const plaid=print(512,512,tartan);
  for(let i=0;i<3;i++){
    const layer=box(g,plaid,i===1?.023:-.013,.917+.098*i,0,.919,.104,.792,.051);
    layer.rotation.y=[.03,-.031,.019][i];
    const {position:p,uv}=layer.geometry.attributes;
    for(let j=0;j<p.count;j++)uv.setXY(j,.5+p.getX(j),.5-p.getZ(j)+p.getY(j)*.88);
  }
  for(let i=0;i<17;i++){
    const x=-.407+i*.049,z=.394-x*.019;
    rod(g,0xffd697,[x,1.081,z],[x+.009,1.01+.009*Math.cos(3*i),z+.025],.008);
  }
}

/** Furniture footprints and the walkable tops live in cabin-collision.ts. */
export const furnishCabin=staged(function*(scene:T.Scene,layout:Valley,ground:Ground,poster?:ImageData){
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy.cabin;
  const cx=(x0+x1)/2,cy=(y0+y1)/2,g=new T.Group();
  g.name='Cabin_Furnishings';
  g.position.set(cx-96,ground(cx,cy)+.012,cy-64);
  yield* cabinStoryProps(g,poster);
  batchRigid(g);
  yield;
  furnitureZone(g,'CabinBed',bed);
  yield;
  furnitureZone(g,'CabinDesk',p=>{mapDesk(p);laundry(p)});
  yield;
  furnitureZone(g,'CabinDining',dining);
  yield;
  furnitureZone(g,'CabinReadingNook',readingNook);
  yield;
  furnitureZone(g,'CabinBlanketChest',blanketChest);
  yield;
  furnitureZone(g,'CabinKitchen',kitchen);
  yield;
  furnitureZone(g,'CabinEntry',entryBench);
  yield;
  furnitureZone(g,'CabinRug',rug).position.set(.30,floor,-.71);
  scene.add(g);
  return g;
});
