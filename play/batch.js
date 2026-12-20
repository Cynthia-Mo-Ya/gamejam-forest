import * as T from './vendor/three.module.min.js';

// Bake rigid siblings in joint-local space. Animated group pivots, emissive
// elements and any explicitly articulated meshes keep their own transforms.
// Only merge textured parts when the caller provides their shared atlas.
export function batchRigid(parent, articulated = new Set(), atlas = null) {
  const sets = new Map();
  for(const part of parent.children){
    if(part.isGroup)batchRigid(part,articulated,atlas);
    if(!part.isMesh||articulated.has(part)||part.material.emissive?.getHex())continue;
    if(part.material.map&&part.material.map!==atlas)continue;
    const key=[part.material.type,part.material.map?.id,part.material.roughness,part.material.metalness,part.castShadow,part.receiveShadow].join('/');
    if(!sets.has(key))sets.set(key,[]);
    sets.get(key).push(part);
  }
  for(const parts of sets.values()){
    if(parts.length<2)continue;
    const vertices=[],normals=[],colors=[],indices=[],uv=[];
    for(const part of parts){
      part.updateMatrix();
      const geo=part.geometry.clone().applyMatrix4(part.matrix);
      const {position,normal}=geo.attributes,base=vertices.length/3;
      const c=part.material.color;
      for(let i=0;i<position.count;i++){
        vertices.push(position.getX(i),position.getY(i),position.getZ(i));
        normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
        colors.push(c.r,c.g,c.b);
        if(part.material.map)uv.push(geo.attributes.uv.getX(i),geo.attributes.uv.getY(i));
      }
      for(let i=0;i<(geo.index?.count??position.count);i++)indices.push(base+(geo.index?geo.index.getX(i):i));
      parent.remove(part);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(uv.length)geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);
    const mat=parts[0].material.clone();
    mat.vertexColors=true;mat.color.setScalar(1);
    const batch=new T.Mesh(geo,mat);
    batch.castShadow=parts[0].castShadow;
    batch.receiveShadow=parts[0].receiveShadow;
    parent.add(batch);
  }
  return parent;
}
