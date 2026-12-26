// Node and the three clients share the adapter, warm-up and solver settings.
// Reading the same local WASM file is the only host-specific part.
import {readFile} from 'node:fs/promises';

async function initialize(){
  const {initRapier}=await import('../play/physics/rapier.js');
  return initRapier(()=>readFile(new URL('../play/vendor/rapier.wasm',import.meta.url)));
}

export function physicsLoader(load){
  let pending;
  return ()=>pending??=load().catch(error=>{
    console.warn('联机物理初始化失败，本次服务使用 Cannon',error);
    return undefined;
  });
}

export const serverPhysics=physicsLoader(initialize);
