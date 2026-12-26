// npm run bench -- --renderer webgpu --scenes forest,pan,travel --label native
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {benchmarkBuilds,checkPlayerBuild} from './benchmark-report.mjs';
import {benchmarkEntry,openGame,enterGame,withGame} from './browser-game.mjs';
import {installFrameProbe,installUploadProbe,probeRefresh,frameStats} from './frame-probe.mjs';
import {cabinMirror,mirrorEntrance} from '../play/rules/cabin-mirror.js';
import {mountainRoad} from '../play/rules/mountain.js';
const {values:args}=parseArgs({options:{
  root:{type:'string',default:'.'},reference:{type:'string'},frames:{type:'string',default:'1200'},
  label:{type:'string',default:'current'},renderer:{type:'string',default:'webgl'},
  physics:{type:'string'},dpr:{type:'string',default:'1'},uploads:{type:'boolean'},
  uncapped:{type:'boolean'},capped:{type:'boolean'},resolution:{type:'string'},rounds:{type:'string',default:'1'},
  scenes:{type:'string'},dev:{type:'boolean'},haul:{type:'boolean'},mobile:{type:'boolean'},quality:{type:'string',default:'high'}
}});
if(args.capped&&args.uncapped)throw Error('Choose either --capped or --uncapped');
if(args.uploads&&args.renderer!=='webgpu')throw Error('Use --renderer webgpu to count buffer uploads');
args.uncapped=!args.capped;
const frames=Number(args.frames),rounds=Number(args.rounds);
const [width,height]=args.resolution?.split('x').map(Number)??[];
if(args.resolution&&(!/^\d+x\d+$/.test(args.resolution)||width<320||height<200||width>7680||height>4320)){
  throw Error('Use --resolution 1920x1080 or similar');
}
if(!Number.isInteger(rounds)||rounds<1||!['webgpu','webgl','webgl2','both'].includes(args.renderer)||args.physics&&!['cannon','rapier'].includes(args.physics)
  ||!['1','1.5','2','3'].includes(args.dpr)||!['low','medium','high','auto'].includes(args.quality)
  ||!Number.isInteger(frames)||frames<20||!/^[a-z0-9_-]+$/i.test(args.label))throw Error('Invalid arguments');
const views=[
  ['cabin',18,97,-.219],['forest',79,81,-.45],['bridge',198,30,1.75],
  ['town',281,80,-.26],['pan',114,74,0],['travel',45,85,0],['mountain',220,72,0],['spawn']
];
const selected=args.scenes?.split(',');
if(selected&&(args.haul||selected.some(name=>!views.some(v=>v[0]===name))))throw Error('Invalid scenes');
if(selected?.includes('spawn')&&selected.length!==1)throw Error('Measure the first turn in a fresh browser with --scenes spawn');
const scenarios=args.haul?[['haul',39,85,0]]:selected?views.filter(([name])=>selected.includes(name)):views.slice(0,5);
function run(renderer,round,{root,label}){
  const single=rounds===1&&args.renderer!=='both';
  const prefix='.work/browser/'+label+(single?'':'-'+renderer+'-'+round);
  return withGame(async (browser,origin)=>{
    const probe=args.uncapped?await probeRefresh(browser):undefined;
    if(args.uncapped)assert.ok(probe>75,'Chrome may still be refresh-limited at '+probe+' Hz');
    const url=origin+'/?test&renderer='+renderer
      +(args.physics?'&physics='+args.physics:'');
    const {page,clean}=await openGame(browser,url,{mobile:args.mobile,quality:args.quality,dpr:+args.dpr,
      viewport:width?{width,height}:undefined,init:args.uploads?[installFrameProbe,installUploadProbe]:installFrameProbe
    });
    const info=await page.evaluate(async()=>{
      const gl=document.createElement('canvas').getContext('webgl2');
      const ext=gl?.getExtension('WEBGL_debug_renderer_info');
      const adapter=await navigator.gpu?.requestAdapter();
      const view=document.querySelector('#view');
      const bytes=performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,0);
      return {coverWidth:view.width,coverHeight:view.height,physics:view.dataset.physics,bytes,readyMs:Math.round(window.readyAt),gl:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',
        webgpu:!!adapter,gpu:adapter?.info?.vendor,backend:document.querySelector('#view').dataset.renderer};
    });
    info.entry=await benchmarkEntry(page);
    if(args.reference)checkPlayerBuild(info.entry);
    info.refreshProbe=probe;
    assert.equal(info.backend??'WebGL 2',({webgpu:'WebGPU',webgl:'WebGL 2',webgl2:'WebGL 2 · TSL'})[renderer]);
    if(args.physics)assert.equal(info.physics.toLowerCase(),args.physics);
    await enterGame(page);
    // The title screen supersamples the canvas independently of gameplay.
    Object.assign(info,await page.locator('#view').evaluate(view=>({width:view.width,height:view.height})));
    console.log(label,'round',round,info);
    if(args.haul)await page.evaluate(async()=>{
      const {preloadSemi}=await import('/play/test-cargo.mjs');
      const sim=window.testRun,s=sim.state;
      Object.assign(s,{x:39,y:85,yaw:0,driving:true,truck:{ride:6,x:39,y:85,yaw:0,speed:0,tailgate:0}});
      preloadSemi(sim);
    });
    const results=[];
    for(const [name,x,y,yaw] of scenarios){
      const spawn=name==='spawn'?await page.evaluate(()=>({
        door:testRun.layout.nodes.H,room:testRun.layout.buildings_minxy_maxxy.cabin
      })):null;
      const start=spawn?mirrorEntrance(cabinMirror({buildings_minxy_maxxy:{cabin:spawn.room}})):{x,y,yaw};
      const stats=await page.evaluate(async ({x,y,yaw,pan,travel,road,door,frames,uncapped})=>{
        const {state:s}=window.testRun;
        Object.assign(s,{x,y,yaw,pitch:0,viewYaw:0,orbitTime:0,thirdPerson:true});
        // Use distance, so short segments around hairpins don't slow the replay.
        let length=0;
        const route=road?.slice(1).map(([u,v],i)=>{
          const [x,y]=road[i],dx=u-x,dy=v-y,start=length;
          const span=Math.hypot(dx,dy);
          length+=span;
          return {x,y,dx,dy,start,span,yaw:Math.atan2(dy,dx)};
        });
        const next=frameProbe.next;
        // Let the camera settle and pipelines compile before measuring.
        for(let i=0;!door&&i<48;i++){
          if(pan)s.yaw=yaw+i*Math.PI/24;
          await next();
        }
        const trace=[],cpu=[],calls=[],triangles=[],gpu=[];
        let minCargo=s.cargo.length,viewChanged=false;
        const median=values=>values.length?+values.sort((a,b)=>a-b)[values.length>>1].toFixed(2):undefined;
        await next();
        // The first RAF after a drain can include compositor wake-up.
        // Start the interval trace at the end of an actual game frame.
        if(uncapped){await frameProbe.drain();await next()}
        const uploads=window.uploadProbe;
        if(uploads)uploads.bytes=uploads.writes=uploads.large=0;
        const first=frameProbe.serial,skips=frameProbe.skipped,begin=performance.now();
        let last=begin,previousSkips=skips;
        for(let i=0;i<frames;i++){
          if(pan)s.yaw=yaw+i*Math.PI*2/frames;
          // Traverse 70 m of the home road and come back. Match camera
          // positions by frame, independent of throughput or steering.
          let expectedX=travel?x+35*(1-Math.cos(i*2*Math.PI/frames)):x,expectedY=y;
          if(door){
            // The first player-facing view is the mirror. Look all around,
            // walk to the centre line, turn east, then cross the threshold.
            const f=i/(frames-1);
            const ease=(from,to)=>{
              const p=Math.min(1,Math.max(0,(f-from)/(to-from)));
              return p*p*(3-2*p);
            };
            s.yaw=yaw+Math.PI*(3*ease(.06,.54)-.5*ease(.61,.73));
            s.y=expectedY=y+(door.y-y)*ease(.54,.69);
            s.x=expectedX=x+(door.x+8-x)*ease(.69,1);
          }
          if(travel)s.x=expectedX;
          if(route){
            const at=length*.5*(1-Math.cos(i*2*Math.PI/frames));
            const leg=route.find(l=>l.start+l.span>=at)??route.at(-1);
            const t=(at-leg.start)/leg.span;
            s.x=expectedX=leg.x+t*leg.dx;
            s.y=expectedY=leg.y+t*leg.dy;
            s.yaw=leg.yaw;
          }
          await next();
          const now=performance.now();
          const m=window.testMetrics?.();
          minCargo=Math.min(minCargo,s.cargo.length);
          // A long run can trigger pursuit, a camera change or even a
          // respawn. Flag it without changing the game's simulation.
          if(s.chase||s.defeat||Math.abs(s.x-expectedX)>.1||Math.abs(s.y-expectedY)>.1)viewChanged=true;
          if(window.lastCpu!=null)cpu.push(window.lastCpu);
          if(m?.calls){calls.push(m.calls);triangles.push(m.triangles)}
          if(m?.gpu>0)gpu.push(m.gpu);
          trace.push({gap:now-last,cpu:window.lastCpu,skips:frameProbe.skipped-previousSkips});
          previousSkips=frameProbe.skipped;
          last=now;
        }
        const drawn=frameProbe.serial-first;
        if(drawn!==frames)throw Error('Game callbacks '+drawn+', expected '+frames);
        if(uncapped)await frameProbe.drain();
        const end=performance.now();
        // Cached passes are intermittent. The median alone hides their
        // contribution to total work across the run.
        const mean=values=>values.length?Math.round(values.reduce((sum,x)=>sum+x,0)/values.length):undefined;
        return {fps:+(1000*drawn/(end-begin)).toFixed(1),frames:drawn,drainMs:+(end-last).toFixed(2),trace,
          cpu:median(cpu),gpu:median(gpu),calls:median(calls),triangles:median(triangles),
          meanCalls:mean(calls),meanTriangles:mean(triangles),skipped:frameProbe.skipped-skips,
          cargo:s.cargo.length,minCargo,viewChanged,
          uploads:uploads&&{...uploads,bytesPerFrame:Math.round(uploads.bytes/drawn)},
          hud:document.querySelector('.rg-performance').innerText};
      },{...start,door:spawn?.door,frames,pan:name==='pan',travel:name==='travel',
        road:name==='mountain'?mountainRoad:null,uncapped:args.uncapped});
      Object.assign(stats,frameStats(stats.trace));
      if(args.uploads)console.log('GPUQueue.writeBuffer',stats.uploads);
      console.log(name,stats.fps,'FPS · 1% low',stats.low1,'FPS · P95',stats.p95,'ms · P99',stats.p99,
        'ms · max',stats.maxGap,'ms · >16.67 ms',stats.over16,'('+stats.over16Skipped+' with skips) · >33.5 ms',stats.over33,'· >50 ms',stats.over50,'·',
        stats.meanTriangles??'?', 'triangles/frame ·',stats.skipped,'skipped');
      if(args.haul)assert.equal(stats.minCargo,21);
      else if(stats.viewChanged)console.warn(name,'camera changed during measurement. Avoid comparing this sample as a fixed view.');
      results.push({name,...stats});
      await clean();
      await page.screenshot({path:prefix+'-'+name+'.png'});
    }
    const record={args:{...args,root,label,renderer},chrome:browser.version(),info,results};
    await writeFile(prefix+'.json',JSON.stringify(record,null,2)+'\n');
    return record;
  },root,args.dev,{uncapped:args.uncapped});
}
const engines=args.renderer==='both'?['webgl','webgpu']:[args.renderer];
const builds=benchmarkBuilds(args);
for(let round=1;round<=rounds;round++){
  // Keep comparisons adjacent on the same backend, with independent
  // browsers. Alternate which build goes first as host load changes.
  for(const renderer of engines){
    for(const build of builds)build.results.push(await run(renderer,round,build));
  }
  builds.reverse();
  engines.reverse();
}
for(const {root,label,results} of builds){
  if(results.length===1)continue;
  const summary=[];
  for(const renderer of engines){
    for(const {name} of results[0].results){
      const rows=results.filter(r=>r.args.renderer===renderer).map(r=>r.results.find(s=>s.name===name))
        .filter(row=>args.haul||!row.viewChanged);
      if(!rows.length)continue;
      function median(key){
        const values=rows.map(row=>row[key]).sort((a,b)=>a-b);
        return (values[(values.length-1)>>1]+values[values.length>>1])/2;
      }
      const total=key=>rows.reduce((n,r)=>n+r[key],0);
      summary.push({renderer,name,runs:rows.length,fps:median('fps'),low1:median('low1'),p95:median('p95'),p99:median('p99'),
        maxGap:Math.max(...rows.map(r=>r.maxGap)),over16:total('over16'),over16Skipped:total('over16Skipped'),
        over33:total('over33'),over50:total('over50'),cpu:median('cpu'),
        min:Math.min(...rows.map(r=>r.fps)),max:Math.max(...rows.map(r=>r.fps))});
    }
  }
  console.log(label);
  console.table(summary);
  await writeFile('.work/browser/'+label+'.json',JSON.stringify({args:{...args,root,label},summary,results},null,2)+'\n');
}
