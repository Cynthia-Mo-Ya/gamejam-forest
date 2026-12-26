import type {Impact} from '../core/state.js';
// Only these reactions cross the gameplay boundary. Bear damage, inventory
// and respawn are independent of player contact.
export const reactions={
  stun:{duration:.34,travel:.34,distance:0,lift:0,tilt:0,label:'打晕'},
  log:{duration:1.5,travel:.2,distance:0,lift:0,tilt:.24,label:'用原木砸晕'},
  push:{duration:.24,travel:.24,distance:1.55,lift:0,tilt:.38,label:'击退'},
  down:{duration:.88,travel:.32,distance:2.3,lift:3,tilt:1.47,label:'击倒'},
  launch:{duration:1.06,travel:.73,distance:5.2,lift:7.8,tilt:1.47,label:'撞飞'},
} satisfies Record<Impact['kind'],object>;

export type {Impact} from '../core/state.js';
export type Reaction=Impact & {left:number;by:string};
