// Refresh to pick up changes. A single incremental build serves all LAN
// clients. Leave vendor modules and audio at stable URLs for HTTP caching.
import {context} from 'esbuild';
import {resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareScene} from './scene-cache.mjs';
import {existingLobby,printLobby,startLanServer} from '../server/lan-server.mjs';
import {getLanAddresses,serverOptions} from '../server/lan-tls.mjs';
import {staticFiles} from '../server/static-files.mjs';

export async function startDevServer(options={}){
  const outdir='.work/dev', serve=staticFiles(outdir);
  const bundle=await context({
    entryPoints:['play/boot.js'],outdir,bundle:true,splitting:true,format:'esm',
    chunkNames:'dev/[name]-[hash]',sourcemap:'linked',charset:'utf8',
    target:['chrome119','safari15'],
    plugins:[{name:'dev-assets',setup(build){
      build.onResolve({filter:/^\.\/assets\.js$/},args=>{
        if(args.importer===resolve('play/main.js'))return {path:resolve('tools/web-assets.mjs')};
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
    if(path!=='/play/boot.js'&&path!=='/play/boot.js.map'&&!path.startsWith('/play/dev/'))return false;
    if(path==='/play/boot.js'){
      try{await rebuild()}
      catch(error){
        console.error(error.message);
        res.writeHead(500,{'Content-Type':'text/javascript; charset=utf-8'}).end();
        return true;
      }
    }
    await serve(req,res,path.slice(5));
    return true;
  }
  try{
    await rebuild();
    const server=await startLanServer({development:true,...options,clientDir:null,serveBuild});
    return {...server,close:async()=>{await server.close();await bundle.dispose()}};
  }catch(error){
    await bundle.dispose();
    throw error;
  }
}
// Keep an occupied game running. Only the default CLI ports can move.
async function launchDev(options,allowFallback){
  const {port,httpsPort}=options;
  try{
    await startDevServer(options);
  }catch(error){
    if(error.code!=='EADDRINUSE')throw error;
    const lobby=error.port===port && (error.lobby??await existingLobby(port));
    if(lobby?.development && lobby.incremental && lobby.httpsPort===httpsPort){
      return printLobby(port,getLanAddresses(),lobby.httpsUrls,undefined,true,true);
    }
    if(!allowFallback)throw error;
    console.log('默认端口已占用，保留原服务，改用开发端口 8174 和 8444。房间和浏览器存档按地址独立。');
    return launchDev({...options,port:8174,httpsPort:8444},false);
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  const defaults=args.includes('--https') && args.every(arg=>arg.startsWith('--')) &&
    process.env.PORT===undefined && process.env.HTTPS_PORT===undefined;
  await launchDev(serverOptions(args),defaults);
}
