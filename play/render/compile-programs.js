import {buildInBatches,yieldForLoading} from '../runtime/loading-steps.js';

// WebGL projects synchronously. Never leave an attachment or temporary
// scene visible while the driver finishes linking in the background.
/**
 * @param {import('../types.js').CompilerRenderer} renderer
 * @param {unknown} objects
 * @param {unknown} camera
 * @param {unknown} [scene]
 * @param {unknown} [target]
 * @returns {Promise<void>}
 */
export async function preparePrograms(renderer,objects,camera,scene=objects,target){
  if(!renderer.compileAsync)return;
  const programs=renderer.info?.programs;
  const first=programs?.length;
  const trackPrograms=renderer.isWebGLRenderer&&renderer.compile&&programs;
  const start=performance.now();
  const previous=target&&renderer.getRenderTarget();
  try{
    let pending;
    try{
      if(target)renderer.setRenderTarget(target);
      if(trackPrograms)renderer.compile?.(objects,camera,scene);
      else pending=renderer.compileAsync(objects,camera,scene);
    }finally{
      if(target)renderer.setRenderTarget(previous);
    }
    // Capture the new programs now. Another view may start compiling on
    // this context while we wait for KHR_parallel_shader_compile.
    const created=programs?.slice(first);
    if(trackPrograms){
      // Submission alone can exhaust a frame. Let the driver start work
      // while the loading paper gets a turn, even without the KHR extension.
      const batch=/** @type {import('../types.js').ProgramLike[]} */(created);
      if(batch.length&&performance.now()-start>=12){
        renderer.getContext?.().flush?.();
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
/**
 * @param {import('../types.js').ProgramLike[]} programs
 * @param {import('../types.js').CompilerRenderer} renderer
 * @param {import('../types.js').ProgramLike[]} cache
 */
async function finishPrograms(programs,renderer,cache){
  let start=performance.now();
  // Prewarming is optional. A stuck KHR status query must not strand the
  // loading screen. Restoring a context also replaces Three's entire cache.
  for(const program of programs){
    // Bound one stalled link, never the accumulated work of a whole
    // scene. A cold WebKit shader cache can take many seconds in total.
    const deadline=start+30000;
    while(program.usedTimes!==0){
      if(renderer.info?.programs!==cache)return;
      const ready=program.isReady?.();
      if(ready===null)return;
      if(ready!==false)break;
      if(performance.now()>=deadline||renderer.getContext?.().isContextLost())return;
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
    if(renderer.info?.programs!==cache)return;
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
/**
 * @param {import('../types.js').ProgramLike[]} programs
 * @returns {Generator<void, void, unknown>}
 */
export function* linkPrograms(programs){
  for(const program of programs){
    if(program.isReady?.()!==false)program.getUniforms?.();
    yield;
  }
}
