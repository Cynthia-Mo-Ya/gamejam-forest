import * as T from '../vendor/three.module.min.js';
import {nodeRenderer,type Renderer} from '../runtime/renderer.ts';

// Mirrors and the menu lens follow the active renderer. A node renderer
// running on the GL backend still owns ordinary RenderTargets.
export function renderTarget(renderer:Renderer,width:number,height:number,options?:T.RenderTargetOptions){
  return nodeRenderer(renderer)
    ?new T.RenderTarget(width,height,options)
    :new T.WebGLRenderTarget(width,height,options);
}

export function setTarget(renderer:Renderer,target:T.RenderTarget|null){
  if(nodeRenderer(renderer))renderer.setRenderTarget(target);
  else{
    if(target instanceof T.RenderTarget&&!(target instanceof T.WebGLRenderTarget))
      throw Error('当前 WebGL 画布不能使用其他渲染器的离屏缓冲');
    renderer.setRenderTarget(target);
  }
}
