// Measure the first actual harvest, including the first rendered stumps and
// falling crowns. Each action gets a fresh browser and a fresh WASM instance.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {enterGame,openGame,withGame} from './browser-game.mjs';
import {installFrameProbe,probeRefresh,frameStats} from './frame-probe.mjs';

const {values:args}=parseArgs({options:{
  root:{type:'string',default:'.'},label:{type:'string',default:'harvest'},
  renderer:{type:'string',default:'webgpu'},physics:{type:'string',default:'rapier'},
  rounds:{type:'string',default:'3'}
}});
const rounds=Number(args.rounds);
if(!Number.isInteger(rounds)||rounds<1||!['webgpu','webgl'].includes(args.renderer)
  ||!['rapier','cannon'].includes(args.physics)||!/^[-\w]+$/.test(args.label))throw Error('Invalid arguments');

// createSim captures Math.random at launch. Fix only the target selection
// tick, leaving Three.js identifiers and every other frame alone.
function installSelection(){
  const random=Math.random;
  Math.random=()=>window.selectSnap ? .5 : random();
}

async function harvest(action){
  const sim=window.testRun,s=sim.state,tree=s.trees[249];
  const snap=action==='snap';
  Object.assign(s,{x:snap?104:tree.x-.93,y:snap?54:tree.y,axe:6,yaw:0,pitch:0,viewYaw:0,orbitTime:0});
  for(let i=0;i<48;i++)await frameProbe.next();
  if(s.drops.length||tree.cut||s.defeat)throw Error('Unexpected initial state');
  await frameProbe.drain();
  await frameProbe.next();
  const step=sim.step,frames=[];
  let pending=true,simMs=0,hit=-1;
  sim.step=(dt,controls)=>{
    const first=pending;
    pending=false;
    if(first){
      if(snap)controls.snap=true;
      else{
        const point={x:tree.x-96-tree.wood.radius*tree.scale,y:sim.ground(tree.x,tree.y)+1,z:tree.y-64};
        Object.assign(controls,{strike:true,hit:{index:tree.index,x:-tree.wood.radius,y:1,z:0,point}});
      }
    }
    window.selectSnap=first&&snap;
    const start=performance.now();
    try{return step(dt,controls)}
    finally{
      simMs+=performance.now()-start;
      window.selectSnap=false;
    }
  };
  const start=performance.now();
  const first=frameProbe.serial;
  let last=start,skipped=frameProbe.skipped;
  // 1,000 actual draws give 10 slow frames per trial. Keep subsequent
  // contacts, the fading crowns and pursuit in the trace.
  while(frames.length<1000){
    await frameProbe.next();
    const now=performance.now();
    if(hit<0&&s.drops.length)hit=frames.length;
    frames.push({gap:now-last,cpu:window.lastCpu,sim:simMs,skips:frameProbe.skipped-skipped});
    skipped=frameProbe.skipped;
    simMs=0;last=now;
  }
  sim.step=step;
  if(frameProbe.serial-first!==frames.length)throw Error('Missing game frames');
  await frameProbe.drain();
  const end=performance.now();
  if(hit<0)throw Error('No tree fell');
  const cut=s.trees.filter(t=>t.cut).map(t=>t.index);
  const peak=key=>+Math.max(...frames.map(f=>f[key])).toFixed(2);
  return {action,readyMs:Math.round(window.readyAt),cut,hit,impactGap:+frames[hit].gap.toFixed(2),
    impactSim:+frames[hit].sim.toFixed(2),peakCpu:peak('cpu'),peakSim:peak('sim'),
    fps:+(1000*frames.length/(end-start)).toFixed(1),drainMs:+(end-last).toFixed(2),frames};
}

const results=[];
for(let round=1;round<=rounds;round++){
  for(const action of ['chop','snap']){
    await withGame(async(browser,origin)=>{
      const refreshProbe=await probeRefresh(browser);
      assert.ok(refreshProbe>75,'Chrome may still be refresh-limited');
      const {page,clean}=await openGame(browser,origin+'/?test&renderer='+args.renderer+'&physics='+args.physics,
        {viewport:{width:1920,height:1080},init:[installFrameProbe,installSelection]});
      const view=page.locator('#view');
      assert.equal(await view.getAttribute('data-renderer'),args.renderer==='webgpu'?'WebGPU':'WebGL 2');
      assert.equal((await view.getAttribute('data-physics')).toLowerCase(),args.physics);
      await enterGame(page);
      const row=await page.evaluate(harvest,action);
      await clean();
      Object.assign(row,frameStats(row.frames));
      assert.equal(row.cut.length,action==='chop'?1:12);
      if(action==='chop')assert.deepEqual(row.cut,[249]);
      const previous=results.find(r=>r.action===action);
      if(previous)assert.deepEqual(row.cut,previous.cut);
      results.push({round,refreshProbe,chrome:browser.version(),...row});
      const {frames,cut,...summary}=row;
      console.log(round,summary);
      await writeFile('.work/browser/'+args.label+'.json',JSON.stringify({args,results},null,2)+'\n');
    },args.root,false,{uncapped:true});
  }
}
