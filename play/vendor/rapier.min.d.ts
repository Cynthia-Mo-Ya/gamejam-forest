// Typed surface of the local WASM bridge in tools/rapier-bindings.mjs.
export {World,ColliderDesc,RigidBodyDesc,RigidBodyType,CoefficientCombineRule,VectorOps,RotationOps,version}
  from '@dimforge/rapier3d';
export function init(bytes:ArrayBuffer|Uint8Array):Promise<void>;
