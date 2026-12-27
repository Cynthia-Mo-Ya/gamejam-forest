import type {makeWorld} from '../world.ts';
import type {Layout} from '../../packages/simulation/state.ts';
import type {Face} from '../../packages/gameplay/face-config.ts';
import type {FacePainter} from '../studio/face-art.ts';
type Preview=(config?:Face,art?:FacePainter)=>number;
type World=Awaited<ReturnType<typeof makeWorld>>;
import {yieldForLoading} from '../runtime/loading-steps.ts';
import {touchScreen} from '../runtime/viewport.ts';
import {startState} from '../../packages/simulation/start-state.ts';
import {direct} from './takes.ts';
import {actorFace} from './expressions.ts';
import {wordmarkSteps} from './wordmark.ts';

// Pace submissions against RAF, animate against the soundtrack. Sampling
// halfway between two 30 Hz frames falls exactly on an odd 60 Hz refresh:
// even tiny clock jitter can then alternate 16/50 ms instead of 33/33 ms.
export function openingCadence(fps:number){
  const step=1/fps,early=Math.min(.004,step/4);
  let next=0,last:number|undefined;
  return (time:number,clock=time)=>{
    if(time===last)return false;
    const jump=last===undefined||time<last||time-last>step*2;
    if(!jump&&clock<next)return false;
    next=jump||clock>=next+step?clock+step-early:next+step;
    last=time;
    return true;
  };
}

// Reuse the cover art already embedded in the page. The director borrows the
// renderer and rigs, but never steps the player's physics or writes their slot.
export async function prepareOpening(draw:World,layout:Layout,art:FacePainter,paint:Preview){
  const title=new Image();
  const source=document.querySelector('.rg-title image')?.getAttribute('href');
  if(!source)throw Error('缺少开场片名');
  title.src=source;
  await title.decode();
  const mobile=touchScreen();
  const {state:s}=startState({...layout,fullProgress:false,tutorial:false});
  const face=actorFace(s,art,paint);
  const wordmark:HTMLCanvasElement[]=[],layers=wordmarkSteps(title,mobile?.5:1);
  const lens=direct({s,face,wordmark,compact:mobile});
  let releaseShadows:(()=>void)|undefined,detach:(()=>void)|undefined;
  let disposed=false;
  // Preparation already borrows the scene, even if no video canvas ever starts.
  function dispose(){
    if(disposed)return;
    disposed=true;
    try{
      releaseShadows?.();
      layers.return([]);
    }finally{
      try{lens.dispose()}finally{detach?.()}
    }
  }
  try{
    await draw.prepareTake(lens);
    // Both native WebGPU and WebGL 2 via TSL can create pipelines
    // on the first actual draw. The den switches between one
    // and two point lights, so include its first *two* shadow passes.
    // Finish on the exterior with normal lighting. No audio or sim ticks.
    if(draw.warmFirstShots){
      try{
        draw.filmSize(768);
        for(const time of [3.03,3.10,0]){
          await yieldForLoading();
          draw.take(s,0,lens.before(time),time,lens);
        }
      }finally{
        lens.reset();
        draw.filmSize(0);
        await yieldForLoading();
      }
    }else if(draw.compileOpeningShot){
      try{
        draw.filmSize(768);
        await yieldForLoading();
        const release=await draw.take(s,0,{...lens.before(0),compileOnly:true},0,lens);
        if(release)releaseShadows=release;
      }finally{
        lens.reset();
        draw.filmSize(0);
        await yieldForLoading();
      }
    }
  }catch(error){dispose();throw error}
  function start(canvas:HTMLCanvasElement){
    if(disposed||detach)throw Error('开场镜头已使用');
    const view=document.querySelector<HTMLCanvasElement>('#view');
    const ctx=canvas?.getContext('2d');
    if(!view||!ctx)throw Error('开场画布不可用');
    const limit=mobile?960:1920;
    const width=Math.min(limit,Math.min(innerWidth,innerHeight*16/9)*devicePixelRatio);
    canvas.width=Math.max(16,Math.round(width/16)*16);
    canvas.height=canvas.width*9/16;
    // Prepare the lettering over several frames. Short plays never need
    // these canvases. A seek to the title must finish both lines immediately.
    function prepareTitle(time:number){
      if(wordmark.length||time<28)return;
      do{
        const step=layers.next();
        if(step.done){wordmark.push(...step.value);return}
      }while(time>=43.5);
    }
    const sample=openingCadence(mobile?30:60);
    let last=-1,renderWidth=Math.min(canvas.width,mobile?768:1920);
    let sampleStart=0,frames=0;
    function fitBudget(time:number){
      if(renderWidth<=512)return;
      // Use playback time so pausing or backgrounding doesn't lower quality.
      if(last<0||time-last>.5||time<last){
        sampleStart=time;
        frames=0;
        return;
      }
      frames++;
      const elapsed=time-sampleStart;
      if(elapsed<1)return;
      if(frames/elapsed<24){
        renderWidth=renderWidth>640?640:512;
        draw.filmSize(renderWidth);
      }
      sampleStart=time;
      frames=0;
    }
    // Let the compositor put the captions over the GPU surface. Only the
    // two-camera shot needs to save the forest before rendering the den.
    canvas.before(view);
    let restored=false;
    const refresh=()=>{restored=true};
    view.addEventListener('webglcontextrestored',refresh);
    detach=()=>{
      view.removeEventListener('webglcontextrestored',refresh);
      document.body.prepend(view);
      draw.filmSize(0);
      paint();
    };
    return {
      frame(time:number,clock:number){
        if(disposed)return;
        if(last<0){
          draw.filmSize(renderWidth);
          face();
        }
        // Sample absolute audio time. Drop frames under load instead of
        // replaying missed frames and drifting away from the sound effects.
        if(!sample(time,clock)&&!restored)return;
        if(mobile&&!restored)fitBudget(time);
        const dt=last<0?0:Math.max(0,Math.min(.1,time-last));
        last=time;
        prepareTitle(time);
        const controls=lens.before(time);
        if(restored){controls.reset=true;restored=false}
        draw.take(s,dt,controls,time,lens);
        // The first actual sun pass now owns the shared depth programs.
        if(releaseShadows){releaseShadows();releaseShadows=undefined}
        lens.prepare(time,draw.prefetchGround);
        ctx.clearRect(0,0,canvas.width,canvas.height);
        if(lens.splitScreen)ctx.drawImage(view,0,0,canvas.width,canvas.height);
        ctx.save();
        ctx.scale(canvas.width/1600,canvas.height/900);
        lens.overlay(ctx);
        ctx.restore();
      },
      dispose
    };
  }
  return Object.assign(start,{dispose});
}
