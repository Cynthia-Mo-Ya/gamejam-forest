import {basename, resolve} from 'node:path';
import {statSync, writeFileSync, renameSync} from 'node:fs';
import {sceneFormat} from '../play/scene-format.mjs';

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
export async function buildLan(esbuild, assets) {
  const outdir = '.work/lan';
  const {metafile} = await esbuild.build({
    entryPoints:['play/boot.js','tools/lan-scene.mjs'], outdir, bundle:true, splitting:true, metafile:true,
    target:['chrome119','safari15'], format:'esm', platform:'browser', charset:'utf8',
    minify:true, publicPath:'/_lan/', entryNames:'[name]-[hash]', chunkNames:'[name]-[hash]',
    loader:{'.bin':'file'}, legalComments:'eof',
    plugins:[{name:'packed-scene', setup(build) {
      build.onResolve({filter:/^\.\/assets\.js$/}, args => {
        if (args.importer === resolve('play/main.js')) return {path:resolve('tools/lan-assets.mjs')};
      });
      build.onLoad({filter:/package-stage[/\\]scene\.json$/}, async ({path}) => {
        const {readFile} = await import('node:fs/promises');
        return {contents:await readFile(path), loader:'file'};
      });
    }}],
  });
  const outputs = Object.entries(metafile.outputs);
  const output = name => outputs.find(([,data])=>data.entryPoint===name)[0];
  const entry = basename(output('play/boot.js'));
  const preload = outputs.filter(([file])=>/\.(bin|json)$/.test(file)).map(([file])=>basename(file));
  const source = name => !name.startsWith('.work/');
  const loader = output('tools/lan-scene.mjs');
  const scene = {
    format:sceneFormat,loader:basename(loader),
    files:dependencies(metafile.outputs,loader).map(name=>basename(name)),
    sources:[...assets,'tools/scene-cache.mjs','play/restore-scene.js',
      ...dependencies(metafile.inputs,'tools/lan-scene.mjs').filter(source)],
  };
  const inputs = new Set([...Object.keys(metafile.inputs).filter(source),...scene.sources,
    'tools/build-lan.mjs','tools/bundle.mjs','play/assets.js']);
  const sources = Object.fromEntries(Array.from(inputs,name=>[name,statSync(name).mtimeMs]));
  const files = Object.fromEntries(outputs.map(([name,data])=>[basename(name),data.bytes]));
  const manifest = JSON.stringify({entry,preload,sources,files,scene});
  writeFileSync(outdir+'/manifest.tmp',manifest);
  renameSync(outdir+'/manifest.tmp',outdir+'/manifest.json');
  console.log('LAN',outdir,entry);
}
