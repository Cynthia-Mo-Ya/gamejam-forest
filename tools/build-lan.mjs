import {basename, resolve} from 'node:path';
import {statSync, writeFileSync, renameSync} from 'node:fs';

// Publish a manifest last so a rebuild cannot expose a partially written client.
export async function buildLan(esbuild, assets) {
  const outdir = '.work/lan';
  const {metafile} = await esbuild.build({
    entryPoints:['play/boot.js'], outdir, bundle:true, splitting:true, metafile:true,
    target:['chrome119','safari13.1'], format:'esm', platform:'browser', charset:'utf8',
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
  const entry = basename(outputs.find(([,data])=>data.entryPoint==='play/boot.js')[0]);
  const preload = outputs.filter(([file])=>/\.(bin|json)$/.test(file)).map(([file])=>basename(file));
  const inputs = [...Object.keys(metafile.inputs).filter(name=>!name.startsWith('.work/')), ...assets];
  const sources = Object.fromEntries(inputs.map(name=>[name,statSync(name).mtimeMs]));
  const manifest = JSON.stringify({entry,preload,sources});
  writeFileSync(outdir+'/manifest.tmp',manifest);
  renameSync(outdir+'/manifest.tmp',outdir+'/manifest.json');
  console.log('LAN',outdir,entry);
}
