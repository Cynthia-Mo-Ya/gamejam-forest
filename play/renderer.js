import {WebGLRenderer} from './vendor/three.module.min.js';

// Resolve the backend before creating HUD listeners or any materials. When
// device creation fails the old canvas may already own a GPU context.
export async function initRenderer(canvas,mode){
  const options={alpha:true,antialias:true,powerPreference:'high-performance'};
  if(mode==='webgpu'&&!window.isSecureContext){
    canvas.dataset.rendererReason='连接不安全，请用受信任的 HTTPS 打开。';
  }else if(mode==='webgpu'&&!navigator.gpu){
    canvas.dataset.rendererReason='浏览器未提供 WebGPU 接口。';
  }else if(mode==='webgl2'||mode==='webgpu'){
    const candidate=canvas.cloneNode(false);
    try{
      const {createRenderer}=await import('./gpu/backend.js');
      const renderer=await createRenderer({...options,canvas:candidate,forceWebGL:mode==='webgl2',trackTimestamp:mode==='webgpu'});
      if(renderer){
        candidate.dataset.renderer=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2 · TSL';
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
