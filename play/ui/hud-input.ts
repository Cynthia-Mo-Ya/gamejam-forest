import type {GameState} from '../../packages/simulation/state.ts';
import {clamp,type Point} from '../../packages/core/math.ts';
import type {Button,Controls} from '../../packages/core/controls.ts';
import type {Log} from '../../packages/physics/timber-types.ts';
import type {createTeamHud} from '../lan/team-hud.ts';
import type {setupPhoto} from './photo.ts';
import type {createSettings} from './hud-settings.ts';
import {createActions} from './hud-actions.ts';
import {bindMoveStick,bindSkillDrag,bindWoodControl,type TouchAction} from './touch-controls.ts';
import {listen} from '../runtime/session.ts';
import {mouseLook} from './mouse-look.ts';

export interface PlayMode {
  live:boolean;
  defeated:boolean;
  rescuing:boolean;
  reading:boolean;
  walkingMap:boolean;
  team?:ReturnType<typeof createTeamHud>;
}
interface Sources {
  canvas:HTMLCanvasElement;
  root:HTMLElement;
  touch:boolean;
  welcome:HTMLDialogElement;
  manual:HTMLDialogElement;
  rotate:HTMLDialogElement|null;
  quick:HTMLElement;
  ride:HTMLElement;
  mapToggle:HTMLButtonElement;
  returnButton:HTMLButtonElement;
  toggle:HTMLButtonElement;
  settings:ReturnType<typeof createSettings>;
  photo:ReturnType<typeof setupPhoto> | null;
}
type Input=Controls<Log>;
type Motion=Required<Pick<Input,'look'|'forward'|'right'|'turn'|'pitch'|'zoom'|'run'>>;

const movementKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);
const keys:Record<string,Button>={KeyF:"board",KeyV:"camera",KeyE:"trade",KeyR:"snap",
  KeyP:"pet",Space:"jump",KeyX:"dodge",KeyM:"map"};

// Event handlers collect intent between frames. Menu, map and focus changes
// clear transient gestures separately from keys still used to walk.
export function createInput(mode:PlayMode,{
  canvas,root,touch,welcome,manual,rotate,quick,ride,mapToggle,returnButton,toggle,settings,photo,
}:Sources){
  const result:Input & Motion = { touch, look:0, forward: 0, right: 0, turn: 0, pitch: 0, zoom: 0, run:0 };
  const held = new Set<string>();
  const panel=createActions(root,touch,color=>{result.bet=color});
  const {actions,skills,attacks}=panel;
  let lookId:number|null=null,lookAt:Point|null=null,mouseMoved=false;
  let mouseStart:(Point & {time:number;touch:boolean})|null=null;
  let pinch:(Point & {id:number})|null=null;
  mapToggle.onclick=()=>pulse("map");
  // With a thumb holding the joystick, a second touch gets no native click.
  for(const button of [toggle,mapToggle,returnButton])button.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch" || event.isPrimary) return;
    if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) button.click();
  });

  // One-shot actions can come from keys, the mouse, touch or the pause menu.
  // Consume them together so a mouse-only action never sticks across frames.
  let pending:Input={};
  function pulse(...[action,value]:TouchAction | [Button]){
    if(!mode.live||welcome.open||manual.open||(mode.reading&&action!=='map'))return;
    if(action==='attack'||action==='woodRelease')pending[action]=value;
    else if(action==='woodLog')pending.woodLog=value;
    else pending[action]=true;
  }
  const requestHome=()=>{if(!returnButton.hidden)pulse("returnHome")};
  returnButton.onclick=requestHome;
  let toolPointer:number|null=null,mouseHeld=false;
  const releaseTool=(event:PointerEvent)=>{
    if(event.pointerId===toolPointer){toolPointer=null;pulse("released")}
  };
  listen(window,"pointerup",releaseTool);
  listen(window,"pointercancel",releaseTool);
  listen(window,"lostpointercapture",releaseTool);
  function stopInput(keepMovement=false){
    mouseHeld=false;
    wood.cancel();
    skillDrag.cancel();
    if(!keepMovement){held.clear();stick.cancel()}
    lookId=toolPointer=mouseStart=lookAt=pinch=null;
    result.look=result.pitch=result.turn=result.zoom=0;
    result.aim=result.bet=undefined;
    pending={cancel:true};
  }
  function loseFocus(){releaseMouse();stopInput()}
  rotate?.addEventListener("suspendgame",loseFocus);
  listen(window,"blur",loseFocus);
  listen(document,"visibilitychange",()=>{if(document.hidden)loseFocus()});
  listen(window,"keydown", event => {
    if (!mode.live||welcome.open||rotate?.open||event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
    if(!manual.open&&!mode.reading&&photo?.keydown(event))return;
    if(event.code==='Space'&&(event.target instanceof Node&&(quick.contains(event.target)||mapToggle.contains(event.target))))return;
    // A page turn is one press, including while downed. If the last page
    // disappears before keyup, key repeat must not start walking backwards.
    if(mode.team&&event.code==="ArrowDown"&&!manual.open&&!mode.reading&&ride.hidden){
      if(mode.team.canPage||event.repeat&&!held.has(event.code)){
        event.preventDefault();
        if(!event.repeat)mode.team.nextPage();
        return;
      }
    }
    if(mode.defeated&&(root.classList.contains("is-falling")||!movementKeys.has(event.code))){
      // A held snap key must never give up a teammate's rescue.
      if(event.code==="KeyR"&&!event.repeat)requestHome();
      return;
    }
    if(movementKeys.has(event.code)){
      if(!manual.open&&(!mode.reading||mode.walkingMap)){
        if(event.code.startsWith("Arrow"))event.preventDefault();
        held.add(event.code);
      }
      return;
    }
    if(mode.reading){
      if(!event.repeat&&(event.code==="KeyM"||event.code==="Escape"))pulse("map");
      return;
    }
    // Keep the browser from closing the dialog on the same Esc that opened it.
    if(event.code==="Escape"||event.code==="KeyH"){
      event.preventDefault();
      if(!event.repeat)toggle.click();
      return;
    }
    if(manual.open)return;
    if(event.code==="Tab"&&mouse?.active)loseFocus();
    if (event.code==="KeyN"){
      if(!event.repeat)settings.toggleSound();
      return;
    }
    if(event.code==="Space")event.preventDefault();
    const number=/^(?:Digit|Numpad)([1-4])$/.exec(event.code);
    if(number){
      if(event.repeat)return;
      const slot=Number(number[1]);
      if(!panel.chooseNumber(slot))pulse('attack',slot);
      return;
    }
    const action=keys[event.code];
    if(action&&!event.repeat)pulse(action);
  });
  listen(window,"keyup", event => held.delete(event.code));
  const playing=()=>mode.live&&!photo?.active&&!welcome.open&&!mode.defeated&&!mode.reading&&!manual.open;
  function dragView(dx:number,dy:number,finger=true){
    const turn=dx*(finger ? .008 : .006);
    if(mode.walkingMap)result.turn+=turn;
    else{result.look+=turn;result.pitch-=dy*.004}
  }
  const wood=bindWoodControl(canvas,actions.wood,playing,pulse,dragView);
  listen(window,"wheel",event=>{
    if(!playing()||mode.rescuing||!ride.hidden||event.metaKey||event.ctrlKey||!event.deltaY)return;
    event.preventDefault();
    const unit=event.deltaMode===1?32:event.deltaMode===2?240:1;
    result.zoom+=clamp(event.deltaY*unit,-240,240)*.0018;
  },{passive:false});
  const mouse=touch?null:mouseLook(canvas,(dx,dy)=>{
    if(!playing())return;
    result.look+=dx*.004;
    result.pitch-=dy*.0038;
  },()=>{
    stopInput();
    // Browsers can consume Esc to release pointer lock without sending keydown.
    // Do not open a second menu on focus loss or when viewing the room roster.
    if(document.hasFocus()&&!document.hidden&&playing()&&!root.querySelector('.rg-lan-drawer:not([hidden])')){
      toggle.click();
    }
  });
  function captureMouse(){
    if(!playing())return;
    canvas.focus();
    mouse?.enter();
  }
  const releaseMouse=()=>{
    mouse?.leave();
    wood.cancel();
    mouseHeld=false;
    result.look=result.pitch=0;
    mouseStart=lookAt=lookId=pinch=null;
  };
  const screenPoint=(x:number,y:number)=>{
    const box=canvas.getBoundingClientRect();
    return {x:2*(x-box.left)/box.width-1,y:1-2*(y-box.top)/box.height};
  };
  canvas.addEventListener("contextmenu",event=>event.preventDefault());
  canvas.addEventListener("mousedown",event=>{
    if(!playing())return;
    if(!mouse||event.button!==0)return;
    if(!mouse.active){captureMouse();return}
    // A browser that declined the automatic lock may allow a direct click.
    if(!document.pointerLockElement)mouse.enter();
    mouseHeld=true;pulse("strike");
  });
  listen(window,"mouseup",event=>{
    if(event.button===0&&mouseHeld){mouseHeld=false;pulse("released")}
  });
  // Touch gestures distinguish a tap on the trunk from a look drag.
  function beginLook(event:PointerEvent){
    if(!playing()&&!(mode.walkingMap&&event.currentTarget===panel.look))return;
    if(event.button!==0||mouse&&event.pointerType==="mouse")return;
    // Only touches on the scene participate. A joystick or action finger
    // can stay down without turning a one-finger pan into a pinch.
    if(lookId!=null){
      if(mode.reading||pinch||!mouseStart?.touch||event.pointerType!=="touch")return;
      pinch={id:event.pointerId,x:event.clientX,y:event.clientY};
      (event.currentTarget as Element).setPointerCapture?.(pinch.id);
      mouseMoved=true;
      if(toolPointer===lookId){toolPointer=null;pulse('released')}
      return;
    }
    lookId=event.pointerId;
    mouseStart={x:event.clientX,y:event.clientY,time:performance.now(),touch:event.pointerType==='touch'};
    lookAt=mouseStart;
    mouseMoved=false;
    (event.currentTarget as Element).setPointerCapture?.(lookId);
  }
  function moveLook(event:PointerEvent){
    if(!lookAt)return;
    if(pinch){
      if(event.pointerId!==lookId&&event.pointerId!==pinch.id)return;
      const a=lookAt,b=pinch;
      const point=event.pointerId===lookId?a:b;
      const distance=()=>Math.max(40,Math.hypot(a.x-b.x,a.y-b.y));
      const before=distance();
      point.x=event.clientX;point.y=event.clientY;
      result.zoom+=Math.log(before/distance());
      return;
    }
    if(event.pointerId!==lookId||!mouseStart)return;
    if(!mouseMoved&&Math.hypot(event.clientX-mouseStart.x,event.clientY-mouseStart.y)<5)return;
    mouseMoved=true;
    if(toolPointer===lookId){toolPointer=null;pulse('released')}
    dragView(event.clientX-lookAt.x,event.clientY-lookAt.y,mouseStart.touch);
    lookAt={x:event.clientX,y:event.clientY};
  }
  function endLook(event:PointerEvent){
    if(pinch&&(event.pointerId===pinch.id||event.pointerId===lookId)){
      if(event.pointerId===lookId){lookId=pinch.id;lookAt=pinch}
      pinch=null;
      return;
    }
    if(event.pointerId!==lookId||!mouseStart)return;
    if(!mode.reading&&event.type==='pointerup'&&!mouseMoved&&toolPointer!==lookId){
      result.aim=screenPoint(event.clientX,event.clientY);
      pulse("strike");
    }
    lookId=mouseStart=lookAt=null;
  }
  for(const area of [canvas,panel.look]){
    area.addEventListener("pointerdown",beginLook);
    area.addEventListener("pointermove",moveLook);
    area.addEventListener("pointerup",endLook);
    area.addEventListener("pointercancel",endLook);
    area.addEventListener("lostpointercapture",endLook);
  }
  const stick=bindMoveStick(panel.stick,panel.stickCap,()=>playing()||mode.walkingMap);
  const skillDrag=bindSkillDrag(skills,attacks,playing,pulse);
  for(const id of panel.ids){
    if(id==='wood')continue;
    const button=actions[id];
    button.addEventListener('pointerdown',event=>{
      event.preventDefault();
      if(mode.reading)return;
      if(id==='strike'){
        toolPointer=event.pointerId;
        button.setPointerCapture?.(event.pointerId);
      }
      pulse(id);
    });
  }
  return {
    captureMouse,releaseMouse,stopInput,loseFocus,pulse,
    updateWood:wood.update,
    updateActions(state:GameState,seated:boolean){
      panel.update(state,seated,skillDrag.cancel,stick.cancel);
      return panel.unlocked;
    },
    get resetPending(){return !!pending.reset},
    read():Input {
      if(welcome.open||rotate?.open)return {paused:true};
      if(photo?.active)return photo.read();
      if(mode.defeated){
        const home=pending.returnHome&&!returnButton.hidden;
        pending.returnHome=false;
        return home?{paused:false,returnHome:true}:{paused:false};
      }
      const forward = Number(held.has("KeyW")||held.has("ArrowUp"))
        -Number(held.has("KeyS")||held.has("ArrowDown"))+stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      result.run=held.has("ShiftLeft")||held.has("ShiftRight") ? 1 : stick.run;
      if(!mode.reading&&mouseStart&&!mouseMoved&&toolPointer==null&&(!mouseStart.touch||panel.holdSaw)&&
          performance.now()-mouseStart.time>=105){
        toolPointer=lookId;pulse('strike');
      }
      const holding=mouseHeld||toolPointer!==null;
      result.orbiting=!mode.reading&&!!mouseStart&&mouseMoved;
      const ratio=settings.sensitivity;
      const copy:Input={...result,...pending,look:result.look*ratio,pitch:result.pitch*ratio,turn:result.turn*ratio,mouseLook:!!mouse,paused:manual.open,holding,holdStrike:holding};
      if(settings.takeViewChange())copy.camera=!copy.camera;
      wood.read(copy);
      // Keep the initial press distinct from a hold. The simulation repeats
      // on the same tree only and can interrupt a hold after an alarm.
      if(toolPointer!==null&&toolPointer===lookId&&mouseStart)copy.aim=screenPoint(mouseStart.x,mouseStart.y);
      result.aim=result.bet=undefined;
      result.look=result.turn=result.pitch=result.zoom=0;
      pending={};
      return copy;
    },
  };
}
