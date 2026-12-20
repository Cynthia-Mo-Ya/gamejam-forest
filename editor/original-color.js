// Resolve paint families before any edits. The generator bakes scalar shading
// into every vertex. Normalize that away, keeping the pigment ratios. Tree
// crowns have a palette, while each river stone uses a single pigment.
const palettes=new WeakMap();
function pigments(mesh){
  const attr=mesh.geometry.attributes.color;
  if(!attr)return mesh.material.color.getHexString();
  if(palettes.has(attr))return palettes.get(attr);
  const keys=new Set();
  for(let i=0;i<attr.count;i++){
    const r=attr.getX(i),g=attr.getY(i),b=attr.getZ(i);
    const max=Math.max(r,g,b);
    if(max>0)keys.add([r,g,b].map(x=>Math.round(4095*x/max)).join('.'));
  }
  const key=[...keys].sort().join('/');
  palettes.set(attr,key);
  return key;
}
export function registerColors(item){
  const near=item.object.userData.near;
  if(item.category==='树木'&&near){
    const bark=pigments(near.children[0]),leaves=pigments(near.children[1]);
    item.originalKeys={bark,leaves,all:bark+'|'+leaves};
  }else if(item.category==='岩石'){
    const mesh=item.object.children[0];
    // All cliff shapes use the same sandstone gradient in play/cliffs.js.
    // Per-instance grayscale tone is random, as are the sampled heights.
    item.originalKeys={all:mesh.userData.rockTint?'sandstone':'river/'+pigments(mesh)};
  }
}
export function colorPeers(items,item,part){
  const key=item.originalKeys?.[part];
  if(!key)return [item];
  return Array.from(items.values()).filter(o=>o.category===item.category&&o.originalKeys?.[part]===key);
}
