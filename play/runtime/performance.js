// A bounded sample window. Sorting happens once per second, only with the
// overlay open. Use wall time between frames, including shader stalls.
export function frameWindow(){
  const gaps=new Float32Array(480);
  let count=0,cpu=0,sim=0;
  return {
    reset(){count=cpu=sim=0},
    /** @param {number} gap @param {number} simMs @param {number} cpuMs */
    add(gap,simMs,cpuMs){
      gaps[count++%gaps.length]=gap;
      cpu+=cpuMs;
      sim+=simMs;
    },
    read(){
      const ordered=gaps.slice(0,Math.min(count,gaps.length)).sort();
      return {p95:ordered[Math.ceil(ordered.length*.95)-1]||0,
        cpu:cpu/(count||1),sim:sim/(count||1)};
    }
  };
}

// Sample one whole displayed frame (mirror + main view) every 8 frames.
// Never wait synchronously for a timestamp. Some devices expose no timer.
/**
 * @typedef {{trackTimestamp:boolean, isWebGPUBackend:boolean}} TimestampBackend
 * @param {{isWebGPURenderer:true,backend:TimestampBackend,resolveTimestampsAsync:()=>Promise<number>}
 * |{isWebGPURenderer?:false,getContext:()=>WebGL2RenderingContext}} renderer
 */
export function gpuTimer(renderer){
  let ms=0,delay=0;
  if(renderer.isWebGPURenderer){
    const backend=renderer.backend;
    if(!backend.trackTimestamp||!backend.isWebGPUBackend)return null;
    backend.trackTimestamp=false;
    let pending=false;
    return {
      get ms(){return ms},
      start(){backend.trackTimestamp=!pending&&delay++%8===0},
      end(){
        if(!backend.trackTimestamp)return;
        pending=true;
        renderer.resolveTimestampsAsync().then(value=>{
          ms=value||0;
        }).catch(()=>{ms=0}).finally(()=>{pending=false});
        backend.trackTimestamp=false;
      }
    };
  }
  const gl=renderer.getContext();
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if(!ext)return null;
  /** @type {WebGLQuery|null} */
  let query=null;
  let started=false;
  return {
    get ms(){return ms},
    start(){
      if(gl.isContextLost())return;
      if(query&&!gl.isQuery(query))query=null;
      if(query&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)){
        if(!gl.getParameter(ext.GPU_DISJOINT_EXT))ms=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;
        gl.deleteQuery(query);query=null;
      }
      if(query||delay++%8!==0)return;
      query=gl.createQuery();
      if(!query)return;
      gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
      started=true;
    },
    end(){
      if(started)gl.endQuery(ext.TIME_ELAPSED_EXT);
      started=false;
    }
  };
}
