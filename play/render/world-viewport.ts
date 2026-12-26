import * as T from '../vendor/three.module.min.js';
import {qualityLevels,type Quality} from '../runtime/quality.ts';
import {renderScale} from '../runtime/viewport.ts';
import {gpuTimer} from '../runtime/performance.ts';
import {glRenderer,type Renderer} from '../runtime/renderer.ts';

type Level=ReturnType<typeof qualityLevels>[Quality];
interface Lighting {
  setQuality(level:Level,closeUp?:boolean):void;
  finishPrefetch():void;
}
interface Counters {calls:number;triangles:number;gpuMs?:number}

// The cover and the studio temporarily own the canvas. Only active gameplay
// responds to resize, and film playback borrows a fixed buffer until handoff.
export function worldViewport(renderer:Renderer,scene:T.Scene,camera:T.PerspectiveCamera,
                              mobile:boolean,paused:()=>boolean){
  const canvas=renderer.domElement;
  let timer=gpuTimer(renderer);
  const restoreTimer=()=>{timer=gpuTimer(renderer)};
  const levels=qualityLevels(mobile);
  let quality=levels.high,next=quality;
  let filmWidth=0,disposed=false;
  const bufferSize=new T.Vector2();
  const resize=()=>{
    if(filmWidth){
      // The film keeps a fixed drawing buffer. Assigning even the same
      // dimensions clears a paused frame behind the transparent captions.
      renderer.getSize(bufferSize);
      const height=filmWidth*9/16;
      if(bufferSize.x!==filmWidth||bufferSize.y!==height||renderer.getPixelRatio()!==1)
        renderer.setDrawingBufferSize(filmWidth,height,1);
      camera.aspect=16/9;
      camera.updateProjectionMatrix();
      return;
    }
    const w=innerWidth,h=innerHeight;
    if(!w||!h)return;
    const ratio=renderScale(w,h,devicePixelRatio,mobile,quality.pixels);
    renderer.getSize(bufferSize);
    if(bufferSize.x!==w||bufferSize.y!==h||renderer.getPixelRatio()!==ratio)
      renderer.setDrawingBufferSize(w,h,ratio);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    // Rotation clears the canvas. Repaint the frozen view behind the menu
    // without advancing the simulation or the character animations.
    if(paused())renderer.render(scene,camera);
  };

  function suspend(){
    window.removeEventListener('resize',resize);
  }
  function resume(light?:Lighting){
    if(disposed)return;
    if(light){
      quality=next;
      light.setQuality(quality);
    }
    resize();
    window.addEventListener('resize',resize);
  }
  if(glRenderer(renderer))canvas.addEventListener('webglcontextrestored',restoreTimer);
  resume();

  return {
    suspend,resume,
    get compact(){return mobile&&!!filmWidth},
    get mirrorFrames(){return quality.mirrorFrames},
    get gpuMs(){return timer?.ms},
    requested:()=>next,
    setQuality(level:Quality){next=levels[level]},
    // A resize clears the canvas. Apply pending changes at the next draw.
    apply(light:Lighting){
      if(next===quality)return false;
      quality=next;
      if(!mobile||!filmWidth)light.setQuality(quality);
      resize();
      return true;
    },
    filmSize(width:number,light:Lighting,clearChips:()=>void){
      if(mobile&&!!width!==!!filmWidth)light.setQuality(width?levels.low:quality,!!width);
      filmWidth=width;
      if(!width){
        light.finishPrefetch();
        camera.layers.set(0);
        camera.clearViewOffset();
        camera.fov=70;
        clearChips();
      }
      resize();
    },
    start(){
      renderer.info.autoReset=false;
      renderer.info.reset();
      timer?.start();
    },
    finish(stats:Counters){
      timer?.end();
      stats.gpuMs=timer?.ms;
      const {render}=renderer.info;
      stats.calls='drawCalls' in render?render.drawCalls:render.calls;
      stats.triangles=render.triangles;
      renderer.info.autoReset=true;
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      suspend();
      canvas.removeEventListener('webglcontextrestored',restoreTimer);
      timer?.dispose();
    }
  };
}
