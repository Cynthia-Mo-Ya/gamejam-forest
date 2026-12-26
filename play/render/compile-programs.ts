import {setTarget} from './render-target.ts';
import type {Object3D,Camera,Scene,RenderTarget} from 'three';
import {glRenderer,type Renderer} from '../runtime/renderer.ts';
import {buildInBatches,yieldForLoading} from '../runtime/loading-steps.ts';

interface ProgramLike {
  usedTimes?: number;
  isReady?: () => boolean | null;
  getUniforms?: () => unknown;
}

// WebGL projects synchronously. Never leave an attachment or temporary
// scene visible while the driver finishes linking in the background.
export async function preparePrograms(renderer:Renderer,objects:Object3D,camera:Camera,
                                     scene:Scene=objects as Scene,target?:RenderTarget|null){
  if(!renderer.compileAsync)return;
  const programs=renderer.info&&'programs' in renderer.info?renderer.info.programs:null;
  const first=programs?.length;
  const trackPrograms=glRenderer(renderer)&&typeof renderer.compile==='function'&&programs;
  const start=performance.now();
  const previous=target?renderer.getRenderTarget():null;
  try{
    let pending;
    try{
      if(target)setTarget(renderer,target);
      if(trackPrograms)renderer.compile?.(objects,camera,scene);
      else pending=renderer.compileAsync(objects,camera,scene);
    }finally{
      if(target)setTarget(renderer,previous);
    }
    // Capture the new programs now. Another view may start compiling on
    // this context while we wait for KHR_parallel_shader_compile.
    const created=programs?.slice(first);
    if(trackPrograms&&created){
      // Submission alone can exhaust a frame. Let the driver start work
      // while the loading paper gets a turn, even without the KHR extension.
      const batch=created;
      if(batch.length&&performance.now()-start>=12){
        if(glRenderer(renderer))renderer.getContext?.().flush?.();
        await yieldForLoading();
      }
      await finishPrograms(batch,renderer,programs);
      return;
    }
    await pending;
    if(created)await buildInBatches(linkPrograms(created));
  }catch(error){
    console.warn('预编译失败，将在首次绘制时编译',error);
  }
}

// WebKit can cross a process boundary on every readiness query. Check
// each distinct program in submission order, waiting on just one pending
// link at a time. Three's per-material poll misses earlier variants and
// repeatedly queries the same program for every material that shares it.
async function finishPrograms(programs:ProgramLike[],renderer:Renderer,cache:ProgramLike[]){
  let start=performance.now();
  // Prewarming is optional. A stuck KHR status query must not strand the
  // loading screen. Restoring a context also replaces Three's entire cache.
  for(const program of programs){
    // Bound one stalled link, never the accumulated work of a whole
    // scene. A cold WebKit shader cache can take many seconds in total.
    const deadline=start+30000;
    while(program.usedTimes!==0){
      if(!('programs' in renderer.info)||renderer.info.programs!==cache)return;
      const ready=program.isReady?.();
      if(ready===null)return;
      if(ready!==false)break;
      if(performance.now()>=deadline||glRenderer(renderer)&&renderer.getContext?.().isContextLost())return;
      await new Promise(resolve=>setTimeout(resolve,10));
      start=performance.now();
    }
    if(performance.now()-start>=12){
      await yieldForLoading();
      start=performance.now();
    }
  }
  // Reading even the first ready program's log or locations may wait for
  // all later link commands. Defer those reads until the entire batch is
  // ready. No GL state needs to stay bound during either wait.
  for(const program of programs){
    if(!('programs' in renderer.info)||renderer.info.programs!==cache)return;
    if(program.usedTimes===0)continue;
    program.getUniforms?.();
    if(performance.now()-start>=12){
      await yieldForLoading();
      start=performance.now();
    }
  }
}

// Three r187 defers the location queries to the first draw. A material
// with multiple variants only tracks the readiness of its latest program.
export function* linkPrograms(programs:ProgramLike[]){
  for(const program of programs){
    if(program.isReady?.()!==false)program.getUniforms?.();
    yield;
  }
}
