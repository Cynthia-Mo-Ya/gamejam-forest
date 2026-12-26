import type {GameAssets,PackedScene,SourceMap,RigidNode,PackedRig,Attribute,Rig} from './scene-types.ts';
import * as T from '../vendor/three.module.min.js';
import {sceneFormat} from '../../packages/core/scene-format.ts';

// Typed views reference one 4-byte-aligned buffer. Positions, UVs, indices and
// animation tracks and vertex colours stay lossless. Only normals and skin weights are quantized.
const viewTypes={f:Float32Array,U:Uint32Array,u:Uint16Array,i:Int16Array,b:Uint8Array,s:Int8Array};
function attribute(bytes:Uint8Array<ArrayBuffer>,[offset, length, code, size, normalized]:Attribute) {
  const Type = viewTypes[code];
  if(!Type)throw Error('Unsupported geometry attribute type: '+code);
  return new T.BufferAttribute(new Type(bytes.buffer, bytes.byteOffset + offset, length), size, normalized);
}

async function restoreTexture(image:string){
  const bitmap=new Image();
  await new Promise<void>((done,fail)=>{
    bitmap.onload=()=>done();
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

function restoreRig({nodes,clips}:PackedRig,geometries:T.BufferGeometry[],bytes:Uint8Array<ArrayBuffer>,map:T.Texture|null=null):Rig{
  const objects=nodes.map((data):T.Object3D=>{
    let o:T.Object3D;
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
      const skin=objects[i];
      if(!(skin instanceof T.SkinnedMesh))throw Error('骨骼绑定缺少蒙皮模型');
      const bones=data.joints.map(k=>{
        const bone=objects[k];
        if(!(bone instanceof T.Bone))throw Error('骨骼引用不正确');
        return bone;
      });
      const inverses=data.inverses.map(a=>new T.Matrix4().fromArray(a));
      skin.bind(new T.Skeleton(bones,inverses),new T.Matrix4().fromArray(data.bind));
    }
  });
  objects[0].updateMatrixWorld(true);
  const animations=clips.map(({name,duration,tracks})=>new T.AnimationClip(name,duration,
    tracks.map(([target,type,times,values,interpolation])=>{
      const Track=type==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack;
      return new Track(target,attribute(bytes,times).array,attribute(bytes,values).array,interpolation);
    })));
  return {scene:objects[0],animations};
}

export async function restoreScene(layout:SourceMap,scene:PackedScene,bytes:Uint8Array<ArrayBuffer>):Promise<GameAssets> {
  if(scene.format!==sceneFormat)throw Error('场景包版本不匹配，请重新构建');
  const [[coat,...petCoats],materials] = await Promise.all([
    Promise.all([scene.bear,...Object.values(scene.pets)].map(p=>restoreTexture(p.image))),
    Promise.all(scene.materials.map(async ({image,...spec})=>{
      const material=new T.MeshStandardMaterial(spec);
      if(image)material.map=await restoreTexture(image);
      return material;
    }))
  ]);
  const geometries = scene.geometries.map(data => {
    const geometry = new T.BufferGeometry();
    for (const [key, spec] of Object.entries(data.attributes)) geometry.setAttribute(key, attribute(bytes,spec));
    if (data.index) geometry.setIndex(attribute(bytes,data.index));
    return geometry;
  });
  function restore(data:RigidNode):T.Object3D {
    const node = data.material === undefined ? new T.Group()
      : new T.Mesh(data.geometry===undefined?undefined:geometries[data.geometry], materials[data.material]);
    node.name = data.name;
    node.userData = data.userData;
    node.position.fromArray(data.position);
    node.quaternion.fromArray(data.quaternion);
    node.scale.fromArray(data.scale);
    for (const child of data.children) node.add(restore(child));
    return node;
  }
  const vehicles:GameAssets['vehicles'] = {};
  for (const [level, data] of Object.entries(scene.vehicles)) vehicles[level] = restore(data);
  const pets=Object.fromEntries(Object.entries(scene.pets).map(([id,pet],i)=>
    [id,restoreRig(pet,geometries,bytes,petCoats[i])]));
  const bear=restoreRig(scene.bear,geometries,bytes,coat);
  const doudou=restoreRig(scene.doudou,geometries,bytes);
  const studio={geometry:geometries[scene.studio.geometry],shaders:scene.studio.shaders};
  return {layout, model:restore(scene.root), vehicles, pets, bear, doudou, tools:restore(scene.tools),studio};
}
