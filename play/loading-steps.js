// Unlike requestAnimationFrame, a task can also run in a hidden tab.
export const yieldForLoading=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));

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

// Game exports carry their own worker source. The two online modes load
// the same module from the server. A blocked worker falls back to local work.
export async function backgroundJob(data){
  if(typeof Worker==='undefined'||(data==='poster'&&typeof OffscreenCanvas==='undefined'))return;
  let url,worker;
  try{
    if(typeof __STARTUP_WORKER__==='string'){
      url=URL.createObjectURL(new Blob([__STARTUP_WORKER__],{type:'text/javascript'}));
      worker=new Worker(url);
    }else{
      worker=new Worker('./play/startup-worker.js',{type:'module'});
    }
    return await new Promise((resolve,reject)=>{
      worker.onmessage=event=>resolve(event.data);
      worker.onerror=event=>{event.preventDefault();reject(event.message)};
      worker.onmessageerror=reject;
      worker.postMessage(data);
    });
  }catch(error){
    console.warn('后台准备失败，改用本地分批构建',error);
  }finally{
    worker?.terminate();
    if(url)URL.revokeObjectURL(url);
  }
}
