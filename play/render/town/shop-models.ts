import {entrances,shopEaves} from '../../../packages/gameplay/travel.ts';
import type {shopWindows} from '../../../packages/world/town-collision.ts';

type Kind=keyof typeof shopWindows;
export interface Store {
  kind:Exclude<Kind,'garage'>;
  name:string;paint:number;trim:number;tin:number;rise:number;petals:number;
}
export type Shop=Store|{kind:'garage';name:string};

// Keep this order stable. Each facade has its own seeded grain and trim.
export const shops:Shop[]=[
  {kind:'tools',name:'ToolShop',paint:0xd49656,trim:0x8a4127,tin:0x9a4630,rise:2.76,petals:0xe35e24},
  {kind:'pets',name:'PetShop',paint:0xe9b778,trim:0x347567,tin:0x3e7867,rise:3.19,petals:0xff7161},
  {kind:'denim',name:'DenimShop',paint:0x8da8c0,trim:0x264967,tin:0x34516a,rise:1.83,petals:0xb2a1ff},
  {kind:'garage',name:'Garage'},
  {kind:'prize',name:'PrizeShop',paint:0xe2ae71,trim:0x932f31,tin:0x96352f,rise:2.58,petals:0xef3234}
];
export const entrance=(shop:Shop)=>entrances[shop.kind];
export const eaves=(shop:Store)=>shopEaves[shop.kind];
export const cream=0xffe5ad,iron=0x433831,oak=0x86502e,edge=0x623824,brass=0xeead54;
