import type {Material,Node,NodeMaterial,WebGPURenderer} from 'three/webgpu';
import {uniform} from '../vendor/three.tsl.min.js';

type Library=Pick<WebGPURenderer['library'],'fromMaterial'>;
let library:Library|null=null;
export function setLibrary(value:Library|null){library=value}

// Three's library copies the source material's own parameters (colour,
// textures, maps and blending) onto the matching node material class.
export function node<M extends Material>(base:M):NodeMaterial&M&{emissiveNode?:Node|null}{
  if('isNodeMaterial' in base&&base.isNodeMaterial)return base as NodeMaterial&M;
  const mat=library?.fromMaterial(base);
  if(!mat)throw Error('找不到对应的节点材质 '+base.type);
  // GLSL cache keys do not account for the TSL graph.
  Reflect.deleteProperty(mat,'customProgramCacheKey');
  Reflect.deleteProperty(mat,'onBeforeCompile');
  return mat as NodeMaterial&M;
}

// Preserve the animated parameter objects driven by the WebGL path.
export type Value<V=number>={value:V};
export const live=(ref:Value)=>uniform(ref.value).onRenderUpdate(()=>ref.value);
