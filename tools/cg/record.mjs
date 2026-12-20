// From the project root: node tools/cg/record.mjs [preview times ...]
// W=1920 FPS=24 node tools/cg/record.mjs film
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright-core';
const root=resolve('.');
const [action='preview',...params]=process.argv.slice(2);
const full=action==='film', start=Number(process.env.START||0),end=Number(process.env.END||46);
const width=Number(process.env.W||(full?1920:960)),height=width*9/16,fps=Number(process.env.FPS||24);
const folder=resolve('.work/cg',full?'frames46':process.env.OUT||'proof');
await mkdir(folder,{recursive:true});
const types={'.js':'application/javascript','.mjs':'application/javascript','.json':'application/json','.glb':'model/gltf-binary','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf'};
const server=createServer(async (request,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    if(pathname==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end('<!doctype html><meta charset=utf-8><link rel=icon href=data:,><style>body{margin:0;background:black}</style><canvas id="view"></canvas><script type=module src="./tools/cg/stage.js"></script>');
    }
    const path=resolve(root,'.'+pathname);
    if(!path.startsWith(root+sep)||pathname.includes('/.'))throw Error();
    let content=await readFile(path);
    if(pathname==='/play/arms.js')content=content.toString().replace('function arm(root,side)','export function arm(root,side)');
    if(pathname==='/play/world.js'){
      // Expose the game's scene to the dolly on this loopback server only.
      const hook='    const paper=showPaper(s,dt,t,reducedMotion.matches,speed,bob);';
      const lens='    reflect(camera,quality.mirrorFrames,time);';
      let src=content.toString();
      if(!src.includes(hook)||!src.includes(lens))throw Error('Missing camera hook');
      content=src.replace(hook,hook+'\n    window.frameCamera({scene,renderer,camera,people,units,shadows,trees,g,cart,telegraphs,partner});')
        .replace(lens,'    window.framePose();\n'+lens);
    }
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});
    res.end(content);
  }catch(e){res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--mute-audio','--no-first-run','--disable-background-timer-throttling']});
try{
  const p=await b.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,800))});
  p.on('console',m=>{if(m.type()==='error'||m.text().startsWith('CG:'))console.log(m.text().slice(0,950))});
  p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))console.log('asset',r.url().slice(0,130))});
  await p.goto('http://127.0.0.1:'+server.address().port+'/');
  await p.waitForFunction(()=>window.ready,null,{timeout:60000});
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
}finally{server.close();server.closeAllConnections();await b.close()}
