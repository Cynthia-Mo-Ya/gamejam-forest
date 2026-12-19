const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function createHud(canvas, onSound) {
  const root = document.querySelector(".rg-hud");
  const touch = matchMedia("(pointer:coarse)").matches;
  const load = root.querySelector(".rg-load");
  const top = root.querySelector(".rg-top");
  const mission = root.querySelector(".rg-mission");
  const alert=root.querySelector(".rg-alert");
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
  const result = { forward: 0, right: 0, turn: 0, pitch: 0, run:false };
  const held = new Set();
  const keys={KeyF:"strike",KeyG:"drop",KeyE:"wood",KeyV:"board",KeyB:"trade",KeyQ:"attack",KeyR:"reset",KeyT:"locate",Space:"jump"};
  const actions=Object.fromEntries([...controls.querySelectorAll("button")].map(b=>[b.dataset.action,b]));
  const help=top.querySelector(".rg-help"),manual=root.querySelector(".rg-manual");
  const lessons=[
    ["出门砍树",touch?"左摇杆推到底跑，右手滑动转向。靠近树干，点三次「挥工具」。":"WASD 移动，拖鼠标转身。按住 Shift 跑，空格跳。靠近树干，左键或 F 挥三下。"],
    ["避熊装车",touch?"警戒条快满时停手。熊脚下亮红圈时点「反击」。树倒自动扛木，回到车旁点「装车」。":"警戒条快满时停手。红圈亮时按 F 反击，Q 弹熊。树倒自动扛木，E 装车或捡木，G 放下。"],
    ["过河上山",touch?"点「上车」，左摇杆开车。走北桥或南浅滩，过河找上山路牌。中吊桥只能走人。":"V 上下车，W 加速，S 倒车，A / D 转向。北桥、南浅滩能通车，中吊桥只通人。过河看上山路牌。"],
    ["收木换钱",touch?"在红顶木棚前的圆台点「交货」。继续上山，停稳下车，到店门口点「进店」。":"开到红顶木棚前的圆台，按 B 交货。沿山路继续逛店，停稳下车，到店门按 B 选购。R 回家。"]
  ];
  for(const [title,desc] of lessons){
    const row=document.createElement("li"),head=document.createElement("b"),body=document.createElement("p");
    head.textContent=title;body.textContent=desc;row.append(head,body);manual.querySelector("ol").append(row);
  }
  const steps=[...manual.querySelectorAll("li")];
  manual.querySelector("footer").textContent=(touch?"点左上角「看光柱」":"按 T 看光柱，H 打开手册")+"　·　蓝色光柱只标目的地，持续 7 秒。";
  help.textContent=touch?"玩法":"H  玩法";
  help.onclick=()=>{
    if(!live||document.querySelector(".trader.active"))return;
    if(manual.open){manual.close();return}
    held.clear();stickId=lookId=null;resetStick();manual.showModal();
  };
  manual.querySelector(".rg-resume").onclick=()=>manual.close();
  manual.addEventListener("close",()=>{help.blur();canvas.focus()});
  refs.locate.onclick=()=>{pulse("locate");refs.locate.blur()};
  refs.locate.querySelector("span").textContent=touch?"看光柱":"T  看光柱";
  let live = false, toastUntil = 0, stickId = null, lookId = null, lookAt = null, mouseStart = null, mouseMoved = false;
  let stick = { x: 0, y: 0 };

  // Keep sound outside the gesture layer and its action-button dispatcher.
  const sound = top.querySelector(".rg-sound");
  const camera = top.querySelector(".rg-camera");
  result.firstPersonChase=false;
  camera.title="切换步行追逐视角"+(touch?"":"（C）");
  camera.addEventListener("click",event=>{
    if(!live||camera.hidden||document.querySelector(".trader.active"))return;
    if(event.detail)camera.blur();
    result.firstPersonChase=!result.firstPersonChase;
    camera.setAttribute("aria-pressed",String(result.firstPersonChase));
    camera.firstElementChild.textContent=result.firstPersonChase?"徒步追逐 · 主视角":"徒步追逐 · 俯视";
  });
  let enabled = true;
  const showSound = () => {
    sound.setAttribute("aria-pressed", String(enabled));
    sound.title = (enabled ? "静音" : "恢复声音") + (touch ? "" : "（M）");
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
  for(const button of [sound,camera,help,refs.locate])button.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch" || event.isPrimary) return;
    if (button.contains(document.elementFromPoint(event.clientX, event.clientY))) button.click();
  });

  const pulse = action => { if (live&&!manual.open) result[action] = true; };
  const resetStick = () => { stick = { x: 0, y: 0 }; refs.stickCap.style.transform = "translate(-50%, -50%)"; };
  const setStick = event => {
    const box = refs.stick.getBoundingClientRect();
    const dx = clamp(event.clientX - box.left - box.width / 2, -box.width * .28, box.width * .28);
    const dy = clamp(event.clientY - box.top - box.height / 2, -box.height * .28, box.height * .28);
    stick = { x: dx / (box.width * .28), y: -dy / (box.height * .28) };
    refs.stickCap.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  };

  window.addEventListener("blur",()=>{held.clear();stickId=lookId=null;resetStick()});
  window.addEventListener("keydown", event => {
    if (!live||document.querySelector(".trader.active")||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
    if(event.code==="KeyH"){
      if(!event.repeat)help.click();
      return;
    }
    if(manual.open)return;
    if (event.code==="KeyM"||event.code==="KeyC"){
      if(!event.repeat)(event.code==="KeyM"?toggleSound():camera.click());
      return;
    }
    if(event.code==="Space"||event.code.startsWith("Arrow"))event.preventDefault();
    const action=keys[event.code];
    if(action&&(!event.repeat||action==="strike"))pulse(action);
    held.add(event.code);
  });
  window.addEventListener("keyup", event => held.delete(event.code));
  canvas.addEventListener("pointerdown", event => {
    if (!live || event.pointerType === "touch") return;
    lookId = event.pointerId; lookAt = { x: event.clientX, y: event.clientY }; mouseStart = lookAt; mouseMoved = false; canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerId !== lookId || !lookAt || !mouseStart) return;
    const dx = event.clientX - lookAt.x, dy = event.clientY - lookAt.y;
    if (Math.hypot(event.clientX - mouseStart.x, event.clientY - mouseStart.y) > 7) mouseMoved = true;
    result.turn += dx * .006;
    result.pitch += -dy * .004;
    lookAt = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("pointerup", event => { if (event.pointerId === lookId) { if (!mouseMoved && event.button === 0) pulse("strike"); lookId = null; mouseStart = null; } });
  refs.stick.addEventListener("pointerdown", event => { if (live) { stickId = event.pointerId; refs.stick.setPointerCapture(event.pointerId); setStick(event); } });
  refs.stick.addEventListener("pointermove", event => { if (event.pointerId === stickId) setStick(event); });
  refs.stick.addEventListener("pointerup", event => { if (event.pointerId === stickId) { stickId = null; resetStick(); } });
  refs.look.addEventListener("pointerdown", event => { if (live) { lookId = event.pointerId; lookAt = { x: event.clientX, y: event.clientY }; refs.look.setPointerCapture(event.pointerId); } });
  refs.look.addEventListener("pointermove", event => {
    if (event.pointerId === lookId && lookAt) { result.turn += (event.clientX - lookAt.x) * .008; result.pitch += (lookAt.y - event.clientY) * .005; lookAt = { x: event.clientX, y: event.clientY }; }
  });
  refs.look.addEventListener("pointerup", event => { if (event.pointerId === lookId) lookId = null; });
  controls.querySelectorAll("button").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault(); pulse(button.dataset.action); }));
  refs.enter.addEventListener("click", () => { if (refs.enter.disabled) return; live = true; root.classList.remove("is-loading"); root.classList.add("is-live"); });

  refs.stick.addEventListener('pointercancel',()=>{stickId=null;resetStick()});
  window.addEventListener('pointercancel',e=>{if(e.pointerId===lookId)lookId=null});
  return {
    ready() { refs.enter.disabled = false; refs.enter.textContent = "进入响木谷"; refs.loadcopy.textContent = "出门取木 · 躲避护林熊 · 平安交货"; load.classList.add("ready"); },
    read() {
      const forward = (held.has("KeyW") || held.has("ArrowUp") ? 1 : 0) - (held.has("KeyS") || held.has("ArrowDown") ? 1 : 0) + stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      result.run=held.has("ShiftLeft")||held.has("ShiftRight")||Math.hypot(stick.x,stick.y)>.85;
      const copy={...result,paused:manual.open};
      result.turn=result.pitch=0;
      for(const action of Object.values(keys))result[action]=false;
      return copy;
    },
    update(state = {}) {
      refs.coin.textContent = `◎ ${Math.max(0, state.coins || 0)}`; refs.ticket.textContent = `✦ ${Math.max(0, state.tickets || 0)}`;
      refs.heart.textContent = "♥".repeat(clamp(state.hp ?? 3, 0, 3)) + "♡".repeat(3 - clamp(state.hp ?? 3, 0, 3));
      const cargo = state.cargo?.length || 0, capacity = state.capacity || 0; refs.cargo.textContent = `${cargo} / ${capacity}`; refs.cargoFill.style.width = `${capacity ? cargo / capacity * 100 : 0}%`;
      const tools = ["剪刀", "斧头", "手锯", "油锯", "机械臂", "能量手套"], vehicles = ["滑板", "自行车", "电驴", "三轮车", "小卡车", "半挂"];
      refs.gear[0].textContent = tools[Math.max(0, (state.axe || 1) - 1)] || tools[0];
      refs.gear[1].textContent = state.vehicleName || vehicles[Math.max(0, (state.ride || 5) - 1)] || "借用小卡车";
      refs.gear[2].parentNode.firstChild.textContent=state.driving?"时速":"噪声";
      refs.gear[2].textContent=state.driving?Math.round(Math.abs(state.truck.speed)*3.6)+" km/h":Math.round(state.noise*100)+"%";
      const integrity = state.carrying ? state.carrying.integrity : cargo ? Math.round(state.cargo.reduce((sum, log) => sum + (log.integrity ?? 100), 0) / cargo) : 0; refs.cargoNote.textContent = (cargo||state.carrying) ? `完整度 ${integrity}%` : "完整度 —";
      for(const name of ["board","wood","trade"]){
        const label=state[name+"Action"];
        actions[name].hidden=!label;
        if(label)actions[name].firstElementChild.textContent=label;
      }
      actions.jump.hidden=state.driving;
      actions.strike.hidden=state.driving&&!state.chase;
      actions.attack.hidden=state.driving&&!state.chase;
      camera.hidden=state.driving;
      refs.stick.classList.toggle("running",state.running);
      root.classList.toggle("driving",state.driving);
      refs.drop.hidden = !(state.carrying && !state.driving);
      top.querySelector("i").textContent=1+(state.trips||0);
      controls.querySelector('[data-action="strike"] small').textContent=state.chase?"反击":"挥工具";
      controls.querySelector('[data-action="attack"] small').textContent = ["弹开","弹开","夹击","回旋","臭气"][state.jeans||0];
      refs.title.textContent = state.target?.label || (state.driving ? "满载运送中" : "探索林间");
      const stage=state.target?.stage||1;
      refs.stage.textContent=state.trips||stage>4?"目的地":"首趟任务　"+stage+" / 4";
      refs.locate.classList.toggle("active",!!state.beacon);
      refs.locate.querySelector("span").textContent=state.beacon?"光柱 "+Math.ceil(state.beacon.time)+" 秒":touch?"看光柱":"T  看光柱";
      let hint=state.hint||"H 查看玩法";
      if(touch)hint=hint.replace("WASD 移动 · 拖动鼠标转身 · Shift 跑 · 空格跳","左摇杆推满跑 · 右滑转身 · 点跳跃")
        .replace("W 加速 · S 倒车 · A / D 转向","左摇杆控制前进、倒车和转向")
        .replace("S 倒车 · A / D 调整车头","摇杆向后倒车 · 左右调整车头")
        .replace("Shift 跑开","推满摇杆跑开").replace("空格跳过","点跳跃越过")
        .replace("按 F 挥三下","点三次挥工具").replace("左键或 F 砍树","点挥工具砍树")
        .replace("F 工具反击","点反击").replace("Q 牛仔招式","点牛仔招式").replace("Q 弹开","点弹开")
        .replace("按 F","点反击").replace("点反击 反击","点反击").replace(/(?:按 )?[EFGVBR] /g,"点").replace("W 起步","推摇杆起步")
        .replace("按点","点").replace("点到店选购","到店点进店");
      refs.hint.textContent=hint;
      // A touch player can pause and read the same contextual steps.
      const progress=state.trips?5:stage;
      for(const [i,item] of steps.entries()){
        item.classList.toggle("current",i===progress-1);
      }
      const danger = Number.isFinite(state.danger) ? state.danger : Infinity;
      const windup = Math.max(0, state.windup || 0);
      const alarm = state.chase ? clamp(1 - danger / 42, .38, 1) : clamp(state.noise ?? 0, 0, 1);
      alert.classList.toggle("is-hot", Boolean(state.chase)); alert.classList.toggle("is-windup", windup > 0);
      refs.alertFill.style.width = `${Math.round(alarm * 100)}%`;
      refs.alertText.textContent = windup > 0 ? `熊蓄力 ${windup.toFixed(1)} 秒` : state.chase ? (danger < 4 ? "危险，立刻躲避！" : `追击中 · ${Math.round(danger)} 米`) : (state.noise > .55 ? "动静太大" : "安静");
      if(!state.toast)refs.toast.dataset.value="";
      if (state.toast && state.toast !== refs.toast.dataset.value) { refs.toast.dataset.value = state.toast; refs.toast.textContent = state.toast; toastUntil = performance.now() + 2200; }
      refs.toast.classList.toggle("show", performance.now() < toastUntil); root.classList.toggle("is-chase", Boolean(state.chase)); root.classList.toggle("is-swing", (state.swing || 0) > 0);
    },
  };
}
