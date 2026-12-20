import {createSim} from '../../play/sim.js';
import {direct} from './takes.js';
import {actorFace} from './expressions.js';
import {wordmarkSteps} from './wordmark.js';

// Audio timestamps can straddle a frame boundary even at a steady 60 Hz.
// Sample around the half-frame point, skipping missed beats on a slow draw
// or a seek. Always give the director the original soundtrack time.
export function openingCadence(fps){
  const step=1/fps;
  let next=-1,last=-1;
  return time=>{
    if(time>=last&&time<next)return false;
    next=time<last||time>=next+step?time+step/2:next+step;
    last=time;
    return true;
  };
}

// Reuse the cover art already embedded in the page. The director borrows the
// renderer and rigs, but never steps the player's physics or writes their slot.
export async function prepareOpening(draw,layout,art,paint){
  const title=new Image();
  title.src=document.querySelector('.rg-title image').getAttribute('href');
  await title.decode();
  return canvas=>{
    const view=document.querySelector('#view');
    const mobile=matchMedia('(pointer:coarse)').matches;
    const ctx=canvas.getContext('2d');
    const limit=mobile?960:1920;
    const width=Math.min(limit,Math.min(innerWidth,innerHeight*16/9)*devicePixelRatio);
    canvas.width=Math.max(16,Math.round(width/16)*16);
    canvas.height=canvas.width*9/16;
    const {state:s}=createSim({...layout,fullProgress:false,tutorial:false});
    const face=actorFace(s,art,paint);
    const wordmark=[],layers=wordmarkSteps(title,mobile?.5:1);
    const lens=direct({s,face,wordmark,compact:mobile});
    // Prepare the lettering over several frames. Short plays never need
    // these canvases. A seek to the title must finish both lines immediately.
    function prepareTitle(time){
      if(wordmark.length||time<28)return;
      do{
        const step=layers.next();
        if(step.done){wordmark.push(...step.value);return}
      }while(time>=43.5);
    }
    const sample=openingCadence(mobile?30:60);
    let last=-1,renderWidth=Math.min(canvas.width,mobile?768:1920);
    let sampleStart=0,frames=0;
    function fitBudget(time){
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
    return {
      frame(time){
        if(last<0){
          draw.filmSize(renderWidth);
          face();
        }
        // Sample absolute audio time. Drop frames under load instead of
        // replaying missed frames and drifting away from the sound effects.
        if(!sample(time)&&!restored)return;
        if(mobile&&!restored)fitBudget(time);
        const dt=last<0?0:Math.max(0,Math.min(.1,time-last));
        last=time;
        prepareTitle(time);
        const controls=lens.before(time);
        if(restored){controls.reset=true;restored=false}
        draw.take(s,dt,controls,time,lens);
        ctx.clearRect(0,0,canvas.width,canvas.height);
        if(lens.splitScreen)ctx.drawImage(view,0,0,canvas.width,canvas.height);
        ctx.save();
        ctx.scale(canvas.width/1600,canvas.height/900);
        lens.overlay(ctx);
        ctx.restore();
      },
      dispose(){
        view.removeEventListener('webglcontextrestored',refresh);
        layers.return();
        try{lens.dispose()}finally{
          document.body.prepend(view);
          draw.filmSize(0);
          paint();
        }
      }
    };
  };
}
