import {throwDelay} from './log-throw.js';

// Ignore thumb jitter at rest. Clamp the distance, not each axis separately,
// so a long diagonal drag keeps its heading outside the stick.
export function stickVector(dx,dy,radius){
  const length=Math.hypot(dx,dy),dead=radius*.16;
  if(length<=dead)return {x:0,y:0};
  const scale=Math.min(1,(length-dead)/(radius-dead))/length;
  return {x:dx*scale,y:dy*scale};
}

// The first contact is neutral even if the thumb lands off-centre. Measure
// once per gesture so HUD changes and opening the map cannot steer the player.
export function bindMoveStick(pad,cap,enabled){
  let press=null;
  const stick={x:0,y:0,run:0,cancel};
  function cancel(){
    if(!press)return;
    press=null;
    stick.x=stick.y=stick.run=0;
    cap.style.transform="";
  }
  pad.addEventListener("pointerdown",event=>{
    if(press||event.button!==0||!enabled())return;
    const {width}=pad.getBoundingClientRect();
    if(!width)return;
    event.preventDefault();
    pad.setPointerCapture(event.pointerId);
    press={id:event.pointerId,x:event.clientX,y:event.clientY,width};
  });
  pad.addEventListener("pointermove",event=>{
    if(event.pointerId!==press?.id)return;
    const {x,y,width}=press;
    const v=stickVector(event.clientX-x,y-event.clientY,width*.33);
    stick.x=v.x;stick.y=v.y;
    // Blend in the speed bonus over the outer half of the stroke.
    stick.run=Math.min(1,Math.max(0,2*Math.hypot(v.x,v.y)-1));
    const travel=width*.28;
    cap.style.transform=`translate(calc(-50% + ${v.x*travel}px), calc(-50% - ${v.y*travel}px))`;
  });
  for(const type of ["pointerup","pointercancel","lostpointercapture"]){
    pad.addEventListener(type,event=>{if(event.pointerId===press?.id)cancel()});
  }
  return stick;
}

export function touchTransport(text){
  return text.replace(/(?:按 )?F (上板|下板|上车|下车|驾驶|搭车)/g,(_,action)=>"点「"+(action==="驾驶"?"上车":action)+"」")
    .replace("对准后座按空格跳上去","对准后座点「跳跃」")
    .replace("A 或 D 侧转","左右推摇杆转向")
    .replace(/长按右键抛木/g,"长按「放下」抛木")
    .replace(/(?:按)?右键 ?(?:重新)?(抬起|放下|取回)/g,"点「$1」");
}

// Avoid rebuilding the touch labels on every frame while a finger is down.
export function showAction(button,visible,label,disabled=false){
  if(button.hidden===!!visible)button.hidden=!visible;
  if(button.disabled!==disabled)button.disabled=disabled;
  if(visible&&label&&button.firstElementChild.textContent!==label)button.firstElementChild.textContent=label;
}

// A pickup consumes the entire press. Only a new press with a log already
// on the shoulder can start aiming, even if the two events span many frames.
export function bindWoodControl(canvas,button,playing,pulse,aim){
  const win=canvas.ownerDocument.defaultView;
  let log=null,press=null,blocked=false;
  const elapsed=()=>(win.performance.now()-press.start)/1000;
  function begin(id){
    if(press||blocked||!playing())return;
    if(!log){pulse("wood");return}
    press={id,start:win.performance.now()};
  }
  function end(id){
    if(!press||press.id!==id)return;
    if(playing()){
      pulse("woodLog",log);
      pulse("woodRelease",elapsed());
    }
    press=null;
  }
  canvas.addEventListener("mousedown",event=>{
    if(event.button===2){event.preventDefault();begin("mouse")}
  });
  win.addEventListener("mouseup",event=>{if(event.button===2)end("mouse")});
  button.addEventListener("contextmenu",event=>event.preventDefault());
  button.addEventListener("pointerdown",event=>{
    event.preventDefault();
    begin(event.pointerId);
    if(press?.id===event.pointerId){
      button.setPointerCapture?.(event.pointerId);
      if(event.pointerType==='touch')press.point=event;
    }
  });
  button.addEventListener("pointermove",event=>{
    if(press?.id!==event.pointerId||!press.point)return;
    const prior=press.point;
    press.point=event;
    if(elapsed()>=throwDelay)aim?.(event.clientX-prior.clientX,event.clientY-prior.clientY);
  });
  win.addEventListener("pointerup",event=>end(event.pointerId));
  win.addEventListener("pointercancel",event=>{
    if(press?.id===event.pointerId||event.pointerType==="mouse"&&press?.id==="mouse")press=null;
  });
  button.addEventListener("lostpointercapture",event=>{if(press?.id===event.pointerId)press=null});
  return {
    cancel(){press=null},
    update(state){
      blocked=!!(state.reaction||state.bearRecoil||state.rescue||state.rideHome||state.seatPending);
      if(blocked||log!==state.carrying)press=null;
      log=state.carrying;
    },
    read(copy){
      if(press&&copy.woodRelease==null){copy.woodLog=log;copy.woodHold=elapsed()}
    }
  };
}
