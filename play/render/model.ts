import * as T from '../vendor/three.module.min.js';

export type Surface<M extends T.Material=T.Material>=T.Mesh<T.BufferGeometry,M>;
export type Skin=T.SkinnedMesh<T.BufferGeometry,T.MeshStandardMaterial>;

// Single-material meshes are the unit used by the valley packer.
export function isSurface(node:T.Object3D):node is Surface{
  return node instanceof T.Mesh&&!Array.isArray(node.material);
}

export function part(root:T.Object3D,name:string){
  const node=root.getObjectByName(name);
  if(!node)throw Error('模型缺少节点 '+name);
  return node;
}
export function surfacePart(root:T.Object3D,name:string){
  const node=part(root,name);
  if(!isSurface(node))throw Error('模型节点需要单材质网格 '+name);
  return node;
}
export function characterSkin(root:T.Object3D){
  const node=part(root,'DoudouBody');
  if(!(node instanceof T.SkinnedMesh&&node.material instanceof T.MeshStandardMaterial)){
    throw Error('角色身体缺少蒙皮或标准材质');
  }
  return node as Skin;
}
