import {equipped,redLine} from './harvest.js';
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
  const keys={KeyF:"strike",KeyG:"drop",KeyE:"wood",KeyV:"board",KeyB:"trade",KeyQ:"attack",KeyR:"reset",KeyT:"locate",Space:"jump",KeyX:"dodge",KeyC:"camera",KeyM:"map"};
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
    ["走进森林",touch?"左摇杆推满跑，右侧滑动转身。按住采伐，竖条到顶会惊熊。":"W A S D 移动，鼠标转身，Esc 释放。Shift 跑，空格跳。按住 F 连砍，噪声满格惊熊。"],
    ["先躲再跑",touch?"丢木提速，摇杆选方向闪避。顶中同一只熊三次，它就会撤退。":"G 丢木，X 闪避。空手按 Q 顶开，同一只熊被顶三次就会撤退。"],
    ["运木过河",touch?"车旁装木，上车后走北桥或南滩。颠簸时松油门。":"E 装木或捡回，V 上下车。走北桥或南滩，过坎松油门。"],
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
    releaseMouse();held.clear();toolPointer=stickId=lookId=null;resetStick();manual.showModal();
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
  camera.title="切换第一人称和斜俯视";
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
  let toolPointer=null;
  const releaseTool=event=>{if(event.pointerId===toolPointer)toolPointer=null};
  window.addEventListener("pointerup",releaseTool);
  window.addEventListener("pointercancel",releaseTool);
  actions.strike.addEventListener("lostpointercapture",releaseTool);
  const resetStick = () => { stick = { x: 0, y: 0 }; refs.stickCap.style.transform = "translate(-50%, -50%)"; };
  const setStick = event => {
    const box = refs.stick.getBoundingClientRect();
    const dx = clamp(event.clientX - box.left - box.width / 2, -box.width * .28, box.width * .28);
    const dy = clamp(event.clientY - box.top - box.height / 2, -box.height * .28, box.height * .28);
    stick = { x: dx / (box.width * .28), y: -dy / (box.height * .28) };
    refs.stickCap.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  };

  window.addEventListener("blur",()=>{held.clear();toolPointer=stickId=lookId=null;resetStick()});
  window.addEventListener("keydown", event => {
    if (!live||document.querySelector(".trader.active")||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
    if(reading){
      if(!event.repeat&&(event.code==="KeyM"||event.code==="Escape"))pulse("map");
      return;
    }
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
    const action=keys[event.code];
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
    result.look=result.pitch=0;
    if(locked())fallback=false;
  });
  document.addEventListener("mousemove",event=>{
    if(locked()&&playing())onLook(event.movementX,event.movementY);
  });
  canvas.addEventListener("mousedown",event=>{
    if(locked()&&playing()&&event.button===0)pulse("strike");
  });
  canvas.addEventListener("pointerdown",event=>{
    if(!playing()||event.pointerType==="touch"||locked())return;
    lookId=event.pointerId;
    lookAt=mouseStart={x:event.clientX,y:event.clientY};
    mouseMoved=false;
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener("pointermove",event=>{
    if(!playing()||event.pointerType==="touch"||locked())return;
    if(fallback&&!mouseStart){onLook(event.movementX,event.movementY);return}
    if(event.pointerId!==lookId||!lookAt||!mouseStart)return;
    if(Math.hypot(event.clientX-mouseStart.x,event.clientY-mouseStart.y)>6)mouseMoved=true;
    onLook(event.clientX-lookAt.x,event.clientY-lookAt.y);
    lookAt={x:event.clientX,y:event.clientY};
  });
  canvas.addEventListener("pointerup",event=>{
    if(locked()||event.pointerId!==lookId||!mouseStart)return;
    if(!mouseMoved&&event.button===0){
      if(fallback)pulse("strike");else captureMouse();
    }
    lookId=mouseStart=lookAt=null;
  });
  refs.stick.addEventListener("pointerdown", event => { if (live) { stickId = event.pointerId; refs.stick.setPointerCapture(event.pointerId); setStick(event); } });
  refs.stick.addEventListener("pointermove", event => { if (event.pointerId === stickId) setStick(event); });
  refs.stick.addEventListener("pointerup", event => { if (event.pointerId === stickId) { stickId = null; resetStick(); } });
  refs.look.addEventListener("pointerdown", event => { if (live) { lookId = event.pointerId; lookAt = { x: event.clientX, y: event.clientY }; refs.look.setPointerCapture(event.pointerId); } });
  refs.look.addEventListener("pointermove", event => {
    if (event.pointerId === lookId && lookAt) { result.look += (event.clientX - lookAt.x) * .008; result.pitch += (lookAt.y - event.clientY) * .005; lookAt = { x: event.clientX, y: event.clientY }; }
  });
  refs.look.addEventListener("pointerup", event => { if (event.pointerId === lookId) lookId = null; });
  controls.querySelectorAll("button").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault();
    if(button===actions.strike){
      toolPointer=event.pointerId;
      button.setPointerCapture?.(event.pointerId);
    }
    pulse(button.dataset.action); }));
  refs.enter.addEventListener("click", () => { if (refs.enter.disabled) return; live = true; root.classList.remove("is-loading"); root.classList.add("is-live"); captureMouse(); });

  refs.stick.addEventListener('pointercancel',()=>{stickId=null;resetStick()});
  window.addEventListener('pointercancel',e=>{if(e.pointerId===lookId)lookId=null});
  return {
    ready() { refs.enter.disabled = false; refs.enter.textContent = "进入响木谷"; refs.loadcopy.textContent = touch?"出门取木 · 躲避护林熊 · 平安交货":"鼠标转向 · Esc 释放鼠标 · 点击画面继续"; load.classList.add("ready"); },
    read() {
      if(locked()&&document.querySelector(".trader.active"))releaseMouse();
      const forward = (held.has("KeyW") || held.has("ArrowUp") ? 1 : 0) - (held.has("KeyS") || held.has("ArrowDown") ? 1 : 0) + stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      result.run=held.has("ShiftLeft")||held.has("ShiftRight")||Math.hypot(stick.x,stick.y)>.85;
      const copy={...result,paused:manual.open,holdStrike:held.has("KeyF")||toolPointer!==null};
      if(document.querySelector(".trader.active")||manual.open||reading){
        held.delete("KeyF");toolPointer=null;copy.holdStrike=false;
      }
      result.look=result.turn=result.pitch=0;
      for(const action of Object.values(keys))result[action]=false;
      return copy;
    },
    update(state = {}) {
      if(reading!==state.mapOpen){
        reading=state.mapOpen;
        root.classList.toggle("is-reading",reading);
        held.clear();toolPointer=lookId=stickId=null;resetStick();
      }
      caption(paper,(touch?"":"M ")+(reading?"收起":"地图"));
      paper.setAttribute("aria-pressed",String(!!reading));
      camera.setAttribute("aria-pressed",String(!!state.thirdPerson));
      if(locked()&&state.shop)releaseMouse();
      if(reading)return;
      const boosts=[];
      for(const [key,label] of [["velvet","降噪"],["fleet","疾跑"],["feather","快闪"]])
        if(state[key]>0)boosts.push(label+" "+Math.ceil(state[key])+"秒");
      if(state.belt)boosts.push("护木带 ×"+state.belt);
      favors.textContent=boosts.join("　");
      carry.hidden=!state.driving&&!state.carrying&&!state.cargo?.length&&!state.canCut;
      alert.hidden=!state.chase;
      readNoise(state);
      mission.hidden=!state.target||(!state.beacon&&!!state.trips&&!state.cargo?.length&&!state.carrying);

      refs.coin.textContent = `◎ ${Math.max(0, state.coins || 0)}`; refs.ticket.textContent = `✦ ${Math.max(0, state.tickets || 0)}`;
      refs.heart.textContent = "♥".repeat(clamp(state.hp ?? 3, 0, 3)) + "♡".repeat(3 - clamp(state.hp ?? 3, 0, 3));
      const cargo = state.cargo?.length || 0, capacity = state.capacity || 0; refs.cargo.textContent = `${cargo} / ${capacity}`; refs.cargoFill.style.width = `${capacity ? cargo / capacity * 100 : 0}%`;
      const tool=equipped(state);
      refs.gear[0].textContent=tool.name;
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
      actions.strike.hidden=!state.canCut;
      actions.attack.hidden=state.driving||!!state.carrying||!state.chase;
      actions.attack.disabled=state.denimReady>0;
      refs.stick.classList.toggle("running",state.running);
      root.classList.toggle("driving",state.driving);
      refs.drop.hidden = !(state.carrying && !state.driving);
      top.querySelector("i").textContent=1+(state.trips||0);
      actions.strike.firstElementChild.textContent=tool.action;
      controls.querySelector('[data-action="attack"] small').textContent = ["顶开","顶开","夹晕","回旋","臭气"][state.jeans||0];
      refs.title.textContent = state.chase&&!state.driving&&state.carrying?"甩开护林熊":state.target?.label || (state.driving ? "满载运送中" : "探索林间");
      const stage=state.target?.stage||1;
      refs.stage.textContent=state.trips||stage>4?"目的地":"首趟任务　"+stage+" / 4";
      refs.locate.classList.toggle("active",!!state.beacon);
      caption(refs.locate.querySelector("span"),state.beacon?"光柱 "+Math.ceil(state.beacon.time)+" 秒":touch?"光柱":"T 光柱");
      let hint=state.hint||"";
      if(touch){
        hint=hint.replace("W A S D 走出木屋","推左摇杆走出木屋").replace("Shift 按住快跑","左摇杆推到底快跑")
          .replace("空格 跳跃","点「跳跃」").replace("空格 ","跳跃 · ").replace("M 展开纸图","点「地图」")
          .replace("T 看目的地光柱","点「光柱」看目的地").replace("W 起步","向上推摇杆起步")
          .replace("S 倒车","向下推摇杆倒车").replace("按 Q 顶开","点「顶开」").replace("X 朝移动方向闪避","推摇杆并点闪避").replace(/^F /,"按住").replace(/^[XQEVBG] /,"点");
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
