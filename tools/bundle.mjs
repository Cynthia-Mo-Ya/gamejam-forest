import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import esbuild from 'esbuild';
import {faceAssets} from '../play/data/face-assets.mjs';
import {prepareScene,sceneInputs} from './scene-cache.mjs';

const space=process.argv.includes('--douyin');
// esbuild cannot lower destructuring, which the embedded JS runtime parses
// natively. Lower newer syntax in both the startup worker and the main IIFE.
const syntax={target:['chrome119',space?'safari13.4':'safari15'],supported:space?{destructuring:true}:undefined};
const stage='.work/package-stage';
await prepareScene(stage);
const worker=await esbuild.build({
  entryPoints:['play/startup-worker.js'],bundle:true,write:false,metafile:true,
  outdir:stage,entryNames:'[name]-[hash]',format:'iife',
  minify:true,legalComments:'none',...syntax,
  plugins:[{name:'worker-math',setup(build){
    build.onResolve({filter:/three\.module\.min\.js$/},()=>({path:resolve('node_modules/three/src/Three.js')}));
  }}]
});
if(process.argv.includes('--lan')){
  const {buildLan}=await import('./build-lan.mjs');
  await buildLan(esbuild,sceneInputs(),worker);
}else await buildOffline(process.argv.includes('--editor'));

async function buildOffline(editor){
  writeFileSync(`${stage}/rapier.bin`,gzipSync(readFileSync('play/vendor/rapier.wasm'),{level:9}));
  const {metafile}=await esbuild.build({
    metafile:true,entryPoints:[space?'抖音版/src/entry.js':'play/boot.js'],
    outfile:`${stage}/${space?'douyin':'game'}.bundle.js`, inject:space?['抖音版/src/has-own.js']:[], bundle:true,
    format:'iife', platform:'browser', ...syntax, charset:'utf8',
    define:{__DOUYIN__:String(space),__DEV_TOOLS__:'false',__DEV_EDITOR__:String(editor),
      __STARTUP_WORKER__:JSON.stringify(worker.outputFiles[0].text),
      __LIVE_OPENING__:String(!editor&&!process.argv.includes('--playtest')),
      __PAPER_URL__:JSON.stringify('data:image/png;base64,'+readFileSync('assets/paper-map.png','base64'))},
    minify:true, legalComments:'none', loader:{'.bin':'binary','.ttf':'binary'},
    plugins:[{name:'offline-assets', setup(build) {
      // The injected compatibility import would otherwise leave a module
      // initializer in the output even with all photo controls compiled out.
      if(space)build.onResolve({filter:/^\.\/photo\.js$/},()=>({path:resolve('play/ui/photo.js'),sideEffects:false}));
      // Never open a URL from a file:// game. The WASM image is inflated
      // lazily, only when this backend is selected.
      build.onLoad({filter:/[/\\]rapier-bytes\.js$/},()=>({
        resolveDir:resolve('tools'),
        contents:`import packed from '../.work/package-stage/rapier.bin';
          import {unpack} from './unpack.mjs';
          export const rapierBytes=()=>unpack(packed);`
      }));
      build.onLoad({filter:/face-assets\.mjs$/}, () => {
        const mime={jpg:'image/jpeg',png:'image/png',wav:'audio/wav'};
        const {font,...art}=faceAssets;
        const embedded=JSON.stringify(art,(_,path)=>typeof path==='string'
          ? `data:${mime[path.split('.').pop()]};base64,${readFileSync(path).toString('base64')}`
          : path);
        return {resolveDir:process.cwd(),contents:`import font from ${JSON.stringify(font)};
          export const faceAssets={...${embedded},font};`};
      });
      build.onResolve({filter:/^\.\/assets\.js$/}, args => {
        if (args.importer === resolve('play/boot.js')) return {path:resolve('tools/offline-assets.mjs')};
      });
      // Three creates ordinary HTML elements in the XHTML namespace. The
      // equivalent HTML document API avoids an external-looking namespace URI.
      build.onLoad({filter:/three\.core\.min\.js$/}, ({path}) => ({
        contents:readFileSync(path, 'utf8').replace('document.createElementNS("http://www.w3.org/1999/xhtml",', 'document.createElement(')
      }));
      // These two references are plain text in a deprecation warning and a
      // shader attribution. Keep the sources identifiable in the offline copy.
      build.onLoad({filter:/three\.webgpu\.min\.js$/}, ({path}) => ({
        contents:readFileSync(path, 'utf8')
          .replace('https://github.com/mrdoob/three.js/issues/32012','three.js issue #32012')
          .replaceAll('https://www.shadertoy.com/view/WtyXRy','www.shadertoy.com/view/WtyXRy')
      }));
    }}]
  });
  // Check whole module trees, including new network features.
  const excluded=['play/net.js','play/dev-tools.js',
    ...Object.keys(metafile.inputs).filter(path=>/^(play\/lan|packages\/(network|protocol))\//.test(path))];
  if(space){
    excluded.push('play/editor/session.js','play/ui/photo.js');
    const sharp=(await import('sharp')).default;
    await sharp('抖音版/src/douyin.jpg').resize(300,300).png().toFile(stage+'/icon.png');
  }
  if(!editor)excluded.push('play/editor/editor.js');
  if(editor||process.argv.includes('--playtest'))excluded.push('tools/cg/live.js');
  for(const name of excluded){
    if(Object.values(metafile.outputs).some(out=>out.inputs[name]?.bytesInOutput)){
      throw Error('Unexpected module in offline export: '+name);
    }
  }
}
