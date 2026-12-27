// From the project root: node tools/cg/record.mjs [preview times ...]
// W=1920 FPS=24 node tools/cg/record.mjs film
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,basename,extname,sep} from 'node:path';
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
const root=resolve('.');
const [action='preview',...params]=process.argv.slice(2);
const full=action==='film', start=Number(process.env.START||0),end=Number(process.env.END||46);
const width=Number(process.env.W||(full?1920:960)),height=width*9/16,fps=Number(process.env.FPS||24);
const folder=resolve('.work/cg',full?'frames46':process.env.OUT||'proof');
await mkdir(folder,{recursive:true});
// Bundle the same TypeScript modules as the game, in memory. The loopback
// page only needs the recording entry and the game's static art and physics.
const {outputFiles}=await build({
  entryPoints:{stage:'tools/cg/stage.ts',terrain:'play/startup-worker.ts'},outdir:'.work/cg',
  bundle:true,write:false,format:'esm',target:'chrome119',
  define:{__STARTUP_WORKER_URL__:JSON.stringify('/terrain.js')}
});
const scripts=new Map(outputFiles.map(file=>['/'+basename(file.path),file.contents]));
const types={'.json':'application/json','.wasm':'application/wasm','.glb':'model/gltf-binary',
  '.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.gdshader':'text/plain','.gdshaderinc':'text/plain'};
const server=createServer(async (request,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    if(pathname==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end('<!doctype html><meta charset=utf-8><link rel=icon href=data:,><style>body{margin:0;background:black}</style><canvas id="view"></canvas><script type=module src="/stage.js"></script>');
    }
    if(scripts.has(pathname)){
      res.writeHead(200,{'Content-Type':'application/javascript'});
      return res.end(scripts.get(pathname));
    }
    const path=resolve(root,'.'+pathname);
    const asset=pathname.startsWith('/assets/')||pathname.startsWith('/DoudouFace/')||
      ['/design/layout.json','/scene/valley.glb','/play/vendor/rapier.wasm'].includes(pathname);
    if(!asset||!types[extname(path)]||!path.startsWith(root+sep)||pathname.includes('/.'))throw Error();
    const content=await readFile(path);
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});
    res.end(content);
  }catch(e){res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let b;
try{
  b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--mute-audio','--no-first-run','--disable-background-timer-throttling']});
  const p=await b.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,800))});
  p.on('console',m=>{if(m.type()==='error'||m.text().startsWith('CG:'))console.log(m.text().slice(0,950))});
  p.on('response',r=>{
    if(r.status()>=400&&!r.url().endsWith('favicon.ico'))errors.push(r.status()+' '+r.url().slice(0,130));
  });
  await Promise.race([
    p.waitForEvent('pageerror',{timeout:0}).then(error=>{throw error}),
    p.goto('http://127.0.0.1:'+server.address().port+'/')
      .then(()=>p.waitForFunction(()=>window.ready,null,{timeout:60000}))
  ]);
  if(errors.length)throw Error(errors[0]);
  const samples=full?Array.from({length:Math.round((end-start)*fps)},(_,i)=>(i+Math.round(start*fps))/fps):params.map(Number);
  const clock=Date.now();
  for(const [i,time] of samples.entries()){
    const frame=Math.round(time*fps),tag=full?String(frame).padStart(5,'0'):String(time);
    const {url,stats}=await p.evaluate(async ([time,fps,first,full])=>window.shoot(time,fps,first,full),[time,fps,i===0,full]);
    await writeFile(resolve(folder,tag+'.jpg'),Buffer.from(url.split(',')[1],'base64'));
    if(!full||i%(fps*2)===0)console.log(tag,Math.round((Date.now()-clock)/(i+1))+'ms',stats);
    if(errors.length)throw Error(errors[0]);
  }
  console.log('FINISHED',samples.length,'frames',(Date.now()-clock)/1000);
}finally{server.close();server.closeAllConnections();await b?.close()}
