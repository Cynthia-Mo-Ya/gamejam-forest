import {equipped,redLine,isSaw} from './harvest.js';
import {glove} from './snap.js';
import {rides} from './fleet.js';
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function createHud(canvas, onSound) {
  const root = document.querySelector(".rg-hud");
  const touch = matchMedia("(pointer:coarse)").matches;
  const load = root.querySelector(".rg-load");
  const top = root.querySelector(".rg-top");
  const mission = root.querySelector(".rg-mission");
  const alert=root.querySelector(".rg-alert");
  const gauge=root.querySelector(".rg-noise");
  const meter=gauge.querySelector(".rg-meter");
  const amount=gauge.querySelector("b"),forecast=gauge.querySelector("span");
  meter.style.setProperty("--limit",100*redLine+"%");
  function readNoise(s){
    const level=s.noise??0, next=s.prediction;
    gauge.hidden=!!(s.driving||s.chase||s.mapOpen||!next&&level<.01);
    if(gauge.hidden)return;
    const value=Math.floor(100*level+.00001);
    const hit=next?.level??level;
    meter.style.setProperty("--value",value+"%");
    meter.style.setProperty("--next",Math.floor(100*hit+.00001)+"%");
    meter.setAttribute("aria-valuenow",value);
    gauge.classList.toggle("is-danger",level>=redLine||hit>=1);
    gauge.classList.toggle("can-predict",!!next);
    amount.textContent="噪声 "+value+"%";
    forecast.textContent=next?(hit>=1?"再砍会惊熊":"下一击 +"+Math.round(next.noise*100)+"%"):"停手降噪";
  }
  const center = root.querySelector(".rg-center");
  const carry = root.querySelector(".rg-carry");
  const controls = root.querySelector(".rg-controls");
  const refs = {
    enter: load.querySelector("button"), loadcopy: load.querySelector(".rg-loadcopy"),
    coin: top.querySelector(".rg-coin"), ticket: top.querySelector(".rg-ticket"), heart: top.querySelector(".rg-heart"),
    title: mission.querySelector("strong"), stage: mission.querySelector("small"), locate: mission.querySelector(".rg-locate"), toast: center.querySelector(".rg-toast"),
    hint: center.querySelector(".rg-hint"), cargo: carry.querySelector(".rg-cargo b"), cargoFill: carry.querySelector(".rg-cargo u"),
    gear: carry.querySelectorAll(".rg-gear b"), cargoNote: carry.querySelector(".rg-cargo em"), stick: controls.querySelector(".rg-move"), stickCap: controls.querySelector(".rg-move i"), look: controls.querySelector(".rg-look"), alertText: alert.querySelector(".rg-alert-text"), alertFill: alert.querySelector("u"), drop: controls.querySelector('[data-action="drop"]'),
  };
  const result = { look:0, forward: 0, right: 0, turn: 0, pitch: 0, run:false };
  const held = new Set();
  const keys={Escape:"cancel",KeyF:"strike",KeyG:"drop",KeyE:"wood",KeyV:"board",KeyB:"trade",KeyQ:"attack",KeyR:"reset",KeyT:"locate",Space:"jump",KeyX:"dodge",KeyC:"camera",KeyM:"map"};
  const actions=Object.fromEntries([...controls.querySelectorAll("button")].map(b=>[b.dataset.action,b]));
  const help=top.querySelector(".rg-help"),manual=root.querySelector(".rg-manual");
  const paper=top.querySelector(".rg-paper"),favors=root.querySelector(".rg-favors");
  function caption(node,text){
    if(node.dataset.caption===text)return;
    node.dataset.caption=text;
    node.replaceChildren();
    for(const token of text.split(/(Shift|空格|[A-Z])/)){
      if(!token)continue;
      if(!touch&&/^(Shift|空格|[A-Z])$/.test(token)){
        const key=document.createElement("kbd");key.textContent=token;node.append(key);
      }else node.append(document.createTextNode(token));
    }
  }
  const lessons=[
    ["走进森林",touch?"左摇杆推满跑，右侧滑动转身。点树干靠近攻击，锯类按住连续锯。噪声满格会惊熊。":"W A S D 移动，鼠标转身，Esc 释放。Shift 跑，空格跳。瞄准树干按住左键或 F 连砍，噪声满格会惊熊。"],
    ["扛木装车",touch?"原木落地后点「抬起」。走近车尾自动开栏，面朝车斗点「装车」。可点「转木」调方向。":"E 扛木。靠近车尾自动开栏，面朝车斗按 E 推入，G 放下。手动调整可用 ↑↓ 升降、Z/X 转木、滚轮推拉。"],
    ["躲熊过河",touch?"放下木头，推摇杆选方向闪避。顶中同一只熊三次，它就会撤退。点「上车」，过桥或走南滩。":"放下木头后 X 闪避，Q 顶开。同一只熊被顶三次就会撤退。V 上下车，走北桥或南滩。"],
    ["卖木换装",touch?"红顶棚前交货，店门口进店。牛仔裤能换招式。":"B 在红顶棚前交货或到店购物。牛仔裤能换招式，R 回家。"]
  ];
  for(const [title,desc] of lessons){
    const row=document.createElement("li"),head=document.createElement("b"),body=document.createElement("p");
    head.textContent=title;caption(body,desc);row.append(head,body);manual.querySelector("ol").append(row);
  }
  const steps=[...manual.querySelectorAll("li")];
  caption(manual.querySelector("footer"),touch?"靠近动物收礼，集齐四种足印得奖券。":"M 纸图　C 视角　T 光柱　N 音效　·　集齐四种足印得奖券");
  caption(help,touch?"玩法":"H 玩法");
  let reading=false;
  help.onclick=()=>{
    if(!live||reading||document.querySelector(".trader.active"))return;
    if(manual.open){manual.close();return}
    releaseMouse();stopInput();manual.showModal();
  };
  manual.querySelector(".rg-resume").onclick=()=>{manual.close();captureMouse()};
  manual.addEventListener("close",()=>{help.blur();canvas.focus()});
  refs.locate.onclick=()=>{pulse("locate");refs.locate.blur()};
  refs.locate.querySelector("span").textContent=touch?"看光柱":"T  看光柱";
  let live = false, toastUntil = 0, stickId = null, lookId = null, lookAt = null, mouseStart = null, mouseMoved = false;
  let stick = { x: 0, y: 0 };

  // Keep sound outside the gesture layer and its action-button dispatcher.
  const sound = top.querySelector(".rg-sound");
  const camera = top.querySelector(".rg-camera");
  caption(camera.firstElementChild,touch?"视角":"C 视角");
  camera.title="切换第一和第三人称";
  camera.onclick=()=>{if(!reading)pulse("camera");camera.blur()};
  paper.onclick=()=>{pulse("map");paper.blur()};
  let enabled = true;
  const showSound = () => {
    sound.setAttribute("aria-pressed", String(enabled));
    sound.title = (enabled ? "静音" : "恢复声音") + (touch ? "" : "（N）");
  };
  showSound();
  const toggleSound = () => {
    enabled = !enabled;
    showSound();
    onSound?.(enabled);
  };
  sound.addEventListener("click", event => {
    if (!live || document.querySelector(".trader.active")) return;
    if (event.detail) sound.blur();
    toggleSound();
  });
  // With a thumb holding the joystick, a second touch gets no native click.
  for(const button of [sound,camera,paper,help,refs.locate])button.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch" || event.isPrimary) return;
    if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) button.click();
  });

  const pulse = action => { if (live&&!manual.open&&(!reading||action==="map")) result[action] = true; };
  let toolPointer=null,holdSaw=false,mouseHeld=false;
  const releaseTool=event=>{if(event.pointerId===toolPointer)toolPointer=null};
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

  function stopInput(){
    held.clear();stickId=lookId=toolPointer=mouseStart=lookAt=null;mouseHeld=false;resetStick();
    result.look=result.pitch=result.turn=result.reach=0;
    result.aim=null;
    for(const action of Object.values(keys))result[action]=false;
    result.cancel=true;
  }
  window.addEventListener("blur",stopInput);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopInput()});
  window.addEventListener("keydown", event => {
    if (!live||document.querySelector(".trader.active")||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
    if(reading){
      if(!event.repeat&&(event.code==="KeyM"||event.code==="Escape"))pulse("map");
      return;
    }
    if(event.code==="Escape")stopInput();
    if(event.code==="KeyH"){
      if(!event.repeat)help.click();
      return;
    }
    if(manual.open)return;
    if (event.code==="KeyN"){
      if(!event.repeat)toggleSound();
      return;
    }
    if(event.code==="Space"||event.code.startsWith("Arrow"))event.preventDefault();
    if(event.code==="KeyF"&&event.repeat)return;
    const action=event.code==="KeyX"&&!refs.drop.hidden?null:keys[event.code];
    if(action&&!event.repeat)pulse(action);
    held.add(event.code);
  });
  window.addEventListener("keyup", event => held.delete(event.code));
  // Use relative mouse input for an unlimited turn. Embedded browsers that
  // reject pointer lock still accept movement over the canvas and touch drag.
  const locked=()=>document.pointerLockElement===canvas;
  const playing=()=>live&&!reading&&!manual.open&&!document.querySelector(".trader.active");
  let fallback=!canvas.requestPointerLock;
  const onLook=(dx,dy)=>{
    result.look+=dx*.004;
    result.pitch-=dy*.0038;
  };
  function captureMouse(){
    if(touch||!playing()||locked()||fallback)return;
    try{canvas.requestPointerLock()?.catch(()=>{fallback=true})}
    catch{fallback=true}
  }
  function releaseMouse(){
    if(locked())document.exitPointerLock();
    result.look=result.pitch=0;
  }
  document.addEventListener("pointerlockerror",()=>{fallback=true});
  document.addEventListener("pointerlockchange",()=>{
    mouseStart=lookAt=lookId=null;
    mouseHeld=false;result.look=result.pitch=0;
    if(locked())fallback=false;
  });
  document.addEventListener("mousemove",event=>{
    if(locked()&&playing())onLook(event.movementX,event.movementY);
  });
  const screenPoint=(x,y)=>{
    const box=canvas.getBoundingClientRect();
    return {x:2*(x-box.left)/box.width-1,y:1-2*(y-box.top)/box.height};
  };
  // While locked, the centre ray owns the entire stroke. A touch or a
  // free-pointer click instead selects the point on the visible trunk.
  canvas.addEventListener("mousedown",event=>{
    if(locked()&&playing()&&event.button===0){mouseHeld=true;pulse("strike")}
  });
  window.addEventListener("mouseup",event=>{if(event.button===0)mouseHeld=false});
  function beginLook(event){
    if(!playing()||locked())return;
    lookId=event.pointerId;
    lookAt=mouseStart={x:event.clientX,y:event.clientY};
    mouseMoved=false;
    if(event.button===0&&holdSaw&&(event.pointerType==="touch"||fallback))toolPointer=lookId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function moveLook(event){
    if(!playing()||locked())return;
    const drag=event.pointerType==="touch";
    if(fallback&&!drag&&!mouseStart){onLook(event.movementX,event.movementY);return}
    if(event.pointerId!==lookId||!lookAt||!mouseStart)return;
    if(Math.hypot(event.clientX-mouseStart.x,event.clientY-mouseStart.y)>6)mouseMoved=true;
    if(toolPointer===lookId){
      if(!mouseMoved)return;
      toolPointer=null;
    }
    const dx=event.clientX-lookAt.x,dy=event.clientY-lookAt.y;
    if(drag){result.look+=dx*.008;result.pitch-=dy*.005}
    else onLook(dx,dy);
    lookAt={x:event.clientX,y:event.clientY};
  }
  function endLook(event){
    if(locked()||event.pointerId!==lookId||!mouseStart)return;
    if(!mouseMoved&&event.button===0&&toolPointer!==lookId){
      if(event.pointerType==="touch"||fallback){
        result.aim=screenPoint(event.clientX,event.clientY);pulse("strike");
      }else captureMouse();
    }
    lookId=mouseStart=lookAt=null;
  }
  for(const area of [canvas,refs.look]){
    area.addEventListener("pointerdown",beginLook);
    area.addEventListener("pointermove",moveLook);
    area.addEventListener("pointerup",endLook);
  }
  canvas.addEventListener("wheel",event=>{
    if(!playing()||refs.drop.hidden)return;
    event.preventDefault();
    result.reach=(result.reach||0)-clamp(event.deltaY*.003,-.26,.26);
  },{passive:false});
  refs.stick.addEventListener("pointerdown", event => { if (live) { stickId = event.pointerId; refs.stick.setPointerCapture(event.pointerId); setStick(event); } });
  refs.stick.addEventListener("pointermove", event => { if (event.pointerId === stickId) setStick(event); });
  refs.stick.addEventListener("pointerup", event => { if (event.pointerId === stickId) { stickId = null; resetStick(); } });
  controls.querySelectorAll("button").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault();
    if(button===actions.strike&&!refs.drop.hidden){pulse("rotate");return}
    if(button===actions.strike){
      toolPointer=event.pointerId;
      button.setPointerCapture?.(event.pointerId);
    }
    pulse(button.dataset.action); }));
  refs.enter.addEventListener("click", () => { if (refs.enter.disabled) return; live = true; root.classList.remove("is-loading"); root.classList.add("is-live"); captureMouse(); });

  refs.stick.addEventListener('pointercancel',()=>{stickId=null;resetStick()});
  window.addEventListener('pointercancel',e=>{if(e.pointerId===lookId)lookId=mouseStart=lookAt=null});
  return {
    ready() { refs.enter.disabled = false; refs.enter.textContent = "进入响木谷"; refs.loadcopy.textContent = touch?"出门取木 · 躲避护林熊 · 平安交货":"鼠标转向 · Esc 释放鼠标 · 点击画面继续"; load.classList.add("ready"); },
    read() {
      if(locked()&&document.querySelector(".trader.active"))releaseMouse();
      const carrying=!refs.drop.hidden;
      const forward = Number(held.has("KeyW")||!carrying&&held.has("ArrowUp"))
        -Number(held.has("KeyS")||!carrying&&held.has("ArrowDown"))+stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      result.run=held.has("ShiftLeft")||held.has("ShiftRight")||Math.hypot(stick.x,stick.y)>.85;
      result.twist=carrying?Number(held.has("KeyX"))-Number(held.has("KeyZ")):0;
      result.lift=carrying?Number(held.has("ArrowUp"))-Number(held.has("ArrowDown")):0;
      if(document.querySelector(".trader.active")||manual.open||reading){
        held.delete("KeyF");toolPointer=null;mouseHeld=false;
      }
      const holding=held.has("KeyF")||toolPointer!==null||mouseHeld;
      const copy={...result,paused:manual.open,holding,holdStrike:holding};
      // Keep the initial press distinct from a hold. The simulation repeats
      // on the same tree only and can interrupt a hold after an alarm.
      if(toolPointer!==null&&toolPointer===lookId&&mouseStart)copy.aim=screenPoint(mouseStart.x,mouseStart.y);
      result.reach=0;result.aim=null;result.rotate=false;
      result.look=result.turn=result.pitch=0;
      for(const action of Object.values(keys))result[action]=false;
      return copy;
    },
    update(state = {}) {
      if(reading!==state.mapOpen){
        reading=state.mapOpen;
        root.classList.toggle("is-reading",reading);
        stopInput();
      }
      caption(paper,(touch?"":"M ")+(reading?"收起":"地图"));
      paper.setAttribute("aria-pressed",String(!!reading));
      camera.setAttribute("aria-pressed",String(!!state.thirdPerson));
      if(locked()&&state.shop){releaseMouse();stopInput()}
      if(reading)return;
      const boosts=[];
      for(const [key,label] of [["velvet","降噪"],["fleet","疾跑"],["feather","快闪"]])
        if(state[key]>0)boosts.push(label+" "+Math.ceil(state[key])+"秒");
      if(state.belt)boosts.push("护木带 ×"+state.belt);
      favors.textContent=boosts.join("　");
      const snapping=state.axe===glove.level,seconds=Math.ceil(state.snapCooldown||0);
      holdSaw=isSaw(state.axe)&&!state.driving&&!state.carrying;
      carry.hidden=!state.driving&&!state.carrying&&!state.cargo?.length&&!state.canCut&&!snapping&&!state.approach&&!(state.lockedTree>=0);
      alert.hidden=!state.chase;
      readNoise(state);
      mission.hidden=!state.target||(!state.beacon&&!!state.trips&&!state.cargo?.length&&!state.carrying);

      refs.coin.textContent = `◎ ${Math.max(0, state.coins || 0)}`; refs.ticket.textContent = `✦ ${Math.max(0, state.tickets || 0)}`;
      refs.heart.textContent = "♥".repeat(clamp(state.hp ?? 3, 0, 3)) + "♡".repeat(3 - clamp(state.hp ?? 3, 0, 3));
      const cargo = state.cargo?.length || 0, capacity = state.capacity || 0; refs.cargo.textContent = `${cargo} / ${capacity}`; refs.cargoFill.style.width = `${capacity ? Math.min(1,cargo / capacity) * 100 : 0}%`;
      const tool=equipped(state);
      refs.gear[0].parentNode.firstChild.textContent=snapping?(seconds?seconds+" 秒":"响指就绪"):"工具";
      refs.gear[0].textContent=snapping?glove.name:tool.name;
      refs.gear[1].textContent = state.vehicleName || rides[state.ride]?.name || "借用小卡车";
      refs.gear[2].parentNode.firstChild.textContent=state.driving?"时速":"每击";
      refs.gear[2].textContent=state.driving?Math.round(Math.abs(state.truck.speed)*3.6)+" km/h":tool.cycle.toFixed(2)+"秒";
      const integrity = state.carrying ? state.carrying.integrity : cargo ? Math.round(state.cargo.reduce((sum, log) => sum + (log.integrity ?? 100), 0) / cargo) : 0; refs.cargoNote.textContent = (cargo||state.carrying) ? `完整度 ${integrity}%` : "完整度 —";
      for(const name of ["board","wood","trade"]){
        const label=state[name+"Action"];
        actions[name].hidden=!label;
        if(label)actions[name].firstElementChild.textContent=label;
      }
      actions.jump.hidden=state.driving;
      actions.dodge.hidden=state.driving;
      actions.dodge.disabled=state.dodgeReady>0;
      actions.strike.hidden=!!state.loading||(state.driving&&!state.chase);
      camera.hidden=!!state.driving;
      actions.attack.hidden=state.driving||!!state.carrying||!state.chase;
      actions.attack.disabled=state.denimReady>0;
      refs.stick.classList.toggle("running",state.running);
      root.classList.toggle("driving",state.driving);
      refs.drop.hidden = !(state.carrying && !state.driving);
      top.querySelector("i").textContent=1+(state.trips||0);
      actions.strike.firstElementChild.textContent=state.carrying?"转木":snapping?(seconds?seconds+"秒":"打响指"):state.chase&&state.danger<4?"反击":holdSaw?"按住锯":tool.action;
      actions.strike.classList.toggle("cooling",snapping&&seconds>0);
      controls.querySelector('[data-action="attack"] small').textContent = ["顶开","顶开","夹晕","回旋","臭气"][state.jeans||0];
      refs.title.textContent = state.chase&&!state.driving&&state.carrying?"甩开护林熊":state.target?.label || (state.driving ? "满载运送中" : "探索林间");
      const stage=state.target?.stage||1;
      refs.stage.textContent=state.trips||stage>4?"目的地":"首趟任务　"+stage+" / 4";
      refs.locate.classList.toggle("active",!!state.beacon);
      caption(refs.locate.querySelector("span"),state.beacon?"光柱 "+Math.ceil(state.beacon.time)+" 秒":touch?"光柱":"T 光柱");
      root.classList.toggle("is-locked",!!state.approach||state.lockedTree>=0);
      root.classList.toggle("is-approaching",!!state.approach);
      let hint=state.hint||"";
      if(touch){
        hint=hint.replace("按住左键或 F 锯切","按住树干连续锯切").replace("按住树干或 F","按住树干")
          .replace("点击树干或按 F 自动","点树干自动").replace("左键或 F 靠近并攻击","点树干靠近并攻击").replace("左键或 F 攻击","点树干攻击").replace("移动或转向取消","移动或滑动取消")
          .replace("左键或 F 打响指","点「打响指」").replace("左键或 F ","点").replace("F 反击","点反击")
          .replace("W 加速 · S 倒车 · A / D 转向","左摇杆控制前进、倒车和转向").replace("S 倒车 · A / D 调整车头","摇杆向后倒车 · 左右调整车头")
          .replace("Shift 跑开","推满摇杆跑开").replace("空格跳过","点跳跃越过")
          .replace("W A S D 走出木屋","推左摇杆走出木屋").replace("Shift 按住快跑","左摇杆推到底快跑")
          .replace("空格 跳跃","点「跳跃」").replace("空格 ","跳跃 · ").replace("M 展开纸图","点「地图」")
          .replace("T 看目的地光柱","点「光柱」看目的地").replace("W 起步","向上推摇杆起步")
          .replace("S 倒车","向下推摇杆倒车").replace("按 Q 顶开","点「顶开」").replace("X 朝移动方向闪避","推摇杆并点闪避").replace(/^F /,"按住").replace(/(?:按 )?[XQEVBGR] /g,"点");
      }
      if(refs.hint.dataset.caption!==hint){
        caption(refs.hint,hint);
        if(hint)refs.hint.animate([{opacity:0,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:190});
      }
      refs.hint.hidden=!hint;
      refs.hint.classList.toggle("urgent",!!(state.chase&&(state.carrying||state.windup)));
      // A touch player can pause and read the same contextual steps.
      const progress=state.trips?4:stage;
      for(const [i,item] of steps.entries()){
        item.classList.toggle("current",i===progress-1);
      }
      const danger = Number.isFinite(state.danger) ? state.danger : Infinity;
      const windup = Math.max(0, state.windup || 0);
      if(state.chase){
        const howling=state.approachTime>0;
        const angle=state.approachDirection-state.yaw-(state.viewYaw||0);
        const from=["前方","右前","右侧","右后","后方","左后","左侧","左前"][(Math.round(angle*4/Math.PI)%8+8)%8];
        const threat=windup>0?"扑击 "+windup.toFixed(1)+" 秒":
          howling?from+"熊吼 · "+Math.round(state.approachDistance)+" 米":
          danger<4?"近身，快闪避":"追击中 · "+Math.round(danger)+" 米";
        alert.classList.add("is-hot");alert.classList.toggle("is-windup",windup>0);
        refs.alertFill.style.width=clamp(1-danger/42,.12,1)*100+"%";
        refs.alertText.textContent=threat;
      }
      if(!state.toast)refs.toast.dataset.value="";
      if (state.toast && state.toast !== refs.toast.dataset.value) { refs.toast.dataset.value = state.toast; refs.toast.textContent = state.toast; toastUntil = performance.now() + 2200; }
      refs.toast.classList.toggle("show", !!state.toast&&performance.now() < toastUntil); root.classList.toggle("is-chase", Boolean(state.chase)); root.classList.toggle("is-swing", (state.swing || 0) > 0);
    },
  };
}
