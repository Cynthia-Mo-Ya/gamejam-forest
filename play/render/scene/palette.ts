import {Color, Vector4, Float32BufferAttribute, MathUtils} from '../../vendor/three.module.min.js';
import {buildingRegions} from './building-regions.ts';

import {isSurface,type Surface} from '../model.ts';
import type {BufferAttribute,InterleavedBufferAttribute,Material,Object3D,Texture} from 'three';
import type {ScenePaint} from '../../../packages/world/layout.ts';

type Swatch={rgb:Color;mix:number;mean:number};
type Pigment=Material&{color:Color;map?:Texture|null};
type Attribute=BufferAttribute|InterleavedBufferAttribute;
type Colored=Surface<Pigment>;
type Classify=(mesh:Colored)=>(vertex:number,color:Color)=>string;
type Target={id:string; category:string; object:Pick<Object3D,'userData'|'traverse'>};
interface Sample {color:Color;count:number;mean:number}
interface Part {mesh:Colored;source:Attribute|null;regions:string[]}
function colored(node:Object3D):node is Colored{
  return isSurface(node)&&'color' in node.material&&node.material.color instanceof Color;
}

const classifyBuilding = buildingRegions(hex => new Color(hex));
const luminance = (color:Color) => .2126*color.r + .7152*color.g + .0722*color.b;
const sample = ():Sample => ({color:new Color(0), count:0, mean:0});
function collect(total:Sample, rgb:Color) {
  total.color.add(rgb);
  total.count++;
}

// Read the unmodified colours once. A regional coat and an overall coat
// each use their own mean, weighted by the number of vertices in the mesh.
export function analyzeColors(object:Target['object'], classify:Classify) {
  const averages:Record<string,Sample> = {all:sample()}, parts:Part[] = [];
  const rgb = new Color();
  object.traverse(mesh => {
    if (!colored(mesh)) return;
    const {geometry, material} = mesh;
    if (material.transparent && !material.depthWrite && material.opacity < .8) return;
    const source = material.vertexColors ? geometry.getAttribute('color') ?? null : null;
    const regions = new Array<string>(source?.count || 1);
    const regionAt = classify(mesh);
    for (let i=0; i<regions.length; i++) {
      if (source) rgb.fromBufferAttribute(source,i);
      else rgb.copy(material.color);
      const key = regionAt(i,rgb);
      if (source) rgb.multiply(material.color);
      if (key) collect(averages[key] ??= sample(),rgb);
      collect(averages.all,rgb);
      regions[i] = key || 'all';
    }
    parts.push({mesh, source, regions});
  });
  for (const value of Object.values(averages)) {
    if (value.count) value.color.multiplyScalar(1 / value.count);
    value.mean = Math.max(.001, luminance(value.color));
  }
  return {averages,parts};
}

function writableColors(mesh:Colored, source:Attribute|null) {
  const original = mesh.material;
  mesh.material = original.clone();
  mesh.material.onBeforeCompile = original.onBeforeCompile;
  mesh.material.customProgramCacheKey = original.customProgramCacheKey;
  if (!source) return;
  mesh.material.color.set(0xffffff);
  const local = mesh.geometry.clone();
  mesh.geometry = local;
  if (source.itemSize === 3 && !(source.array instanceof Float32Array)) {
    local.setAttribute('color', new Float32BufferAttribute(new Float32Array(source.count * 3), 3));
  }
  return local.getAttribute('color');
}

// The pet shop displays skinned animals under the same roof. Keep the
// texture's original lighting instead of tinting their entire material.
function tintCoat(material:Pigment, original:Pigment, {rgb,mix}:Swatch) {
  const coatTint = {value:new Vector4(rgb.r,rgb.g,rgb.b,mix)};
  material.customProgramCacheKey = () => original.customProgramCacheKey() + '|coat-tint';
  material.onBeforeCompile = function(shader, renderer) {
    original.onBeforeCompile.call(this,shader,renderer);
    shader.uniforms.coatTint = coatTint;
    shader.fragmentShader = 'uniform vec4 coatTint;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
        float valueY = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        vec3 tinted = coatTint.rgb * min(1.35, 2.1 * sqrt(max(0., valueY)));
        diffuseColor.rgb = mix(diffuseColor.rgb,tinted,coatTint.a);
      `);
  };
}

// Bake only the meshes with a published colour override. Other instances
// continue to share their original material and vertex buffers.
export function paint({id, category, object}:Target, colors?:ScenePaint) {
  if (!colors) return;
  const near = object.userData.near;
  const {averages,parts} = analyzeColors(object,mesh => {
    if (near) return () => mesh === near.children[0] ? 'bark' : 'leaves';
    if (category === '建筑') return classifyBuilding(id,mesh);
    return () => '';
  });
  const coats = new Map<string,Swatch>();
  for (const [name, value] of Object.entries(colors)) {
    if(!value)continue;
    const {tint,mix}=value;
    if (mix>0 && Object.hasOwn(averages,name)) {
      coats.set(name, {rgb:new Color(tint), mix:mix/100, mean:averages[name].mean});
    }
  }
  const overall = coats.get('all');
  const base = new Color(), shade = new Color();
  for (const {mesh,source,regions} of parts) {
    if (!overall && !regions.some(key=>coats.has(key))) continue;
    const original = mesh.material, tint = original.color;
    const target = writableColors(mesh,source);
    if ('isSkinnedMesh' in mesh && mesh.isSkinnedMesh && original.map && !source) {
      tintCoat(mesh.material,original,(coats.get(regions[0]) ?? overall)!);
      continue;
    }
    for (let i=0; i<regions.length; i++) {
      if (source) base.fromBufferAttribute(source,i).multiply(tint);
      else base.copy(tint);
      const coat = coats.get(regions[i]) ?? overall;
      if (coat) {
        const tone = MathUtils.clamp(.14 + .86 * luminance(base) / coat.mean,.08,1.75);
        base.lerp(shade.copy(coat.rgb).multiplyScalar(tone),coat.mix);
      }
      if (target) target.setXYZ(i,base.r,base.g,base.b);
      else mesh.material.color.copy(base);
    }
    if (target) target.needsUpdate = true;
  }
}
