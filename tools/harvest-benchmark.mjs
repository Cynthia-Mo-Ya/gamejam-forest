// Each action gets a fresh browser. "mark" leaves the tree standing,
// "chop" fells one birch and "snap" fells twelve trees together.
import assert from 'node:assert/strict';
import {benchmarkBuilds,checkPlayerBuild,saveBenchmark} from './benchmark-report.mjs';
import {parseArgs} from 'node:util';
import {benchmarkEntry,enterGame,openGame,withGame} from './browser-game.mjs';
import {installFrameProbe,probeRefresh,frameStats} from './frame-probe.mjs';

const {values:args}=parseArgs({options:{
  root:{type:'string',default:'.'},label:{type:'string',default:'harvest'},reference:{type:'string'},
  renderer:{type:'string',default:'webgpu'},physics:{type:'string',default:'rapier'},
  rounds:{type:'string',default:'3'},frames:{type:'string',default:'1000'},
  actions:{type:'string',default:'chop,snap'},capped:{type:'boolean'},mobile:{type:'boolean'}
}});
const rounds=Number(args.rounds),frameCount=Number(args.frames),actions=args.actions.split(',');
if(!Number.isInteger(rounds)||rounds<1||!['webgpu','webgl'].includes(args.renderer)
  ||!Number.isInteger(frameCount)||frameCount<240||actions.some(a=>!['mark','chop','snap'].includes(a))
  ||!['rapier','cannon'].includes(args.physics)||!/^[-\w]+$/.test(args.label))throw Error('Invalid arguments');

// createSim captures Math.random at launch. Fix only the target selection
// tick, leaving Three.js identifiers and every other frame alone.
function installSelection(){
  const random=Math.random;
  Math.random=()=>window.selectSnap ? .5 : random();
}

async function harvest({action,frameCount}){
  const sim=window.testRun,s=sim.state,tree=s.trees[249];
  const snap=action==='snap';
  const mark=action==='mark';
  // This clearing selects twelve trees on both the source map and the
  // published map. All twelve in the published scene have editor paint.
  Object.assign(s,{x:snap?105:tree.x-.93,y:snap?51.5:tree.y,axe:mark?2:6,yaw:0,pitch:0,viewYaw:0,orbitTime:0});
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
  // The default 1,000 actual draws include the fading crowns and pursuit.
  while(frames.length<frameCount){
    await frameProbe.next();
    const now=performance.now();
    if(hit<0&&(mark?tree.marks.length:s.drops.length))hit=frames.length;
    frames.push({gap:now-last,cpu:window.lastCpu,sim:simMs,skips:frameProbe.skipped-skipped});
    skipped=frameProbe.skipped;
    simMs=0;last=now;
  }
  sim.step=step;
  if(frameProbe.serial-first!==frames.length)throw Error('Missing game frames');
  await frameProbe.drain();
  const end=performance.now();
  if(hit<0)throw Error('No contact');
  const cut=s.trees.filter(t=>t.cut).map(t=>t.index);
  function peak(key,until=frames.length){
    let high=0;
    for(let i=0;i<until;i++)high=Math.max(high,frames[i][key]);
    return +high.toFixed(2);
  }
  return {action,readyMs:Math.round(window.readyAt),cut,hit,impactGap:+frames[hit].gap.toFixed(2),
    windupCpu:peak('cpu',hit),impactCpu:+frames[hit].cpu.toFixed(2),
    impactSim:+frames[hit].sim.toFixed(2),peakCpu:peak('cpu'),peakSim:peak('sim'),
    fps:+(1000*frames.length/(end-start)).toFixed(1),drainMs:+(end-last).toFixed(2),frames};
}

const builds=benchmarkBuilds(args);
const cuts=new Map();
for(let round=1;round<=rounds;round++){
  for(const action of actions)for(const {root,label,results} of builds){
    await withGame(async(browser,origin)=>{
      const refreshProbe=args.capped?undefined:await probeRefresh(browser);
      if(!args.capped)assert.ok(refreshProbe>75,'Chrome may still be refresh-limited');
      const {page,clean}=await openGame(browser,origin+'/?test&renderer='+args.renderer+'&physics='+args.physics,
        {mobile:args.mobile,dpr:args.mobile?2:1,viewport:args.mobile?undefined:{width:1920,height:1080},
          init:[installFrameProbe,installSelection]});
      const entry=await benchmarkEntry(page);
      if(args.reference)checkPlayerBuild(entry);
      const view=page.locator('#view');
      assert.equal(await view.getAttribute('data-renderer'),args.renderer==='webgpu'?'WebGPU':'WebGL 2');
      assert.equal((await view.getAttribute('data-physics')).toLowerCase(),args.physics);
      await enterGame(page);
      const row=await page.evaluate(harvest,{action,frameCount});
      await clean();
      Object.assign(row,frameStats(row.frames));
      assert.equal(row.cut.length,action==='snap'?12:action==='chop'?1:0);
      if(action==='chop')assert.deepEqual(row.cut,[249]);
      if(cuts.has(action))assert.deepEqual(row.cut,cuts.get(action));
      else cuts.set(action,row.cut);
      results.push({round,entry,refreshProbe,chrome:browser.version(),...row});
      const {frames,cut,...summary}=row;
      console.log(label,round,summary);
      await saveBenchmark(label,{args:{...args,root,label},results});
    },root,false,{uncapped:!args.capped});
  }
  builds.reverse();
}
