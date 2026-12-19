// Run via package.py. Decode GLB with the same loader as the dev entry at build
// time so the shipped page needs neither a network loader nor a Blob URL.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import esbuild from '../.work/packdeps/node_modules/esbuild/lib/main.js';
import {pathToFileURL} from 'node:url';

const stage = '.work/package-stage';
mkdirSync(stage, {recursive:true});
// Older Node releases treat unmarked vendor .js files as CommonJS.
const loader = `${stage}/loader.mjs`;
esbuild.buildSync({entryPoints:['play/vendor/GLTFLoader.js'], bundle:true,
  platform:'node', format:'esm', outfile:loader});
const {GLTFLoader} = await import(pathToFileURL(resolve(loader)).href);
const glb = readFileSync('scene/valley.glb');
const {scene, animations} = await new GLTFLoader().parseAsync(
  glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
if (animations.length) throw Error('Offline scene must be static');

// Only omit geometry that valley.js and forest.js replace at startup. Preserve
// the original nodes, including parents of hives, and all local transforms.
const replaced = /^(Tree_|Grove_|Understory|Grass_|Flowers_|Wildflowers|Roads_Outer$|Foliage_Hedges$|Terrain_Valley$)/;
const chunks = [];
let offset = 0, material;
function store(attribute) {
  const {array, itemSize, normalized} = attribute;
  if (attribute.isInterleavedBufferAttribute || !(array instanceof Float32Array || array instanceof Uint16Array)) {
    throw Error('Unsupported GLB attribute format');
  }
  const start = offset;
  const pad = (4 - array.byteLength % 4) % 4;
  chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength), Buffer.alloc(pad));
  offset += array.byteLength + pad;
  return [start, array.length, array.BYTES_PER_ELEMENT, itemSize, normalized];
}
function pack(node) {
  const result = {name:node.name, position:node.position.toArray(), quaternion:node.quaternion.toArray(),
    scale:node.scale.toArray(), userData:node.userData, children:node.children.map(pack)};
  if (node.isMesh) {
    material ??= node.material;
    if (material !== node.material || !material.isMeshStandardMaterial || material.map || node.isSkinnedMesh || node.morphTargetInfluences) {
      throw Error('Expected a single untextured static valley material');
    }
    result.attributes = {};
    if (!replaced.test(node.name)) {
      for (const [key, attr] of Object.entries(node.geometry.attributes)) result.attributes[key] = store(attr);
      if (node.geometry.index) result.index = store(node.geometry.index);
    }
  }
  return result;
}
const root = pack(scene);
const {name, side, metalness, roughness, vertexColors, color, emissive} = material.toJSON();
writeFileSync(`${stage}/scene.json`, JSON.stringify({root, material:{name, side, metalness, roughness, vertexColors, color, emissive}}));
writeFileSync(`${stage}/geometry.bin`, Buffer.concat(chunks));

await esbuild.build({
  entryPoints:['play/main.js'], outfile:`${stage}/game.bundle.js`, bundle:true,
  format:'iife', platform:'browser', target:['chrome119','safari13.1'], charset:'utf8',
  minify:true, legalComments:'none', loader:{'.bin':'binary'},
  plugins:[{name:'offline-assets', setup(build) {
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
