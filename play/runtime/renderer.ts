import type {WebGPURenderer} from 'three/webgpu';
import type {RendererMode} from '../types.js';
import {WebGLRenderer} from '../vendor/three.module.min.js';

export type Renderer=WebGLRenderer|WebGPURenderer;
interface Recovery {failed():void;interrupted():void;restored():void}
interface Status {renderer:Renderer; failed:boolean; restoring:Promise<void>|null}

// Three's WebGPURenderer treats both native device loss and loss of its
// WebGL fallback as terminal. Only WebGLRenderer rebuilds a restored context.
export function watchRenderer(renderer:Renderer,{failed,interrupted,restored}:Recovery){
  const state:Status={renderer,failed:false,restoring:null};
  if('isWebGPURenderer' in renderer&&renderer.isWebGPURenderer){
    const report=renderer.onDeviceLost;
    renderer.onDeviceLost=info=>{
      if(state.failed)return;
      state.failed=true;
      report.call(renderer,info);
      failed();
    };
  }else{
    const canvas=renderer.domElement;
    let resume:()=>void,redraw:ReturnType<typeof setTimeout>;
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      clearTimeout(redraw);
      if(state.restoring)return;
      state.restoring=new Promise(resolve=>{resume=resolve});
      interrupted();
    });
    canvas.addEventListener('webglcontextrestored',()=>{
      if(!state.restoring)return;
      // A native event can run promise callbacks between its listeners.
      // Wait for the world to renew timer extensions before any draw.
      clearTimeout(redraw);
      redraw=setTimeout(()=>{
        state.restoring=null;
        resume();
        restored();
      },0);
    });
  }
  return state;
}

// Resolve the backend before creating HUD listeners or any materials. When
// device creation fails the old canvas may already own a GPU context.
export async function initRenderer(canvas:HTMLCanvasElement,mode:RendererMode):Promise<Renderer>{
  const options={alpha:true,antialias:true,powerPreference:'high-performance' as const};
  if(mode==='webgpu'&&!window.isSecureContext){
    canvas.dataset.rendererReason='连接不安全，请用受信任的 HTTPS 打开。';
  }else if(mode==='webgpu'&&!navigator.gpu){
    canvas.dataset.rendererReason='浏览器未提供 WebGPU 接口。';
  }else if(mode==='webgl2'||mode==='webgpu'){
    const candidate=canvas.cloneNode(false) as HTMLCanvasElement;
    try{
      const {createRenderer}=await import('../gpu/backend.js');
      const renderer=await createRenderer({...options,canvas:candidate,forceWebGL:mode==='webgl2',trackTimestamp:mode==='webgpu'});
      if(renderer){
        candidate.dataset.renderer='isWebGPUBackend' in renderer.backend&&renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2 · TSL';
        canvas.replaceWith(candidate);
        return renderer;
      }
      canvas.dataset.rendererReason='未获得可用的 WebGPU 设备。';
    }catch(error){
      canvas.dataset.rendererReason='渲染器初始化失败。';
      console.warn('无法初始化新渲染器，将使用 WebGL 2。',error);
    }
  }
  canvas.dataset.renderer='WebGL 2';
  return new WebGLRenderer({...options,canvas});
}
