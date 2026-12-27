// This is a visual comparison, independent of the timed benchmarks. Drive
// the game's own director at fixed audio marks, including the split, then
// walk the same four sight lines around the cabin. No screenshot readbacks
// or substitute clocks run in the game or performance tests.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import sharp from 'sharp';
import {checkPlayerBuild} from './benchmark-report.mjs';
import {benchmarkEntry,openGame,withGame} from './browser-game.mjs';

const {values}=parseArgs({options:{
  reference:{type:'string'},root:{type:'string',default:'.'},label:{type:'string'},
  renderer:{type:'string',default:'both'},mobile:{type:'boolean'}
}});
const mobile=!!values.mobile;
const names={webgl:'WebGL 2',webgpu:'WebGPU',webgl2:'WebGL 2 · TSL'};
const renderers=values.renderer==='both'?['webgl','webgpu']:[values.renderer];
assert.ok(renderers.every(r=>Object.hasOwn(names,r)));
const label=values.label||(mobile?'views-mobile':'views');
assert.match(label,/^[a-z0-9_-]+$/i);
const out='.work/browser/'+label;
const shots=[0,.4,1.8,2.65,3.18,4.19,6.05,6.56,8.67,9.13,10.17,11.01,11.94,12.8,15.08,16.9,
  17.99,18.97,19.45,20.95,21.94,22.49,22.88,24.4,26.24,28.59,30.44,32.65,34.58,35.3,
  37.48,38.1,41.99,42.33,43.95,44.58,45.39];

function fixedClock(){
  // Prevent the play loop moving the camera between the four cabin poses.
  let game,seed=23;
  const raf=requestAnimationFrame.bind(window);
  window.frameProbe={track(fn){game=fn}};
  window.requestAnimationFrame=fn=>game===fn?0:raf(fn);
  Math.random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const proto=HTMLMediaElement.prototype;
  const clock=Object.getOwnPropertyDescriptor(proto,'currentTime'),play=proto.play;
  window.stamp=0;
  Object.defineProperty(proto,'currentTime',{...clock,get(){
    return this.closest('.rg-opening')?window.stamp:clock.get.call(this);
  }});
  proto.play=function(){return this.closest('.rg-opening')?Promise.resolve():play.call(this)};
}

function capture(){
  const {draw}=testRender;
  const take=draw.take;
  window.snap=film=>{
    const view=document.querySelector('#view'),buffer=document.createElement('canvas');
    const hud=document.querySelector('.rg-opening .rg-film');
    buffer.width=view.width;buffer.height=view.height;
    const c=buffer.getContext('2d');
    c.drawImage(view,0,0);
    if(film)c.drawImage(hud,0,0,buffer.width,buffer.height);
    return buffer.toDataURL('image/png');
  };
  draw.take=function(s,dt,ctl,time){
    const result=take.apply(this,arguments);
    // The same director also warms the shaders before the dialog exists.
    // Capture live frames after captions, before the driver clears the buffer.
    if(document.querySelector('.rg-opening[open]')){
      queueMicrotask(()=>{window.picture={time,png:snap(true)}});
    }
    return result;
  };
}

async function photograph(renderer,root,side){
  const dir=out+'/'+renderer+'/'+side;
  await mkdir(dir,{recursive:true});
  return withGame(async(browser,origin)=>{
    const {page,clean}=await openGame(browser,origin+'/?test&renderer='+renderer,{
      mobile,dpr:mobile?3:1,init:fixedClock
    });
    assert.equal(await page.locator('#view').getAttribute('data-renderer'),names[renderer]);
    const entry=await benchmarkEntry(page);
    if(values.reference)checkPlayerBuild(entry);
    const files=[];
    async function save(shot,png){
      const file=shot+'.png';
      assert.match(png,/^data:image\/png;base64,/);
      await writeFile(dir+'/'+file,Buffer.from(png.split(',')[1],'base64'));
      files.push(file);
    }
    await page.evaluate(capture);
    await page.locator('[data-action=solo]').click();
    await page.locator('[data-action=new]').click();
    for(const time of shots){
      await page.evaluate(t=>window.stamp=t,time);
      await page.waitForFunction(t=>window.picture?.time===t,time);
      await save(time,await page.evaluate(()=>window.picture.png));
    }
    await page.evaluate(()=>document.querySelector('.rg-opening audio').dispatchEvent(new Event('ended')));
    await page.waitForSelector('.face-studio[open],.rg-error:not([hidden])');
    await clean();
    await page.waitForSelector('.face-studio[open]');
    await page.keyboard.press('Enter');
    await page.locator('.fs-confirm').click();
    await page.locator('.rg-welcome-start').click();
    await page.evaluate(()=>{testRun.step(0);testRender.draw.motion.reset()});
    for(const yaw of [-Math.PI/2,0,Math.PI/2,Math.PI]){
      const png=await page.evaluate(yaw=>{
        Object.assign(testRun.state,{x:22,y:90.88,yaw,viewYaw:0,thirdPerson:true,orbitTime:0,pitch:0,dayTime:0});
        testRender.draw.motion.reset();
        testRender.draw(0,{reset:true},0);
        return snap(false);
      },yaw);
      await save('room'+yaw.toFixed(2),png);
    }
    await clean();
    console.log(dir,files.length,'PNG');
    return {dir,files,entry,chrome:browser.version()};
  },root);
}

async function compare(before,after){
  assert.deepEqual(before.files,after.files);
  const results=[];
  for(const file of after.files){
    const raw=dir=>sharp(dir+'/'+file).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const {data,info}=await raw(before.dir),next=await raw(after.dir);
    for(const key of ['width','height','channels'])assert.equal(next.info[key],info[key],file+' '+key);
    let changed=0,over=0,sum=0,peak=0;
    for(let i=0;i<data.length;i+=3){
      let max=0;
      for(let j=0;j<3;j++){
        const d=Math.abs(data[i+j]-next.data[i+j]);
        sum+=d;max=Math.max(max,d);
      }
      if(max>0)changed++;
      if(max>8)over++;
      peak=Math.max(peak,max);
    }
    const pixels=info.width*info.height;
    results.push({file,resolution:info.width+'x'+info.height,peak,mae:+(sum/data.length).toFixed(5),
      changedPct:+(changed/pixels*100).toFixed(4),over8Pct:+(over/pixels*100).toFixed(4)});
  }
  // Report any differences for inspection. Time-dependent shadows, animated
  // foliage and intentional fixes must be judged in the captured views.
  console.table(results.filter(r=>r.peak));
  console.log('Identical',results.filter(r=>!r.peak).length,'of',results.length);
  return results;
}

const reports=[];
for(const renderer of renderers){
  const before=values.reference&&await photograph(renderer,values.reference,'reference');
  const after=await photograph(renderer,values.root,'current');
  reports.push({renderer,before,after,differences:before&&await compare(before,after)});
  await writeFile(out+'/comparison.json',JSON.stringify({mobile,reports},null,2));
}
