import {buildNow} from '../../packages/gameplay/build-now.ts';
export {buildNow};
declare const __STARTUP_WORKER__:string;
declare const __STARTUP_WORKER_URL__:string;
type ScheduledHost = {scheduler?: {yield?(): Promise<void>}};
type GroundJob={layout:import('../../packages/simulation/state.ts').Layout;mobile:boolean};
export type StartupJob='poster'|GroundJob;
export interface TerrainGrid {
  rows: number;
  cols: number;
  positions: Float32Array;
  colors: Float32Array;
  path: Float32Array;
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
}


// A chain of scheduler continuations can outrun rendering for many frames.
// Give paint a turn after a frame's worth of work, then resume in a new
// task. Keep short jobs cheap and allow loading to finish in a hidden tab.
const yieldTask=()=>(globalThis as ScheduledHost).scheduler?.yield?.()??new Promise<void>(resolve=>setTimeout(resolve,0));
let lastPaint=0;
export async function yieldForLoading(){
  if(typeof requestAnimationFrame==='function'&&!document.hidden&&performance.now()-lastPaint>=12){
    await new Promise<void>(resolve=>{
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

export async function buildInBatches<T>(steps:Iterator<unknown,T>){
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

export function staged<A extends unknown[],T>(build:(...args:A)=>Iterator<unknown,T>){
  const run=(...args:A)=>buildNow(build(...args));
  run.batched=(...args:A)=>buildInBatches(build(...args));
  return run;
}

// Offline exports embed the worker. Cached LAN builds use a hashed file,
// while source builds retain the live module graph for development.
export function backgroundJob(data:'poster'):Promise<ImageData|undefined>;
export function backgroundJob(data:GroundJob):Promise<TerrainGrid|undefined>;
export async function backgroundJob(data:StartupJob){
  if(typeof Worker==='undefined'||(data==='poster'&&typeof OffscreenCanvas==='undefined'))return;
  let url:string|undefined,created:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  try{
    if(typeof __STARTUP_WORKER__==='string'){
      url=URL.createObjectURL(new Blob([__STARTUP_WORKER__],{type:'text/javascript'}));
      created=new Worker(url);
    }else if(typeof __STARTUP_WORKER_URL__==='string'){
      created=new Worker(__STARTUP_WORKER_URL__);
    }else{
      created=new Worker('./play/startup-worker.ts',{type:'module'});
    }
    const worker=created;
    return await new Promise<ImageData|TerrainGrid>((resolve,reject)=>{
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
    created?.terminate();
    if(url)URL.revokeObjectURL(url);
  }
}
