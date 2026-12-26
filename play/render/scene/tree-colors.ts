import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';

import type {ScenePaint} from '../../../packages/world/layout.ts';
import type {TreePart,TreeBatch} from '../forest/tree-batch.ts';

export interface Dye{
  original:T.Color;mean:number;pigment:T.Color;mix:number;
  geometry?:T.BufferGeometry;
}

// Match the scene palette's linear-light, vertex-weighted averages. Each species
// has one source mesh. Only the seeded leaf tint varies between trees.
const luminance=(c:T.Color)=>.2126*c.r+.7152*c.g+.0722*c.b;
const white=new T.Color();
function colorSum(part:TreePart){
  const {color}=part.view.geometry.attributes;
  const sum=new T.Color(0),sample=new T.Color();
  for(let i=0;i<color.count;i++)sum.add(sample.fromBufferAttribute(color,i));
  return {sum,count:color.count};
}

export function treePaint(parts:TreePart[],tint:T.Color,colors:ScenePaint){
  const [wood,leaves]=parts;
  const bark=wood.colors??=colorSum(wood),crown=leaves.colors??=colorSum(leaves);
  const woodLight=luminance(bark.sum),leafLight=luminance(crown.sum.clone().multiply(tint));
  const overall=(woodLight+leafLight)/(bark.count+crown.count);
  function part(key:string,original:T.Color,mean:number):Dye|null{
    const own=(colors[key]?.mix??0)>0;
    const coat=own?colors[key]:colors.all;
    if(!coat||coat.mix<=0)return null;
    return {original,mean:Math.max(.001,own?mean:overall),pigment:new T.Color(coat.tint),mix:coat.mix/100};
  }
  return [part('bark',white,woodLight/bark.count),part('leaves',tint,leafLight/crown.count)];
}

// Share the original vertex/index buffers. A batch needs just two extra
// instance attributes, and a notched tree needs just its own colour buffer.
function sharedGeometry(source:T.BufferGeometry){
  const geometry=new T.BufferGeometry();
  geometry.setIndex(source.index);
  for(const key in source.attributes)geometry.setAttribute(key,source.attributes[key]);
  geometry.boundingBox=source.boundingBox;
  geometry.boundingSphere=source.boundingSphere;
  geometry.userData=source.userData;
  return geometry;
}

// Cut previews, notches, stumps and fading crowns use regular meshes. Bake
// the same dye only on demand so their own shaders can use vertex colours.
export function treeGeometry(part:TreePart,dye?:Dye|null,preview=false){
  const source=part.view.geometry;
  if(!dye)return source;
  if(dye.geometry)return dye.geometry;
  // Identical bark and copied crowns share the baked result. Keep the
  // original floating-point tint in the key so seeded variations survive.
  const key=[...dye.original.toArray(),dye.mean,...dye.pigment.toArray(),dye.mix].join(',');
  if(part.baked?.has(key))return dye.geometry=part.baked.get(key)!;
  // During wind-up, keep only CPU buffers for this action. A real near
  // mesh adopts the same geometry. Cancellation drops the temporary map.
  const geometry=part.preview?.get(key)??bakeColors(source,dye);
  if(preview){
    (part.preview??=new Map()).set(key,geometry);
    return geometry;
  }
  (part.baked??=new Map()).set(key,geometry);
  return dye.geometry=geometry;
}

function bakeColors(source:T.BufferGeometry,dye:Dye){
  const geometry=sharedGeometry(source),color=source.attributes.color.clone();
  const base=new T.Color(),painted=new T.Color();
  for(let i=0;i<color.count;i++){
    base.fromBufferAttribute(color,i).multiply(dye.original);
    const shade=T.MathUtils.clamp(.14+.86*luminance(base)/dye.mean,.08,1.75);
    base.lerp(painted.copy(dye.pigment).multiplyScalar(shade),dye.mix);
    color.setXYZ(i,base.r,base.g,base.b);
  }
  geometry.setAttribute('color',color);
  return geometry;
}

function paintedMaterial(source:T.MeshLambertMaterial):T.MeshLambertMaterial{
  const material=source.clone();
  if(effects)return effects.paintedTree(material);
  const cacheKey=source.customProgramCacheKey(),compile=source.onBeforeCompile;
  material.customProgramCacheKey=()=>cacheKey+'|painted-tree';
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.vertexShader='attribute vec4 treeTint,treeDye;\n'+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      vec3 basePaint=vColor.rgb*treeTint.rgb;
      float tone=dot(basePaint,vec3(.2126,.7152,.0722))/treeTint.a;
      vColor.rgb=mix(basePaint,treeDye.rgb*clamp(.14+.86*tone,.08,1.75),treeDye.a);
    `);
  };
  return material;
}

// Keep the plain source materials available for the menu, harvest and
// shadow passes. Each LOD packs a different subset of the visible trees.
export function paintedBatches(part:TreePart,views:TreeBatch[]){
  const material=paintedMaterial(part.view.material);
  function batch(source:TreeBatch){
    const capacity=source.instanceMatrix.count,geometry=sharedGeometry(source.geometry);
    for(const key of ['treeTint','treeDye']){
      // Leave colour attributes versioned. DynamicDrawUsage forces the TSL
      // renderer to re-upload even when the visible slots are unchanged.
      geometry.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4));
    }
    const mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.name=source.name+'_painted';
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    source.parent!.add(mesh);
    views.push(mesh);
    return mesh;
  }
  return {view:batch(part.view),far:batch(part.far)};
}
