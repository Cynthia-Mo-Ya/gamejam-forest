import type {Skin} from '../model.ts';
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

// The first assembled body sorts its hand triangles to the end of the
// index. A copy needs its own draw range, but the split point is unchanged.
const cuffs=new WeakMap<T.BufferAttribute,number>();
export function copyBodyIndex(source:T.BufferAttribute){
  const index=source.clone();
  const cuff=cuffs.get(source);
  if(cuff!==undefined)cuffs.set(index,cuff);
  return index;
}

// The native mittens are fully weighted to the hand bones. While gripping
// something, render the matching articulated hand shapes in their place.
// Cull back faces so the camera can sit inside the head without losing shadows.
export function bodyRanges(body:Skin){
  const geo=body.geometry;
  if(!geo.index)throw Error('角色身体缺少三角形索引');
  const index=geo.index;
  const cuff=cuffs.get(index)??splitHands(body,index);
  body.material.side=T.FrontSide;
  return (posed:boolean)=>geo.setDrawRange(0,posed?cuff:index.count);
}

function splitHands(body:Skin,index:T.BufferAttribute){
  const geo=body.geometry,indices=index.array;
  const {skinIndex,skinWeight}=geo.attributes;
  const hand=body.skeleton.bones.map(b=>b.name.endsWith('Hand'));
  const palms:number[]=[];
  let cuff=0;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i];
    if(hand[skinIndex.getX(a)]&&skinWeight.getX(a)===1){
      palms.push(a,indices[i+1],indices[i+2]);
    }else{
      indices[cuff++]=a;
      indices[cuff++]=indices[i+1];
      indices[cuff++]=indices[i+2];
    }
  }
  indices.set(palms,cuff);
  index.needsUpdate=true;
  cuffs.set(index,cuff);
  return cuff;
}
