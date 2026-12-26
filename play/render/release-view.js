// Removing a child leaves r187's WebGPU render records alive. Notify every
// node, including the meshes inside groups. Clones borrow their GPU assets.
export function releaseClone(root){
  root.removeFromParent();
  root.traverse(node=>node.dispose());
}

export function meshResources(root,resources=new Set()){
  root?.traverse(node=>{
    if(node.geometry)resources.add(node.geometry);
    if(Array.isArray(node.material)){
      for(const material of node.material)resources.add(material);
    }else if(node.material)resources.add(node.material);
  });
  return resources;
}

// Views built locally may also contain meshes from a shared template.
// Textures (including maps shared by private materials) have separate owners.
export function releaseModel(root,shared){
  const resources=meshResources(root);
  releaseClone(root);
  for(const resource of resources)if(!shared?.has(resource))resource.dispose();
}
