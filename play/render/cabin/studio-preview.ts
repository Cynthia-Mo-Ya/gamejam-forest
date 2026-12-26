import * as T from '../../vendor/three.module.min.js';
import {nodeRenderer,type Renderer} from '../../runtime/renderer.ts';
import {frameMirror} from '../mirror-camera.ts';
import type {worldViewport} from '../world-viewport.ts';

// The handheld uses a WebGL context even when the main canvas uses WebGPU.
// One preview owner per session keeps context loss and teardown local.
export function studioPreview(renderer:Renderer,camera:T.PerspectiveCamera,viewport:ReturnType<typeof worldViewport>,
                              reflect:(camera:T.PerspectiveCamera)=>unknown,
                              light:{render(camera:T.PerspectiveCamera):void},redraw:(opening:boolean)=>void){
  let handheld:T.WebGLRenderer|undefined;
  function dispose(){
    handheld?.dispose();
    handheld?.forceContextLoss();
  }
  function studioRenderer(){
    if(!nodeRenderer(renderer))return renderer;
    if(!handheld){
      handheld=new T.WebGLRenderer({alpha:true,antialias:true});
      handheld.domElement.className='fs-screen';
    }
    return handheld;
  }
  function openStudio(fromMirror:boolean){
    viewport.suspend();
    const opening=!fromMirror;
    const view=new T.PerspectiveCamera().copy(camera,false);
    const backdrop=document.createElement('canvas');
    const ctx=backdrop.getContext('2d',{alpha:false})!;
    function refresh(){
      const scale=Math.min(renderer.getPixelRatio(),1600/Math.max(innerWidth,innerHeight));
      const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale);
      if(backdrop.width!==w||backdrop.height!==h){backdrop.width=w;backdrop.height=h}
      frameMirror(view,camera,innerWidth,innerHeight);
      reflect(view);
      light.render(view);
      ctx.drawImage(renderer.domElement,0,0,w,h);
    }
    // The first pass established the indoor shadow map. Capture its lit
    // reflection now, before the handheld takes over the drawing buffer.
    refresh();
    return {backdrop,refresh:opening?refresh:null,width:innerWidth,height:innerHeight,restore(){
      viewport.resume();
      // A single world draw supplies the mirror, shadows and playable view.
      redraw(opening);
    }};
  }
  return {studioRenderer,openStudio,dispose};
}
