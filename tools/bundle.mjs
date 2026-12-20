// Run via package.py. Decode GLB with the same loader as the dev entry at build
// time so the shipped page needs neither a network loader nor a Blob URL.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import esbuild from '../.work/packdeps/node_modules/esbuild/lib/main.js';
import {pathToFileURL} from 'node:url';
import {vehicleFiles} from '../play/vehicle-assets.mjs';
import {faceAssets,studioModel,studioShaders} from '../play/face-assets.mjs';
import {cleanValleyModel} from '../play/valley-model.mjs';
import {packBear,packRig} from './bears/pack.mjs';
import {petCatalog} from '../play/pet-catalog.mjs';
import {packPets} from './pets/pack.mjs';

const stage = '.work/package-stage';
mkdirSync(stage, {recursive:true});
// Older Node releases treat unmarked vendor .js files as CommonJS.
const loader = `${stage}/loader.mjs`;
esbuild.buildSync({stdin:{resolveDir:process.cwd(), contents:
  "export {GLTFLoader} from './play/vendor/GLTFLoader.js'; export {Texture} from './play/vendor/three.module.min.js';"}, bundle:true,
  platform:'node', format:'esm', outfile:loader});
const {GLTFLoader,Texture} = await import(pathToFileURL(resolve(loader)).href);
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
function store(attribute) {
  const {itemSize, normalized} = attribute;
  let array = attribute.array;
  if (attribute.isInterleavedBufferAttribute) {
    const {count, offset, data:{stride}} = attribute;
    const packed = new array.constructor(count*itemSize);
    for(let i=0;i<count;i++)
      for(let j=0;j<itemSize;j++)packed[i*itemSize+j]=array[i*stride+offset+j];
    array=packed;
  }
  if (!(array instanceof Float32Array || array instanceof Uint16Array || array instanceof Uint8Array || array instanceof Uint32Array)) {
    throw Error('Unsupported GLB attribute format');
  }
  const start = offset;
  const pad = (4 - array.byteLength % 4) % 4;
  chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength), Buffer.alloc(pad));
  offset += array.byteLength + pad;
  return [start, array.length, array.BYTES_PER_ELEMENT, itemSize, normalized, array instanceof Uint32Array];
}
function geometryID(geometry) {
  // Repeated wheels share GPU buffers but retain independent pivots.
  if (!geometryIDs.has(geometry)) {
    const data = {attributes:{}};
    for (const [key, attr] of Object.entries(geometry.attributes)) data.attributes[key] = store(attr);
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
writeFileSync(`${stage}/scene.json`, JSON.stringify({root, vehicles, geometries, materials, pets, bear, doudou, tools, studio}));
writeFileSync(`${stage}/geometry.bin`, Buffer.concat(chunks));

if (process.argv.includes('--lan')) {
  const {buildLan} = await import('./build-lan.mjs');
  await buildLan(esbuild, [
    'scene/valley.glb', 'assets/bears/ranger.glb', 'assets/characters/doudou.glb',
    'assets/tools/forestry.glb', studioModel, ...Object.values(studioShaders),
    ...Object.values(vehicleFiles).map(name=>'assets/vehicles/'+name+'.glb'),
    ...petCatalog.map(({id})=>'assets/pets/'+id+'.glb'),
    'tools/bundle.mjs','tools/build-lan.mjs','tools/bears/pack.mjs','tools/pets/pack.mjs','play/valley-model.mjs'
  ]);
} else await esbuild.build({
  entryPoints:['play/main.js'], outfile:`${stage}/game.bundle.js`, bundle:true,
  format:'iife', platform:'browser', target:['chrome119','safari13.1'], charset:'utf8',
  define:{__DEV_EDITOR__:String(process.argv.includes('--editor')),
    __PAPER_URL__:JSON.stringify('data:image/png;base64,'+readFileSync('assets/paper-map.png','base64'))},
  minify:true, legalComments:'none', loader:{'.bin':'binary'},
  plugins:[{name:'offline-assets', setup(build) {
    if (!process.argv.includes('--editor')) {
      build.onLoad({filter:/[/\\]editor[/\\]editor\.js$/}, () => ({
        contents:'export function openEditor(){}'
      }));
    }
    // Only the HTTP build has a room server. Keep the file:// edition
    // self-contained without relaxing the offline network checks.
    build.onLoad({filter:/[/\\]net\.js$/}, () => ({
      contents:'export function createLanNet(){return {connected:false}}'
    }));
    build.onLoad({filter:/face-assets\.mjs$/}, () => {
      const mime={jpg:'image/jpeg',png:'image/png',ttf:'font/ttf',wav:'audio/wav'};
      const embedded=JSON.stringify(faceAssets,(_,path)=>typeof path==='string'
        ? `data:${mime[path.split('.').pop()]};base64,${readFileSync(path).toString('base64')}`
        : path);
      return {contents:`export const faceAssets=${embedded};`};
    });
    build.onResolve({filter:/^\.\/assets\.js$/}, args => {
      if (args.importer === resolve('play/main.js')) return {path:resolve('tools/offline-assets.mjs')};
    });
    // Three creates ordinary HTML elements in the XHTML namespace. The
    // equivalent HTML document API avoids an external-looking namespace URI.
    build.onLoad({filter:/three\.core\.min\.js$/}, ({path}) => ({
      contents:readFileSync(path, 'utf8').replace('document.createElementNS("http://www.w3.org/1999/xhtml",', 'document.createElement(')
    }));
  }}]
});
