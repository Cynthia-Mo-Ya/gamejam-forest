// Reuse the production bridge, with alternate settings for controlled replays.
import * as R from '../../play/vendor/rapier.min.js';
import {readFile} from 'node:fs/promises';
import {rapierWorld} from '../../packages/physics/rapier-world.js';
export * from '../../packages/physics/bodies.ts';
await R.init(await readFile(new URL('../../play/vendor/rapier.wasm',import.meta.url)));

const round=process.env.LOG_SHAPE==='round';
const iterations=Number(process.env.SOLVER_ITERS||4);
const pgs=Number(process.env.PGS_ITERS||1);
if(![iterations,pgs].every(n=>Number.isInteger(n)&&n>0))throw Error('Invalid solver iterations');
const live=new Set();
export class World extends rapierWorld(R,{round,iterations,pgs,legacyMaterials:true}){
  constructor(options){super(options);live.add(this)}
  dispose(){live.delete(this);super.dispose()}
}
export function freeWorlds(){
  for(const world of live)world.dispose();
}
