// A chain of scheduler continuations can outrun rendering for many frames.
// Give paint a turn after a frame's worth of work, then resume in a new
// task. Keep short jobs cheap and allow loading to finish in a hidden tab.
const yieldTask=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));
let lastPaint=0;
export async function yieldForLoading(){
  if(typeof requestAnimationFrame==='function'&&!document.hidden&&performance.now()-lastPaint>=12){
    await new Promise(resolve=>{
      const raf=requestAnimationFrame(()=>{
        clearTimeout(timer);
        resolve();
      });
      // The page may be hidden or suspended after scheduling the frame.
      const timer=setTimeout(()=>{cancelAnimationFrame(raf);resolve()},80);
    });
    lastPaint=performance.now();
  }
  await yieldTask();
}

export async function buildInBatches(steps){
  let start=performance.now();
  for(;;){
    const step=steps.next();
    if(step.done)return step.value;
    if(performance.now()-start>=12){
      await yieldForLoading();
      start=performance.now();
    }
  }
}

// The editor and tools need a synchronous build. The game consumes the
// same generator in batches, preserving object order and random samples.
export function buildNow(steps){
  let step;
  do{step=steps.next()}while(!step.done);
  return step.value;
}

export function staged(build){
  const run=(...args)=>buildNow(build(...args));
  run.batched=(...args)=>buildInBatches(build(...args));
  return run;
}

// Offline exports embed the worker. Cached LAN builds use a hashed file,
// while source builds retain the live module graph for development.
export async function backgroundJob(data){
  if(typeof Worker==='undefined'||(data==='poster'&&typeof OffscreenCanvas==='undefined'))return;
  let url,worker,timer;
  try{
    if(typeof __STARTUP_WORKER__==='string'){
      url=URL.createObjectURL(new Blob([__STARTUP_WORKER__],{type:'text/javascript'}));
      worker=new Worker(url);
    }else if(typeof __STARTUP_WORKER_URL__==='string'){
      worker=new Worker(__STARTUP_WORKER_URL__);
    }else{
      worker=new Worker('./play/startup-worker.js',{type:'module'});
    }
    return await new Promise((resolve,reject)=>{
      worker.onmessage=event=>resolve(event.data);
      worker.onerror=event=>{event.preventDefault();reject(event.message)};
      worker.onmessageerror=reject;
      // A stalled module request may never emit an error or a reply.
      timer=setTimeout(()=>reject(new Error('后台准备超时')),12000);
      worker.postMessage(data);
    });
  }catch(error){
    console.warn('后台准备失败，改用本地分批构建',error);
  }finally{
    clearTimeout(timer);
    worker?.terminate();
    if(url)URL.revokeObjectURL(url);
  }
}
