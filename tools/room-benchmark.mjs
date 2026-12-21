// One real canvas and seven real socket clients. The browser hosts a room,
// sees all seven rigs appear together, then tracks the group near and far.
// Use a normal refresh rate so time-based traffic and playback stay realistic.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {createLanNet} from '../play/net.js';
import {playbackDelay} from '../play/player-sync.js';
import {createSim} from '../play/sim.js';
import {defaults} from '../play/face-config.js';
import layout from '../design/layout.json' with {type:'json'};
import {benchmarkEntry,enterGame,openGame,withGame} from './browser-game.mjs';
import {frameStats,installFrameProbe} from './frame-probe.mjs';
import {saveBenchmark} from './benchmark-report.mjs';
import {roomLink} from './room-link.mjs';

const {values}=parseArgs({options:{mobile:{type:'boolean'},label:{type:'string'},
  root:{type:'string',default:'.'},delay:{type:'string',default:'0'},jitter:{type:'string',default:'0'},
  renderer:{type:'string',default:'both'},rounds:{type:'string',default:'1'}}});
const engines={webgl:'WebGL 2',webgpu:'WebGPU'};
const renderers=values.renderer==='both'?Object.keys(engines):[values.renderer];
const mobile=!!values.mobile,rounds=Number(values.rounds),room='FRAME',guests=7;
const delay=Number(values.delay),jitter=Number(values.jitter);
assert.ok(delay>=0&&delay<=250&&jitter>=0&&jitter<=delay,'Use 0 <= jitter <= delay <= 250 ms per direction');
assert.ok(Number.isInteger(rounds)&&rounds>0&&renderers.every(r=>Object.hasOwn(engines,r)));

function guest(i){
  const sim=createSim({...layout,tutorial:false});
  const net=createLanNet(sim);
  const s=sim.state;
  Object.assign(s,{x:42,y:90+i-3,yaw:Math.PI,toolIdle:3,
    characterFace:defaults(),jumpVelocity:0,bearRecoil:null,deliveryChase:false,deliveryPace:0});
  return {
    join:wsUrl=>net.connect({wsUrl,room,mode:'join',name:'伐木工'+(i+1)}),
    move(time,away){
      s.x=(away?156:42)+.85*Math.sin(time*3+i*.3);
      s.yaw=Math.cos(time*3+i*.3)>=0?0:Math.PI;
      s.running=true;
      net.tick(.05);
    },
    close(){net.disconnect();sim.physics.reset()}
  };
}

async function observe({guests,seconds,joining,defaultDelay}){
  const peers=testRun.state.remotePeers;
  const trace=[];
  // At the two steady distances the seven targets follow continuous sine
  // waves. Count repeated positions separately from long rendering frames.
  const prior=new Map(),steps=[],delays=[];
  let held=0,peakHold=0,oldest=0;
  let submitted=0;
  const {renderer}=testRender,render=renderer.render;
  // Count the actual nameplates in the submitted scene. A connected socket
  // with a pose can still be waiting for its renderable character.
  if(joining)renderer.render=function(scene){
    if(scene.isScene){
      let names=0;
      for(const child of scene.children){
        if(!child.isSprite||!child.visible)continue;
        const image=child.material.map?.image;
        if(image?.width===320&&image?.height===80)names++;
      }
      submitted=Math.max(submitted,names);
    }
    return render.apply(this,arguments);
  };
  await frameProbe.next();
  const start=performance.now();
  let last=start,previous=frameProbe.skipped,ready,drawn;
  if(joining)window.recordingRoom=true;
  do{
    await frameProbe.next();
    const t=performance.now();
    const count=peers.size;
    if(!ready&&count===guests&&[...peers.values()].every(p=>p.lastSeen!==null))ready=t;
    if(joining&&!drawn&&submitted===guests){
      drawn=t;
      renderer.render=render;
    }
    if(!joining)for(const peer of peers.values()){
      const x=peer.current.x;
      delays.push(peer.playback?.delay??defaultDelay);
      const last=prior.get(peer.id);
      if(last){
        steps.push(Math.abs(x-last.x));
        if(x===last.x){
          held++;
          peakHold=Math.max(peakHold,t-last.time);
        }else{
          last.x=x;
          last.time=t;
        }
      }else prior.set(peer.id,{x,time:t});
      oldest=Math.max(oldest,t-peer.lastSeen);
    }
    trace.push({gap:t-last,cpu:window.lastCpu,skips:frameProbe.skipped-previous,count,calls:testMetrics().calls,
      submitted:joining?submitted:undefined});
    previous=frameProbe.skipped;
    last=t;
    if(last-start>20000)throw Error('Not all guests appeared');
  }while(!ready||(joining&&!drawn)||last-ready<seconds*1000);
  const motion=steps.length?{
    heldPct:+(100*held/steps.length).toFixed(2),peakHoldMs:Math.round(peakHold),
    bufferMs:Math.round(delays.sort((a,b)=>a-b)[delays.length>>1]),
    oldestMs:Math.round(oldest),stepP99:+steps.sort((a,b)=>a-b)[Math.ceil(steps.length*.99)-1].toFixed(4)
  }:undefined;
  return {trace,motion,allSeen:ready-start,allDrawn:drawn&&Math.round(drawn-start),
    samples:[...peers.values()].map(p=>[p.target.x,p.current.x,last-p.lastSeen])};
}

async function run(renderer,round){
  return withGame(async(browser,origin)=>{
    const {page,clean}=await openGame(browser,origin+'/?test&renderer='+renderer,
      {mobile,dpr:mobile?3:1,init:installFrameProbe});
    const entry=await benchmarkEntry(page);
    assert.equal(await page.locator('#view').getAttribute('data-renderer'),engines[renderer]);
    assert.equal(await page.locator('#view').getAttribute('data-physics'),'Rapier');
    await enterGame(page,{name:'房主',create:room});
    await page.evaluate(async()=>{
      Object.assign(testRun.state,{x:38,y:90,yaw:0,pitch:-.07,viewYaw:0,orbitTime:0,thirdPerson:true});
      testRender.draw.motion.reset();
      for(let i=0;i<36;i++)await frameProbe.next();
    });

    const clients=Array.from({length:guests},(_,i)=>guest(i));
    const link=await roomLink(origin,delay,jitter);
    let timer,away=false;
    const rows=[];
    try{
      const collect=async(scene,measurement)=>{
        const {trace,samples,motion,allSeen,allDrawn}=await measurement;
        if(scene==='join')assert.equal(trace.at(-1).submitted,guests);
        assert.equal(samples.length,guests);
        for(const [x,shown,age] of samples){
          assert.ok(Math.abs(x-(away?156:42))<1&&Math.abs(shown-x)<2&&age<1000,
            'Stale remote playback '+JSON.stringify({x,shown,age}));
        }
        const median=name=>+trace.map(f=>f[name]).sort((a,b)=>a-b)[trace.length>>1].toFixed(2);
        const stats={renderer,round,scene,allSeen:Math.round(allSeen),allDrawn,frames:trace.length,
          cpu:median('cpu'),calls:median('calls'),...frameStats(trace),motion};
        if(motion)console.log(renderer,round,scene,motion);
        rows.push({stats,trace,samples});
        console.log(renderer,round,scene,'1% low',stats.low1,'max',stats.maxGap,'ms','over50',stats.over50,
          'cpu',stats.cpu,'ms','calls',stats.calls,...(allDrawn?['joined in',allDrawn,'ms']:[]));
      };
      const joining=page.evaluate(observe,{guests,seconds:2,joining:true});
      await page.waitForFunction(()=>window.recordingRoom);
      await Promise.all(clients.map(c=>c.join(link.wsUrl)));
      const start=performance.now();
      timer=setInterval(()=>{
        const t=(performance.now()-start)/1000;
        for(const client of clients)client.move(t,away);
      },50);
      await collect('join',joining);
      const movement={guests,seconds:4,defaultDelay:playbackDelay};
      await collect('near',page.evaluate(observe,movement));
      away=true;
      await page.waitForFunction(()=>[...testRun.state.remotePeers.values()].every(p=>p.current.x>150));
      await collect('away',page.evaluate(observe,movement));
    }finally{
      clearInterval(timer);
      for(const client of clients)client.close();
      link.close();
    }
    await page.waitForFunction(()=>testRun.state.remotePeers.size===0);
    await clean();
    return {chrome:browser.version(),entry,renderer,round,rows};
  },values.root);
}

const results=[];
for(let round=1;round<=rounds;round++)for(const renderer of renderers)results.push(await run(renderer,round));
await saveBenchmark(values.label||(mobile?'room-mobile':'room'),{mobile,rounds,guests,delay,jitter,results});
