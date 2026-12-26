import {showDialog} from '../runtime/dialog.js';
import {listen} from '../runtime/session.ts';
import {touchScreen} from '../runtime/viewport.js';
import {updateHealth} from './health-meter.js';
import {criticalHealth} from '../../packages/gameplay/health.ts';
import {chasingPlayer} from '../../packages/gameplay/delivery.js';
import {coinSign,drawDigits} from './ink-digits.js';
import {setupManual} from './manual.js';
import {landTime} from '../../packages/gameplay/defeat.js';
import {rescueWindow} from '../../packages/gameplay/rescue.ts';
import {mouseLook} from './mouse-look.js';
import {heartOverlays,keycap} from './combat-icons.js';
import {guidance} from '../../packages/gameplay/guidance.js';
import {setupPhoto} from './photo.js';
import {equipped,isSaw,treeDurability,yellowLine,redLine} from '../../packages/gameplay/harvest.ts';
import {bets} from '../../packages/gameplay/casino.js';
import {priceLabel,prerequisite} from '../../packages/gameplay/market.ts';
import {moveLevel,moves} from '../../packages/gameplay/jeans.ts';
import {glove} from '../../packages/gameplay/snap.ts';
import {bindMoveStick,bindSkillDrag,bindWoodControl,showAction,touchTransport} from './touch-controls.js';
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

// Reassigning hidden=true still writes an attribute on every frame.
function setHidden(node,hidden){
  if(node.hidden!==hidden)node.hidden=hidden;
}

// Animate only the readout. A strike still alerts bears on its contact frame.
export function noiseReadout(){
  let shown=0,from=0,target=0,elapsed=0;
  return (level,dt)=>{
    if(level<=shown){
      shown=target=level;
      return shown;
    }
    if(level>target){
      from=shown;
      // Let zero become visible during the fade. Later hits continue in place.
      elapsed=target===0?-.06:0;
    }else elapsed+=dt;
    target=level;
    const duration=.12+.30*(target-from);
    const t=clamp(elapsed/duration,0,1);
    shown=t===1?target:from+(target-from)*t*t*(3-2*t);
    return shown;
  };
}

export function createHud(canvas, audio, faceArt, createTeamHud, mountGuide) {
  const root = document.querySelector(".rg-hud");
  // Projected log prices live beside the canvas, outside the main HUD.
  const touch = touchScreen();
  const rotate=document.querySelector(".rg-rotate");
  const load = root.querySelector(".rg-load");
  const ride=root.querySelector(".rg-ride");
  const top = root.querySelector(".rg-top");
  const mapToggle=root.querySelector(".rg-map-toggle");
  const quick=root.querySelector(".rg-quick");
  const toggle=quick.querySelector(".rg-quick-toggle");
  let team;
  const wait=document.createElement('div');
  wait.className='rg-rescue-wait';
  wait.hidden=true;
  const countdown=document.createElement('span');
  const timer=document.createElement('b'),returnButton=document.createElement('button');
  countdown.append(timer,' 秒后回木屋复活');
  wait.append(document.createElement('strong'),countdown);
  returnButton.type='button';
  returnButton.hidden=true;
  returnButton.setAttribute('aria-keyshortcuts','R');
  if(!touch)returnButton.append(keycap('R'));
  returnButton.append('直接回木屋');
  wait.append(returnButton);
  root.append(wait);
  const guide=guidance(root,touch,caption);
  const gauge=root.querySelector(".rg-noise");
  const meter=gauge.querySelector(".rg-meter");
  const empty=gauge.querySelector(".rg-noise-empty");
  const pointer=gauge.querySelector(".rg-noise-pointer");
  const amount=gauge.querySelector(".rg-noise-amount");
  const displayNoise=noiseReadout();
  let lastLevel=-1;
  function readNoise(s,dt){
    const level=s.chopNoiseActive?clamp(s.noise??0,0,1):0;
    const shown=displayNoise(level,dt);
    const visible=level>0&&!(s.driving||s.passenger||s.chase&&!(s.alarm>0)||s.mapOpen);
    // Pick the free side as the gauge appears and keep it there between taps.
    if(visible&&!gauge.classList.contains("is-visible"))
      gauge.classList.toggle("is-left",s.petWork?.flank===1);
    gauge.classList.toggle("is-visible",visible);
    if(!visible)return;
    // Warn on contact, even while the animated percentage is catching up.
    gauge.classList.toggle("is-warning",level>=yellowLine&&level<redLine);
    gauge.classList.toggle("is-danger",level>=redLine);
    const value=Math.floor(100*shown+.00001);
    if(value===lastLevel)return;
    // The ink rim runs from y=154 to y=4 in the SVG's viewBox.
    const move='translate(0 '+(154-1.5*value)+')';
    empty.setAttribute("transform",move);
    pointer.setAttribute("transform",move);
    meter.setAttribute("aria-valuenow",value);
    drawDigits(amount,value+'%');
    lastLevel=value;
  }
  const offer=root.querySelector(".rg-offer");
  const price=offer.querySelector(".rg-price");
  const itemDetail=offer.querySelector("span"),purchase=offer.querySelector("b");
  const center = root.querySelector(".rg-center");
  const cross=center.querySelector(".rg-cross");
  const controls = root.querySelector(".rg-controls");
  const refs = {
    loadcopy: load.querySelector(".rg-loadcopy"),
    coin: top.querySelector(".rg-coin"), heart: top.querySelector(".rg-heart"),
    toast: center.querySelector(".rg-toast"), moveLearn:center.querySelector(".rg-move-learn"),
    hint: center.querySelector(".rg-hint"),
    stick: controls.querySelector(".rg-move"), stickCap: controls.querySelector(".rg-move i"), look: controls.querySelector(".rg-look"),
  };
  const result = { touch, look:0, forward: 0, right: 0, turn: 0, pitch: 0, zoom: 0, run:0 };
  const held = new Set();
  const movementKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);
  // Only show the three shortcuts while wood is on the table. The player
  // keeps the same movement, pointer lock and look controls throughout.
  const colors=Object.keys(bets),betButtons=document.createElement('div');
  betButtons.className='rg-bets';betButtons.hidden=true;
  betButtons.setAttribute('role','group');betButtons.setAttribute('aria-label','选择轮盘颜色');
  for(const [i,id] of colors.entries()){
    const b=document.createElement('button'),{name,factor,color}=bets[id];
    b.dataset.bet=id;b.style.setProperty('--bet-color',color);
    b.setAttribute('aria-keyshortcuts',String(i+1));
    if(!touch)b.append(keycap(String(i+1)));
    b.append(name+' ×'+factor);
    b.onclick=()=>{result.bet=id;b.blur()};
    betButtons.append(b);
  }
  root.append(betButtons);
  const hearts=heartOverlays(root);
  const keys={KeyF:"board",KeyV:"camera",KeyE:"trade",KeyR:"snap",
    KeyP:"pet",Space:"jump",KeyX:"dodge",KeyM:"map"};
  const actions=Object.fromEntries([...controls.querySelectorAll("button")].map(b=>[b.dataset.action,b]));
  const skills=controls.querySelector(".rg-skills");
  const attacks=moves.slice(1).map((move,index)=>{
    const button=document.createElement("button"),label=document.createElement("small");
    button.dataset.action="attack";
    button.dataset.move=index+1;
    if(index)button.tabIndex=-1;
    label.textContent=move.touch;
    button.append(label);
    skills.append(button);
    return button;
  });
  const manual=root.querySelector(".rg-manual");
  const welcome=root.querySelector('.rg-welcome');
  welcome.addEventListener('close',()=>{
    root.classList.remove('is-welcoming');
    stopInput();
    captureMouse();
  });
  function caption(node,text){
    if(node.dataset.caption===text)return;
    node.dataset.caption=text;
    node.replaceChildren();
    for(const token of text.split(/(◎\s*\d+|Shift|Esc|Tab|空格|左键|右键|[A-Z]|[1-4](?= (?:攻击|施放)))/)){
      if(!token)continue;
      if(/^◎\s*\d+$/.test(token))node.append(coinSign(),token.slice(1).trimStart());
      else if(!touch&&/^(Shift|Esc|Tab|空格|左键|右键|[A-Z]|[1-4])$/.test(token)){
        node.append(keycap(token));
      }else node.append(document.createTextNode(token));
    }
  }
  const {openManual,openSettings}=setupManual(manual,touch,caption,audio.page,mountGuide);
  let deliveryStep,unlocked=0;
  let lastHint,lastHintLevel,touchHint;
  let reading=false,walkingMap=false,defeated=false,rescuing=false;
  toggle.onclick=()=>{
    if(!live||welcome.open||reading||defeated||rescuing||!ride.hidden)return;
    if(manual.open){resume();return}
    releaseMouse();stopInput();openManual(deliveryStep,unlocked);
  };
  function resume(){manual.close()}
  manual.querySelector(".rg-resume").onclick=resume;
  manual.querySelector(".rg-home").onclick=()=>{
    if(!manual.open)return;
    resume();pulse("reset");
  };
  manual.addEventListener("close",()=>{if(live){toggle.blur();captureMouse()}});
  const photo=typeof __DOUYIN__!=='undefined'&&__DOUYIN__
    ? {active:false,keydown:()=>false,afterFrame:()=>{}}
    : setupPhoto(root,canvas,()=>live&&!defeated&&!reading&&!welcome.open&&!rescuing&&ride.hidden,
    ()=>{if(manual.open)resume();loseFocus()},
    ()=>{stopInput();captureMouse()});
  let live = false, toastUntil = 0, lookId = null, lookAt = null, mouseStart = null, mouseMoved = false;
  let pinch=null;

  mapToggle.onclick=()=>pulse("map");
  let enabled = true;
  const settings=manual.querySelector('.rg-settings');
  const sensitivity=settings.querySelector('input[type=range]');
  const menuSound=settings.querySelector('.rg-menu-sound');
  const camera=settings.querySelector('.rg-menu-camera');
  const firstPerson=camera.querySelector('[value=first]'),thirdPerson=camera.querySelector('[value=third]');
  let pulseView=false;
  menuSound.onclick=()=>toggleSound();
  camera.onchange=()=>{pulseView=!pulseView};
  sensitivity.oninput=()=>{
    const progress=(sensitivity.valueAsNumber-sensitivity.min)/(sensitivity.max-sensitivity.min);
    sensitivity.style.setProperty('--progress',progress*100+'%');
    settings.querySelector('output').textContent=sensitivity.value+'%';
  };
  sensitivity.oninput();
  const showSound = () => {
    menuSound.textContent=enabled?'开启':'关闭';
    menuSound.setAttribute('aria-pressed',String(enabled));
  };
  showSound();
  const toggleSound = () => {
    enabled = !enabled;
    showSound();
    audio.enable(enabled);
  };
  // Bind to the buttons themselves so crossing their lettering or SVG paths
  // can't retrigger the hover sound. Touch gets only the activation cue.
  for(const button of root.querySelectorAll(".rg-top button,.rg-quick button,.rg-map-toggle,.rg-manual button,.rg-welcome button")){
    button.addEventListener("pointerenter",event=>{
      if(live&&event.pointerType==="mouse"&&!event.buttons&&!document.pointerLockElement)audio.hover();
    });
  }
  // With a thumb holding the joystick, a second touch gets no native click.
  for(const button of [toggle,mapToggle,returnButton])button.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch" || event.isPrimary) return;
    if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) button.click();
  });

  // One-shot actions can come from keys, the mouse, touch or the pause menu.
  // Consume them together so a mouse-only action never sticks across frames.
  let pending={};
  const pulse = (action,value=true) => { if (live&&!welcome.open&&!manual.open&&(!reading||action==="map")) pending[action] = value; };
  const requestHome=()=>{if(!returnButton.hidden)pulse("returnHome")};
  returnButton.onclick=requestHome;
  let toolPointer=null,holdSaw=false,mouseHeld=false;
  const releaseTool=event=>{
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
    result.aim=result.bet=null;
    pending={cancel:true};
  }
  function loseFocus(){releaseMouse();stopInput()}
  rotate?.addEventListener("suspendgame",loseFocus);
  listen(window,"blur",loseFocus);
  listen(document,"visibilitychange",()=>{if(document.hidden)loseFocus()});
  listen(window,"keydown", event => {
    if (!live||welcome.open||rotate?.open||event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
    if(!manual.open&&!reading&&photo.keydown(event))return;
    if(event.code==='Space'&&(quick.contains(event.target)||mapToggle.contains(event.target)))return;
    // A page turn is one press, including while downed. If the last page
    // disappears before keyup, key repeat must not start walking backwards.
    if(team&&event.code==="ArrowDown"&&!manual.open&&!reading&&ride.hidden){
      if(team.canPage||event.repeat&&!held.has(event.code)){
        event.preventDefault();
        if(!event.repeat)team.nextPage();
        return;
      }
    }
    if(defeated&&(root.classList.contains("is-falling")||!movementKeys.has(event.code))){
      // A held snap key must never give up a teammate's rescue.
      if(event.code==="KeyR"&&!event.repeat)requestHome();
      return;
    }
    if(movementKeys.has(event.code)){
      if(!manual.open&&(!reading||walkingMap)){
        if(event.code.startsWith("Arrow"))event.preventDefault();
        held.add(event.code);
      }
      return;
    }
    if(reading){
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
      if(!event.repeat)toggleSound();
      return;
    }
    if(event.code==="Space")event.preventDefault();
    const number=/^(?:Digit|Numpad)([1-4])$/.exec(event.code);
    if(number){
      if(event.repeat)return;
      const slot=Number(number[1]);
      if(!betButtons.hidden&&slot<=3)result.bet=colors[slot-1];
      else pulse("attack",slot);
      return;
    }
    const action=keys[event.code];
    if(action&&!event.repeat)pulse(action);
  });
  listen(window,"keyup", event => held.delete(event.code));
  const playing=()=>live&&!photo.active&&!welcome.open&&!defeated&&!reading&&!manual.open;
  function dragView(dx,dy,finger=true){
    const turn=dx*(finger?.008:.006);
    if(walkingMap)result.turn+=turn;
    else{result.look+=turn;result.pitch-=dy*.004}
  }
  const wood=bindWoodControl(canvas,actions.wood,playing,pulse,dragView);
  listen(window,"wheel",event=>{
    if(!playing()||rescuing||!ride.hidden||event.metaKey||event.ctrlKey||!event.deltaY)return;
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
  const screenPoint=(x,y)=>{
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
  function beginLook(event){
    if(!playing()&&!(walkingMap&&event.currentTarget===refs.look))return;
    if(event.button!==0||mouse&&event.pointerType==="mouse")return;
    // Only touches on the scene participate. A joystick or action finger
    // can stay down without turning a one-finger pan into a pinch.
    if(lookId!=null){
      if(reading||pinch||!mouseStart.touch||event.pointerType!=="touch")return;
      pinch={id:event.pointerId,x:event.clientX,y:event.clientY};
      event.currentTarget.setPointerCapture?.(pinch.id);
      mouseMoved=true;
      if(toolPointer===lookId){toolPointer=null;pulse('released')}
      return;
    }
    lookId=event.pointerId;
    lookAt=mouseStart={x:event.clientX,y:event.clientY,time:performance.now(),touch:event.pointerType==='touch'};
    mouseMoved=false;
    event.currentTarget.setPointerCapture?.(lookId);
  }
  function moveLook(event){
    if(pinch){
      if(event.pointerId!==lookId&&event.pointerId!==pinch.id)return;
      const point=event.pointerId===lookId?lookAt:pinch;
      const distance=()=>Math.max(40,Math.hypot(lookAt.x-pinch.x,lookAt.y-pinch.y));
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
  function endLook(event){
    if(pinch&&(event.pointerId===pinch.id||event.pointerId===lookId)){
      if(event.pointerId===lookId){lookId=pinch.id;lookAt=pinch}
      pinch=null;
      return;
    }
    if(event.pointerId!==lookId||!mouseStart)return;
    if(!reading&&event.type==='pointerup'&&!mouseMoved&&toolPointer!==lookId){
      result.aim=screenPoint(event.clientX,event.clientY);
      pulse("strike");
    }
    lookId=mouseStart=lookAt=null;
  }
  for(const area of [canvas,refs.look]){
    area.addEventListener("pointerdown",beginLook);
    area.addEventListener("pointermove",moveLook);
    area.addEventListener("pointerup",endLook);
    area.addEventListener("pointercancel",endLook);
    area.addEventListener("lostpointercapture",endLook);
  }
  const stick=bindMoveStick(refs.stick,refs.stickCap,()=>playing()||walkingMap);
  const skillDrag=bindSkillDrag(skills,attacks,playing,pulse);
  controls.querySelectorAll("button:not([data-action=wood],[data-action=attack])").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault();
    if(reading)return;
    if(button===actions.strike){
      toolPointer=event.pointerId;
      button.setPointerCapture?.(event.pointerId);
    }
    pulse(button.dataset.action); }));

  return {
    openHelp:()=>openSettings(true),
    ready(detail) {
      const options=load.querySelector('.rg-options');
      options.onclick=()=>openSettings();
      options.disabled=false;
      refs.loadcopy.textContent = detail;
      load.classList.add("ready");
    },
    entering() {
      // Reuse the opaque loading paper until a modal or gameplay covers it.
      load.querySelector('.rg-options').disabled=true;
      load.querySelector('.rg-back').hidden=true;
      refs.loadcopy.textContent='正在进入林场';
      load.classList.remove('ready');
    },
    start(initial,online) {
      if(online&&!team)team=createTeamHud(root,faceArt,audio.page);
      live = true;
      root.classList.remove("is-loading");
      root.classList.add("is-live");
      if(initial?.tutorial){
        loseFocus();
        welcome.querySelector('small').hidden=!online;
        welcome.querySelector('.rg-welcome-skip').onclick=()=>{initial.tutorial=false;welcome.close()};
        welcome.querySelector('.rg-welcome-start').onclick=()=>welcome.close();
        root.classList.add('is-welcoming');
        showDialog(welcome);
        return;
      }
      // The studio just moved the canvas out of its modal dialog. Let the
      // document settle before requesting pointer lock on that canvas.
      requestAnimationFrame(()=>{if(document.hasFocus())captureMouse()});
    },
    loseFocus,
    suspend(){
      live=false;
      stopInput();
      releaseMouse();
    },
    get canDebug(){return live&&!photo.active&&!welcome.open&&!reading&&ride.hidden},
    get paused(){return manual.open||welcome.open||!!rotate?.open},
    get resetPending(){return !!pending.reset},
    read() {
      if(welcome.open||rotate?.open)return {paused:true};
      if(photo.active)return photo.read();
      if(defeated){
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
      if(!reading&&mouseStart&&!mouseMoved&&toolPointer==null&&(!mouseStart.touch||holdSaw)&&
          performance.now()-mouseStart.time>=105){
        toolPointer=lookId;pulse('strike');
      }
      const holding=mouseHeld||toolPointer!==null;
      result.orbiting=!reading&&!!mouseStart&&mouseMoved;
      const ratio=Number(sensitivity.value)/100;
      const copy={...result,...pending,look:result.look*ratio,pitch:result.pitch*ratio,turn:result.turn*ratio,mouseLook:!!mouse,paused:manual.open,holding,holdStrike:holding};
      // A title-screen choice must survive the film, face editor and tutorial.
      // Commit it once on the first playable tick, just like a press of V.
      if(pulseView&&!manual.open){
        copy.camera=!copy.camera;
        pulseView=false;
      }
      wood.read(copy);
      // Keep the initial press distinct from a hold. The simulation repeats
      // on the same tree only and can interrupt a hold after an alarm.
      if(toolPointer!==null&&toolPointer===lookId&&mouseStart)copy.aim=screenPoint(mouseStart.x,mouseStart.y);
      result.aim=result.bet=null;
      result.look=result.turn=result.pitch=result.zoom=0;
      pending={};
      return copy;
    },
    update(state = {},heading=state.yaw+(state.viewYaw||0),dt=0) {
      root.classList.toggle("is-critical",criticalHealth(state.hp));
      wood.update(state);
      readNoise(state,dt);
      photo.afterFrame(state);
      team?.(state);
      const seated=!!(state.driving||state.passenger);
      if(rescuing!==!!state.rescue){
        rescuing=!!state.rescue;
        root.classList.toggle('is-rescuing',rescuing);
        stopInput();
      }
      if(ride.hidden===!!state.rideHome){
        ride.hidden=!state.rideHome;
        root.classList.toggle("is-riding",!ride.hidden);
        stopInput();
      }
      hearts(state.bears,live&&!state.defeat&&!state.rideHome&&!state.mapOpen&&!state.shop);
      if(state.rideHome)return;
      if(reading!==state.mapOpen){
        reading=state.mapOpen;
        const mapLabel=reading?'收起地图':'打开地图';
        mapToggle.setAttribute('aria-label',mapLabel);
        mapToggle.setAttribute('aria-pressed',String(reading));
        mapToggle.title=mapLabel+' (M)';
        const movable=!seated;
        walkingMap=reading&&movable;
        root.classList.toggle("is-reading",reading);
        root.classList.toggle("is-map-walk",walkingMap);
        // Switching the prop must not release a held key or a captured thumb.
        stopInput(movable);
        if(reading)releaseMouse();else captureMouse();
      }
      if(defeated!==!!state.defeat){
        defeated=!!state.defeat;
        // Movement held during the wake animation takes effect on landing.
        stopInput(!defeated);
        root.classList.toggle("is-defeated",defeated);
        if(!defeated){
          root.classList.remove("is-falling");
          root.style.removeProperty("--blackout");
          root.style.removeProperty("--out-press");
        }
      }
      const waiting=state.defeat?.multiplayer&&!state.hp&&!state.defeat.returning&&state.defeat.elapsed>=landTime;
      const canReturn=waiting&&!state.defeat.rescuer;
      setHidden(wait,!waiting);
      setHidden(returnButton,!canReturn);
      if(waiting){
        const label=state.defeat.rescuer?'正在进行心肺复苏':'等待队友救援';
        const seconds=String(Math.max(0,Math.ceil(rescueWindow-state.defeat.elapsed)));
        if(wait.firstElementChild.textContent!==label)wait.firstElementChild.textContent=label;
        if(timer.textContent!==seconds)timer.textContent=seconds;
      }
      if(defeated){
        // A slow frame can contain several simulation ticks across the cut.
        const cut=state.hp&&root.classList.contains("is-falling");
        root.classList.toggle("is-falling",!state.hp);
        root.style.setProperty("--blackout",cut?1:state.defeat.black);
        // The stamp hits with the body, even when the frame rate drops.
        if(!state.hp)root.style.setProperty("--out-press",clamp(1+(state.defeat.elapsed-landTime)/.11,0,1));
        else root.style.removeProperty("--out-press");
      }
      const perspective=state.thirdPerson?thirdPerson:firstPerson;
      if(!pulseView&&!perspective.checked)perspective.checked=true;
      setHidden(cross,!!state.atMirror||rescuing||!!state.throwAim);
      if(reading)return;
      const item=rescuing||state.rescueTarget?.ready?null:state.offer;
      setHidden(offer,!item);
      if(item){
        const verb=state.tradeAction,required=prerequisite(state,item);
        caption(price,priceLabel(state,item));
        const shortcut=!touch&&item.shop==="I"?"第 "+item.id+" 招 · ":"";
        const description=shortcut+item.detail;
        if(itemDetail.textContent!==description)itemDetail.textContent=description;
        caption(purchase,required?"先买"+required:verb?(touch?"点「"+verb+"」":"E "+verb):"已装备");
      }
      const table=state.roulette;
      setHidden(betButtons,!(table?.near&&(table.mine??table.logs).length&&!table.settling&&!table.round?.rolling&&!state.carrying));
      if(!betButtons.hidden)for(const b of betButtons.children){
        const pressed=String(b.dataset.bet===table.bet);
        if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed);
      }
      root.classList.toggle('at-wheel',!!table?.near);
      const dodgeTime=state.dodgeReady>0?(Math.ceil(state.dodgeReady*10)/10).toFixed(1)+"秒":"闪避";
      const snapping=state.axe===glove.level,seconds=Math.ceil(state.snapCooldown||0);
      holdSaw=isSaw(state.axe)&&!seated&&!state.carrying;
      const teaching=live&&guide(state,heading);

      const coins=String(Math.max(0,Math.floor(state.coins||0)));
      if(refs.coin.dataset.amount!==coins){
        refs.coin.dataset.amount=coins;
        refs.coin.setAttribute('aria-label',coins+' 豆豆币');
        drawDigits(refs.coin.querySelector('.rg-coin-count'),'◎'+coins);
      }
      updateHealth(refs.heart,state);
      const tool=equipped(state);
      const moving=seated||state.skating;
      for(const name of ["board","wood","trade"]){
        const label=name==="wood"&&state.throwAim?"抛出":state[name+"Action"];
        showAction(actions[name],!!label,label);
      }
      showAction(actions.cable,!!state.cableAction);
      showAction(actions.jump,!seated);
      showAction(actions.dodge,!seated,dodgeTime,state.dodgeReady>0);
      showAction(actions.strike,!state.loading&&!seated&&!state.carrying,snapping?"出拳":holdSaw?"按住锯":tool.action);
      const level=moveLevel(state);
      if(unlocked!==level){
        skillDrag.cancel();
        unlocked=level;
        skills.classList.toggle("has-moves",level>1);
        for(let i=0;i<attacks.length;i++)attacks[i].hidden=i>=level;
      }
      setHidden(skills,seated);
      const cooling=state.denimReady>0;
      if(seated||cooling)skillDrag.cancel();
      if(attacks[0].disabled!==cooling)for(const button of attacks)button.disabled=cooling;
      refs.stick.classList.toggle("running",state.running);
      root.classList.toggle("driving",seated);
      if(state.passenger)stick.cancel();
      setHidden(refs.stick,!!state.passenger);
      root.classList.toggle("is-skating",state.skating);
      showAction(actions.snap,snapping&&!seated&&!state.carrying&&!state.shop,
        seconds?seconds+"秒":"响指",seconds>0||!!state.repelTime);
      const canDispatch=(state.pet==="Naiwa"||state.pet==="Raccoon")&&state.canCut;
      showAction(actions.pet,!seated&&!state.shop&&(state.petWork||canDispatch),state.petWork?"召回":"派工");
      const learnedMove=moves[state.learnedMove];
      setHidden(refs.moveLearn,!learnedMove);
      if(learnedMove&&refs.moveLearn.dataset.move!==String(state.learnedMove)){
        refs.moveLearn.dataset.move=String(state.learnedMove);
        const title=document.createElement("b"),detail=document.createElement("span");
        title.textContent=state.toast;
        caption(detail,(touch?"从「顶开」滑到「"+learnedMove.touch+"」松手":"按 "+state.learnedMove+" 施放")+" · 已学 "+unlocked+" 招");
        refs.moveLearn.replaceChildren(title,detail);
      }else if(!learnedMove&&refs.moveLearn.dataset.move)refs.moveLearn.dataset.move="";
      deliveryStep=state.trips?null:state.target?.stage;
      root.classList.toggle("is-locked",!!state.approach||state.lockedTree>=0);
      root.classList.toggle("is-approaching",!!state.approach);
      let hint=state.hint||"";
      if(touch&&(hint!==lastHint||unlocked!==lastHintLevel)){
        lastHint=hint;
        lastHintLevel=unlocked;
        touchHint=touchTransport(hint)
          .replace(/E (交货|转动|换装)/g,"点「$1」")
          .replace(/E (乘缆车|带滑板)回家/g,"点「缆车」回家")
          .replace("W 滑行 · Shift 加速 · 空格 随机花式","点「跳跃」玩随机花式")
          .replace("空格 随机花式","点「跳跃」玩随机花式")
          .replace("朝车斗按空格跳上去","朝车斗推摇杆并点「跳跃」")
          .replace("按住左键 锯切","按住树干连续锯切").replace("移动或转向取消","移动或滑动取消")
          .replace("R 打响指","点「响指」").replace("P 派工","点「派工」").replace("左键 ","点")
          .replace("W 加速 · S 倒车 · A / D 转向","左摇杆控制前进、倒车和转向").replace("S 倒车 · A / D 调整车头","摇杆向后倒车 · 左右调整车头")
          .replace("Shift 跑开","推满摇杆跑开").replace("空格跳过","点跳跃越过")
          .replace("Shift 按住加速","推满摇杆加速")
          .replace("W A S D 走出木屋","推左摇杆走出木屋").replace("Shift 按住快跑","左摇杆推到底快跑")
          .replace("空格 跳跃","点「跳跃」").replace("空格 ","跳跃 · ").replace("M 展开纸图","点右上角地图")
          .replace("W 起步","向上推摇杆起步")
          .replace("S 倒车","向下推摇杆倒车").replace("按 1 攻击",unlocked>1?"点「顶开」或按住滑动选招":"点「顶开」攻击").replace("X 朝移动方向闪避","推摇杆并点闪避")
          .replace("X 闪避","点「闪避」");
      }
      if(touch)hint=touchHint;
      // Borrow the hint's space during a trick. Pursuit warnings always take priority.
      const aim=state.throwAim;
      const trick=!aim&&state.skating&&!state.chase&&!state.windup&&state.trick?.name;
      if(trick)hint=trick;
      if(aim){
        const target=aim.target?.player?"当心队友":aim.target?.bear?"瞄准护林熊":aim.charge>=1?"已蓄满":"蓄力中";
        hint=target+(touch?" · 拖动瞄准，松手抛木":" · 松开右键抛木");
      }else if(teaching&&state.carrying&&!state.chase&&!trick)hint=touch?"点「放下」 · 长按抛木":"右键放下 · 长按抛木";
      else if(rescuing)hint='正在进行心肺复苏';
      else if(state.rescueTarget?.ready)hint=touch?'点「救援」坐下做心肺复苏':'按 E 坐下做心肺复苏';
      else if(state.rescueTarget&&!state.windup&&!trick){
        if(state.rescueTarget.near&&moving)hint=touch?'先下车或下板，再点「救援」':'按 F 下车或下板，再按 E 救援';
        else if(state.rescueTarget.near&&state.carrying)hint=touch?'放下原木后点「救援」':'右键放下原木，再按 E 救援';
        else if(!moving&&!state.carrying)hint=touch?'靠近倒地队友，点「救援」':'靠近倒地队友，按 E 救援';
      }
      const urgent=state.repelPrompt||state.windup||state.chase&&state.carrying&&state.danger<6;
      // The dotted route stays pinned even when the player cuts a different tree.
      const tree=teaching&&!urgent&&!learnedMove&&!state.skating&&state.prediction
        ?state.trees[state.prediction.treeIndex]:null;
      // Nearby logs can advance the lesson while this tree is still being cut.
      const showDurability=!!tree&&(deliveryStep===1||tree.hits>0);
      if(showDurability)hint=treeDurability(tree);
      refs.hint.classList.toggle("is-tree",showDurability);
      refs.hint.classList.toggle("is-trick",!!trick);
      if(refs.hint.dataset.caption!==hint){
        caption(refs.hint,hint);
        if(showDurability)refs.hint.style.setProperty("--durability",(1-tree.hits/tree.wood.hp)*100+"%");
        else if(hint&&!trick&&!aim)refs.hint.animate?.([{opacity:0,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:190});
      }
      // Keep the bear's head clear. The impact text takes the lower hint
      // slot, but an incoming attack always gets that space first.
      const toast=learnedMove||rescuing||urgent||aim?"":state.toast;
      if(!toast&&refs.toast.dataset.value)refs.toast.dataset.value="";
      if(toast&&toast!==refs.toast.dataset.value){
        refs.toast.dataset.value=toast;
        refs.toast.classList.toggle('is-hit-note',state.hitNote||state.bears.some(b=>b.heartTime>0));
        caption(refs.toast,touch?touchTransport(toast):toast);
        toastUntil=performance.now()+2200;
      }
      const note=!!toast&&performance.now()<toastUntil;
      const impact=note&&refs.toast.classList.contains('is-hit-note');
      refs.toast.classList.toggle("show",note&&!(impact&&state.windup));
      const hideForGuide=teaching&&!showDurability&&!urgent&&!state.carrying&&!state.atMirror;
      setHidden(refs.hint,hideForGuide||!!item||!hint||impact&&!state.windup);
      refs.hint.classList.toggle("urgent",!!(state.chase&&(state.carrying||state.windup)));
      root.classList.toggle("is-chase", Boolean(state.chase));
      root.classList.toggle("is-swing", (state.swing || 0) > 0);
    },
  };
}
