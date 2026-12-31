// Match the default launchers, including the dev-only HUD. Use a fresh
// process for each cold start. Only an explicit reload shares its caches.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {startDevServer} from './dev.mjs';
import {startGameServer} from '../server/lan-server.ts';
import {benchmarkEntry,newGamePage} from './browser-game.mjs';

export const entryOptions={
  rounds:{type:'string',default:'3'},mobile:{type:'boolean'},headed:{type:'boolean'},
  offline:{type:'string',default:'.work/dist/TimberValley.html'},
  modes:{type:'string',default:'dev,player,offline'},label:{type:'string'},
  renderer:{type:'string'},dpr:{type:'string'},cpu:{type:'string',default:'1'},
  mbps:{type:'string'},latency:{type:'string',default:'0'}
};

export async function runEntries(args,measure){
  const rounds=Number(args.rounds),modes=args.modes.split(',');
  const dpr=Number(args.dpr??(args.mobile?3:1)),cpu=Number(args.cpu);
  const mbps=Number(args.mbps??0),latency=Number(args.latency);
  const network=!!(mbps||latency);
  const engines={webgpu:'WebGPU',webgl:'WebGL 2',webgl2:'WebGL 2 · TSL'};
  assert.ok(Number.isInteger(rounds)&&rounds>=1);
  assert.ok(modes.every(name=>['dev','player','offline'].includes(name)));
  assert.ok(!args.label||/^[a-z0-9_-]+$/i.test(args.label));
  assert.ok(!args.renderer||Object.hasOwn(engines,args.renderer));
  assert.ok(dpr>=1&&dpr<=4&&cpu>=1&&cpu<=20);
  assert.ok(Number.isFinite(mbps)&&mbps>=0&&Number.isFinite(latency)&&latency>=0);
  const mobile=!!args.mobile;
  const viewport=mobile?{width:844,height:390}:{width:1280,height:720};
  const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
  const options={port:0,host:'127.0.0.1',quiet:true};
  const servers=new Map();
  const results=[];
  let version;
  try{
    for(const mode of modes){
      if(mode==='offline'||servers.has(mode))continue;
      servers.set(mode,await (mode==='dev'?startDevServer:startGameServer)(options));
    }
    for(let round=1;round<=rounds;round++)for(const mode of modes){
      const offline=mode==='offline';
      const url=offline?pathToFileURL(args.offline):new URL('http://127.0.0.1:'+servers.get(mode).port);
      if(args.renderer)url.searchParams.set('renderer',args.renderer);
      const browser=await chromium.launch({...chrome,headless:!args.headed});
      try{
        version=browser.version();
        const page=await newGamePage(browser,{offline,viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:dpr});
        page.setDefaultTimeout(60000+(!offline&&mbps?Math.ceil(160000/mbps):0));
        if(cpu>1||network&&!offline){
          const session=await page.context().newCDPSession(page);
          if(cpu>1)await session.send('Emulation.setCPUThrottlingRate',{rate:cpu});
          if(network&&!offline){
            const throughput=mbps?mbps*125000:-1;
            await session.send('Network.enable');
            await session.send('Network.emulateNetworkConditions',{
              offline:false,latency,downloadThroughput:throughput,uploadThroughput:throughput
            });
          }
        }
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        page.on('console',msg=>{
          if(msg.type()==='error'||/预编译失败|后台准备失败|商店预热失败|开场资源载入失败/.test(msg.text()))errors.push(msg.text().slice(0,300));
        });
        if(offline){
          page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
          page.on('websocket',socket=>errors.push(socket.url()));
        }
        await page.addInitScript(observeLoading);
        const load=async(reload=false)=>{
          if(reload)await page.reload();
          else await page.goto(url.href);
          await page.waitForFunction(()=>window.startup||document.querySelector('.rg-error:not([hidden])'));
          assert.deepEqual(errors,[]);
          const data=await page.evaluate(()=>({
            ...window.startup,renderer:document.querySelector('#view').dataset.renderer,
            physics:document.querySelector('#view').dataset.physics,
            cheats:!!document.querySelector('.rg-dev-open'),
            monitor:document.querySelector('.rg-sign [data-action=help]')?
              !document.querySelector('.rg-performance').hidden:document.querySelector('#show-performance').checked,
            lobby:!!document.querySelector('.rg-lan-badge')
          }));
          assert.ok(data.ready>0,'Menu did not become interactive');
          assert.equal(data.cheats,mode==='dev');
          assert.equal(data.monitor,mode==='dev');
          assert.equal(data.lobby,!offline);
          assert.equal(data.physics,'Rapier');
          if(args.renderer)assert.equal(data.renderer,engines[args.renderer]);
          if(network&&!offline)data.requests=await page.evaluate(()=>performance.getEntriesByType('resource')
            .filter(r=>/^https?:/.test(r.name)).map(r=>({path:new URL(r.name).pathname,
              start:Math.round(r.startTime),end:Math.round(r.responseEnd),bytes:r.transferSize})));
          return {round,mode,entry:await benchmarkEntry(page),...data};
        };
        results.push(...await measure({page,load,mode,round,mobile}));
        assert.deepEqual(errors,[]);
        assert.ok(!await page.locator('.rg-error').isVisible());
      }finally{await browser.close()}
    }
    return {chrome:version,viewport,dpr,cpu,mbps,latency,results};
  }finally{await Promise.all([...servers.values()].map(server=>server.close()))}
}

// Main-thread gaps measure how long input/JS had to wait. The loader's CSS
// transforms can keep running on the compositor even during a long task.
function observeLoading(){
  let previous=0;
  const durations=[],gaps=[];
  const record=entries=>durations.push(...entries.map(e=>e.duration));
  const observer=new PerformanceObserver(list=>record(list.getEntries()));
  observer.observe({type:'longtask',buffered:true});
  function frame(){
    if(window.startup)return;
    const now=performance.now();
    if(previous)gaps.push(now-previous);
    previous=now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const menu=new MutationObserver(()=>{
    if(!document.querySelector('.rg-load.ready .rg-enter:enabled'))return;
    const now=performance.now();
    if(previous)gaps.push(now-previous);
    record(observer.takeRecords());
    const paint=performance.getEntriesByName('first-contentful-paint')[0];
    window.startup={
      ready:Math.round(now),paint:paint?Math.round(paint.startTime):null,
      longest:Math.round(Math.max(0,...durations)),
      blocking:Math.round(durations.reduce((sum,d)=>sum+Math.max(0,d-50),0)),
      maxRaf:Math.round(Math.max(0,...gaps)),rafOver50:gaps.filter(ms=>ms>50).length
    };
    observer.disconnect();
    menu.disconnect();
  });
  menu.observe(document,{subtree:true,attributes:true,attributeFilter:['class','disabled']});
}
