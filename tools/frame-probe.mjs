// An empty page may still idle at 60 Hz with both flags set. Issue a real
// clear each frame to probe the active compositor without running the game.
export async function probeRefresh(browser){
  const page=await browser.newPage();
  try{
    return await page.evaluate(async()=>{
      const canvas=document.body.appendChild(document.createElement('canvas'));
      const gl=canvas.getContext('webgl2');
      const next=()=>new Promise(requestAnimationFrame);
      await next();
      const start=performance.now();
      let frames=0;
      do{
        gl.clearColor(frames%2,0,0,1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        await next();
        frames++;
      }while(frames<300&&performance.now()-start<500);
      return Math.round(frames*1000/(performance.now()-start));
    });
  }finally{await page.close()}
}

// Inject only into a fresh benchmark browser. Preserve the actual game RAF
// and fixed simulation clock. Count complete renders, including a final
// GPU queue drain, to avoid reporting a burst of queued commands as FPS.
export function installFrameProbe(){
  let device;
  if(window.GPUCanvasContext){
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(options){
      if(this.canvas.id==='view')device=options.device;
      return configure.call(this,options);
    };
  }
  async function drain(){
    if(device)return device.queue.onSubmittedWorkDone();
    const gl=document.querySelector('#view').getContext('webgl2');
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(!fence)throw Error('WebGL fence unavailable');
    gl.flush();
    try{
      const deadline=performance.now()+5000;
      for(;;){
        const state=gl.clientWaitSync(fence,0,0);
        if(state===gl.ALREADY_SIGNALED||state===gl.CONDITION_SATISFIED)return;
        if(state===gl.WAIT_FAILED||performance.now()>deadline)throw Error('WebGL fence failed');
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }finally{gl.deleteSync(fence)}
  }
  const raf=window.requestAnimationFrame.bind(window);
  // The LAN bundle minifies callback names. Compare the function itself.
  let blocked=false,suspended,serial=0,skipped=0,skippedCpu=0,gameFrame,listener;
  // An older comparison checkout passed via --root has no registration hook.
  const isGame=fn=>gameFrame?fn===gameFrame:fn.name==='animate';
  window.requestAnimationFrame=fn=>!isGame(fn)?raf(fn):raf(now=>{
    if(blocked){suspended=fn;return}
    const start=performance.now();
    if(fn(now)===false){
      skippedCpu+=performance.now()-start;
      skipped++;
      return;
    }
    window.lastCpu=performance.now()-start+skippedCpu;
    skippedCpu=0;
    serial++;
    const done=listener;
    listener=undefined;
    done?.();
  });
  window.frameProbe={
    track(fn){gameFrame=fn},
    get serial(){return serial},
    get skipped(){return skipped},
    // The game may advance simulation without submitting a new image.
    // A separate RAF ticker would count those empty intervals as frames.
    next(){
      return new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('No game frame for 10 seconds')),10000);
        listener=()=>{clearTimeout(timeout);resolve()};
      });
    },
    async drain(){
      blocked=true;
      try{await drain()}
      finally{
        blocked=false;
        if(suspended){requestAnimationFrame(suspended);suspended=null}
      }
    }
  };
}

// Optional diagnostic, separate from timing runs. Count the source bytes
// actually sent to WebGPU, including partial writes. ArrayBuffer units are
// bytes, whereas TypedArray offsets and lengths are in elements.
export function installUploadProbe(){
  if(!window.GPUQueue)return;
  const original=GPUQueue.prototype.writeBuffer;
  const stats={bytes:0,writes:0,large:0};
  GPUQueue.prototype.writeBuffer=function(buffer,offset,data,start=0,length){
    const unit=data.BYTES_PER_ELEMENT??1;
    const bytes=length===undefined?data.byteLength-start*unit:length*unit;
    stats.bytes+=bytes;
    stats.writes++;
    if(bytes>=1024*1024)stats.large++;
    return original.call(this,buffer,offset,data,start,length);
  };
  window.uploadProbe=stats;
}

// One interval per submitted game frame, including any intervening RAF
// callbacks that advanced the simulation but skipped drawing. Keep the trace
// chronological so a long gap can be matched to its CPU and skip counts.
export function frameStats(trace){
  const gaps=trace.map(f=>f.gap);
  const ordered=gaps.toSorted((a,b)=>a-b);
  const tail=Math.ceil(ordered.length/100);
  const slow=ordered.slice(-tail).reduce((a,b)=>a+b,0);
  const percentile=p=>+ordered[Math.ceil(ordered.length*p)-1].toFixed(2);
  return {
    low1:+(1000*tail/slow).toFixed(1),slowFrames:tail,
    p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),maxGap:percentile(1),
    over16:gaps.filter(t=>t>1000/60).length,
    over16Skipped:trace.filter(f=>f.gap>1000/60&&f.skips>0).length,
    over33:gaps.filter(t=>t>33.5).length,
    over50:gaps.filter(t=>t>50).length
  };
}
