import * as T from '../vendor/three.module.min.js';

import {isSurface,type Surface} from './model.ts';

type Finish=T.Material&{
  color:T.Color;map?:T.Texture|null;emissive?:T.Color;roughness?:number;metalness?:number;
};
type Rigid=Surface<Finish>;

function rigid(node:T.Object3D):node is Rigid{
  return isSurface(node)&&'color' in node.material&&node.material.color instanceof T.Color
    &&!(node instanceof T.SkinnedMesh)&&!(node instanceof T.InstancedMesh);
}

// Bake rigid siblings in joint-local space. Animated group pivots, emissive
// elements and any explicitly articulated meshes keep their own transforms.
// Only merge textured parts when the caller provides their shared atlas.
export function batchRigid<P extends T.Object3D>(parent:P,articulated:ReadonlySet<T.Object3D>=new Set(),atlas:T.Texture|null=null):P {
  const sets=new Map<string,Rigid[]>();
  for(const part of parent.children){
    if(part instanceof T.Group)batchRigid(part,articulated,atlas);
    if(!rigid(part)||articulated.has(part)||part.material.emissive?.getHex())continue;
    if(part.material.map&&part.material.map!==atlas)continue;
    const {material:m,geometry:g}=part;
    // Merging a child assembly a second time must keep the vertex colours
    // baked by the first pass. Leave alpha and non-triangular data alone.
    if(!g.attributes.normal||m.vertexColors&&g.attributes.color?.itemSize!==3)continue;
    const key=[m.type,m.map?.id,m.roughness,m.metalness,m.side,m.transparent,m.opacity,
      m.depthWrite,m.alphaTest,part.castShadow,part.receiveShadow].join('/');
    if(!sets.has(key))sets.set(key,[]);
    sets.get(key)!.push(part);
  }
  for(const parts of sets.values()){
    if(parts.length<2)continue;
    // Size the final GPU buffers once. Cloning each source geometry and
    // collecting boxed JS numbers doubled peak memory during cabin loading.
    let count=0,indexCount=0;
    for(const {geometry:g} of parts){
      count+=g.attributes.position.count;
      indexCount+=g.index?.count??g.attributes.position.count;
    }
    const vertices=new Float32Array(count*3),normals=new Float32Array(count*3);
    const colors=new Float32Array(count*3),uv=parts[0].material.map?new Float32Array(count*2):null;
    // WebGL reserves 0xffff for primitive restart.
    const indices=count>65535?new Uint32Array(indexCount):new Uint16Array(indexCount);
    const scratch=new T.Vector3(),normalMatrix=new T.Matrix3(),tint=new T.Color();
    let base=0,cursor=0;
    for(const part of parts){
      part.updateMatrix();
      normalMatrix.getNormalMatrix(part.matrix);
      const {attributes,index}=part.geometry,{position,normal}=attributes;
      const c=part.material.color,pigment=part.material.vertexColors?attributes.color:null;
      for(let i=0;i<position.count;i++){
        const offset=(base+i)*3;
        scratch.fromBufferAttribute(position,i).applyMatrix4(part.matrix).toArray(vertices,offset);
        scratch.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix).toArray(normals,offset);
        if(pigment)tint.fromBufferAttribute(pigment,i).multiply(c).toArray(colors,offset);
        else c.toArray(colors,offset);
        if(uv){
          uv[(base+i)*2]=attributes.uv.getX(i);
          uv[(base+i)*2+1]=attributes.uv.getY(i);
        }
      }
      if(index)for(let i=0;i<index.count;i++)indices[cursor++]=base+index.getX(i);
      else for(let i=0;i<position.count;i++)indices[cursor++]=base+i;
      base+=position.count;
      parent.remove(part);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(vertices,3));
    geo.setAttribute('normal',new T.BufferAttribute(normals,3));
    geo.setAttribute('color',new T.BufferAttribute(colors,3));
    if(uv)geo.setAttribute('uv',new T.BufferAttribute(uv,2));
    geo.setIndex(new T.BufferAttribute(indices,1));
    const mat=parts[0].material.clone();
    mat.vertexColors=true;mat.color.setScalar(1);
    const batch=new T.Mesh(geo,mat);
    batch.castShadow=parts[0].castShadow;
    batch.receiveShadow=parts[0].receiveShadow;
    parent.add(batch);
  }
  return parent;
}
