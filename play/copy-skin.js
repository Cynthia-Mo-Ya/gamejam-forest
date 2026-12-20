import * as T from './vendor/three.module.min.js';

// Object3D.clone copies the mesh but normally leaves it bound to the source
// skeleton. Reconnect every joint to the new root, sharing just immutable data.
export function copySkin(root) {
  const copy = root.clone(), nodes = new Map();
  function pair(a,b) {
    nodes.set(a,b);
    a.children.forEach((child,i)=>pair(child,b.children[i]));
  }
  pair(root,copy);
  for(const [source,mesh] of nodes){
    if(!mesh.isSkinnedMesh)continue;
    const {bones,boneInverses}=source.skeleton;
    const skeleton=new T.Skeleton(bones.map(b=>nodes.get(b)),boneInverses.map(m=>m.clone()));
    mesh.bind(skeleton,source.bindMatrix);
    // Garments borrow this skeleton. Only the original copy owns it.
    mesh.addEventListener('dispose',()=>skeleton.dispose());
    // The current pose can extend above the bind-pose bounds.
    mesh.frustumCulled=false;
  }
  return copy;
}
