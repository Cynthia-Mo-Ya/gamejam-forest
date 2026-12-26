// Asset conversion is shared by npm run dev and the single-file release.
// Hash the inputs (including the packers) so a branch switch, an edited
// GLB or a tool update invalidates the cache, even with preserved mtimes.
import {createHash} from 'node:crypto';
import {existsSync,globSync,readFileSync,writeFileSync,statSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);

const sources=[
  'package-lock.json','tools/pack-scene.mjs','tools/{pets,bears}/pack.mjs',
  'play/data/{vehicle-assets,face-assets,valley-model}.ts','packages/core/scene-format.ts','packages/gameplay/pet-catalog.ts',
  'content/pets.json','packages/gameplay/content-check.ts',
  'play/vendor/{GLTFLoader,BufferGeometryUtils,SkeletonUtils,three.core.min,three.module.min}.js',
  'scene/valley.glb','assets/{pets,vehicles,tools,characters}/*.glb','assets/bears/ranger.glb',
  'DoudouFace/assets/doudou.glb','DoudouFace/{ui,model}/*.gdshader*'
];

export const sceneInputs=()=>globSync(sources).sort();

let revision;
export async function prepareScene(stage){
  const paths=sceneInputs();
  const times=paths.map(path=>{
    const {size,mtimeMs,ctimeMs}=statSync(path);
    return path+':'+size+':'+mtimeMs+':'+ctimeMs;
  }).join('\n');
  const cache=stage+'/inputs';
  const exists=existsSync(cache)&&existsSync(stage+'/scene.json')&&existsSync(stage+'/geometry.bin');
  if(exists&&revision===stage+times)return;
  const hash=createHash('sha256');
  for(const file of paths)hash.update(file+'\0').update(readFileSync(file));
  const digest=hash.digest('hex');
  if(!exists||readFileSync(cache,'utf8')!==digest){
    await run(process.execPath,['tools/pack-scene.mjs',stage]);
    writeFileSync(cache,digest);
  }
  revision=stage+times;
}
