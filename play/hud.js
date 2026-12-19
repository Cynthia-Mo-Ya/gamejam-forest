const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function createHud(canvas, layout, onSound) {
  const root = document.querySelector(".rg-hud");
  const touch = matchMedia("(pointer:coarse)").matches;
  const load = root.querySelector(".rg-load");
  const top = root.querySelector(".rg-top");
  const mission = root.querySelector(".rg-mission");
  const mini = root.querySelector(".rg-mini");
  mini.height=Math.round(mini.width*layout.height/layout.width);
  const alert=root.querySelector(".rg-alert");
  const center = root.querySelector(".rg-center");
  const carry = root.querySelector(".rg-carry");
  const controls = root.querySelector(".rg-controls");
  const refs = {
    enter: load.querySelector("button"), loadcopy: load.querySelector(".rg-loadcopy"),
    coin: top.querySelector(".rg-coin"), ticket: top.querySelector(".rg-ticket"), heart: top.querySelector(".rg-heart"),
    title: mission.querySelector("strong"), distance: mission.querySelector("em"), toast: center.querySelector(".rg-toast"),
    hint: center.querySelector(".rg-hint"), cargo: carry.querySelector(".rg-cargo b"), cargoFill: carry.querySelector(".rg-cargo u"),
    gear: carry.querySelectorAll(".rg-gear b"), cargoNote: carry.querySelector(".rg-cargo em"), action: controls.querySelector('[data-action="act"] small'), stick: controls.querySelector(".rg-move"), stickCap: controls.querySelector(".rg-move i"), look: controls.querySelector(".rg-look"), alertText: alert.querySelector(".rg-alert-text"), alertFill: alert.querySelector("u"), drop: controls.querySelector('[data-action="drop"]'),
  };
  const result = { forward: 0, right: 0, turn: 0, pitch: 0, act: false, attack: false, strike: false, drop: false, reset: false };
  const held = new Set();
  let live = false, toastUntil = 0, stickId = null, lookId = null, lookAt = null, mouseStart = null, mouseMoved = false;
  let stick = { x: 0, y: 0 };

  // Keep sound outside the gesture layer and its action-button dispatcher.
  const sound = top.querySelector(".rg-sound");
  const camera = top.querySelector(".rg-camera");
  result.firstPersonChase=false;
  camera.title="切换追逐视角"+(touch?"":"（C）");
  camera.addEventListener("click",event=>{
    if(!live||document.querySelector(".trader.active"))return;
    if(event.detail)camera.blur();
    result.firstPersonChase=!result.firstPersonChase;
    camera.setAttribute("aria-pressed",String(result.firstPersonChase));
    camera.firstElementChild.textContent=result.firstPersonChase?"追逐 · 第一人称":"追逐 · 俯视";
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
  for(const button of [sound,camera])button.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch" || event.isPrimary) return;
    if (document.elementFromPoint(event.clientX, event.clientY) === button) button.click();
  });

  const pulse = action => { if (live) result[action] = true; };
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
    if (!live||document.querySelector(".trader.active"))return;
    if (event.code === "KeyM" || event.code === "KeyC") {
      if (!event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey && !event.isComposing) (event.code==="KeyM"?toggleSound():camera.click());
      return;
    }
    if ((event.target === sound || event.target === camera) && (event.code === "Space" || event.key === "Enter")) {
      if (event.repeat) event.preventDefault();
      return;
    }
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
    if (event.code === "KeyE") pulse("act");
    if (event.code === "Space") pulse("attack");
    if (event.code === "KeyF") pulse("strike");
    if (event.code === "KeyG") pulse("drop");
    if (event.code === "KeyR") pulse("reset");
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
  const map = mini.getContext("2d");
  const point = (x, y) => { const scale = mini.width / (layout.width || 192); return [x * scale, (mini.height - (layout.height || 128) * scale) / 2 + y * scale]; };
  const paintMap = state => {
    map.clearRect(0, 0, 360, 360); map.fillStyle = "#163b35"; map.fillRect(0, 0, 360, 360);
    map.fillStyle = "#4f8a58"; const forest = layout.forest_polygon || [];
    if (forest.length) { map.beginPath(); forest.forEach(([x, y], i) => { const p = point(x, y); i ? map.lineTo(...p) : map.moveTo(...p); }); map.fill(); }
    const river = layout.river_axis || []; map.strokeStyle = "#4da9bb"; map.lineWidth = 16; map.lineCap = "round";
    if (river.length) { map.beginPath(); river.forEach(([x, y], i) => { const p = point(x, y); i ? map.lineTo(...p) : map.moveTo(...p); }); map.stroke(); }
    map.strokeStyle = "#dcb472"; map.lineWidth = 4; Object.values(layout.edges || {}).forEach(edge => {
      map.beginPath(); edge.path.forEach(([x, y], i) => { const p = point(x, y); i ? map.lineTo(...p) : map.moveTo(...p); }); map.stroke();
    });
    const dots = [["H", "#ffdc78"], ["T", "#fff0bd"], ["L", "#f0ab55"], ["I", "#62b7d0"], ["V", "#77ae92"], ["Y", "#e889aa"], ["Z", "#a886d5"]];
    dots.forEach(([key, color]) => { const node = layout.nodes?.[key]; if (!node) return; const p = point(node.x, node.y); map.fillStyle = color; map.fillRect(p[0] - 3, p[1] - 3, 6, 6); });
    (state.bears || []).filter(bear => bear.visible).forEach(bear => { const p = point(bear.x, bear.y); map.fillStyle = bear.chasing ? "#ff6655" : "#deb175"; map.beginPath(); map.arc(...p, 5, 0, Math.PI * 2); map.fill(); });
    if (state.target) { const target = point(state.target.x, state.target.y); map.strokeStyle = "#ffda67"; map.lineWidth = 2; map.beginPath(); map.arc(...target, 7, 0, Math.PI * 2); map.stroke(); }
    if (state.truck) { const truck = point(state.truck.x, state.truck.y); map.fillStyle = "#ee7a39"; map.fillRect(truck[0] - 4, truck[1] - 4, 8, 8); }
    const p = point(state.driving ? state.truck?.x : state.x, state.driving ? state.truck?.y : state.y); const yaw = state.driving ? state.truck?.yaw : state.yaw;
    map.save(); map.translate(...p); map.rotate(yaw || 0); map.fillStyle = "#fff7cd"; map.beginPath(); map.moveTo(9, 0); map.lineTo(-6, 5); map.lineTo(-3, 0); map.lineTo(-6, -5); map.closePath(); map.fill(); map.restore();
  };

  return {
    ready() { refs.enter.disabled = false; refs.enter.textContent = "进入响木谷"; refs.loadcopy.textContent = "出门取木 · 躲避护林熊 · 平安交货"; load.classList.add("ready"); },
    read() {
      const forward = (held.has("KeyW") || held.has("ArrowUp") ? 1 : 0) - (held.has("KeyS") || held.has("ArrowDown") ? 1 : 0) + stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      const copy = { ...result }; result.turn = 0; result.pitch = 0; result.act = result.attack = result.strike = result.drop = result.reset = false; return copy;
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
      refs.action.textContent = state.action || "交互";
      refs.drop.hidden = !(state.carrying && !state.driving);
      top.querySelector("i").textContent=1+(state.trips||0);
      controls.querySelector('[data-action="strike"] small').textContent=state.chase?"反击":"挥工具";
      controls.querySelector('[data-action="attack"] small').textContent = ["弹开","弹开","夹击","回旋","臭气"][state.jeans||0];
      refs.title.textContent = state.target?.label || (state.driving ? "满载运送中" : "探索林间");
      if (state.target) refs.distance.textContent = `${Math.round(state.target.remaining??Math.hypot(state.target.x - (state.x || 0), state.target.y - (state.y || 0)))} 米`;
      const hint=state.hint||"WASD 移动 · 鼠标拖拽转向 · E 交互";
      refs.hint.textContent=touch?hint.replace(/左键或 F |按 F |F /g,"点「挥」").replace(/空格/g,"点").replace(/按 E |E /g,"点").replace("G ","点").replace("R ","点"):hint;
      const danger = Number.isFinite(state.danger) ? state.danger : Infinity;
      const windup = Math.max(0, state.windup || 0);
      const alarm = state.chase ? clamp(1 - danger / 42, .38, 1) : clamp(state.noise ?? 0, 0, 1);
      alert.classList.toggle("is-hot", Boolean(state.chase)); alert.classList.toggle("is-windup", windup > 0);
      refs.alertFill.style.width = `${Math.round(alarm * 100)}%`;
      refs.alertText.textContent = windup > 0 ? `熊蓄力 ${windup.toFixed(1)} 秒` : state.chase ? (danger < 4 ? "危险，立刻躲避！" : `追击中 · ${Math.round(danger)} 米`) : (state.noise > .55 ? "动静太大" : "安静");
      if(!state.toast)refs.toast.dataset.value="";
      if (state.toast && state.toast !== refs.toast.dataset.value) { refs.toast.dataset.value = state.toast; refs.toast.textContent = state.toast; toastUntil = performance.now() + 2200; }
      refs.toast.classList.toggle("show", performance.now() < toastUntil); root.classList.toggle("is-chase", Boolean(state.chase)); root.classList.toggle("is-swing", (state.swing || 0) > 0); paintMap(state);
    },
  };
}
