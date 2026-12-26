// Injected at document start into the test host only. Exercise the normal
// launcher and clocks without test globals or a synthetic renderer.
async function check(mode,url,playback,profile){
  const now=()=>Math.round(performance.now());
  const report=(name,details={})=>webkit.messageHandlers.qa.postMessage({name,at:now(),...details});
  const fail=text=>report('fail',{text:String(text).slice(0,500)});
  const get=selector=>document.querySelector(selector);
  const check=(value,message)=>{if(!value)throw Error(message)};
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(selector){
    const start=now();
    while(!get(selector)){
      check(now()-start<180000,'Timeout '+selector);
      check(!get('.rg-error[open]'),get('.rg-error p')?.textContent);
      await wait(60);
    }
    return get(selector);
  }
  const key=(node,code)=>node.dispatchEvent(new KeyboardEvent('keydown',{code,key:code,bubbles:true}));
  addEventListener('error',e=>fail(e.message));
  addEventListener('unhandledrejection',e=>fail(e.reason));
  document.addEventListener('webglcontextlost',()=>fail('Lost WebGL context'),true);
  const log=console.error;
  console.error=(...args)=>{fail(args.join(' '));log.apply(console,args)};
  const samples={loading:[],film:[],spawn:[]};
  const spans=[],gpuJobs={},stalls=[],timeline=[];
  let loading=true,stage,queued=false,last=now(),track,peak=0,firstMotion;
  function loadingFrame(){
    if(!loading)return;
    const t=now();
    if(t-last>50)spans.push([last,t-last]);
    samples.loading.push(t);
    last=t;
    requestAnimationFrame(loadingFrame);
  }
  requestAnimationFrame(loadingFrame);
  // Synchronous driver stalls are easier to attribute separately. These
  // wrappers are opt-in because their own timing changes frame measurements.
  if(profile==='trace'){
    const used=new WeakSet();
    function record(name,start){
      const bin=Math.floor(start/250);
      if(timeline.at(-1)?.bin!==bin)timeline.push({bin});
      const group=timeline.at(-1);
      group[name]=(group[name]??0)+1;
    }
    for(const name of ['getProgramParameter','getActiveUniform','getUniformLocation',
      'getShaderParameter','useProgram','linkProgram','compileShader','getError','texImage2D',
      'texSubImage2D','drawElements','drawArrays','readPixels','getExtension']){
      const proto=WebGL2RenderingContext.prototype,original=proto[name];
      proto[name]=function(...args){
        const start=now();
        try{
          const result=original.apply(this,args);
          if(name==='linkProgram')record('linked',start);
          if(name==='useProgram'&&args[0]&&!used.has(args[0])){
            used.add(args[0]);record('firstUse',start);
          }
          if(name==='getProgramParameter'&&args[1]===0x91b1&&result)record('ready',start);
          return result;
        }finally{
          const cost=now()-start;
          if(cost>10){
            const row=[start,cost];
            if(name.startsWith('tex')){
              const source=args.at(-1);
              if(source?.width)row.push(source.width,source.height,source.constructor.name);
            }
            (gpuJobs[name]??=[]).push(row);
          }
        }
      };
    }
  }
  function stats(times){
    const gaps=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>b-a);
    const slow=gaps.slice(0,Math.ceil(gaps.length*.01));
    const total=slow.reduce((s,v)=>s+v,0);
    return {frames:times.length,first:times[0],last:times.at(-1),maxMs:gaps[0],
      low1:total?+(1000*slow.length/total).toFixed(1):null,over50:gaps.filter(g=>g>50).length};
  }
  // Exclude the studio handoff hidden under the wipe. It reuses #view.
  function count(proto,method){
    if(!proto)return;
    const original=proto[method];
    proto[method]=function(...args){
      if(stage==='film'&&track?.closest('.is-leaving'))stage=null;
      if(stage&&!queued&&this.canvas.id==='view'){
        samples[stage].push(now());
        if(stage==='film'&&track){
          const time=track.currentTime;
          if(time>0)firstMotion??=samples.film.at(-1);
          const gap=samples.film.at(-1)-samples.film.at(-2);
          if(gap>75)stalls.push([+peak.toFixed(2),+time.toFixed(2),gap]);
          peak=Math.max(peak,time);
        }
        queued=true;
        queueMicrotask(()=>{queued=false});
      }
      return original.apply(this,args);
    };
  }
  count(window.GPUCanvasContext?.prototype,'getCurrentTexture');
  count(window.WebGL2RenderingContext?.prototype,'clear');
  try{
    const solo=await until('.rg-load.ready .rg-sign [data-action=solo]:enabled');
    loading=false;
    report('loading',{...stats(samples.loading),gaps:spans.sort((a,b)=>b[1]-a[1]).slice(0,12),gpuJobs});
    const view=get('#view'),hud=get('.rg-hud');
    const info=()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,
      renderer:view.dataset.renderer,physics:view.dataset.physics,canvas:[view.width,view.height]});
    const safe=hud.getBoundingClientRect();
    report('menu',{...info(),safe:[safe.left,safe.top,safe.right,safe.bottom]});
    check(innerWidth>innerHeight&&matchMedia('(pointer:coarse)').matches,'Expected landscape touch');
    check(!!get('.rg-dev-open')===(mode==='dev'),'Developer tool mismatch');
    if(mode==='douyin')check(!get('#show-performance,.rg-fullscreen,[data-action=party]'),'Unexpected controls');
    else check(get('#show-performance').checked===(mode==='dev'),'Frame panel mismatch');
    check(!!get('.rg-lan-badge')===(mode!=='offline'&&mode!=='douyin'),'Lobby mismatch');
    check(view.dataset.physics==='Rapier','Unexpected fallback '+view.dataset.physics);
    function inside(selector){
      const el=get(selector),rect=el.getBoundingClientRect();
      const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
      check(rect.width&&rect.height&&rect.left>=safe.left-1&&rect.right<=safe.right+1&&
        rect.top>=safe.top-1&&rect.bottom<=safe.bottom+1,
        selector+' outside safe area '+JSON.stringify(rect.toJSON()));
      check(el.contains(document.elementFromPoint(x,y)),selector+' covered');
      return el;
    }
    const fullscreen=get('.rg-fullscreen');
    if(mode!=='douyin'&&!fullscreen.hidden){
      inside('.rg-fullscreen').click();
      // WKWebView does not grant activation to synthetic clicks.
      const gate=await until('.rg-rotate[open]');
      if(mode==='offline')check(gate.textContent.includes('本地 HTML'),'Online guide shown for file');
      check(gate.scrollHeight<=gate.clientHeight+1,'Fullscreen notice clipped');
      gate.querySelector('button').click();
      check(!gate.open,'Fullscreen notice still open');
    }
    solo.click();
    const start=await until('.rg-sign [data-action=new]:enabled');
    stage='film';
    const clicked=now();
    start.click();
    const film=await until('.rg-opening[open]');
    track=film.querySelector('audio');
    await wait(450);
    report('opening',info());
    if(playback!=='full')key(film,'Space');
    await until('.face-studio[open]');
    report('studio',{...stats(samples.film),audio:peak,firstShot:samples.film[0]-clicked,
      firstMotion:firstMotion?firstMotion-clicked:null,stalls:stalls.sort((a,b)=>b[2]-a[2]).slice(0,16)});
    stage=null;
    check(samples.film.length>1,'Opening did not render');
    if(playback==='full'){
      check(samples.film.at(-1)-samples.film[0]>44000,'Opening did not play through');
      check(peak>44,'Soundtrack did not advance');
    }
    key(window,'Enter');
    const confirm=await until('.face-studio[open] .fs-confirm:enabled');
    confirm.click();
    await until('.rg-hud.is-live');
    const welcome=await until('.rg-welcome[open] .rg-welcome-start');
    stage='spawn';
    welcome.click();
    await until('.rg-hud.is-live:not(.is-welcoming)');
    await wait(1000);
    for(const selector of ['.rg-stick','.rg-strike','.rg-actions [data-action=jump]','.rg-map-toggle']){
      inside(selector);
    }
    const error=get('.rg-error[open]');
    check(!error,error?.textContent);
    check(samples.spawn.length>1,'Spawn did not render');
    if(mode==='offline'||mode==='douyin'){
      check(!performance.getEntriesByType('resource').some(r=>/^(https?|wss?):/.test(r.name)),'External request');
    }
    if(profile==='trace')report('driver',{timeline,gpuJobs});
    report('pass',{...info(),spawn:stats(samples.spawn)});
  }catch(error){fail(error)}
}
