import * as R from '../../play/vendor/rapier.min.js';
import {rapierWorld} from './rapier-world.ts';
import {rapierBytes} from './rapier-bytes.ts';
import {logPhysics} from './log-physics.ts';

export type WorldConstructor = ReturnType<typeof rapierWorld>;
type LoadWasm = () => Promise<Uint8Array | ArrayBuffer>;
export async function initRapier(loadBytes:LoadWasm=rapierBytes){
  await R.init(await loadBytes());
  const World=rapierWorld(R);
  // Compiling the first convex body, terrain mesh and solver step can stall
  // the first harvest. Run them alongside asset loading, in a private world.
  const state={x:36,y:88,air:0,yaw:0,axe:0,noise:0,skateSpeed:0,dodge:0,
    driving:false,carrying:null,truck:null,trees:[],bears:[],drops:[],cargo:[]};
  const physics=logPhysics({},state,()=>[],()=>{},World);
  try{
    physics.spawnRemoteLog({x:40,y:88,height:.26});
    physics.tick(1/60);
  }finally{
    physics.reset();
  }
  return World;
}
