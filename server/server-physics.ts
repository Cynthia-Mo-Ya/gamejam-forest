// Node and the three clients share the adapter, warm-up and solver settings.
// Reading the same local WASM file is the only host-specific part.
import {readFile} from 'node:fs/promises';

async function initialize(){
  const {initRapier}=await import('../packages/physics/rapier.js');
  return initRapier(()=>readFile(new URL('../play/vendor/rapier.wasm',import.meta.url)));
}

export function physicsLoader<T>(load:()=>Promise<T>){
  let pending:Promise<T>|undefined;
  // A room must never silently change solver. Keep the rejected promise so
  // concurrent starts all receive the same actionable initialization error.
  return ()=>pending??=load();
}

export const serverPhysics=physicsLoader(initialize);
