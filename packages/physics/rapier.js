import * as R from '../../play/vendor/rapier.min.js';
import {rapierWorld} from './rapier-world.js';
import {rapierBytes} from './rapier-bytes.js';
import {logPhysics} from './log-physics.js';

export async function initRapier(loadBytes=rapierBytes){
  await R.init(await loadBytes());
  const World=rapierWorld(R);
  // Compiling the first convex body, terrain mesh and solver step can stall
  // the first harvest. Run them alongside asset loading, in a private world.
  const state={x:36,y:88,air:0,trees:[],bears:[],drops:[],cargo:[]};
  const physics=logPhysics({},state,()=>[],()=>{},World);
  try{
    physics.spawnRemoteLog({x:40,y:88,height:.26});
    physics.tick(1/60);
  }finally{
    physics.reset();
  }
  return World;
}
