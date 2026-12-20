import * as T from '../play/vendor/three.module.min.js';
import layout from '../design/layout.json';
import scene from '../.work/package-stage/scene.json';
import bytes from '../.work/package-stage/geometry.bin';

// Typed views reference one embedded buffer. No vertex/color quantization.
function attribute([offset, length, width, size, normalized, uint32]) {
  const Type = uint32 ? Uint32Array : width===4 ? Float32Array : width===2 ? Uint16Array : Uint8Array;
  return new T.BufferAttribute(new Type(bytes.buffer, bytes.byteOffset + offset, length), size, normalized);
}

async function restoreTexture(image){
  const bitmap=new Image();
  await new Promise((done,fail)=>{
    bitmap.onload=done;
    bitmap.onerror=()=>fail(new Error('Cannot decode embedded texture'));
    bitmap.src=image;
  });
  const map=new T.Texture(bitmap);
  map.colorSpace=T.SRGBColorSpace;
  map.flipY=false;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

function restoreRig({nodes,clips},geometries,map=null){
  const objects=nodes.map(data=>{
    let o;
    if(data.paint){
      const {color,specularColor,...params}=data.paint;
      const material=specularColor
        ? new T.MeshPhysicalMaterial({...params,specularColor:new T.Color().fromArray(specularColor)})
        : new T.MeshStandardMaterial(params);
      material.color.fromArray(color);
      if(data.coat)material.map=map;
      o=new T.SkinnedMesh(geometries[data.geometry],material);
    }else o=data.bone?new T.Bone():new T.Group();
    o.name=data.name;
    o.position.fromArray(data.position);
    o.quaternion.fromArray(data.quaternion);
    o.scale.fromArray(data.scale);
    return o;
  });
  nodes.forEach((data,i)=>{
    for(const child of data.children)objects[i].add(objects[child]);
    if(data.joints){
      const bones=data.joints.map(k=>objects[k]);
      const inverses=data.inverses.map(a=>new T.Matrix4().fromArray(a));
      objects[i].bind(new T.Skeleton(bones,inverses),new T.Matrix4().fromArray(data.bind));
    }
  });
  objects[0].updateMatrixWorld(true);
  const animations=clips.map(({name,duration,tracks})=>new T.AnimationClip(name,duration,
    tracks.map(([target,type,times,values,interpolation])=>{
      const Track=type==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack;
      return new Track(target,attribute(times).array,attribute(values).array,interpolation);
    })));
  return {scene:objects[0],animations};
}

export async function loadAssets() {
  const materials = await Promise.all(scene.materials.map(async ({image,...spec})=>{
    const material=new T.MeshStandardMaterial(spec);
    if(image)material.map=await restoreTexture(image);
    return material;
  }));
  const geometries = scene.geometries.map(data => {
    const geometry = new T.BufferGeometry();
    for (const [key, spec] of Object.entries(data.attributes)) geometry.setAttribute(key, attribute(spec));
    if (data.index) geometry.setIndex(attribute(data.index));
    return geometry;
  });
  function restore(data) {
    const node = data.material === undefined ? new T.Group()
      : new T.Mesh(geometries[data.geometry], materials[data.material]);
    node.name = data.name;
    node.userData = data.userData;
    node.position.fromArray(data.position);
    node.quaternion.fromArray(data.quaternion);
    node.scale.fromArray(data.scale);
    for (const child of data.children) node.add(restore(child));
    return node;
  }
  const vehicles = {};
  for (const [level, data] of Object.entries(scene.vehicles)) vehicles[level] = restore(data);
  const pets=Object.fromEntries(await Promise.all(Object.entries(scene.pets).map(async ([id,pet])=>
    [id,restoreRig(pet,geometries,await restoreTexture(pet.image))])));
  const bear=restoreRig(scene.bear,geometries,await restoreTexture(scene.bear.image));
  const doudou=restoreRig(scene.doudou,geometries);
  const studio={geometry:geometries[scene.studio.geometry],shaders:scene.studio.shaders};
  return {layout, model:restore(scene.root), vehicles, pets, bear, doudou, tools:restore(scene.tools),studio};
}
