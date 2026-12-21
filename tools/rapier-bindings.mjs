// Use the same raw WASM and wasm-bindgen glue for local HTTP, file://,
// and Node replays. Only the source of the bytes changes.
import * as glue from '@dimforge/rapier3d/rapier_wasm3d_bg.js';
export {World,ColliderDesc,RigidBodyDesc,RigidBodyType,CoefficientCombineRule,VectorOps,RotationOps,version}
  from '@dimforge/rapier3d/exports.js';

let pending;
export function init(bytes){
  return pending??=WebAssembly.instantiate(bytes,{'./rapier_wasm3d_bg.js':glue})
    .then(({instance})=>glue.__wbg_set_wasm(instance.exports));
}
