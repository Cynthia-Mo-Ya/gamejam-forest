import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import esbuild from 'esbuild';
import {faceAssets} from '../play/face-assets.mjs';
import {prepareScene,sceneInputs} from './scene-cache.mjs';

const stage='.work/package-stage';
await prepareScene(stage);
const worker=await esbuild.build({
  entryPoints:['play/startup-worker.js'],bundle:true,write:false,metafile:true,
  outdir:stage,entryNames:'[name]-[hash]',format:'iife',
  minify:true,legalComments:'none',target:['chrome119','safari15'],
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
  await esbuild.build({
    entryPoints:['play/boot.js'], outfile:`${stage}/game.bundle.js`, bundle:true,
    format:'iife', platform:'browser', target:['chrome119','safari15'], charset:'utf8',
    define:{__DEV_EDITOR__:String(editor),
      __STARTUP_WORKER__:JSON.stringify(worker.outputFiles[0].text),
      __LIVE_OPENING__:String(!editor&&!process.argv.includes('--playtest')),
      __PAPER_URL__:JSON.stringify('data:image/png;base64,'+readFileSync('assets/paper-map.png','base64'))},
    minify:true, legalComments:'none', loader:{'.bin':'binary'},
    plugins:[{name:'offline-assets', setup(build) {
      if(!editor){
        build.onLoad({filter:/[/\\]editor[/\\]editor\.js$/},()=>({
          contents:'export function openEditor(){}'
        }));
      }
      // Never open a URL from a file:// game. The WASM image is inflated
      // lazily, only when this backend is selected.
      build.onLoad({filter:/[/\\]rapier-bytes\.js$/},()=>({
        resolveDir:resolve('tools'),
        contents:`import packed from '../.work/package-stage/rapier.bin';
          import {unpack} from './unpack.mjs';
          export const rapierBytes=()=>unpack(packed);`
      }));
      // Only the HTTP build has a room server. Keep the file:// edition
      // self-contained without relaxing the offline network checks.
      build.onLoad({filter:/[/\\]lan-ui\.js$/}, () => ({
        contents:'export function createLanUi(){return {ready(){},update(){}}}'
      }));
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
      // These two references are plain text in a deprecation warning and a
      // shader attribution. Keep the sources identifiable in the offline copy.
      build.onLoad({filter:/three\.webgpu\.min\.js$/}, ({path}) => ({
        contents:readFileSync(path, 'utf8')
          .replace('https://github.com/mrdoob/three.js/issues/32012','three.js issue #32012')
          .replaceAll('https://www.shadertoy.com/view/WtyXRy','www.shadertoy.com/view/WtyXRy')
      }));
    }}]
  });
}
