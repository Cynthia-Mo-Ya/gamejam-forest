// Run via package.py. Decode GLB with the same loader as the dev entry at build
// time so the shipped page needs neither a network loader nor a Blob URL.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {GLTFLoader} from '../play/vendor/GLTFLoader.js';
import {Texture} from '../play/vendor/three.module.min.js';
import {vehicleFiles} from '../play/data/vehicle-assets.mjs';
import {studioModel,studioShaders} from '../play/data/face-assets.mjs';
import {cleanValleyModel} from '../play/data/valley-model.mjs';
import {sceneFormat} from '../play/data/scene-format.mjs';
import {packBear,packRig} from './bears/pack.mjs';
import {packPets} from './pets/pack.mjs';

const stage = process.argv[2]||'.work/package-stage';
mkdirSync(stage, {recursive:true});
// Keep rigid mesh textures embedded without requiring a DOM at build time.
const images=new Map();
async function readScene(path) {
  const loader=new GLTFLoader().register(parser=>({
    name:'EmbeddedTexture',
    async loadTexture(index){
      const {textures,images:source}=parser.json;
      const {mimeType,bufferView}=source[textures[index].source];
      const data=await parser.getDependency('bufferView',bufferView);
      const map=new Texture();
      images.set(map,'data:'+mimeType+';base64,'+Buffer.from(data).toString('base64'));
      return map;
    }
  }));
  const glb = readFileSync(path);
  const {scene, animations} = await loader.parseAsync(
    glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
  if (animations.length) throw Error(`Expected rigid GLB without animations: ${path}`);
  return scene;
}

// Only omit geometry that valley.js and forest.js replace at startup. Preserve
// the original nodes and all local transforms.
const replaced = /^(Tree_|Grove_|Understory|Grass_|Flowers_|Wildflowers|Roads_Outer$|Foliage_Hedges$|Terrain_Valley$)/;
const chunks = [], geometries = [], materials = [];
const geometryIDs = new Map(), materialIDs = new Map();
let offset = 0;
function typeCode(array) {
  if (array instanceof Float32Array) return 'f';
  if (array instanceof Uint32Array) return 'U';
  if (array instanceof Uint16Array) return 'u';
  if (array instanceof Int16Array) return 'i';
  if (array instanceof Uint8Array) return 'b';
  if (array instanceof Int8Array) return 's';
  throw Error('Unsupported GLB attribute format');
}
function quantize(array, itemSize, normalized, name) {
  if (name === 'normal' && array instanceof Float32Array && itemSize === 3) {
    let safe = true;
    for (let i = 0; i < array.length; i++) if (Math.abs(array[i]) > 1.05 || !Number.isFinite(array[i])) { safe = false; break; }
    if (safe) {
      const out = new Int16Array(array.length);
      for (let i = 0; i < array.length; i++) out[i] = Math.max(-32767, Math.min(32767, Math.round(array[i] * 32767)));
      return [out, true];
    }
  }
  if (name === 'skinWeight' && array instanceof Float32Array && itemSize === 4) {
    const out = new Uint8Array(array.length);
    for (let i = 0; i < array.length; i += 4) {
      let sum = 0;
      for (let j = 0; j < 4; j++) sum += Math.max(0, array[i + j]);
      const scale = sum > 0 ? 255 / sum : 0;
      let total = 0, largest = 0, maxVal = -1;
      for (let j = 0; j < 4; j++) {
        const w = Math.max(0, array[i + j]);
        if (w > maxVal) { maxVal = w; largest = j; }
        const q = Math.max(0, Math.min(255, Math.round(w * scale)));
        out[i + j] = q;
        total += q;
      }
      if (sum > 0 && total !== 255) out[i + largest] = Math.max(0, Math.min(255, out[i + largest] + (255 - total)));
    }
    return [out, true];
  }
  // Editor paint partitions use exact vertex colours as persistent identifiers.
  return [array, normalized];
}
function store(attribute, name) {
  let {itemSize, normalized} = attribute;
  let array = attribute.array;
  if (attribute.isInterleavedBufferAttribute) {
    const {count, offset, data:{stride}} = attribute;
    const packed = new array.constructor(count*itemSize);
    for(let i=0;i<count;i++)
      for(let j=0;j<itemSize;j++)packed[i*itemSize+j]=array[i*stride+offset+j];
    array=packed;
  }
  [array, normalized] = quantize(array, itemSize, normalized, name);
  const code = typeCode(array);
  const start = offset;
  const pad = (4 - array.byteLength % 4) % 4;
  chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength), Buffer.alloc(pad));
  offset += array.byteLength + pad;
  return [start, array.length, code, itemSize, normalized];
}
function geometryID(geometry) {
  // Repeated wheels share GPU buffers but retain independent pivots.
  if (!geometryIDs.has(geometry)) {
    const data = {attributes:{}};
    for (const [key, attr] of Object.entries(geometry.attributes)) data.attributes[key] = store(attr, key);
    if (geometry.index) data.index = store(geometry.index);
    geometryIDs.set(geometry, geometries.push(data) - 1);
  }
  return geometryIDs.get(geometry);
}
function materialID(material) {
  if (!materialIDs.has(material)) {
    const {name, side, metalness, roughness, vertexColors, color, emissive, transparent, opacity, depthWrite} = material.toJSON();
    const image=images.get(material.map);
    materialIDs.set(material, materials.push({name, side, metalness, roughness, vertexColors, color, emissive, transparent, opacity, depthWrite, image}) - 1);
  }
  return materialIDs.get(material);
}
function pack(node, valley) {
  const result = {name:node.name, position:node.position.toArray(), quaternion:node.quaternion.toArray(),
    scale:node.scale.toArray(), userData:node.userData,
    children:node.children.map(child => pack(child, valley))};
  if (node.isMesh) {
    if (!node.material.isMeshStandardMaterial || (node.material.map && !images.has(node.material.map)) || node.isSkinnedMesh || node.morphTargetInfluences) {
      throw Error(`Unsupported rigid mesh or texture: ${node.name}`);
    }
    result.material = materialID(node.material);
    if (!valley || !replaced.test(node.name)) result.geometry = geometryID(node.geometry);
  }
  return result;
}
const root = pack(cleanValleyModel(await readScene('scene/valley.glb')), true);
const vehicles = {};
for (const [level, name] of Object.entries(vehicleFiles)) {
  vehicles[level] = pack(await readScene(`assets/vehicles/${name}.glb`), false);
}
const rigOptions={GLTFLoader,Texture,geometryID,store};
const pets=await packPets(rigOptions);
const bear=await packBear('assets/bears/ranger.glb',rigOptions);
const doudou=await packRig('assets/characters/doudou.glb',rigOptions);
const tools=pack(await readScene('assets/tools/forestry.glb'),false);
const bean=(await readScene(studioModel)).getObjectByProperty('isMesh',true);
const studio={geometry:geometryID(bean.geometry),shaders:Object.fromEntries(
  Object.entries(studioShaders).map(([name,path])=>[name,readFileSync(path,'utf8')]))};
writeFileSync(`${stage}/scene.json`, JSON.stringify({format:sceneFormat, root, vehicles, geometries, materials, pets, bear, doudou, tools, studio}));
writeFileSync(`${stage}/geometry.bin`, gzipSync(Buffer.concat(chunks),{level:9}));
