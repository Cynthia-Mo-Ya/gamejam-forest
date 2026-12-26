// The first scene render warms the shaders under the loading paper. Start
// the clock only when it fades, and give the film exclusive use of the GPU.
export function coverFrames(motion:MediaQueryList,draw:(dt:number,resized:boolean)=>void,
  move:(event:PointerEvent)=>void,release?:()=>void,canvas?:HTMLCanvasElement){
  const events=new AbortController(),options={signal:events.signal};
  let active=false,raf:number|null=null,previous=0,resized=false,lost=false;
  function request(){
    if(active&&!lost&&!document.hidden&&raf===null)raf=requestAnimationFrame(frame);
  }
  function cancel(){
    if(raf!==null)cancelAnimationFrame(raf);
    raf=null;
  }
  function visibility(){
    if(document.hidden)return cancel();
    previous=performance.now();
    request();
  }
  function frame(now:number){
    raf=null;
    if(document.hidden||!active)return;
    const dt=Math.max(0,(now-previous)/1000);
    if(resized||motion.matches||dt>=1/30-.001){
      previous=now;
      draw(Math.min(dt,.08),resized);
      resized=false;
    }
    if(!motion.matches)request();
  }
  function start(){
    active=true;
    visibility();
  }
  function stop(){
    if(events.signal.aborted)return;
    active=false;
    cancel();
    events.abort();
    release?.();
  }
  // Avoid rebinding the lens target between context loss and restoration.
  canvas?.addEventListener('webglcontextlost',()=>{lost=true;cancel()},options);
  canvas?.addEventListener('webglcontextrestored',()=>{lost=false;resized=true;visibility()},options);
  window.addEventListener('resize',()=>{resized=true;request()},options);
  window.addEventListener('pointermove',move,options);
  document.addEventListener('visibilitychange',visibility,options);
  motion.addEventListener('change',request,options);
  // In reduced motion, only recheck hover, keyboard focus, press and
  // display settings when an input can have changed them.
  for(const type of ['pointerover','pointerout','pointerdown','pointerup','pointercancel',
    'focusin','focusout','keydown','keyup','change']){
    window.addEventListener(type,request,options);
  }
  return {start,request,stop};
}
