import {mouseLook} from './mouse-look.js';
import {heartOverlays} from './combat-icons.js';
import {guidance} from './guidance.js';
import {equipped,yellowLine,redLine,isSaw} from './harvest.js';
import {bets} from './casino.js';
import {priceLabel,prerequisite} from './market.js';
import {repelMode,moves} from './jeans.js';
import {glove} from './snap.js';
import {board,rides} from './fleet.js';
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function touchTransport(text){
  return text.replace(/(?:按 )?T 找滑板/g,"点「光柱」找滑板")
    .replace("T 找工具铺","点「光柱」找工具铺")
    .replace(/(?:按 )?F (上板|下板|上车|下车|驾驶)/g,(_,action)=>"点「"+(action==="驾驶"?"上车":action)+"」")
    .replace(/(?:按)?右键 ?(?:重新)?(抬起|放下|取回)/g,"点「$1」");
}

export function createHud(canvas, onSound) {
  const root = document.querySelector(".rg-hud");
  const touch = matchMedia("(pointer:coarse)").matches;
  const load = root.querySelector(".rg-load");
  const ride=root.querySelector(".rg-ride");
  const top = root.querySelector(".rg-top");
  const guide=guidance(root,touch,caption);
  const alert=root.querySelector(".rg-alert");
  const gauge=root.querySelector(".rg-noise");
  const meter=gauge.querySelector(".rg-meter");
  const amount=gauge.querySelector("b");
  meter.style.setProperty("--yellow",100*yellowLine+"%");
  meter.style.setProperty("--limit",100*redLine+"%");
  function readNoise(s){
    const level=s.noise??0, next=s.chase?null:s.prediction;
    gauge.hidden=!!(s.driving||s.chase&&!(s.alarm>0)||s.mapOpen||!next&&level<.01);
    if(gauge.hidden)return;
    const value=Math.floor(100*level+.00001);
    const hit=next?.level??level;
    meter.style.setProperty("--value",value+"%");
    meter.style.setProperty("--next",Math.floor(100*hit+.00001)+"%");
    meter.setAttribute("aria-valuenow",value);
    gauge.classList.toggle("is-warning",level>=yellowLine);
    gauge.classList.toggle("is-danger",level>=redLine);
    gauge.classList.toggle("can-predict",!!next);
    amount.textContent="噪声 "+value+"%";
  }
  const offer=root.querySelector(".rg-offer");
  const price=offer.querySelector(".rg-price");
  const center = root.querySelector(".rg-center");
  const cross=center.querySelector(".rg-cross");
  const carry = root.querySelector(".rg-carry");
  const controls = root.querySelector(".rg-controls");
  const refs = {
    enter: load.querySelector("button"), loadcopy: load.querySelector(".rg-loadcopy"),
    coin: top.querySelector(".rg-coin"), heart: top.querySelector(".rg-heart"),
    locate: top.querySelector(".rg-locate"), toast: center.querySelector(".rg-toast"), moveLearn:center.querySelector(".rg-move-learn"),
    hint: center.querySelector(".rg-hint"),
    gear: carry.querySelectorAll(".rg-gear b"), stick: controls.querySelector(".rg-move"), stickCap: controls.querySelector(".rg-move i"), look: controls.querySelector(".rg-look"), alertText: alert.querySelector(".rg-alert-text"), alertFill: alert.querySelector("u"),
  };
  const result = { touch, look:0, forward: 0, right: 0, turn: 0, pitch: 0, run:false };
  const held = new Set();
  // Only show the three shortcuts while wood is on the table. The player
  // keeps the same movement, pointer lock and look controls throughout.
  const colors=Object.keys(bets),betButtons=document.createElement('div');
  betButtons.className='rg-bets';betButtons.hidden=true;
  betButtons.setAttribute('role','group');betButtons.setAttribute('aria-label','选择轮盘颜色');
  for(const [i,id] of colors.entries()){
    const b=document.createElement('button'),{name,factor,color}=bets[id];
    b.dataset.bet=id;b.style.setProperty('--bet-color',color);
    b.setAttribute('aria-keyshortcuts',String(i+1));
    if(!touch){
      const key=document.createElement('kbd');
      key.textContent=i+1;b.append(key);
    }
    b.append(name+' ×'+factor);
    b.onclick=()=>{result.bet=id;b.blur()};
    betButtons.append(b);
  }
  root.append(betButtons);
  const hearts=heartOverlays(root);
  const keys={Escape:"cancel",KeyF:"board",KeyV:"camera",KeyE:"trade",KeyR:"snap",
    KeyP:"pet",KeyT:"locate",Space:"jump",KeyX:"dodge",KeyM:"map"};
  const actions=Object.fromEntries([...controls.querySelectorAll("button")].map(b=>[b.dataset.action,b]));
  const help=top.querySelector(".rg-help"),manual=root.querySelector(".rg-manual");
  const paper=top.querySelector(".rg-paper"),favors=root.querySelector(".rg-favors");
  function caption(node,text){
    if(node.dataset.caption===text)return;
    node.dataset.caption=text;
    node.replaceChildren();
    for(const token of text.split(/(Shift|Esc|空格|左键|右键|[A-Z]|[1-4](?= (?:攻击|施放)))/)){
      if(!token)continue;
      if(!touch&&/^(Shift|Esc|空格|左键|右键|[A-Z]|[1-4])$/.test(token)){
        const key=document.createElement("kbd");key.textContent=token;node.append(key);
      }else node.append(document.createTextNode(token));
    }
  }
  const lessons=[
    ["砍一棵树",touch?"推左摇杆移动，右侧拖动环视。按住「出拳」或连点加速。噪声进黄区就可能引来熊。附近的熊也能听见轻响。":"W A S D 移动，Shift 加速，移动鼠标环视，Esc 释放鼠标。按住左键砍树，连点更快。噪声进黄区就可能引来熊。附近的熊也能听见轻响。"],
    ["扛起原木",touch?"等木头落地，靠近点「抬起」，再点「放下」松手。连用工具打中同一只熊三下就能赶走它。":"靠近落地的原木按右键扛起，再按右键放下。按 X 闪避。用工具打中同一只熊三下就能赶走它。"],
    ["滑板与装车",touch?"点「光柱」找滑板，扛木也能上板，木头碰到障碍会掉落。靠近车尾，跳进车斗点「放下」装车，再点「上车」。朝小镇送木会引来熊，扛木时也能闪避。":"按 T 找滑板，F 上下板或上下车。空格跳进车斗，右键放下木头。朝小镇送木会引来熊，扛木时也能闪避。"],
    ["交货与返程",touch?"点「光柱」找收木场，到红顶棚前点「交货」。收木场的驱熊钟会让熊掉头。第一次走中路时，大树会倒成木桥。攒够 30 金去工具铺买剪刀，在山顶双缆站点「缆车」回家。":"按 T 找收木场，到红顶棚前按 E 交货。收木场的驱熊钟会让熊掉头。第一次走中路时，大树会倒成木桥。攒够 30 金去工具铺按 E 买剪刀，在山顶双缆站停稳按 E 乘缆车。"]
  ];
  for(const [title,desc] of lessons){
    const row=document.createElement("li"),head=document.createElement("b"),body=document.createElement("p");
    head.textContent=title;caption(body,desc);row.append(head,body);manual.querySelector("ol").append(row);
  }
  const steps=[...manual.querySelectorAll("li")];
  const moveGuide=manual.querySelector(".rg-butt-guide");
  moveGuide.querySelector("p").textContent=touch?
    "放下木头，点右侧招式按钮。换上不同的裤子就能换招。":
    "放下木头，按 1 攻击。买过对应的裤子就能按 2、3、4 出招，无需换装。";
  const effects=["","弹开最近的熊","转身夹住近处的熊","转一圈甩开周围的熊","喷出随身扩散的白烟"];
  const moveCards=moves.map((move,id)=>{
    if(!move)return null;
    const card=document.createElement("article"),button=document.createElement(touch?"span":"kbd");
    const name=document.createElement("b"),effect=document.createElement("p"),status=document.createElement("small");
    button.textContent=touch?move.touch:id;
    name.textContent=move.name;effect.textContent=effects[id];
    card.className="rg-move-card";card.dataset.move=id;
    card.append(button,name,effect,status);
    moveGuide.querySelector(".rg-move-list").append(card);
    return {card,status};
  });
  let ownedMoves=[];
  function showMoves(){
    for(let id=1;id<moves.length;id++){
      const {card,status}=moveCards[id],move=moves[id];
      const learned=id===1||ownedMoves.includes(id);
      card.classList.toggle("is-learned",learned);
      status.textContent=id===1?move.garment:learned?(touch?"已学会 · "+move.garment:"已学会"):"购买"+move.garment;
    }
  }
  caption(manual.querySelector(".rg-shortcuts"),touch?"点「视角」切换视角，戴手套点「响指」，点「派工」或「召回」指挥宠物。":"V 视角　M 地图　N 声音　R 手套响指　P 宠物派工或召回");
  caption(help,touch?"菜单":"H 菜单");
  let reading=false;
  help.onclick=()=>{
    if(!live||reading||!ride.hidden)return;
    if(manual.open){resume();return}
    releaseMouse();stopInput();showMoves();manual.showModal();
  };
  function resume(){manual.close()}
  manual.querySelector(".rg-resume").onclick=resume;
  manual.querySelector(".rg-home").onclick=()=>{
    if(!manual.open)return;
    resume();pulse("reset");
  };
  manual.addEventListener("close",()=>{help.blur();captureMouse()});
  refs.locate.onclick=()=>{pulse("locate");refs.locate.blur()};
  refs.locate.querySelector("span").textContent=touch?"看光柱":"T  看光柱";
  let live = false, toastUntil = 0, stickId = null, lookId = null, lookAt = null, mouseStart = null, mouseMoved = false;
  let stick = { x: 0, y: 0 };

  // Keep sound outside the gesture layer and its action-button dispatcher.
  const sound = top.querySelector(".rg-sound");
  const camera = top.querySelector(".rg-camera");
  caption(camera.firstElementChild,touch?"视角":"V 视角");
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

  // One-shot actions can come from keys, the mouse, touch or the pause menu.
  // Consume them together so a mouse-only action never sticks across frames.
  let pending={};
  const pulse = (action,value=true) => { if (live&&!manual.open&&(!reading||action==="map")) pending[action] = value; };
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

  function stopInput(){
    mouseHeld=false;
    held.clear();stickId=lookId=toolPointer=mouseStart=lookAt=null;resetStick();
    result.look=result.pitch=result.turn=0;
    result.aim=result.bet=null;
    pending={cancel:true};
  }
  function loseFocus(){releaseMouse();stopInput()}
  window.addEventListener("blur",loseFocus);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)loseFocus()});
  window.addEventListener("keydown", event => {
    if (!live||event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return;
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
    if(event.code==="Space"||event.code.startsWith("Arrow"))event.preventDefault();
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
    held.add(event.code);
  });
  window.addEventListener("keyup", event => held.delete(event.code));
  const playing=()=>live&&!reading&&!manual.open;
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
    if(!playing()||event.button!==0||lookId!=null||mouse&&event.pointerType==="mouse")return;
    lookId=event.pointerId;
    lookAt=mouseStart={x:event.clientX,y:event.clientY,time:performance.now(),touch:event.pointerType==='touch'};
    mouseMoved=false;
    event.currentTarget.setPointerCapture?.(lookId);
  }
  function moveLook(event){
    if(!playing()||event.pointerId!==lookId||!mouseStart)return;
    if(!mouseMoved&&Math.hypot(event.clientX-mouseStart.x,event.clientY-mouseStart.y)<5)return;
    mouseMoved=true;
    if(toolPointer===lookId){toolPointer=null;pulse('released')}
    result.look+=(event.clientX-lookAt.x)*(mouseStart.touch?.008:.006);
    result.pitch-=(event.clientY-lookAt.y)*.004;
    lookAt={x:event.clientX,y:event.clientY};
  }
  function endLook(event){
    if(event.pointerId!==lookId||!mouseStart)return;
    if(event.type==='pointerup'&&!mouseMoved&&toolPointer!==lookId){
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
  refs.stick.addEventListener("pointerdown", event => { if (live) { stickId = event.pointerId; refs.stick.setPointerCapture(event.pointerId); setStick(event); } });
  refs.stick.addEventListener("pointermove", event => { if (event.pointerId === stickId) setStick(event); });
  refs.stick.addEventListener("pointerup", event => { if (event.pointerId === stickId) { stickId = null; resetStick(); } });
  controls.querySelectorAll("button").forEach(button => button.addEventListener("pointerdown", event => { event.preventDefault();
    if(button===actions.strike){
      toolPointer=event.pointerId;
      button.setPointerCapture?.(event.pointerId);
    }
    pulse(button.dataset.action); }));

  refs.stick.addEventListener('pointercancel',()=>{stickId=null;resetStick()});
  window.addEventListener('pointercancel',e=>{if(e.pointerId===lookId)lookId=mouseStart=lookAt=null});
  return {
    ready(openStudio) {
      refs.enter.disabled = false;
      refs.enter.textContent = "开始捏脸";
      refs.loadcopy.textContent = "先给豆豆选个表情和肤色";
      load.classList.add("ready");
      refs.enter.addEventListener("click",openStudio,{once:true});
    },
    start() {
      live = true;
      root.classList.remove("is-loading");
      root.classList.add("is-live");
      // The studio just moved the canvas out of its modal dialog. Let the
      // document settle before requesting pointer lock on that canvas.
      requestAnimationFrame(()=>{if(document.hasFocus())captureMouse()});
    },
    suspend(){
      live=false;
      stopInput();
      releaseMouse();
    },
    read() {
      const forward = Number(held.has("KeyW")||held.has("ArrowUp"))
        -Number(held.has("KeyS")||held.has("ArrowDown"))+stick.y;
      const right = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + stick.x;
      result.forward = clamp(forward, -1, 1); result.right = clamp(right, -1, 1);
      result.turn += ((held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0)) * .045;
      result.run=held.has("ShiftLeft")||held.has("ShiftRight")||Math.hypot(stick.x,stick.y)>.85;
      if(mouseStart&&!mouseMoved&&toolPointer==null&&(!mouseStart.touch||holdSaw)&&
          performance.now()-mouseStart.time>=105){
        toolPointer=lookId;pulse('strike');
      }
      const holding=mouseHeld||toolPointer!==null;
      result.orbiting=!!mouseStart&&mouseMoved;
      const copy={...result,...pending,mouseLook:!!mouse,paused:manual.open,holding,holdStrike:holding};
      // Keep the initial press distinct from a hold. The simulation repeats
      // on the same tree only and can interrupt a hold after an alarm.
      if(toolPointer!==null&&toolPointer===lookId&&mouseStart)copy.aim=screenPoint(mouseStart.x,mouseStart.y);
      result.aim=result.bet=null;
      result.look=result.turn=result.pitch=0;
      pending={};
      return copy;
    },
    update(state = {},heading=state.yaw+(state.viewYaw||0)) {
      if(ride.hidden===!!state.rideHome){
        ride.hidden=!state.rideHome;
        root.classList.toggle("is-riding",!ride.hidden);
        held.clear();toolPointer=lookId=stickId=null;resetStick();
      }
      hearts(state.bears,live&&!state.rideHome&&!state.mapOpen&&!state.shop);
      if(state.rideHome)return;
      if(reading!==state.mapOpen){
        reading=state.mapOpen;
        root.classList.toggle("is-reading",reading);
        stopInput();
        if(reading)releaseMouse();else captureMouse();
      }
      caption(paper,(touch?"":"M ")+(reading?"收起":"地图"));
      paper.setAttribute("aria-pressed",String(!!reading));
      camera.setAttribute("aria-pressed",String(!!state.thirdPerson));
      cross.hidden=!!state.atMirror;
      if(reading)return;
      const item=state.offer;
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
      if(state.dodgeReady&&!state.driving&&!touch)boosts.push("X 闪避 "+dodgeTime+" 秒");
      if(state.carrying?.multiplier)boosts.push("售价 ×"+state.carrying.multiplier);
      if(state.braced)boosts.push("货架加固 ×1");
      if(state.petWork)boosts.push(touch?"伙伴作业中":"伙伴作业中 · P 召回");
      if(state.trips&&!state.chase&&!state.shop&&!boosts.length&&!state.roulette?.near){
        const order=state.cargo.reduce((v,log)=>v+(log.basePrice||0),state.carrying?.basePrice||0);
        boosts.push(order?"本趟木价 "+order+" 金":state.bestOrder>=state.orderGoal?
          "大单达成 · 纪录 "+state.bestOrder+" 金":"大单目标 "+state.orderGoal+" 金 · 纪录 "+state.bestOrder);
      }
      favors.textContent=boosts.join("　");
      const snapping=state.axe===glove.level,seconds=Math.ceil(state.snapCooldown||0);
      holdSaw=isSaw(state.axe)&&!state.driving&&!state.carrying;
      carry.hidden=!state.skating&&!state.driving&&!state.carrying&&!state.cargo?.length&&!state.canCut&&!snapping&&!state.approach&&!(state.lockedTree>=0);
      alert.hidden=!state.chase;
      readNoise(state);
      const teaching=live&&guide(state,heading);
      refs.locate.hidden=!state.target||!!state.shop;

      refs.coin.textContent = `◎ ${Math.max(0, state.coins || 0)}`;
      refs.heart.textContent = "♥".repeat(clamp(state.hp ?? 3, 0, 3)) + "♡".repeat(3 - clamp(state.hp ?? 3, 0, 3));
      const truckLoad=state.truck&&(state.driving||state.onBed||(!state.skating&&state.cargo.length>0));
      const display=state.displayId;
      const vehicle=display?rides[display]:truckLoad?rides[state.truck.ride]:state.skating?board:null;
      const tool=equipped(state);
      refs.gear[0].parentNode.firstChild.textContent=snapping?(seconds?seconds+" 秒":touch?"响指就绪":"R 响指"):"工具";
      refs.gear[0].textContent=snapping?glove.name:tool.name;
      refs.gear[1].parentNode.firstChild.textContent=display?"展车":vehicle?"载具":"移动";
      refs.gear[1].textContent=vehicle?.name??"徒步";
      const moving=state.driving||state.skating;
      const speed=state.driving?Math.abs(state.truck.speed):state.skateSpeed;
      refs.gear[2].parentNode.firstChild.textContent=moving?"时速":tool.tapInterval?"连点":"连锯";
      refs.gear[2].textContent=moving?Math.round(speed*3.6)+" km/h":(tool.tapInterval??tool.cycle).toFixed(2)+"秒";
      for(const name of ["board","wood","trade"]){
        const label=state[name+"Action"];
        actions[name].hidden=!label;
        if(label)actions[name].firstElementChild.textContent=label;
      }
      actions.cable.hidden=!state.cableAction;
      actions.jump.hidden=state.driving;
      actions.dodge.hidden=state.driving;
      actions.dodge.disabled=state.dodgeReady>0;
      actions.dodge.firstElementChild.textContent=state.dodgeReady?dodgeTime+"秒":"闪避";
      actions.strike.hidden=!!state.loading||state.driving||!!state.carrying;
      actions.attack.hidden=state.driving||!!state.carrying;
      actions.attack.disabled=state.denimReady>0;
      refs.stick.classList.toggle("running",state.running);
      root.classList.toggle("driving",state.driving);
      root.classList.toggle("is-skating",state.skating);
      actions.strike.firstElementChild.textContent=snapping?"出拳":holdSaw?"按住锯":tool.action;
      actions.snap.hidden=!snapping||state.driving||!!state.carrying||!!state.shop;
      actions.snap.disabled=seconds>0||!!state.repelTime;
      actions.snap.firstElementChild.textContent=seconds?seconds+"秒":"响指";
      actions.pet.hidden=state.driving||!!state.shop||!state.petWork&&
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
      const stage=state.target?.stage||1;
      refs.locate.classList.toggle("active",!!state.beacon);
      caption(refs.locate.querySelector("span"),touch?"光柱":"T 光柱");
      root.classList.toggle("is-locked",!!state.approach||state.lockedTree>=0);
      root.classList.toggle("is-approaching",!!state.approach);
      let hint=state.hint||"";
      if(touch){
        hint=touchTransport(hint)
          .replace(/E (交货|转动|换装)/g,"点「$1」")
          .replace(/E (乘缆车|带滑板)回家/g,"点「缆车」回家")
          .replace("W 滑行 · Shift 加速 · 空格 随机花式","点「跳跃」玩随机花式").replace("T 看收木场","点「光柱」看收木场")
          .replace("空格 随机花式","点「跳跃」玩随机花式")
          .replace("朝车斗按空格跳上去","朝车斗推摇杆并点「跳跃」")
          .replace("按住左键 锯切","按住树干连续锯切").replace("移动或转向取消","移动或滑动取消")
          .replace("R 打响指","点「响指」").replace("P 派工","点「派工」").replace("左键 ","点")
          .replace("W 加速 · S 倒车 · A / D 转向","左摇杆控制前进、倒车和转向").replace("S 倒车 · A / D 调整车头","摇杆向后倒车 · 左右调整车头")
          .replace("Shift 跑开","推满摇杆跑开").replace("空格跳过","点跳跃越过")
          .replace("Shift 按住加速","推满摇杆加速")
          .replace("W A S D 走出木屋","推左摇杆走出木屋").replace("Shift 按住快跑","左摇杆推到底快跑")
          .replace("空格 跳跃","点「跳跃」").replace("空格 ","跳跃 · ").replace("M 展开纸图","点「地图」")
          .replace("T 看目的地光柱","点「点亮目的地」").replace("W 起步","向上推摇杆起步")
          .replace("S 倒车","向下推摇杆倒车").replace("按 1 攻击","点「"+touchAttack+"」攻击").replace("X 朝移动方向闪避","推摇杆并点闪避")
          .replace("X 闪避","点「闪避」");
      }
      // Borrow the hint's space during a trick. Pursuit warnings always take priority.
      const trick=state.skating&&!state.chase&&!state.windup&&state.trick?.name;
      if(trick)hint=trick;
      refs.hint.classList.toggle("is-trick",!!trick);
      if(refs.hint.dataset.caption!==hint){
        caption(refs.hint,hint);
        if(hint&&!trick)refs.hint.animate([{opacity:0,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:190});
      }
      refs.hint.hidden=teaching||!!item||!hint||!!state.beacon&&hint.startsWith("T ");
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
        const attacker=windup&&state.bears.find(b=>b.windup>0&&b.chasing);
        const verb=({bow:"低头前顶",swipe:"挥击",heavy:"重扑",charge:"冲锋",ram:"撞车",cargo:"掏木"})[attacker?.attack]||"扑击";
        const threat=windup>0?verb+" "+windup.toFixed(1)+" 秒":
          howling?from+"熊吼 · "+Math.round(state.approachDistance)+" 米":
          state.repelPrompt?"护林熊靠近":danger<4?(state.dodgeReady?"近身，横移躲开":"近身，快闪避"):"追击中 · "+Math.round(danger)+" 米";
        alert.classList.add("is-hot");alert.classList.toggle("is-windup",windup>0);
        refs.alertFill.style.width=clamp(1-danger/42,.12,1)*100+"%";
        refs.alertText.textContent=threat;
      }
      const toast=learnedMove?"":state.toast;
      if(!toast)refs.toast.dataset.value="";
      if(toast&&toast!==refs.toast.dataset.value){
        refs.toast.dataset.value=toast;
        refs.toast.textContent=touch?touchTransport(toast):toast;
        toastUntil=performance.now()+2200;
      }
      refs.toast.classList.toggle("show",!!toast&&performance.now()<toastUntil);
      root.classList.toggle("is-chase",Boolean(state.chase));
      root.classList.toggle("is-swing",(state.swing||0)>0);
    },
  };
}
