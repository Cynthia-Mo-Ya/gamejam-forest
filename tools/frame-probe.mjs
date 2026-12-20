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
  let blocked=false,suspended,serial=0,skipped=0,gameFrame,listener;
  // An older comparison checkout passed via --root has no registration hook.
  const isGame=fn=>gameFrame?fn===gameFrame:fn.name==='animate';
  window.requestAnimationFrame=fn=>!isGame(fn)?raf(fn):raf(now=>{
    if(blocked){suspended=fn;return}
    const start=performance.now();
    if(fn(now)===false){skipped++;return}
    window.lastCpu=performance.now()-start;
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
