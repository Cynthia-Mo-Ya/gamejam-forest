// From first navigation through a real opening and the first playable frames.
// No test globals, muted audio, seeks, forced renderer or shader warm-up.
import assert from 'node:assert/strict';
import {saveBenchmark} from './benchmark-report.mjs';
import {parseArgs} from 'node:util';
import {runEntries,entryOptions} from './entry-probe.mjs';
import {frameStats} from './frame-probe.mjs';
import {skipOpening} from './browser-game.mjs';

const {values}=parseArgs({options:{...entryOptions,
  rounds:{type:'string',default:'1'},skip:{type:'boolean'},seconds:{type:'string',default:'6'}
}});
const seconds=Number(values.seconds);
assert.ok(seconds>=2&&seconds<=120);

// Count real canvas submissions, not idle RAF callbacks. Collapse the mirror,
// shadow and split passes into the synchronous draw that produced the image.
function observeJourney(){
  let stage='',pending=false,media;
  const frames={film:[],spawn:[]},marks={};
  const now=()=>performance.now();
  function present(){
    pending=false;
    const time=now();
    const frame={time};
    if(stage==='film')frame.audio=media?.currentTime??0;
    frames[stage]?.push(frame);
  }
  function watch(prototype,name){
    const original=prototype[name];
    prototype[name]=function(...args){
      const value=original.apply(this,args);
      if(stage&&!pending&&this.canvas.id==='view'){
        pending=true;
        queueMicrotask(present);
      }
      return value;
    };
  }
  if(window.GPUCanvasContext)watch(GPUCanvasContext.prototype,'getCurrentTexture');
  watch(WebGL2RenderingContext.prototype,'clear');
  window.addEventListener('click',event=>{
    if(event.target.closest('[data-action=new]')){
      marks.click=now();
      stage='film';
    }
    if(event.target.closest('.fs-confirm'))marks.confirm=now();
    if(event.target.closest('.rg-welcome-start')){
      marks.start=now();
      stage='spawn';
    }
  },true);
  const open=new MutationObserver(()=>{
    const dialog=document.querySelector('.rg-opening[open]');
    if(dialog&&!media){
      media=dialog.querySelector('audio');
      marks.film=now();
      stage='film';
    }
    if(media&&stage==='film'&&(!dialog||dialog.classList.contains('is-leaving'))){
      marks.wipe=now();
      stage='';
    }
    if(!marks.studio&&document.querySelector('.face-studio[open]'))marks.studio=now();
    if(!marks.welcome&&document.querySelector('.rg-welcome[open]')){
      marks.welcome=now();
      open.disconnect();
    }
  });
  open.observe(document,{attributes:true,subtree:true,attributeFilter:['open','class']});
  window.journey={frames,marks};
}

function summarize(frames){
  assert.ok(frames.length>=2,'Missing submissions');
  const trace=frames.slice(1).map(({time,audio},i)=>({gap:time-frames[i].time,audio}));
  const elapsed=frames.at(-1).time-frames[0].time;
  return {frames:frames.length,fps:+(1000*trace.length/elapsed).toFixed(1),
    ...frameStats(trace),worstAt:trace.toSorted((a,b)=>b.gap-a.gap)[0].audio};
}

const result=await runEntries(values,async({page,load,mobile})=>{
  await page.addInitScript(observeJourney);
  const info=await load();
  const press=selector=>mobile?page.locator(selector).tap():page.locator(selector).click();
  await press('.rg-sign [data-action=solo]');
  await press('.rg-sign [data-action=new]');
  if(values.skip)await skipOpening(page,mobile);
  await page.locator('.face-studio[open]').waitFor({timeout:90000});
  await page.keyboard.press('Enter');
  await press('.fs-confirm');
  await press('.rg-welcome-start');
  await page.waitForFunction(seconds=>performance.now()-journey.marks.start>=seconds*1000,seconds,
    {timeout:seconds*1000+15000});
  const {marks,frames}=await page.evaluate(()=>window.journey);
  assert.ok(frames.film[0].time>=marks.click&&frames.spawn[0].time>=marks.start);
  if(!values.skip)assert.ok(frames.film.at(-1).audio>45,'Film did not play to completion');
  const latency={
    firstShot:Math.round(frames.film[0].time-marks.click),
    firstMotion:Math.round(frames.film.find(f=>f.audio>0)?.time-marks.click),
    handoff:Math.round(marks.studio-marks.wipe),
    lower:Math.round(marks.welcome-marks.confirm),
    firstPlayable:Math.round(frames.spawn[0].time-marks.start)
  };
  assert.ok(Object.values(latency).every(ms=>ms>=0));
  const film=summarize(frames.film),spawn=summarize(frames.spawn);
  console.log(info.mode,info.round,info.renderer,info.physics,'menu',info.ready,'ms',latency);
  console.table({film,spawn});
  return [{...info,latency,film,spawn,marks,frames}];
});
const name=values.label||(values.mobile?'journey-mobile':'journey');
await saveBenchmark(name,{...result,skip:!!values.skip});
