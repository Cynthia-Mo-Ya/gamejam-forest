// npm run bench -- --renderer webgpu --frames 180 --label native
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {openGame,enterGame,withGame} from './browser-game.mjs';
import {installFrameProbe,probeRefresh} from './frame-probe.mjs';
const {values:args}=parseArgs({options:{
  root:{type:'string',default:'.'},frames:{type:'string',default:'120'},
  label:{type:'string',default:'current'},renderer:{type:'string',default:'webgl'},
  physics:{type:'string'},dpr:{type:'string',default:'1'},
  uncapped:{type:'boolean'},resolution:{type:'string'},rounds:{type:'string',default:'1'},
  dev:{type:'boolean'},haul:{type:'boolean'},mobile:{type:'boolean'},quality:{type:'string',default:'high'}
}});
const frames=Number(args.frames),rounds=Number(args.rounds);
const [width,height]=args.resolution?.split('x').map(Number)??[];
if(args.resolution&&(!/^\d+x\d+$/.test(args.resolution)||width<320||height<200||width>7680||height>4320)){
  throw Error('Use --resolution 1920x1080 or similar');
}
if(!Number.isInteger(rounds)||rounds<1||!['webgpu','webgl','webgl2','both'].includes(args.renderer)||args.physics&&!['cannon','rapier'].includes(args.physics)
  ||!['1','1.5','2','3'].includes(args.dpr)||!['low','medium','high','auto'].includes(args.quality)
  ||!Number.isInteger(frames)||frames<20||!/^[a-z0-9_-]+$/i.test(args.label))throw Error('Invalid arguments');
const output='.work/browser/'+args.label;
const results=[];
function run(renderer,round){
  const single=rounds===1&&args.renderer!=='both';
  const prefix=output+(single?'':'-'+renderer+'-'+round);
  return withGame(async (browser,origin)=>{
    const probe=args.uncapped?await probeRefresh(browser):undefined;
    if(probe<=75)console.warn('Chrome may still be refresh-limited at',probe,'Hz');
    const url=origin+'/?test&renderer='+renderer
      +(args.physics?'&physics='+args.physics:'');
    const {page,clean}=await openGame(browser,url,{mobile:args.mobile,quality:args.quality,dpr:+args.dpr,
      viewport:width?{width,height}:undefined,init:installFrameProbe
    });
    const info=await page.evaluate(async()=>{
      const gl=document.createElement('canvas').getContext('webgl2');
      const ext=gl?.getExtension('WEBGL_debug_renderer_info');
      const adapter=await navigator.gpu?.requestAdapter();
      const view=document.querySelector('#view');
      const bytes=performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,0);
      return {width:view.width,height:view.height,physics:view.dataset.physics,bytes,readyMs:Math.round(window.readyAt),gl:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',
        webgpu:!!adapter,gpu:adapter?.info?.vendor,backend:document.querySelector('#view').dataset.renderer};
    });
    info.refreshProbe=probe;
    console.log('Round',round,info);
    assert.equal(info.backend??'WebGL 2',({webgpu:'WebGPU',webgl:'WebGL 2',webgl2:'WebGL 2 · TSL'})[renderer]);
    if(args.physics)assert.equal(info.physics.toLowerCase(),args.physics);
    await enterGame(page);
    if(args.haul)await page.evaluate(async()=>{
      const {preloadLayer}=await import('/play/test-cargo.mjs');
      const sim=window.testRun,s=sim.state;
      Object.assign(s,{x:39,y:85,yaw:0,driving:true,truck:{ride:6,x:39,y:85,yaw:0,speed:0,tailgate:0}});
      const layer=(offsets,height)=>preloadLayer(sim,sim.layout,[-.15,-3.21,-6.29].flatMap(x=>
        offsets.map(z=>({x,z,radius:.275,height}))));
      layer([-.843,-.281,.281,.843],.05);
      layer([-.562,0,.562],.59);
    });
    const results=[];
    for(const [name,x,y,yaw] of args.haul?[['haul',39,85,0]]:[
      ['cabin',18,97,-.219],['forest',79,81,-.45],['bridge',198,30,1.75],
      ['town',281,80,-.26],['pan',114,74,0]
    ]){
      const stats=await page.evaluate(async ({x,y,yaw,pan,frames,uncapped})=>{
        const {state:s}=window.testRun;
        Object.assign(s,{x,y,yaw,pitch:0,viewYaw:0,orbitTime:0,thirdPerson:true});
        const next=frameProbe.next;
        // Let the camera settle and pipelines compile before measuring.
        for(let i=0;i<48;i++){
          if(pan)s.yaw=yaw+i*Math.PI/24;
          await next();
        }
        const times=[],cpu=[],calls=[],triangles=[],gpu=[];
        let minCargo=s.cargo.length,viewChanged=false;
        const median=values=>values.length?+values.sort((a,b)=>a-b)[values.length>>1].toFixed(2):undefined;
        await next();
        if(uncapped)await frameProbe.drain();
        const first=frameProbe.serial,skips=frameProbe.skipped,begin=performance.now();
        let last=begin;
        for(let i=0;i<frames;i++){
          if(pan)s.yaw=yaw+i*Math.PI*2/frames;
          await next();
          const now=performance.now();
          const m=window.testMetrics?.();
          minCargo=Math.min(minCargo,s.cargo.length);
          // A long run can trigger pursuit, a camera change or even a
          // respawn. Flag it without changing the game's simulation.
          if(s.chase||s.defeat||Math.abs(s.x-x)>.1||Math.abs(s.y-y)>.1)viewChanged=true;
          if(window.lastCpu!=null)cpu.push(window.lastCpu);
          if(m?.calls){calls.push(m.calls);triangles.push(m.triangles)}
          if(m?.gpu>0)gpu.push(m.gpu);
          times.push(now-last);
          last=now;
        }
        const drawn=frameProbe.serial-first;
        if(drawn!==frames)throw Error('Game callbacks '+drawn+', expected '+frames);
        if(uncapped)await frameProbe.drain();
        const end=performance.now();
        times.sort((a,b)=>a-b);
        const percentile=p=>+times[Math.ceil(frames*p)-1].toFixed(2);
        // Cached passes are intermittent. The median alone hides their
        // contribution to total work across the run.
        const mean=values=>values.length?Math.round(values.reduce((sum,x)=>sum+x,0)/values.length):undefined;
        return {fps:+(1000*drawn/(end-begin)).toFixed(1),frames:drawn,drainMs:+(end-last).toFixed(2),p50:percentile(.5),
          p95:percentile(.95),p99:percentile(.99),over33:times.filter(n=>n>33.5).length,
          cpu:median(cpu),gpu:median(gpu),calls:median(calls),triangles:median(triangles),
          meanCalls:mean(calls),meanTriangles:mean(triangles),skipped:frameProbe.skipped-skips,
          cargo:s.cargo.length,minCargo,viewChanged,
          hud:document.querySelector('.rg-performance').innerText};
      },{x,y,yaw,frames,pan:name==='pan',uncapped:args.uncapped});
      console.log(name,stats.fps,'FPS · P95',stats.p95,'ms · P99',stats.p99,'ms ·',
        stats.meanTriangles??'?', 'triangles/frame ·',stats.skipped,'skipped');
      if(args.haul)assert.equal(stats.minCargo,21);
      else if(stats.viewChanged)console.warn(name,'camera changed during measurement. Avoid comparing this sample as a fixed view.');
      results.push({name,...stats});
      await clean();
      await page.screenshot({path:prefix+'-'+name+'.png'});
    }
    const record={args:{...args,renderer},chrome:browser.version(),info,results};
    await writeFile(prefix+'.json',JSON.stringify(record,null,2)+'\n');
    return record;
  },args.root,args.dev,{uncapped:args.uncapped});
}
const engines=args.renderer==='both'?['webgl','webgpu']:[args.renderer];
for(let round=1;round<=rounds;round++){
  for(const renderer of engines)results.push(await run(renderer,round));
  engines.reverse();
}
if(results.length>1){
  const summary=[];
  for(const renderer of engines){
    for(const {name} of results[0].results){
      const rows=results.filter(r=>r.args.renderer===renderer).map(r=>r.results.find(s=>s.name===name));
      function median(key){
        const values=rows.map(row=>row[key]).sort((a,b)=>a-b);
        return (values[(values.length-1)>>1]+values[values.length>>1])/2;
      }
      summary.push({renderer,name,fps:median('fps'),p95:median('p95'),cpu:median('cpu'),
        min:Math.min(...rows.map(r=>r.fps)),max:Math.max(...rows.map(r=>r.fps))});
    }
  }
  console.table(summary);
  await writeFile(output+'.json',JSON.stringify({args,summary,results},null,2)+'\n');
}
