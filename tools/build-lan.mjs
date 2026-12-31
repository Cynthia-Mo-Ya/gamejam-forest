import {basename, resolve} from 'node:path';
import {statSync, writeFileSync, renameSync} from 'node:fs';
import {buildCache} from './build-cache.mjs';
import {sceneFormat} from '../packages/core/scene-format.ts';

// esbuild may move a shared decompressor into a separate chunk. Follow
// imports so a missing chunk or a changed loader also invalidates the scene.
function dependencies(graph,entry){
  const names=new Set([entry]);
  for(const name of names){
    for(const item of graph[name].imports)if(!item.external)names.add(item.path);
  }
  return [...names];
}

// Publish a manifest last so a rebuild cannot expose a partially written client.
export async function buildLan(esbuild, assets, worker) {
  const outdir = '.work/lan';
  const script = worker.outputFiles[0], workerName = basename(script.path);
  const solo=await esbuild.build({
    entryPoints:['play/runtime/solo-worker.ts'],outdir,bundle:true,metafile:true,
    format:'esm',target:['chrome119','safari15'],minify:true,entryNames:'[name]-[hash]',
    define:{__DEV_TOOLS__:'false'},
    plugins:[{name:'simulation-math',setup(build){
      build.onResolve({filter:/three\.module\.min\.js$/},()=>({path:resolve('node_modules/three/src/Three.js')}));
    }}]
  });
  const [soloPath]=Object.keys(solo.metafile.outputs);
  const {metafile} = await esbuild.build({
    entryPoints:['play/boot.ts','play/data/lan-scene.ts'], outdir, bundle:true, splitting:true, metafile:true,
    target:['chrome119','safari15'], format:'esm', platform:'browser', charset:'utf8',
    minify:true, publicPath:'/_lan/', entryNames:'[name]-[hash]', chunkNames:'[name]-[hash]',
    define:{__DEV_TOOLS__:'false',__SOLO_WORKER_URL__:JSON.stringify('/_lan/'+basename(soloPath)),__STARTUP_WORKER_URL__:JSON.stringify('/_lan/'+workerName)},
    alias:{'@scene/metadata-url':'./.work/package-stage/scene.json','@scene/geometry-url':'./.work/package-stage/geometry.bin'},
    loader:{'.bin':'file'}, legalComments:'eof',
    plugins:[{name:'packed-scene', setup(build) {
      build.onResolve({filter:/^\.\/assets\.ts$/}, args => {
        if (args.importer === resolve('play/boot.ts')) return {path:resolve('play/data/lan-assets.ts')};
      });
      build.onLoad({filter:/package-stage[/\\]scene\.json$/}, async ({path}) => {
        const {readFile} = await import('node:fs/promises');
        return {contents:await readFile(path), loader:'file'};
      });
    }}],
  });
  const outputs = Object.entries(metafile.outputs);
  if([...outputs,...Object.entries(solo.metafile.outputs)].some(([,out])=>out.inputs['play/dev-tools.ts']?.bytesInOutput ||
      out.inputs['packages/simulation/dev-commands.ts']?.bytesInOutput)){
    throw Error('Unexpected developer tools in player build');
  }
  const output = name => outputs.find(([,data])=>data.entryPoint===name)[0];
  const entry = basename(output('play/boot.ts'));
  const preload = outputs.filter(([file])=>/\.(bin|json)$/.test(file)).map(([file])=>basename(file));
  const source = name => !name.startsWith('.work/');
  const loader = output('play/data/lan-scene.ts');
  const scene = {
    format:sceneFormat,loader:basename(loader),
    files:dependencies(metafile.outputs,loader).map(name=>basename(name)),
    sources:[...assets,'tools/scene-cache.mjs','play/data/restore-scene.ts',
      ...dependencies(metafile.inputs,'play/data/lan-scene.ts').filter(source)],
  };
  const inputs = new Set([...Object.keys(metafile.inputs).filter(source),...Object.keys(solo.metafile.inputs).filter(source),...scene.sources,
    ...Object.keys(worker.metafile.inputs).filter(name=>name.startsWith('play/')),
    'tools/build-lan.mjs','tools/bundle.mjs','play/assets.ts','package.json']);
  const files = Object.fromEntries(outputs.map(([name,data])=>[basename(name),data.bytes]));
  files[basename(soloPath)]=solo.metafile.outputs[soloPath].bytes;
  writeFileSync(resolve(outdir,workerName),script.contents);
  files[workerName]=script.contents.byteLength;
  const {dependencies:resources,version,paths}=await buildCache(esbuild,outdir,files);
  for (const resource of resources) inputs.add(resource);
  files['valley-sw.js']=statSync(resolve(outdir,'valley-sw.js')).size;
  const sources = Object.fromEntries(Array.from(inputs,name=>[name,statSync(name).mtimeMs]));
  const manifest = JSON.stringify({version,audience:'player',entry,preload,sources,files,scene,paths});
  writeFileSync(outdir+'/manifest.tmp',manifest);
  renameSync(outdir+'/manifest.tmp',outdir+'/manifest.json');
  console.log('LAN',outdir,entry);
}
