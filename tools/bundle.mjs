import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import esbuild from 'esbuild';
import {faceAssets} from '../play/data/face-assets.ts';
import {prepareScene,sceneInputs} from './scene-cache.mjs';

const args=process.argv.slice(2);
if(args.length>1 || args.some(arg=>!['--lan','--douyin'].includes(arg)))throw Error('用法：node tools/bundle.mjs [--lan | --douyin]');
const space=args.includes('--douyin');
// esbuild cannot lower destructuring, which the embedded JS runtime parses
// natively. Lower newer syntax in both the startup worker and the main IIFE.
const syntax={target:['chrome119',space?'safari13.4':'safari15'],supported:space?{destructuring:true}:undefined};
const stage='.work/package-stage';
await prepareScene(stage);
const worker=await esbuild.build({
  entryPoints:['play/startup-worker.ts'],bundle:true,write:false,metafile:true,
  outdir:stage,entryNames:'[name]-[hash]',format:'iife',
  minify:true,legalComments:'none',...syntax,
  plugins:[{name:'worker-math',setup(build){
    build.onResolve({filter:/three\.module\.min\.js$/},()=>({path:resolve('node_modules/three/src/Three.js')}));
  }}]
});
if(args.includes('--lan')){
  const {buildLan}=await import('./build-lan.mjs');
  await buildLan(esbuild,sceneInputs(),worker);
}else await buildOffline();

async function buildOffline(){
  writeFileSync(`${stage}/rapier.bin`,gzipSync(readFileSync('play/vendor/rapier.wasm'),{level:9}));
  const {metafile}=await esbuild.build({
    metafile:true,entryPoints:[space?'抖音版/src/entry.ts':'play/boot.ts'],
    outfile:`${stage}/${space?'douyin':'game'}.bundle.js`, inject:space?['抖音版/src/has-own.ts']:[], bundle:true,
    format:'iife', platform:'browser', ...syntax, charset:'utf8',
    define:{__DOUYIN__:String(space),__DEV_TOOLS__:'false',__EMBEDDED__:'true',
      __STARTUP_WORKER__:JSON.stringify(worker.outputFiles[0].text),
      __PAPER_URL__:JSON.stringify('data:image/png;base64,'+readFileSync('assets/paper-map.png','base64'))},
    minify:true, legalComments:'none', loader:{'.bin':'binary','.ttf':'binary'},
    alias:{'@scene/metadata':'./'+stage+'/scene.json','@scene/geometry':'./'+stage+'/geometry.bin'},
    plugins:[{name:'offline-assets', setup(build) {
      // The injected compatibility import would otherwise leave a module
      // initializer in the output even with all photo controls compiled out.
      if(space)build.onResolve({filter:/^\.\/photo\.ts$/},()=>({path:resolve('play/ui/photo.ts'),sideEffects:false}));
      // Never open a URL from a file:// game. The WASM image is inflated
      // lazily, only when this backend is selected.
      build.onLoad({filter:/[/\\]rapier-bytes\.ts$/},()=>({
        resolveDir:resolve('tools'),
        contents:`import packed from '../.work/package-stage/rapier.bin';
          import {unpack} from '../play/data/unpack.ts';
          export const rapierBytes=()=>unpack(packed);`
      }));
      build.onLoad({filter:/face-assets\.ts$/}, () => {
        const mime={jpg:'image/jpeg',png:'image/png',wav:'audio/wav'};
        const {font,...art}=faceAssets;
        const embedded=JSON.stringify(art,(_,path)=>typeof path==='string'
          ? `data:${mime[path.split('.').pop()]};base64,${readFileSync(path).toString('base64')}`
          : path);
        return {resolveDir:process.cwd(),contents:`import font from ${JSON.stringify(font)};
          export const faceAssets={...${embedded},font};`};
      });
      build.onResolve({filter:/^\.\/assets\.ts$/}, args => {
        if (args.importer === resolve('play/boot.ts')) return {path:resolve('play/data/offline-assets.ts')};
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
  const excluded=['play/net.ts','play/dev-tools.ts','packages/simulation/dev-commands.ts',
    ...Object.keys(metafile.inputs).filter(path=>/^(play\/lan|packages\/(network|protocol))\//.test(path))];
  if(space){
    excluded.push('play/ui/photo.ts');
    const sharp=(await import('sharp')).default;
    await sharp('抖音版/src/douyin.jpg').resize(300,300).png().toFile(stage+'/icon.png');
  }
  for(const name of excluded){
    if(Object.values(metafile.outputs).some(out=>out.inputs[name]?.bytesInOutput)){
      throw Error('Unexpected module in offline export: '+name);
    }
  }
}
