import {nodeRenderer,type Renderer} from './renderer.ts';
// A bounded sample window. Sorting happens once per second, only with the
// overlay open. Use wall time between frames, including shader stalls.
export function frameWindow(){
  const gaps=new Float32Array(480);
  let count=0,cpu=0,sim=0,longest=0;
  return {
    reset(){count=cpu=sim=longest=0},
    get longest(){return longest},
    add(gap:number,simMs:number,cpuMs:number){
      gaps[count++%gaps.length]=gap;
      longest=Math.max(longest,gap);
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
export function gpuTimer(renderer:Renderer){
  let ms=0,delay=0;
  if(nodeRenderer(renderer)){
    const backend=renderer.backend;
    if(!('trackTimestamp' in backend)||!backend.trackTimestamp||
       !('isWebGPUBackend' in backend)||!backend.isWebGPUBackend)return null;
    backend.trackTimestamp=false;
    let pending=false;
    return {
      dispose(){backend.trackTimestamp=false},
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
  if(!('createQuery' in gl))return null;
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if(!ext)return null;
  let query:WebGLQuery|null=null;
  let started=false;
  return {
    dispose(){
      if(started)gl.endQuery(ext.TIME_ELAPSED_EXT);
      if(query)gl.deleteQuery(query);
      started=false;query=null;
    },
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
