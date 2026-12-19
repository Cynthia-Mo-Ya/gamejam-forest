import {equipped,redLine,isSaw} from './harvest.js';
import {glove} from './snap.js';
import {board,rides} from './fleet.js';
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function touchTransport(text){
  return text.replace(/(?:按 )?T 找滑板/g,"点「光柱」找滑板")
    .replace(/(?:按 )?V (上板|下板|上车|下车)/g,"点「$1」")
    .replace(/(?:按 )?E (?:原地)?(抬起|放下)/g,"点「$1」");
}

export function createHud(canvas, onSound) {
  const root = document.querySelector(".rg-hud");
  const touch = matchMedia("(pointer:coarse)").matches;
  const load = root.querySelector(".rg-load");
  const ride=root.querySelector(".rg-ride"),sunrise=ride.querySelector(".rg-sunrise");
  const top = root.querySelector(".rg-top");
  const mission = root.querySelector(".rg-mission");
  const alert=root.querySelector(".rg-alert");
  const gauge=root.querySelector(".rg-noise");
  const meter=gauge.querySelector(".rg-meter");
  const amount=gauge.querySelector("b");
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
  }
  const offer=root.querySelector(".rg-offer");
  const center = root.querySelector(".rg-center");
  const carry = root.querySelector(".rg-carry");
  const controls = root.querySelector(".rg-controls");
  const refs = {
    enter: load.querySelector("button"), loadcopy: load.querySelector(".rg-loadcopy"),
    coin: top.querySelector(".rg-coin"), ticket: top.querySelector(".rg-ticket"), heart: top.querySelector(".rg-heart"),
    title: mission.querySelector("strong"), stage: mission.querySelector("small"), locate: mission.querySelector(".rg-locate"), toast: center.querySelector(".rg-toast"),
    hint: center.querySelector(".rg-hint"), cargo: carry.querySelector(".rg-cargo b"), cargoFill: carry.querySelector(".rg-cargo u"),
    gear: carry.querySelectorAll(".rg-gear b"), cargoNote: carry.querySelector(".rg-cargo em"), stick: controls.querySelector(".rg-move"), stickCap: controls.querySelector(".rg-move i"), look: controls.querySelector(".rg-look"), alertText: alert.querySelector(".rg-alert-text"), alertFill: alert.querySelector("u"),
  };
  const result = { look:0, forward: 0, right: 0, turn: 0, pitch: 0, run:false };
  const held = new Set();
  const keys={Escape:"cancel",KeyF:"strike",KeyG:"drop",KeyE:"wood",KeyV:"board",KeyB:"trade",KeyQ:"attack",KeyR:"reset",KeyT:"locate",Space:"jump",KeyX:"dodge",KeyC:"camera",KeyM:"map",KeyL:"cable"};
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
    ["砍一棵树",touch?"推左摇杆走出木屋，右侧滑动转身。对准树干按住「出拳」，噪声快满时停手。":"W A S D 步行，Shift 跑，鼠标转身。瞄准树干按住左键或 F 出拳，噪声快满时停手。"],
    ["扛起原木",touch?"等木头落地，靠近点「抬起」扛上右肩。点「光柱」找林口的滑板。遇熊可点「放下」再闪避。":"等原木落地，靠近按 E 扛上右肩。按 T 找林口的滑板。遇熊可按 E 或 G 放木，X 闪避，Q 顶开。"],
    ["走近滑板",touch?"空手或扛木都能点「上板」。推满摇杆加速，点「跳跃」随机做一招花式。点「下板」把滑板停在原地。":"空手或扛木都能按 V 上板。W A S D 滑行，Shift 加速，按空格随机做一招花式。再按 V 下板，滑板留在原地。"],
    ["送到收木场",touch?"扛木上板后，点「光柱」找收木场。滑过中木桥，到山腰红顶棚前点「交货」。也能步行送木。":"扛木上板后按 T 找收木场。滑过中木桥，到山腰红顶棚前按 B 交货。也能步行送木。进店面对实物按 B 购物，按 R 回家。"]
  ];
  for(const [title,desc] of lessons){
    const row=document.createElement("li"),head=document.createElement("b"),body=document.createElement("p");
    head.textContent=title;caption(body,desc);row.append(head,body);manual.querySelector("ol").append(row);
  }
  const steps=[...manual.querySelectorAll("li")];
  caption(manual.querySelector("footer"),touch?"靠近物资箱，集齐四种物资得奖券。":"M 纸图　C 视角　T 光柱　N 音效　·　集齐四种物资得奖券");
  caption(help,touch?"玩法":"H 玩法");
  let reading=false;
  help.onclick=()=>{
    if(!live||reading||!ride.hidden)return;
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
    if (!live) return;
    if (event.detail) sound.blur();
    toggleSound();
  });
  // With a thumb holding the joystick, a second touch gets no native click.
  for(const button of [sound,camera,paper,help,refs.locate])button.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch" || event.isPrimary) return;
    if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) button.click();
  });

  const pulse = action => { if (live&&!manual.open&&(!reading||action==="map")) result[action] = true; };
  let toolPointer=null,holdSaw=false,mouseHeld=false,carrying=false;
  let liftPointer=null,liftDirection=0;
  const releaseTool=event=>{
    if(event.pointerId===toolPointer)toolPointer=null;
    if(event.pointerId===liftPointer)liftPointer=null;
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

  function stopInput(){
    held.clear();liftPointer=stickId=lookId=toolPointer=mouseStart=lookAt=null;mouseHeld=false;resetStick();
    result.rotate=false;result.look=result.pitch=result.turn=result.reach=0;
    result.aim=null;
    for(const action of Object.values(keys))result[action]=false;
    result.cancel=true;
  }
  window.addEventListener("blur",stopInput);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopInput()});
  window.addEventListener("keydown", event => {
    if (!live||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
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
    const action=event.code==="KeyX"&&carrying?null:keys[event.code];
    if(action&&!event.repeat)pulse(action);
    held.add(event.code);
  });
  window.addEventListener("keyup", event => held.delete(event.code));
  // Use relative mouse input for an unlimited turn. Embedded browsers that
  // reject pointer lock still accept movement over the canvas and touch drag.
  const locked=()=>document.pointerLockElement===canvas;
  const playing=()=>live&&!reading&&!manual.open;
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
    if(!playing()||!carrying)return;
    event.preventDefault();
    result.reach=(result.reach||0)-clamp(event.deltaY*.003,-.26,.26);
  },{passive:false});
  refs.stick.addEventListener("pointerdown", event => { if (live) { stickId = event.pointerId; refs.stick.setPointerCapture(event.pointerId); setStick(event); } });
  refs.stick.addEventListener("pointermove", event => { if (event.pointerId === stickId) setStick(event); });
  refs.stick.addEventListener("pointerup", event => { if (event.pointerId === stickId) { stickId = null; resetStick(); } });
  controls.querySelectorAll("button").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault();
    if(button===actions.raise||button===actions.lower){
      if(!playing()||!carrying)return;
      button.setPointerCapture(event.pointerId);
      liftPointer=event.pointerId;liftDirection=button===actions.raise?1:-1;
      return;
    }
    if(button===actions.strike&&carrying){pulse("rotate");return}
    if(button===actions.strike){
      toolPointer=event.pointerId;
      button.setPointerCapture?.(event.pointerId);
    }
    pulse(button.dataset.action); }));
  refs.enter.addEventListener("click", () => { if (refs.enter.disabled) return; live = true; root.classList.remove("is-loading"); root.classList.add("is-live"); captureMouse(); });

  refs.stick.addEventListener('pointercancel',()=>{stickId=null;resetStick()});
  window.addEventListener('pointercancel',e=>{if(e.pointerId===lookId)lookId=mouseStart=lookAt=null});
  return {
    ready() { refs.enter.disabled = false; refs.enter.textContent = "进入响木谷"; refs.loadcopy.textContent = touch?"步行出门 · 扛木上板 · 滑到收木场":"鼠标转向 · Esc 释放鼠标 · 点击画面继续"; load.classList.add("ready"); },
    read() {
      const forward = Number(held.has("KeyW")||!carrying&&held.has("ArrowUp"))
        -Number(held.has("KeyS")||!carrying&&held.has("ArrowDown"))+stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      result.run=held.has("ShiftLeft")||held.has("ShiftRight")||Math.hypot(stick.x,stick.y)>.85;
      result.twist=carrying?Number(held.has("KeyX"))-Number(held.has("KeyZ")):0;
      result.lift=!carrying?0:liftPointer!==null?liftDirection:Number(held.has("ArrowUp"))-Number(held.has("ArrowDown"));
      if(manual.open||reading){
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
      if(ride.hidden===!!state.rideHome){
        ride.hidden=!state.rideHome;
        root.classList.toggle("is-riding",!ride.hidden);
        held.clear();toolPointer=lookId=stickId=null;resetStick();
      }
      if(state.rideHome){
        sunrise.style.opacity=state.rideHome.fade;
        sunrise.querySelector("strong").textContent="第 "+state.rideHome.day+" 天";
        return;
      }
      if(reading!==state.mapOpen){
        reading=state.mapOpen;
        root.classList.toggle("is-reading",reading);
        stopInput();
      }
      caption(paper,(touch?"":"M ")+(reading?"收起":"地图"));
      paper.setAttribute("aria-pressed",String(!!reading));
      camera.setAttribute("aria-pressed",String(!!state.thirdPerson));
      if(reading)return;
      const item=state.offer;
      offer.hidden=!item;
      if(item){
        const verb=state.tradeAction;
        const cost=typeof item.price==="string"?item.price:verb==="购买"?item.price+" 金币":"已拥有";
        offer.querySelector("strong").textContent=item.name+"　·　"+cost;
        offer.querySelector("span").textContent=item.detail;
        caption(offer.querySelector("b"),verb?(touch?"点「"+verb+"」":"B "+verb):"已装备");
      }
      const boosts=[];
      for(const [key,label] of [["velvet","降噪"],["fleet","疾跑"],["feather","快闪"]])
        if(state[key]>0)boosts.push(label+" "+Math.ceil(state[key])+"秒");
      if(state.braced)boosts.push("货架加固 ×1");
      if(state.belt)boosts.push("护木带 ×"+state.belt);
      favors.textContent=boosts.join("　");
      const snapping=state.axe===glove.level,seconds=Math.ceil(state.snapCooldown||0);
      holdSaw=isSaw(state.axe)&&!state.driving&&!state.carrying;
      carry.hidden=!state.skating&&!state.driving&&!state.carrying&&!state.cargo?.length&&!state.canCut&&!snapping&&!state.approach&&!(state.lockedTree>=0);
      alert.hidden=!state.chase;
      readNoise(state);
      mission.hidden=!state.target||!!state.shop||!!state.cableAction;
      mission.classList.toggle("rg-unseen",!state.hasLocated&&!state.beacon);

      refs.coin.textContent = `◎ ${Math.max(0, state.coins || 0)}`; refs.ticket.textContent = `✦ ${Math.max(0, state.tickets || 0)}`;
      refs.heart.textContent = "♥".repeat(clamp(state.hp ?? 3, 0, 3)) + "♡".repeat(3 - clamp(state.hp ?? 3, 0, 3));
      const truckLoad=state.truck&&(state.driving||state.onBed||(!state.skating&&state.cargo.length>0));
      const display=state.displayId;
      const vehicle=display?rides[display]:truckLoad?rides[state.truck.ride]:state.skating?board:null;
      const capacity=vehicle?.capacity??1;
      const cargo=display?0:truckLoad?state.cargo.length:Number(!!state.carrying);
      refs.cargo.textContent=display?"展车":cargo+" / "+capacity;
      refs.cargoFill.style.width=Math.min(1,cargo/capacity)*100+"%";
      const tool=equipped(state);
      refs.gear[0].parentNode.firstChild.textContent=snapping?(seconds?seconds+" 秒":"响指就绪"):"工具";
      refs.gear[0].textContent=snapping?glove.name:tool.name;
      refs.gear[1].parentNode.firstChild.textContent=display?"展车":vehicle?"载具":"移动";
      refs.gear[1].textContent=vehicle?.name??"徒步";
      const moving=state.driving||state.skating;
      const speed=state.driving?Math.abs(state.truck.speed):state.skateSpeed;
      refs.gear[2].parentNode.firstChild.textContent=moving?"时速":"砍伐";
      refs.gear[2].textContent=moving?Math.round(speed*3.6)+" km/h":tool.cycle.toFixed(2)+"秒";
      const integrity = state.carrying ? state.carrying.integrity : cargo ? Math.round(state.cargo.reduce((sum, log) => sum + (log.integrity ?? 100), 0) / cargo) : 0; refs.cargoNote.textContent = (cargo||state.carrying) ? `完整度 ${integrity}%` : "完整度 —";
      for(const name of ["board","wood","trade"]){
        const label=state[name+"Action"];
        actions[name].hidden=!label;
        if(label)actions[name].firstElementChild.textContent=label;
      }
      actions.cable.hidden=!state.cableAction;
      actions.jump.hidden=state.driving;
      actions.dodge.hidden=state.driving;
      actions.dodge.disabled=state.dodgeReady>0;
      actions.strike.hidden=!!state.loading||state.driving;
      camera.hidden=!!state.driving;
      actions.attack.hidden=state.driving||!!state.carrying;
      actions.attack.disabled=state.denimReady>0;
      refs.stick.classList.toggle("running",state.running);
      root.classList.toggle("driving",state.driving);
      actions.drop.hidden = !(state.carrying && !state.driving);
      root.classList.toggle("is-skating",state.skating);
      carrying=!!state.carrying&&!state.driving;
      if(!carrying)liftPointer=null;
      actions.raise.hidden=actions.lower.hidden=!carrying;
      top.querySelector("i").textContent=state.day||1;
      actions.strike.firstElementChild.textContent=state.carrying?"转木":snapping?(seconds?seconds+"秒":"打响指"):holdSaw?"按住锯":tool.action;
      actions.strike.classList.toggle("cooling",snapping&&seconds>0);
      controls.querySelector('[data-action="attack"] small').textContent = ["顶开","顶开","夹晕","回旋","臭气"][state.jeans||0];
      refs.title.textContent = state.chase&&!state.driving&&state.carrying?"甩开护林熊":state.target?.label || (state.driving ? "满载运送中" : "探索林间");
      const stage=state.target?.stage||1;
      refs.stage.textContent=state.trips||stage>4?"目的地":"首趟任务　"+stage+" / 4";
      refs.locate.classList.toggle("active",!!state.beacon);
      caption(refs.locate.querySelector("span"),state.beacon?"光柱 "+Math.ceil(state.beacon.time)+" 秒":touch?"点亮目的地":"T 点亮目的地");
      root.classList.toggle("is-locked",!!state.approach||state.lockedTree>=0);
      root.classList.toggle("is-approaching",!!state.approach);
      let hint=state.hint||"";
      if(touch){
        hint=touchTransport(hint).replace("W 滑行 · Shift 加速 · 空格 随机花式","点「跳跃」玩随机花式").replace("T 看收木场","点「光柱」看收木场")
          .replace("空格 随机花式","点「跳跃」玩随机花式").replace("装车按空格跳上去","装车点「跳跃」")
          .replace("朝车斗按空格跳上去","朝车斗推摇杆并点「跳跃」").replace("对准后座按空格跳上去","对准后座推摇杆并点「跳跃」").replace("V 驾驶","点「上车」")
          .replace("Z / X 转木 · ↑ ↓ 升降","点「转木」· 按住「升高」或「降低」").replace("G 丢木","点「放下」")
          .replace("按住左键或 F 锯切","按住树干连续锯切").replace("按住树干或 F","按住树干")
          .replace("点击树干或按 F 自动","点树干自动").replace("左键或 F 靠近并攻击","点树干靠近并攻击").replace("左键或 F 攻击","点树干攻击").replace("移动或转向取消","移动或滑动取消")
          .replace("左键或 F 打响指","点「打响指」").replace("左键或 F ","点")
          .replace("W 加速 · S 倒车 · A / D 转向","左摇杆控制前进、倒车和转向").replace("S 倒车 · A / D 调整车头","摇杆向后倒车 · 左右调整车头")
          .replace("Shift 跑开","推满摇杆跑开").replace("空格跳过","点跳跃越过")
          .replace("Shift 按住加速","推满摇杆加速")
          .replace("W A S D 走出木屋","推左摇杆走出木屋").replace("Shift 按住快跑","左摇杆推到底快跑")
          .replace("空格 跳跃","点「跳跃」").replace("空格 ","跳跃 · ").replace("M 展开纸图","点「地图」")
          .replace("T 看目的地光柱","点「点亮目的地」").replace("W 起步","向上推摇杆起步")
          .replace("L 乘缆车回家","点「缆车」回家").replace("S 倒车","向下推摇杆倒车").replace("按 Q 顶开","点「顶开」").replace("X 朝移动方向闪避","推摇杆并点闪避").replace(/^F /,"按住").replace(/(?:按 )?[XQEVBGRL] /g,"点");
      }
      // Borrow the hint's space during a trick. Pursuit warnings always take priority.
      const trick=state.skating&&!state.chase&&!state.windup&&state.trick?.name;
      if(trick)hint=trick;
      refs.hint.classList.toggle("is-trick",!!trick);
      if(refs.hint.dataset.caption!==hint){
        caption(refs.hint,hint);
        if(hint&&!trick)refs.hint.animate([{opacity:0,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:190});
      }
      refs.hint.hidden=!!item||!hint;
      refs.hint.classList.toggle("urgent",!!(state.chase&&(state.carrying||state.windup)));
      refs.hint.classList.toggle("guide",!touch&&hint.startsWith("T "));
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
      if (state.toast && state.toast !== refs.toast.dataset.value) { refs.toast.dataset.value = state.toast; refs.toast.textContent = touch?touchTransport(state.toast):state.toast; toastUntil = performance.now() + 2200; }
      refs.toast.classList.toggle("show", !!state.toast&&performance.now() < toastUntil); root.classList.toggle("is-chase", Boolean(state.chase)); root.classList.toggle("is-swing", (state.swing || 0) > 0);
    },
  };
}
