import {updateHealth} from './health.js';
import {drawDigits} from './ink-digits.js';
import {presets} from './editor/light.js';
import {setupManual} from './manual.js';
import {installHudInk} from './hud-ink.js';
import {landTime} from './defeat.js';
import {rescueWindow} from './rescue.js';
import {createTeamHud} from './team-hud.js';
import {mouseLook} from './mouse-look.js';
import {heartOverlays,keycap} from './combat-icons.js';
import {guidance} from './guidance.js';
import {equipped,yellowLine,redLine,isSaw} from './harvest.js';
import {bets} from './casino.js';
import {priceLabel,prerequisite} from './market.js';
import {repelMode,moves} from './jeans.js';
import {glove} from './snap.js';
import {board,rides} from './fleet.js';
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function touchTransport(text){
  return text.replace(/(?:按 )?T 找滑板/g,"设置里点「光柱」找滑板")
    .replace("T 找工具铺","设置里点「光柱」找工具铺")
    .replace(/(?:按 )?F (上板|下板|上车|下车|驾驶|搭车)/g,(_,action)=>"点「"+(action==="驾驶"?"上车":action)+"」")
    .replace(/(?:按)?右键 ?(?:重新)?(抬起|放下|取回)/g,"点「$1」");
}

export function createHud(canvas, audio, faceArt, draft=false) {
  const root = document.querySelector(".rg-hud");
  // Projected log prices live beside the canvas, outside the main HUD.
  installHudInk(document.documentElement);
  const touch = matchMedia("(pointer:coarse)").matches;
  const load = root.querySelector(".rg-load");
  const ride=root.querySelector(".rg-ride");
  const top = root.querySelector(".rg-top");
  const mapToggle=root.querySelector(".rg-map-toggle");
  const quick=root.querySelector(".rg-quick");
  const toggle=quick.querySelector(".rg-quick-toggle");
  const shortcuts=quick.querySelector(".rg-quick-list");
  const team=createTeamHud(root,faceArt,audio.page);
  const wait=document.createElement('div');
  wait.className='rg-rescue-wait';
  wait.hidden=true;
  wait.innerHTML='<strong></strong><span><b></b> 秒后回木屋复活</span>';
  root.append(wait);
  const guide=guidance(root,touch,caption);
  const alert=root.querySelector(".rg-alert");
  const gauge=root.querySelector(".rg-noise");
  const meter=gauge.querySelector(".rg-meter");
  const amount=gauge.querySelector("b");
  const increment=gauge.querySelector("small");
  const percent=n=>Math.floor(100*clamp(n,0,1)+.00001);
  meter.style.setProperty("--yellow",100*yellowLine+"%");
  meter.style.setProperty("--limit",100*redLine+"%");
  function readNoise(s){
    const level=s.noise??0, next=s.chase?null:s.prediction;
    gauge.hidden=!!(s.driving||s.passenger||s.chase&&!(s.alarm>0)||s.mapOpen||!next&&level<.01);
    if(gauge.hidden)return;
    const value=percent(level), hit=percent(next?.level??level);
    const label=next?"下一击 +"+(hit-value)+"%":"";
    if(meter.getAttribute("aria-valuenow")===String(value)&&increment.textContent===label)return;
    meter.style.setProperty("--value",value+"%");
    meter.style.setProperty("--next",hit+"%");
    meter.setAttribute("aria-valuenow",value);
    gauge.classList.toggle("is-warning",level>=yellowLine);
    gauge.classList.toggle("is-danger",level>=redLine);
    gauge.classList.toggle("can-predict",!!next);
    amount.textContent="噪声 "+value+"%";
    increment.textContent=label;
  }
  const offer=root.querySelector(".rg-offer");
  const price=offer.querySelector(".rg-price");
  const center = root.querySelector(".rg-center");
  const cross=center.querySelector(".rg-cross");
  const carry = root.querySelector(".rg-carry");
  const controls = root.querySelector(".rg-controls");
  const refs = {
    enter: load.querySelector(".rg-enter"), loadcopy: load.querySelector(".rg-loadcopy"),
    coin: top.querySelector(".rg-coin"), heart: top.querySelector(".rg-heart"),
    locate: shortcuts.querySelector(".rg-locate"), toast: center.querySelector(".rg-toast"), moveLearn:center.querySelector(".rg-move-learn"),
    hint: center.querySelector(".rg-hint"),
    gear: carry.querySelectorAll(".rg-gear b"), stick: controls.querySelector(".rg-move"), stickCap: controls.querySelector(".rg-move i"), look: controls.querySelector(".rg-look"), alertText: alert.querySelector(".rg-alert-text"), alertFill: alert.querySelector("u"),
  };
  const toolLabel=document.createElement('span');
  refs.gear[0].previousSibling.replaceWith(toolLabel);
  const result = { touch, look:0, forward: 0, right: 0, turn: 0, pitch: 0, zoom: 0, run:false };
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
  const keys={Escape:"cancel",KeyF:"board",KeyV:"camera",KeyE:"trade",KeyR:"snap",
    KeyP:"pet",KeyT:"locate",Space:"jump",KeyX:"dodge",KeyM:"map"};
  const actions=Object.fromEntries([...controls.querySelectorAll("button")].map(b=>[b.dataset.action,b]));
  const help=shortcuts.querySelector(".rg-help"),manual=root.querySelector(".rg-manual");
  const paper=shortcuts.querySelector(".rg-paper"),favors=root.querySelector(".rg-favors");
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
    for(const token of text.split(/(Shift|Esc|空格|左键|右键|[A-Z]|[1-4](?= (?:攻击|施放)))/)){
      if(!token)continue;
      if(!touch&&/^(Shift|Esc|空格|左键|右键|[A-Z]|[1-4])$/.test(token)){
        node.append(keycap(token));
      }else node.append(document.createTextNode(token));
    }
  }
  const openManual=setupManual(manual,touch,caption,audio.page);
  let deliveryStep,ownedMoves=[];
  const buttons=[...shortcuts.querySelectorAll("button")];
  if(!touch)for(const button of buttons)button.append(keycap(button.getAttribute("aria-keyshortcuts")));
  let reading=false,walkingMap=false,defeated=false,rescuing=false;
  function showShortcuts(open){
    toggle.setAttribute('aria-expanded',String(open));
    shortcuts.hidden=!open;
  }
  toggle.onclick=event=>{
    if(!live||reading)return;
    if(shortcuts.hidden)releaseMouse();
    showShortcuts(shortcuts.hidden);
    if(event.detail)toggle.blur();
  };
  function closeOutside(event){
    if(!shortcuts.hidden&&!reading&&!quick.contains(event.target))showShortcuts(false);
  }
  document.addEventListener('pointerdown',closeOutside,true);
  document.addEventListener('focusin',closeOutside);
  help.onclick=()=>{
    if(!live||welcome.open||reading||defeated||rescuing||!ride.hidden)return;
    if(manual.open){resume();return}
    showShortcuts(false);
    releaseMouse();stopInput();openManual(deliveryStep,ownedMoves);
  };
  function resume(){manual.close()}
  manual.querySelector(".rg-resume").onclick=resume;
  manual.querySelector(".rg-home").onclick=()=>{
    if(!manual.open)return;
    resume();pulse("reset");
  };
  manual.addEventListener("close",()=>{help.blur();captureMouse()});
  refs.locate.onclick=()=>{showShortcuts(false);pulse("locate")};
  let live = false, toastUntil = 0, stickId = null, lookId = null, lookAt = null, mouseStart = null, mouseMoved = false;
  let stick = { x: 0, y: 0 };

  // Keep sound outside the gesture layer and its action-button dispatcher.
  const sound = shortcuts.querySelector(".rg-sound");
  const camera = shortcuts.querySelector(".rg-camera");
  camera.title="切换第一和第三人称";
  camera.onclick=()=>{if(!reading)pulse("camera")};
  mapToggle.onclick=paper.onclick=()=>pulse("map");
  let enabled = true;
  const settings=manual.querySelector('.rg-settings');
  const level=settings.querySelector('select'),sensitivity=settings.querySelector('input');
  if(draft)level.add(new Option('编辑场景','-1'));
  else level.add(new Option('默认','base'));
  presets.forEach(({name},i)=>level.add(new Option(name,i)));
  const menuSound=settings.querySelector('.rg-menu-sound');
  const menuCamera=settings.querySelector('.rg-menu-camera');
  menuSound.onclick=()=>toggleSound();
  menuCamera.onclick=()=>{
    pulseView=!pulseView;
    menuCamera.textContent=menuCamera.textContent==='第三人称'?'第一人称':'第三人称';
  };
  let pulseView=false;
  manual.addEventListener('close',()=>{
    if(pulseView)pulse('camera');
    pulseView=false;
  });
  sensitivity.oninput=()=>settings.querySelector('output').textContent=sensitivity.value+'%';
  const showSound = () => {
    menuSound.textContent=enabled?'声音开':'声音关';
    menuSound.setAttribute('aria-pressed',String(enabled));
    sound.setAttribute("aria-pressed", String(enabled));
    sound.title = (enabled ? "静音" : "恢复声音") + (touch ? "" : "（N）");
  };
  showSound();
  const toggleSound = () => {
    enabled = !enabled;
    showSound();
    audio.enable(enabled);
  };
  sound.addEventListener("click", event => {
    if (!live) return;
    if (event.detail) sound.blur();
    toggleSound();
  });
  // Bind to the buttons themselves so crossing their lettering or SVG paths
  // can't retrigger the hover sound. Touch gets only the activation cue.
  for(const button of root.querySelectorAll(".rg-top button,.rg-quick button,.rg-map-toggle,.rg-manual button,.rg-welcome button")){
    button.addEventListener("pointerenter",event=>{
      if(live&&event.pointerType==="mouse"&&!event.buttons&&!document.pointerLockElement)audio.hover();
    });
  }
  // With a thumb holding the joystick, a second touch gets no native click.
  for(const button of [toggle,mapToggle,...buttons])button.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch" || event.isPrimary) return;
    if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) button.click();
  });

  // One-shot actions can come from keys, the mouse, touch or the pause menu.
  // Consume them together so a mouse-only action never sticks across frames.
  let pending={};
  const pulse = (action,value=true) => { if (live&&!welcome.open&&!manual.open&&(!reading||action==="map")) pending[action] = value; };
  let toolPointer=null,holdSaw=false,mouseHeld=false;
  const releaseTool=event=>{
    if(event.pointerId===toolPointer){toolPointer=null;pulse("released")}
  };
  window.addEventListener("pointerup",releaseTool);
  window.addEventListener("pointercancel",releaseTool);
  window.addEventListener("lostpointercapture",releaseTool);
  const resetStick = () => { stick = { x: 0, y: 0 }; refs.stickCap.style.transform = "translate(-50%, -50%)"; };
  const setStick = event => {
    const box = refs.stick.getBoundingClientRect();
    const dx = clamp(event.clientX - box.left - box.width / 2, -box.width * .28, box.width * .28);
    const dy = clamp(event.clientY - box.top - box.height / 2, -box.height * .28, box.height * .28);
    stick = { x: dx / (box.width * .28), y: -dy / (box.height * .28) };
    refs.stickCap.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  };

  function stopInput(keepMovement=false){
    mouseHeld=false;
    if(!keepMovement){held.clear();stickId=null;resetStick()}
    lookId=toolPointer=mouseStart=lookAt=null;
    result.look=result.pitch=result.turn=result.zoom=0;
    result.aim=result.bet=null;
    pending={cancel:true};
  }
  function loseFocus(){showShortcuts(false);releaseMouse();stopInput()}
  window.addEventListener("blur",loseFocus);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)loseFocus()});
  window.addEventListener("keydown", event => {
    if (!live||welcome.open||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
    if(!reading&&!shortcuts.hidden&&event.code==='Escape'){
      event.preventDefault();
      showShortcuts(false);
      toggle.focus({preventScroll:true});
      return;
    }
    if(event.code==='Space'&&(quick.contains(event.target)||mapToggle.contains(event.target)))return;
    // A page turn is one press, including while downed. If the last page
    // disappears before keyup, key repeat must not start walking backwards.
    if(event.code==="ArrowDown"&&!manual.open&&!reading&&ride.hidden){
      if(team.canPage||event.repeat&&!held.has(event.code)){
        event.preventDefault();
        if(!event.repeat)team.nextPage();
        return;
      }
    }
    if(defeated)return;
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
    if(event.code==="Escape"&&!manual.open)loseFocus();
    if(event.code==="KeyH"){
      if(!event.repeat)help.click();
      return;
    }
    if(manual.open)return;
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
  window.addEventListener("keyup", event => held.delete(event.code));
  const playing=()=>live&&!welcome.open&&!defeated&&!reading&&!manual.open;
  window.addEventListener("wheel",event=>{
    if(!playing()||rescuing||!ride.hidden||!shortcuts.hidden||event.metaKey||event.ctrlKey||!event.deltaY)return;
    event.preventDefault();
    const unit=event.deltaMode===1?32:event.deltaMode===2?240:1;
    result.zoom+=clamp(event.deltaY*unit,-240,240)*.0018;
  },{passive:false});
  const mouse=touch?null:mouseLook(canvas,(dx,dy)=>{
    if(!playing())return;
    result.look+=dx*.004;
    result.pitch-=dy*.0038;
  },stopInput);
  function captureMouse(){
    if(!playing())return;
    canvas.focus();
    mouse?.enter();
  }
  const releaseMouse=()=>{
    mouse?.leave();
    mouseHeld=false;
    result.look=result.pitch=0;
    mouseStart=lookAt=lookId=null;
  };
  const screenPoint=(x,y)=>{
    const box=canvas.getBoundingClientRect();
    return {x:2*(x-box.left)/box.width-1,y:1-2*(y-box.top)/box.height};
  };
  canvas.addEventListener("contextmenu",event=>event.preventDefault());
  canvas.addEventListener("mousedown",event=>{
    if(!playing())return;
    if(event.button===2){event.preventDefault();pulse("wood");return}
    if(!mouse||event.button!==0)return;
    if(!mouse.active){captureMouse();return}
    // A browser that declined the automatic lock may allow a direct click.
    if(!document.pointerLockElement)mouse.enter();
    mouseHeld=true;pulse("strike");
  });
  window.addEventListener("mouseup",event=>{
    if(event.button===0&&mouseHeld){mouseHeld=false;pulse("released")}
  });
  // Touch gestures distinguish a tap on the trunk from a look drag.
  function beginLook(event){
    if(!playing()&&!(walkingMap&&event.currentTarget===refs.look))return;
    if(event.button!==0||lookId!=null||mouse&&event.pointerType==="mouse")return;
    lookId=event.pointerId;
    lookAt=mouseStart={x:event.clientX,y:event.clientY,time:performance.now(),touch:event.pointerType==='touch'};
    mouseMoved=false;
    event.currentTarget.setPointerCapture?.(lookId);
  }
  function moveLook(event){
    if(event.pointerId!==lookId||!mouseStart)return;
    if(!mouseMoved&&Math.hypot(event.clientX-mouseStart.x,event.clientY-mouseStart.y)<5)return;
    mouseMoved=true;
    if(toolPointer===lookId){toolPointer=null;pulse('released')}
    const dx=(event.clientX-lookAt.x)*(mouseStart.touch?.008:.006);
    if(walkingMap)result.turn+=dx;
    else{
      result.look+=dx;
      result.pitch-=(event.clientY-lookAt.y)*.004;
    }
    lookAt={x:event.clientX,y:event.clientY};
  }
  function endLook(event){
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
  refs.stick.addEventListener("pointerdown", event => {
    if(stickId!==null||!playing()&&!walkingMap)return;
    stickId=event.pointerId;refs.stick.setPointerCapture(stickId);setStick(event);
  });
  refs.stick.addEventListener("pointermove", event => { if (event.pointerId === stickId) setStick(event); });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    refs.stick.addEventListener(type,event=>{if(event.pointerId===stickId){stickId=null;resetStick()}});
  }
  controls.querySelectorAll("button").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault();
    if(reading)return;
    if(button===actions.strike){
      toolPointer=event.pointerId;
      button.setPointerCapture?.(event.pointerId);
    }
    pulse(button.dataset.action); }));

  window.addEventListener('pointercancel',e=>{if(e.pointerId===lookId)lookId=mouseStart=lookAt=null});
  return {
    ready(openStudio) {
      refs.enter.disabled = false;
      refs.enter.querySelector("span").textContent = "单人游戏";
      refs.loadcopy.textContent = "选好模式，出发去林场";
      load.classList.add("ready");
      refs.enter.addEventListener("click",openStudio,{once:true});
    },
    start(initial,online) {
      live = true;
      root.classList.remove("is-loading");
      root.classList.add("is-live");
      if(initial?.tutorial){
        loseFocus();
        welcome.querySelector('small').textContent=online?'联机中 · 仅暂停自己的操作':'游戏已暂停';
        caption(welcome.querySelector('.rg-welcome-locate'),touch?'打开右下角设置，点「光柱」找下一站。':'按 T 点亮光柱，找到下一站。');
        welcome.querySelector('.rg-welcome-skip').onclick=()=>{initial.tutorial=false;welcome.close()};
        welcome.querySelector('.rg-welcome-start').onclick=()=>welcome.close();
        root.classList.add('is-welcoming');
        welcome.showModal();
        return;
      }
      // The studio just moved the canvas out of its modal dialog. Let the
      // document settle before requesting pointer lock on that canvas.
      requestAnimationFrame(()=>{if(document.hasFocus())captureMouse()});
    },
    suspend(){
      showShortcuts(false);
      live=false;
      stopInput();
      releaseMouse();
    },
    read() {
      if(welcome.open)return {paused:true};
      if(defeated)return {paused:false};
      const forward = Number(held.has("KeyW")||held.has("ArrowUp"))
        -Number(held.has("KeyS")||held.has("ArrowDown"))+stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      result.run=held.has("ShiftLeft")||held.has("ShiftRight")||Math.hypot(stick.x,stick.y)>.85;
      if(!reading&&mouseStart&&!mouseMoved&&toolPointer==null&&(!mouseStart.touch||holdSaw)&&
          performance.now()-mouseStart.time>=105){
        toolPointer=lookId;pulse('strike');
      }
      const holding=mouseHeld||toolPointer!==null;
      result.orbiting=!reading&&!!mouseStart&&mouseMoved;
      const ratio=Number(sensitivity.value)/100;
      const copy={...result,...pending,look:result.look*ratio,pitch:result.pitch*ratio,turn:result.turn*ratio,mouseLook:!!mouse,paused:manual.open,holding,holdStrike:holding};
      // Keep the initial press distinct from a hold. The simulation repeats
      // on the same tree only and can interrupt a hold after an alarm.
      if(toolPointer!==null&&toolPointer===lookId&&mouseStart)copy.aim=screenPoint(mouseStart.x,mouseStart.y);
      result.aim=result.bet=null;
      result.look=result.turn=result.pitch=result.zoom=0;
      pending={};
      return copy;
    },
    update(state = {},heading=state.yaw+(state.viewYaw||0)) {
      team(state);
      const seated=!!(state.driving||state.passenger);
      if(rescuing!==!!state.rescue){
        rescuing=!!state.rescue;
        root.classList.toggle('is-rescuing',rescuing);
        stopInput();
      }
      if(ride.hidden===!!state.rideHome){
        ride.hidden=!state.rideHome;
        root.classList.toggle("is-riding",!ride.hidden);
        held.clear();toolPointer=lookId=stickId=null;resetStick();
      }
      hearts(state.bears,live&&!state.defeat&&!state.rideHome&&!state.mapOpen&&!state.shop);
      if((state.rideHome||state.defeat||rescuing)&&!shortcuts.hidden&&!reading)showShortcuts(false);
      if(state.rideHome)return;
      if(reading!==state.mapOpen){
        reading=state.mapOpen;
        showShortcuts(false);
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
        stopInput();
        root.classList.toggle("is-defeated",defeated);
        if(!defeated){
          root.classList.remove("is-falling");
          root.style.removeProperty("--blackout");
          root.style.removeProperty("--out-press");
        }
      }
      const waiting=state.defeat?.multiplayer&&!state.hp&&state.defeat.elapsed>=landTime;
      if(wait.hidden===!!waiting)wait.hidden=!waiting;
      if(waiting){
        const label=state.defeat.rescuer?'正在进行心肺复苏':'等待队友救援';
        const seconds=String(Math.max(0,Math.ceil(rescueWindow-state.defeat.elapsed)));
        const timer=wait.lastElementChild.firstElementChild;
        if(wait.firstElementChild.textContent!==label)wait.firstElementChild.textContent=label;
        if(timer.textContent!==seconds)timer.textContent=seconds;
      }
      if(defeated){
        root.classList.toggle("is-falling",!state.hp);
        root.style.setProperty("--blackout",state.defeat.black);
        // The stamp hits with the body, even when the frame rate drops.
        if(!state.hp)root.style.setProperty("--out-press",clamp(1+(state.defeat.elapsed-landTime)/.11,0,1));
        else root.style.removeProperty("--out-press");
      }
      paper.setAttribute("aria-pressed",String(!!reading));
      camera.setAttribute("aria-pressed",String(!!state.thirdPerson));
      const perspective=state.thirdPerson?'第三人称':'第一人称';
      if(menuCamera.textContent!==perspective)menuCamera.textContent=perspective;
      cross.hidden=!!state.atMirror||rescuing;
      if(reading)return;
      const item=rescuing||state.rescueTarget?.ready?null:state.offer;
      offer.hidden=!item;
      if(item){
        const verb=state.tradeAction,required=prerequisite(state,item);
        price.textContent=priceLabel(state,item);
        const shortcut=!touch&&item.shop==="I"?"按 "+item.id+" · ":"";
        offer.querySelector("span").textContent=shortcut+item.detail;
        caption(offer.querySelector("b"),required?"先买"+required:verb?(touch?"点「"+verb+"」":"E "+verb):"已装备");
      }
      const table=state.roulette;
      betButtons.hidden=!(table?.near&&table.logs.length&&!table.settling&&!table.round?.rolling&&!state.carrying);
      if(!betButtons.hidden)for(const b of betButtons.children){
        b.setAttribute('aria-pressed',String(b.dataset.bet===table.bet));
      }
      root.classList.toggle('at-wheel',!!table?.near);
      const boosts=[];
      const dodgeTime=(Math.ceil(state.dodgeReady*10)/10).toFixed(1);
      if(state.dodgeReady&&!seated&&!touch)boosts.push("X 闪避 "+dodgeTime+" 秒");
      if(state.carrying?.multiplier)boosts.push("售价 ×"+state.carrying.multiplier);
      if(state.braced)boosts.push("货架加固 ×1");
      if(state.petWork)boosts.push(touch?"伙伴作业中":"伙伴作业中 · P 召回");
      if(state.trips&&!state.chase&&!state.shop&&!boosts.length&&!state.roulette?.near){
        const order=state.cargo.reduce((v,log)=>v+(log.basePrice||0),state.carrying?.basePrice||0);
        boosts.push(order?"本趟木价 "+order+" 金":state.bestOrder>=state.orderGoal?
          "大单达成 · 纪录 "+state.bestOrder+" 金":"大单目标 "+state.orderGoal+" 金 · 纪录 "+state.bestOrder);
      }
      caption(favors,boosts.join("　"));
      const snapping=state.axe===glove.level,seconds=Math.ceil(state.snapCooldown||0);
      holdSaw=isSaw(state.axe)&&!seated&&!state.carrying;
      carry.hidden=!state.skating&&!seated&&!state.carrying&&!state.cargo?.length&&!state.canCut&&!snapping&&!state.approach&&!(state.lockedTree>=0);
      alert.hidden=!state.chase;
      readNoise(state);
      const teaching=live&&guide(state,heading);
      refs.locate.disabled=!state.target||!!state.shop;

      const coins=String(Math.max(0,Math.floor(state.coins||0)));
      if(refs.coin.dataset.amount!==coins){
        refs.coin.dataset.amount=coins;
        refs.coin.setAttribute('aria-label',coins+' 金币');
        drawDigits(refs.coin.querySelector('.rg-coin-count'),coins);
      }
      updateHealth(refs.heart,state);
      const truckLoad=state.truck&&(state.driving||state.onBed||(!state.skating&&state.cargo.length>0));
      const display=state.displayId;
      const vehicle=state.passenger?rides[state.ride]:display?rides[display]:truckLoad?rides[state.truck.ride]:state.skating?board:null;
      const tool=equipped(state);
      caption(toolLabel,snapping?(seconds?seconds+" 秒":touch?"响指就绪":"R 响指"):"工具");
      refs.gear[0].textContent=tool.name;
      refs.gear[1].parentNode.firstChild.textContent=display?"展车":vehicle?"载具":"移动";
      refs.gear[1].textContent=vehicle?.name??"徒步";
      const moving=seated||state.skating;
      const speed=seated?Math.abs((state.passengerTruck??state.truck).speed):state.skateSpeed;
      refs.gear[2].parentNode.firstChild.textContent=moving?"时速":tool.tapInterval?"连点":"连锯";
      refs.gear[2].textContent=moving?Math.round(speed*3.6)+" km/h":(tool.tapInterval??tool.cycle).toFixed(2)+"秒";
      for(const name of ["board","wood","trade"]){
        const label=state[name+"Action"];
        actions[name].hidden=!label;
        if(label)actions[name].firstElementChild.textContent=label;
      }
      actions.cable.hidden=!state.cableAction;
      actions.jump.hidden=seated;
      actions.dodge.hidden=seated;
      actions.dodge.disabled=state.dodgeReady>0;
      actions.dodge.firstElementChild.textContent=state.dodgeReady?dodgeTime+"秒":"闪避";
      actions.strike.hidden=!!state.loading||seated||!!state.carrying;
      actions.attack.hidden=seated||!!state.carrying;
      actions.attack.disabled=state.denimReady>0;
      refs.stick.classList.toggle("running",state.running);
      root.classList.toggle("driving",seated);
      refs.stick.hidden=!!state.passenger;
      root.classList.toggle("is-skating",state.skating);
      actions.strike.firstElementChild.textContent=snapping?"出拳":holdSaw?"按住锯":tool.action;
      actions.snap.hidden=!snapping||seated||!!state.carrying||!!state.shop;
      actions.snap.disabled=seconds>0||!!state.repelTime;
      actions.snap.firstElementChild.textContent=seconds?seconds+"秒":"响指";
      actions.pet.hidden=seated||!!state.shop||!state.petWork&&
        (state.pet!=="Naiwa"&&state.pet!=="Raccoon"||!state.canCut);
      actions.pet.firstElementChild.textContent=state.petWork?"召回":"派工";
      const touchAttack=moves[repelMode(state.jeans)]?.touch??"顶开";
      actions.attack.firstElementChild.textContent=touchAttack;
      ownedMoves=state.owned?.I??[];
      const learnedMove=moves[state.learnedMove];
      refs.moveLearn.hidden=!learnedMove;
      if(learnedMove&&refs.moveLearn.dataset.move!==String(state.learnedMove)){
        refs.moveLearn.dataset.move=String(state.learnedMove);
        const title=document.createElement("b"),detail=document.createElement("span");
        title.textContent=state.toast;
        caption(detail,touch?"点「"+learnedMove.touch+"」施放":"按 "+state.learnedMove+" 施放 · 无需换装");
        refs.moveLearn.replaceChildren(title,detail);
      }else if(!learnedMove)refs.moveLearn.dataset.move="";
      deliveryStep=state.trips?null:state.target?.stage;
      refs.locate.classList.toggle("active",!!state.beacon);
      root.classList.toggle("is-locked",!!state.approach||state.lockedTree>=0);
      root.classList.toggle("is-approaching",!!state.approach);
      let hint=state.hint||"";
      if(touch){
        hint=touchTransport(hint)
          .replace(/E (交货|转动|换装)/g,"点「$1」")
          .replace(/E (乘缆车|带滑板)回家/g,"点「缆车」回家")
          .replace("W 滑行 · Shift 加速 · 空格 随机花式","点「跳跃」玩随机花式").replace("T 看收木场","设置里点「光柱」看收木场")
          .replace("空格 随机花式","点「跳跃」玩随机花式")
          .replace("朝车斗按空格跳上去","朝车斗推摇杆并点「跳跃」")
          .replace("按住左键 锯切","按住树干连续锯切").replace("移动或转向取消","移动或滑动取消")
          .replace("R 打响指","点「响指」").replace("P 派工","点「派工」").replace("左键 ","点")
          .replace("W 加速 · S 倒车 · A / D 转向","左摇杆控制前进、倒车和转向").replace("S 倒车 · A / D 调整车头","摇杆向后倒车 · 左右调整车头")
          .replace("Shift 跑开","推满摇杆跑开").replace("空格跳过","点跳跃越过")
          .replace("Shift 按住加速","推满摇杆加速")
          .replace("W A S D 走出木屋","推左摇杆走出木屋").replace("Shift 按住快跑","左摇杆推到底快跑")
          .replace("空格 跳跃","点「跳跃」").replace("空格 ","跳跃 · ").replace("M 展开纸图","设置里点「地图」")
          .replace("T 看目的地光柱","设置里点「光柱」").replace("W 起步","向上推摇杆起步")
          .replace("S 倒车","向下推摇杆倒车").replace("按 1 攻击","点「"+touchAttack+"」攻击").replace("X 朝移动方向闪避","推摇杆并点闪避")
          .replace("X 闪避","点「闪避」");
      }
      // Borrow the hint's space during a trick. Pursuit warnings always take priority.
      const trick=state.skating&&!state.chase&&!state.windup&&state.trick?.name;
      if(trick)hint=trick;
      if(rescuing)hint='正在进行心肺复苏';
      else if(state.rescueTarget?.ready)hint=touch?'点「救援」坐下做心肺复苏':'按 E 坐下做心肺复苏';
      else if(state.rescueTarget&&!state.windup&&!trick){
        if(state.rescueTarget.near&&moving)hint=touch?'先下车或下板，再点「救援」':'按 F 下车或下板，再按 E 救援';
        else if(state.rescueTarget.near&&state.carrying)hint=touch?'放下原木后点「救援」':'右键放下原木，再按 E 救援';
        else if(!moving&&!state.carrying)hint=touch?'靠近倒地队友，点「救援」':'靠近倒地队友，按 E 救援';
      }
      refs.hint.classList.toggle("is-trick",!!trick);
      if(refs.hint.dataset.caption!==hint){
        caption(refs.hint,hint);
        if(hint&&!trick)refs.hint.animate([{opacity:0,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:190});
      }
      // Keep the bear's head clear. The impact text takes the lower hint
      // slot, but an incoming attack always gets that space first.
      const urgent=state.repelPrompt||state.windup||state.chase&&state.carrying&&state.danger<6;
      const toast=learnedMove||rescuing||urgent?"":state.toast;
      if(!toast)refs.toast.dataset.value="";
      if(toast&&toast!==refs.toast.dataset.value){
        refs.toast.dataset.value=toast;
        refs.toast.classList.toggle('is-hit-note',state.bears.some(b=>b.heartTime>0));
        caption(refs.toast,touch?touchTransport(toast):toast);
        toastUntil=performance.now()+2200;
      }
      const note=!!toast&&performance.now()<toastUntil;
      const impact=note&&refs.toast.classList.contains('is-hit-note');
      refs.toast.classList.toggle("show",note&&!(impact&&state.windup));
      refs.hint.hidden=teaching&&!urgent||!!item||!hint||impact&&!state.windup||!!state.beacon&&hint.startsWith("T ");
      refs.hint.classList.toggle("urgent",!!(state.chase&&(state.carrying||state.windup)));
      refs.hint.classList.toggle("guide",!touch&&hint.startsWith("T "));
      const danger = Number.isFinite(state.danger) ? state.danger : Infinity;
      const windup = Math.max(0, state.windup || 0);
      if(state.chase){
        const howling=state.approachTime>0;
        const angle=state.approachDirection-state.yaw-(state.viewYaw||0);
        const from=["前方","右前","右侧","右后","后方","左后","左侧","左前"][(Math.round(angle*4/Math.PI)%8+8)%8];
        const attacker=windup&&state.bears.find(b=>b.windup>0&&b.chasing);
        const verb=({bow:"低头前顶",swipe:"挥击",heavy:"重扑",charge:"冲锋",ram:"撞车",cargo:"掏木"})[attacker?.attack]||"扑击";
        const threat=windup>0?verb+" "+windup.toFixed(1)+" 秒":
          howling?from+"熊吼 · "+Math.round(state.approachDistance)+" 米":
          state.repelPrompt?"护林熊靠近":danger<4?(state.dodgeReady?"近身，横移躲开":"近身，快闪避"):"追击中 · "+Math.round(danger)+" 米";
        alert.classList.add("is-hot");alert.classList.toggle("is-windup",windup>0);
        refs.alertFill.style.width=clamp(1-danger/42,.12,1)*100+"%";
        refs.alertText.textContent=threat;
      }
      root.classList.toggle("is-chase", Boolean(state.chase));
      root.classList.toggle("is-swing", (state.swing || 0) > 0);
    },
  };
}
