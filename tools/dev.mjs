// Refresh to pick up changes. A single incremental build serves all LAN
// clients. Leave vendor modules and audio at stable URLs for HTTP caching.
import {context} from 'esbuild';
import {resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareScene} from './scene-cache.mjs';
import {launchServer,startGameServer} from '../server/lan-server.ts';
import {serverOptions} from '../server/lan-tls.ts';
import {staticFiles} from '../server/static-files.ts';

export async function startDevServer(options={}){
  const outdir='.work/dev', serve=staticFiles(outdir);
  const bundle=await context({
    entryPoints:{boot:'play/boot.ts','dev/solo-worker':'play/runtime/solo-worker.ts'},
    outdir,bundle:true,splitting:true,format:'esm',
    define:{__SOLO_WORKER_URL__:JSON.stringify('/play/dev/solo-worker.js')},
    chunkNames:'dev/[name]-[hash]',sourcemap:'linked',charset:'utf8',
    target:['chrome119','safari15'],
    plugins:[{name:'dev-assets',setup(build){
      build.onResolve({filter:/^\.\/assets\.ts$/},args=>{
        if(args.importer===resolve('play/boot.ts'))return {path:resolve('play/data/web-assets.ts')};
      });
      build.onResolve({filter:/\/vendor\/.*\.js$/},args=>({
        path:'/play/vendor/'+basename(args.path),external:true
      }));
      build.onResolve({filter:/\/sound-bank\.js$/},()=>({path:'/play/sound-bank.js',external:true}));
    }}]
  });
  let pending;
  function rebuild(){
    return pending??=Promise.all([bundle.rebuild(),prepareScene(outdir+'/dev')])
      .finally(()=>{pending=null});
  }
  async function serveBuild(req,res,path){
    if(path!=='/play/boot.ts'&&path!=='/play/boot.js.map'&&!path.startsWith('/play/dev/'))return false;
    if(path==='/play/boot.ts'){
      try{await rebuild()}
      catch(error){
        console.error(error.message);
        res.writeHead(500,{'Content-Type':'text/javascript; charset=utf-8'}).end();
        return true;
      }
    }
    // The source entry and incremental build share a URL. esbuild always
    // writes JavaScript and a linked boot.js.map alongside the dev chunks.
    await serve(req,res,path==='/play/boot.ts'?'/boot.js':path.slice(5));
    return true;
  }
  try{
    await rebuild();
    const server=await startGameServer({development:true,...options,clientDir:null,serveBuild});
    return {...server,close:async()=>{await server.close();await bundle.dispose()}};
  }catch(error){
    await bundle.dispose();
    throw error;
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await launchServer({...serverOptions(),development:true},startDevServer);
}
