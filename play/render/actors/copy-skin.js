import * as T from '../../vendor/three.module.min.js';

// A pose can extend outside its bind-pose bounds. For rigs with culling off
// and no mesh picking, WebGL only needs the centre for depth sorting. A
// missing sphere would skin every vertex on the CPU on the first draw.
export function disableSkinCulling(mesh,bounds=mesh.geometry.boundingSphere){
  mesh.frustumCulled=false;
  if(!mesh.boundingSphere&&bounds)mesh.boundingSphere=bounds.clone();
}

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
    disableSkinCulling(mesh);
  }
  return copy;
}
