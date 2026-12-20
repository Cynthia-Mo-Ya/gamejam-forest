import {uniform} from '../vendor/three.tsl.min.js';

let library;
export function setLibrary(value){library=value}
export function node(base){
  if(base.isNodeMaterial)return base;
  const mat=library.fromMaterial(base);
  // GLSL cache keys do not account for the TSL graph.
  delete mat.customProgramCacheKey;
  delete mat.onBeforeCompile;
  return mat;
}
// Preserve the same animated parameter objects that the WebGL path drives.
export const live=ref=>uniform(ref.value).onRenderUpdate(()=>ref.value);
