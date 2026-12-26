// Identical WASM image, bindings, adapter and settings to a production game.
import {readFileSync} from 'node:fs';
import * as R from '../../play/vendor/rapier.min.js';
import {rapierWorld} from '../../packages/physics/rapier-world.js';
export * from '../../packages/physics/bodies.ts';
await R.init(readFileSync(new URL('../../play/vendor/rapier.wasm',import.meta.url)));
const live=new Set();
export class World extends rapierWorld(R){
  constructor(options){super(options);live.add(this)}
  dispose(){live.delete(this);super.dispose()}
}
export function freeWorlds(){
  for(const world of live)world.dispose();
}
