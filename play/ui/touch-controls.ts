import type {Controls} from '../../packages/core/controls.ts';
import type {Log} from '../../packages/physics/timber-types.ts';
import type {GameState} from '../../packages/simulation/state.ts';
import {listen} from '../runtime/session.ts';
import {throwDelay} from '../../packages/physics/log-throw.ts';

// Ignore thumb jitter at rest. Clamp the distance, not each axis separately,
// so a long diagonal drag keeps its heading outside the stick.
export function stickVector(dx:number,dy:number,radius:number){
  const length=Math.hypot(dx,dy),dead=radius*.16;
  if(length<=dead)return {x:0,y:0};
  const scale=Math.min(1,(length-dead)/(radius-dead))/length;
  return {x:dx*scale,y:dy*scale};
}

// The first contact is neutral even if the thumb lands off-centre. Measure
// once per gesture so HUD changes and opening the map cannot steer the player.
export function bindMoveStick(pad:HTMLElement,cap:HTMLElement,enabled:()=>boolean){
  let press:{id:number;x:number;y:number;width:number}|null=null;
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
  for(const type of ["pointerup","pointercancel","lostpointercapture"] as const){
    pad.addEventListener(type,event=>{if(event.pointerId===press?.id)cancel()});
  }
  return stick;
}

// Capture on 顶开 so a slide never turns the camera or presses another action.
// Measure the fan once, before highlighting changes the apparent button sizes.
type Skill={button:HTMLButtonElement;x:number;y:number;radius:number};
export type TouchAction = [key:'attack'|'woodRelease',value:number] | [key:'woodLog',value:Log|null] | [key:'wood'];
type PanelButton=(...action:TouchAction)=>void;
export function bindSkillDrag(group:HTMLElement,buttons:HTMLButtonElement[],playing:()=>boolean,pulse:PanelButton){
  const base=buttons[0];
  let press:{id:number;targets:Skill[]}|null=null,selected:HTMLButtonElement|null=null;
  function highlight(button:HTMLButtonElement|null){
    if(selected===button)return;
    selected?.classList.remove("is-selected");
    selected=button;
    selected?.classList.add("is-selected");
  }
  function cancel(){
    if(!press)return;
    press=null;
    highlight(null);
    group.classList.remove("is-open");
  }
  function pick(event:PointerEvent){
    if(!press)return null;
    let nearest=null,best=Infinity;
    for(const {button,x,y,radius} of press.targets){
      const distance=Math.hypot(event.clientX-x,event.clientY-y);
      if(distance<=radius&&distance<best){
        nearest=button;
        best=distance;
      }
    }
    return nearest;
  }
  base.addEventListener("contextmenu",event=>event.preventDefault());
  base.addEventListener("pointerdown",event=>{
    if(press||event.button!==0||base.disabled||group.hidden||!playing())return;
    event.preventDefault();
    base.setPointerCapture(event.pointerId);
    const targets=buttons.filter(button=>!button.hidden).map(button=>{
      const {left,top,width,height}=button.getBoundingClientRect();
      return {button,x:left+width/2,y:top+height/2,radius:width/2+8};
    });
    press={id:event.pointerId,targets};
    group.classList.add("is-open");
    highlight(base);
  });
  base.addEventListener("pointermove",event=>{
    if(event.pointerId===press?.id)highlight(pick(event));
  });
  base.addEventListener("pointerup",event=>{
    if(event.pointerId!==press?.id)return;
    const button=pick(event);
    cancel();
    if(button&&!button.hidden&&!button.disabled&&!group.hidden&&playing())pulse("attack",Number(button.dataset.move));
  });
  for(const type of ["pointercancel","lostpointercapture"] as const){
    base.addEventListener(type,event=>{if(event.pointerId===press?.id)cancel()});
  }
  return {cancel};
}

export function touchTransport(text:string){
  return text.replace(/(?:按 )?F (上板|下板|上车|下车|驾驶|搭车)/g,(_,action)=>"点「"+(action==="驾驶"?"上车":action)+"」")
    .replace("对准后座按空格跳上去","对准后座点「跳跃」")
    .replace("A 或 D 侧转","左右推摇杆转向")
    .replace(/长按右键抛木/g,"长按「放下」抛木")
    .replace(/(?:按)?右键 ?(?:重新)?(抬起|放下|取回)/g,"点「$1」");
}

// Avoid rebuilding the touch labels on every frame while a finger is down.
export function showAction(button:HTMLButtonElement,visible:boolean,label?:string,disabled=false){
  if(button.hidden===!!visible)button.hidden=!visible;
  if(button.disabled!==disabled)button.disabled=disabled;
  if(visible&&label&&button.firstElementChild!.textContent!==label)button.firstElementChild!.textContent=label;
}

// A pickup consumes the entire press. Only a new press with a log already
// on the shoulder can start aiming, even if the two events span many frames.
type Pointer=number|'mouse';
export function bindWoodControl(canvas:HTMLCanvasElement,button:HTMLButtonElement,playing:()=>boolean,pulse:PanelButton,aim?:(dx:number,dy:number)=>void){
  const win=canvas.ownerDocument.defaultView!;
  let log:Log|null=null,press:{id:Pointer;start:number;point?:PointerEvent}|null=null,blocked=false;
  const elapsed=()=>(win.performance.now()-press!.start)/1000;
  function begin(id:Pointer){
    if(press||blocked||!playing())return;
    if(!log){pulse("wood");return}
    press={id,start:win.performance.now()};
  }
  function end(id:Pointer){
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
  listen(win,"mouseup",event=>{if(event.button===2)end("mouse")});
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
  listen(win,"pointerup",event=>end(event.pointerId));
  listen(win,"pointercancel",event=>{
    if(press?.id===event.pointerId||event.pointerType==="mouse"&&press?.id==="mouse")press=null;
  });
  button.addEventListener("lostpointercapture",event=>{if(press?.id===event.pointerId)press=null});
  return {
    cancel(){press=null},
    update(state:GameState){
      blocked=!!(state.reaction||state.bearRecoil||state.rescue||state.rideHome||state.seatPending);
      if(blocked||log!==state.carrying)press=null;
      log=state.carrying;
    },
    read(copy:Controls<Log>){
      if(press&&copy.woodRelease==null){copy.woodLog=log;copy.woodHold=elapsed()}
    }
  };
}
