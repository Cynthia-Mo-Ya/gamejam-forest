import * as T from '../../vendor/three.module.min.js';

// A pose can extend outside its bind-pose bounds. For rigs with culling off
// and no mesh picking, WebGL only needs the centre for depth sorting. A
// missing sphere would skin every vertex on the CPU on the first draw.
export function disableSkinCulling(mesh:T.SkinnedMesh,bounds=mesh.geometry.boundingSphere){
  mesh.frustumCulled=false;
  if(!mesh.boundingSphere&&bounds)mesh.boundingSphere=bounds.clone();
}

// Object3D.clone copies the mesh but normally leaves it bound to the source
// skeleton. Reconnect every joint to the new root, sharing just immutable data.
export function copySkin<Model extends T.Object3D>(root:Model) {
  const copy = root.clone(), nodes = new Map<T.Object3D,T.Object3D>();
  function pair(a:T.Object3D,b:T.Object3D) {
    nodes.set(a,b);
    a.children.forEach((child,i)=>pair(child,b.children[i]));
  }
  pair(root,copy);
  for(const [source,mesh] of nodes){
    if(!(source instanceof T.SkinnedMesh&&mesh instanceof T.SkinnedMesh))continue;
    const {bones,boneInverses}=source.skeleton;
    const skeleton=new T.Skeleton(bones.map(b=>{
      const child=nodes.get(b);
      if(!(child instanceof T.Bone))throw Error('角色骨架不完整 '+b.name);
      return child;
    }),boneInverses.map(m=>m.clone()));
    mesh.bind(skeleton,source.bindMatrix);
    // Garments borrow this skeleton. Only the original copy owns it.
    mesh.addEventListener('dispose',()=>skeleton.dispose());
    disableSkinCulling(mesh);
  }
  return copy;
}
