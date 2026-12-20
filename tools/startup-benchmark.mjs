// Measure actual entry pages with default settings. Each first load gets a
// new Chrome process and profile. Only the reload shares browser caches.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright-core';
import {startDevServer} from './dev.mjs';
import {startLanServer} from '../server/lan-server.mjs';

const {values}=parseArgs({options:{
  rounds:{type:'string',default:'3'},mobile:{type:'boolean'},
  headed:{type:'boolean'},offline:{type:'string',default:'.work/dist/TimberValley.html'}
}});
const rounds=Number(values.rounds);
assert.ok(Number.isInteger(rounds)&&rounds>=1);
const viewport=values.mobile?{width:844,height:390}:{width:1280,height:720};
const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
const results=[];

async function measure(mode,url,round){
  const browser=await chromium.launch({...chrome,headless:!values.headed});
  try{
    const offline=mode==='offline',dev=mode==='dev';
    const page=await browser.newPage({offline,viewport,isMobile:!!values.mobile,hasTouch:!!values.mobile});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',msg=>{
      if(msg.type()==='error'||/预编译失败|后台准备失败/.test(msg.text()))errors.push(msg.text().slice(0,300));
    });
    if(offline){
      page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())});
      page.on('websocket',socket=>errors.push(socket.url()));
    }
    await page.addInitScript(()=>{
      const durations=[];
      const record=entries=>durations.push(...entries.map(e=>e.duration));
      const observer=new PerformanceObserver(list=>record(list.getEntries()));
      observer.observe({type:'longtask',buffered:true});
      const menu=new MutationObserver(()=>{
        if(!document.querySelector('.rg-load.ready .rg-enter:enabled'))return;
        record(observer.takeRecords());
        window.startup={
          ready:Math.round(performance.now()),
          longest:Math.round(Math.max(0,...durations)),
          blocking:Math.round(durations.reduce((sum,d)=>sum+Math.max(0,d-50),0))
        };
        observer.disconnect();
        menu.disconnect();
      });
      menu.observe(document,{subtree:true,attributes:true,attributeFilter:['class','disabled']});
    });
    for(const load of ['first','reload']){
      if(load==='first')await page.goto(url);
      else await page.reload();
      await page.waitForFunction(()=>window.startup||document.querySelector('.rg-error:not([hidden])'),null,{timeout:60000});
      assert.deepEqual(errors,[]);
      const data=await page.evaluate(()=>({
        ...window.startup,renderer:document.querySelector('#view').dataset.renderer,
        physics:document.querySelector('#view').dataset.physics,
        cheats:!!document.querySelector('.rg-dev-open'),
        monitor:document.querySelector('#show-performance').checked,
        lobby:!!document.querySelector('.rg-lan-badge')
      }));
      assert.ok(data.ready>0,'Menu did not become interactive');
      assert.equal(data.cheats,dev);
      assert.equal(data.monitor,dev);
      assert.equal(data.lobby,!offline);
      results.push({round,mode,load,...data});
      console.log(mode,round,load,data.renderer,data.physics,'ready',data.ready,'longest',data.longest,'blocking',data.blocking,'ms');
    }
  }finally{await browser.close()}
}

const options={port:0,host:'127.0.0.1',quiet:true};
const servers=[];
try{
  servers.push(await startDevServer(options));
  servers.push(await startLanServer(options));
  for(let round=1;round<=rounds;round++){
    await measure('dev','http://127.0.0.1:'+servers[0].port,round);
    await measure('player','http://127.0.0.1:'+servers[1].port,round);
    await measure('offline',pathToFileURL(values.offline).href,round);
  }
  await mkdir('.work/browser',{recursive:true});
  const name=values.mobile?'startup-mobile':'startup';
  await writeFile('.work/browser/'+name+'.json',JSON.stringify({viewport,results},null,2));
}finally{await Promise.all(servers.map(server=>server.close()))}
