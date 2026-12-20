import {WebGLRenderer} from './vendor/three.module.min.js';

// Resolve the backend before creating HUD listeners or any materials. When
// device creation fails the old canvas may already own a GPU context.
export async function initRenderer(canvas,mode){
  const options={alpha:true,antialias:true,powerPreference:'high-performance'};
  if(mode==='webgl2'||mode==='webgpu'&&navigator.gpu&&isSecureContext){
    const candidate=canvas.cloneNode(false);
    try{
      const {createRenderer}=await import('./gpu/backend.js');
      const renderer=await createRenderer({...options,canvas:candidate,forceWebGL:mode==='webgl2',trackTimestamp:mode==='webgpu'});
      if(renderer){
        candidate.dataset.renderer=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2 · TSL';
        canvas.replaceWith(candidate);
        return renderer;
      }
    }catch(error){console.warn('无法初始化新渲染器，将使用 WebGL 2。',error)}
  }
  canvas.dataset.renderer='WebGL 2';
  return new WebGLRenderer({...options,canvas});
}
