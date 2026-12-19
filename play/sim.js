import {timber,equipped,nextHit,quietDelay,cooling,contactPhase,redLine} from "./harvest.js";
import {rides} from './fleet.js';
import {createDiscoveries} from "./discovery.js";
import {collisionMap} from './collision.js';
import {rooms,waterDepth,surface as groundAt} from './travel.js';
import { freight } from "./routes.js";
import { createPursuit } from "./pursuit.js";
import { sellLog, vehicleHandling, stepHive } from "../scene/logic/timber.mjs";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (a, b, r) => d2(a, b) <= r;
const HIVE_HOSTS = [15, 19, 88, 92, 201, 244];

/** A deliberately small, renderer-agnostic first playable simulation. */
export function createSim(layout,cue=()=>{}) {
  const nodes = layout.nodes ?? {};
  const home = { x: 18, y: 97, yaw:Math.atan2(-2,9) };
  const trees = (layout.trees ?? []).map((tree, index) => ({
    ...tree, index, cut:false, hits:0,
    wood:timber[tree.kind]||timber[{A:"birch",B:"pine",C:"maple"}[tree.grove]]||timber.oak,
  }));
  const bears = (layout.bears ?? []).map(bear => ({ ...bear, homeX: bear.x, homeY: bear.y }));
  // Keep the attack points on the six branches authored in scene/src/hives.py.
  const bees = (layout.forest?.hive_tree_indices??HIVE_HOSTS).filter(index => trees[index]).map(index => {
    const diagonal = [15,19,88].includes(index);
    const x = trees[index].x + (diagonal ? 1.0605 : 0);
    const y = trees[index].y + (diagonal ? 1.0605 : 1.5);
    return {index,x,y,home:[x,y,0],active:false,cooldown:0,swarm:{mode:"home"}};
  });
  let now = 0;
  const disturb = (bee,id) => {
    bee.swarm = stepHive(bee.swarm,{type:"attack",target:"hive",attacker:{id},now},{hivePosition:bee.home});
    bee.active = true;
    if(id==="player")cue("hive");
  };
  const resting = bee => !bee.active && !bee.cooldown && !trees[bee.index].cut;
  const state = {
    x: home.x, y: home.y, yaw: home.yaw, pitch: 0, coins: 0, hp: 3, tickets: 0,
    axe: 1, jeans: 1, pet: "", ride: 5, belt: 0, shop: "", driving: false, engineAlert: false,
    truck: { x: 39, y: 84, yaw: 0, speed: 0 }, cargo: [], capacity: rides[5].capacity,
    carrying: null, trees, bears, bees, drops: [], chase: false, noise: 0, repelTime:0, wading:0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    air:0, vertical:0, running:false, beacon:null, blocked:0,
    action:"", hint:"", toast:"", swing: 0, swingDuration:0, swingTree:-1, toolTime:0, contactId:0,
    prediction:null, stopCut:false, firstAlarm:0,
    viewYaw:0, orbitTime:0, mapOpen:false,thirdPerson:false,dodge:0,dodgeReady:0,dodgeYaw:0,denimReady:0,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  let toastTime = 0, actCooldown = 0, stroke = null;

  const say = (text, seconds = 2.2) => { state.toast = text; toastTime = seconds; };
  const gifts=createDiscoveries(layout,state,say,cue);
  const learned=new Set();
  let cameraMode="walk", manualView=null;
  const homeReset = (why = "被熊撞回家") => {
    cue(why==="回到木屋"?"home":"caught");
    state.viewYaw=state.orbitTime=0;
    state.wading=state.repelTime=state.air=state.vertical=state.blocked=0;
    state.running=false;state.beacon=null;state.dodge=state.dodgeReady=state.denimReady=state.toolTime=0;manualView=null;
    if (state.carrying) state.drops.push({ x: state.x, y: state.y, ...state.carrying });
    state.carrying = null; state.driving = false; state.truck.speed = 0;
    state.x = home.x; state.y = home.y; state.yaw=home.yaw; state.pitch=state.noise=state.quiet=state.swing=0;
    state.hp=3; state.lastAlertTree=-1;  state.engineAlert=false;
    stroke=null;state.firstAlarm=0;state.stopCut=false;
    pursuit.reset();

    say(why);
  };
  const houses=rooms(layout);
  const roads=freight(layout);
  const east=Math.max(...(layout.river_axis??[[131]]).map(p=>p[0]))+7;
  const {walk,drive,canDrive,canStand,truckAccess,nearTruck:atTruck,obstructed,bearBlocked}=collisionMap(layout,trees,state);
  const canWalk=(x,y)=>state.driving?canDrive(x,y,state.truck.yaw):canStand(x,y);
  const shopAtPlayer=()=>{
    if(state.driving)return;
    const inside=houses.find(h=>h.contains(state.x,state.y));
    if(inside)return inside.id==='H'?undefined:inside.id;

    return ['L','Y','I','V','Z'].find(k=>nodes[k]&&near(state,nodes[k],6.4));
  };
  const pursuit=createPursuit(state,bearBlocked,say,homeReset,roads.safe,cue);
  // A chassis samples both wheel contacts on the same surface that is rendered.
  // The change in road slope, not a speed zone, determines the vertical impact.
  function surface(x,y,yaw=0){
    const dx=Math.cos(yaw)*1.65,dy=Math.sin(yaw)*1.65;
    const height=groundAt(layout,x,y);
    const curvature=(groundAt(layout,x+dx,y+dy)+groundAt(layout,x-dx,y-dy)-2*height)/(1.65**2);
    return {height,curvature};
  }
  const nearest = (items, range, filter = () => true) => {
    let result = null, best = range;
    for (const item of items) if (filter(item) && d2(state, item) < best) { result = item; best = d2(state, item); }
    return result;
  };
  function aimAt(items,range,eligible){
    const c=Math.cos(state.yaw),v=Math.sin(state.yaw);
    let best=Infinity,target=null;
    for(const item of items){
      if(!eligible(item))continue;
      const distance=d2(item,state);
      if(distance>range)continue;
      const facing=((item.x-state.x)*c+(item.y-state.y)*v)/Math.max(distance,.01);
      const score=distance+1.45*(1-facing);
      if(score<best){target=item;best=score}
    }
    return {target,score:best};
  }
  const focus = () => {
    const tree=aimAt(trees,2.45,t=>!t.cut);
    const hive=aimAt(bees,2.25,resting);
    return hive.score<tree.score ? {hive:hive.target} : {tree:tree.target};
  };
  // An explicit tap commits one stroke. Holding repeats only on the same
  // trunk. Releasing before the next contact cancels that automatic stroke.
  function startStroke(repeat){
    const s=state;
    if(s.driving||s.carrying||s.swing>0||s.dodge>0||s.repelTime>0||s.stopCut)return;
    const {tree,hive}=focus();
    if(repeat&&(!tree||tree.index!==s.heldTree))return;
    s.heldTree=tree?.index??-1;
    s.swingDuration=s.swing=equipped(s).cycle;
    s.swingTree=-1;s.toolTime=s.swing+.55;
    stroke={tree,hive,repeat};
  }
  function cancelStroke(){
    stroke=null;
    state.swing=state.toolTime=0;
    state.heldTree=-1;
  }
  function contact({tree,hive}){
    const target=focus();
    if(hive&&target.hive===hive){
      disturb(hive,"player");say("蜂窝被击中，蜜蜂只追你");return;
    }
    if(!tree||target.tree!==tree){
      cue("swipe");
      if(!state.chase)say("靠近树干再采伐",1);
      return;
    }
    const next=nextHit(state,tree);
    state.swingTree=tree.index;state.contactId++;
    tree.hits=next.hits;
    cue("chop",{tool:state.axe,last:tree.hits===3,kind:tree.kind});
    state.quiet=0;state.noise=next.level;
    let warning=false;
    if(state.noise>=1&&(state.lastAlertTree!==tree.index||!state.chase)){
      state.lastAlertTree=tree.index;
      warning=pursuit.alarm();
      if(warning){
        state.stopCut=true;
        if(!learned.has("alarm")){
          learned.add("alarm");state.firstAlarm=2.5;
        }
      }
    }
    if(tree.hits<3)return;
    tree.cut=true;
    state.carrying={integrity:100,basePrice:tree.wood.value,kind:tree.kind};
    if(!warning)say("已扛起"+tree.wood.name+" · 完整售价 "+tree.wood.value+" 金币");
  }
  function advanceStroke(dt,controls){
    const s=state;
    if(!controls.holdStrike){s.stopCut=false;s.heldTree=-1}
    if(s.driving||s.mapOpen||s.dodge>0||s.repelTime>0||s.shop||s.carrying&&stroke){
      cancelStroke();return;
    }
    if(stroke?.repeat&&!controls.holdStrike)cancelStroke();
    if(!controls.attack&&!controls.drop&&!controls.wood&&!controls.board&&!controls.trade){
      if(controls.strike)startStroke(false);
      else if(controls.holdStrike)startStroke(true);
    }
    s.swing=s.swing<dt+1e-8?0:s.swing-dt;
    if(stroke&&s.swing<=s.swingDuration*(1-contactPhase)){
      const pending=stroke;stroke=null;
      contact(pending);
    }
  }
  const dropWood=()=>{
    if(!state.carrying||state.driving)return;
    const x=state.x+1.1*Math.cos(state.yaw),y=state.y+1.1*Math.sin(state.yaw);
    const pos=!canStand(x,y)||obstructed(state,{x,y})?{x:state.x,y:state.y}:{x,y};
    state.drops.push({...pos,...state.carrying});
    state.carrying=null;cue("drop");say("已丢木，跑得更快了");
  };
  const attack = () => {
    if(state.driving||state.denimReady>0)return;
    if(state.carrying){say("先丢木，再用牛仔招式",1);return}
    const mode=state.jeans;
    const range=[0,3.1,2.7,4.5,6][mode];
    const targets=bears.filter(b=>b.visible&&b.chasing&&near(state,b,range)&&!obstructed(state,b))
      .sort((a,b)=>d2(a,state)-d2(b,state));
    if(!targets.length&&state.chase){say("等熊靠近再顶开",1);return}
    state.repelTime=.72;state.denimReady=1.15;state.toolTime=0;
    state.repelYaw=targets.length?Math.atan2(targets[0].y-state.y,targets[0].x-state.x):state.yaw+Math.PI;
    learned.add("jeans");cue("repel",mode);
    if(!targets.length)return;
    if(mode<=2)targets.length=1;
    let retired=0;
    for(const bear of targets){
      bear.bumps=(bear.bumps||0)+1;
      const done=bear.bumps>=3;
      pursuit.repel(bear,[0,5,.25,3.2,2][mode],done?5:[0,.85,3.4,1.7,2.2][mode]);
      if(done){pursuit.withdraw(bear);retired++}
    }
    if(retired&&!bears.some(b=>b.chasing)){
      // This chase ended. A fresh alarm is required even if we board now.
      state.noise=0;state.alerted=false;state.lastAlertTree=-1;
      state.firstAlarm=state.alarm=0;
      say("顶晕了！熊已停止追击",2.4);
    }else if(retired)say("顶晕 "+retired+" 只，还有追兵");
    else say(["","把熊弹开了","夹住熊了","回旋顶开","臭气熏晕"][mode]+" · "+targets[0].bumps+"/3");
  };
  const sell = () => {
    if (state.cargo.length && (!nodes.T || d2(state.truck, nodes.T) > 6.2)) { cue("deny");say("把车开到收木场再卖车货"); return; }
    const logs = [...state.cargo];
    if (state.carrying) logs.push(state.carrying);
    if (state.chase) { cue("deny");say("先摆脱护林熊，才可交货"); return; }
    if (!logs.length) { cue("deny");say("没有木头可交货"); return; }
    const paid=logs.reduce((total, log) => total + sellLog(log.basePrice, log.integrity), 0);
    cue("sale");state.alerted=false;state.noise=0;state.lastShop="";
    state.coins+=paid;state.trips=(state.trips||0)+1;
    state.cargo = []; state.carrying = null; state.tickets += 1;
    say("整单交货  +"+paid+" 金币   +1 奖券");
  };
  function handleWood(){
    if(state.driving){say("先停稳下车，再搬木头");return}
    const drop=nearest(state.drops,2.2);
    if(!state.carrying&&drop){
      const {x,y,...wood}=drop;
      state.carrying=wood;cue("pickup"); state.drops.splice(state.drops.indexOf(drop),1);
      say("捡回木材 · 完整度 "+wood.integrity+"%");return;
    }
    if (state.carrying && atTruck(3.4) && state.cargo.length < state.capacity) { state.cargo.push(state.carrying);cue("load"); state.carrying = null; say("木头装上车了"); return; }
    say(state.carrying?(state.cargo.length>=state.capacity?"车已装满，先放下这根木头":"到车旁再装木头"):"靠近地上的木头再捡起");
  }
  function trade(){
    if(nodes.T&&near(state,nodes.T,6.2)){sell();return}
    const node=shopAtPlayer();
    if(node){
      state.shop=node;state.lastShop=node;state.beacon=null;return;
    }
    say(state.driving?"在圆台交货 · 逛店先停车下车":"到收木场圆台或店门口交易");
  }
  function board(){
    const truck=state.truck;
    if(!state.driving){
      if(state.carrying){say("先装车或放下木头，再上车");return}
      if(!atTruck(3.4)){say("走到车身旁再上车");return}
      state.air=state.vertical=state.blocked=state.dodge=state.repelTime=0;state.running=false;
      state.viewYaw=state.orbitTime=0;cue("board",state.ride);
      state.driving = true; state.engineAlert = true; state.yaw=truck.yaw;state.pitch=0; state.x = truck.x; state.y = truck.y;
      if(!state.cargo.length || !pursuit.alarm(true))say(state.chase?"冲到山腰收木场甩掉追兵！":"上车了 · 贴缓坡运木更稳");
      return;
    }
    if(state.driving&&Math.abs(state.truck.speed)>=.4){cue("deny");say("松开油门，停稳后下车");return}
    if (state.driving && Math.abs(state.truck.speed) < .4) {
      for(const a of [Math.PI/2,-Math.PI/2,.94,-.94,2.18,-2.18,0,Math.PI]){
        const x=truck.x+2.3*Math.cos(a+truck.yaw),y=truck.y+2.3*Math.sin(a+truck.yaw);
        if(canStand(x,y)&&truckAccess(x,y)){
          cue("leave",state.ride);state.yaw+=state.viewYaw;state.viewYaw=state.orbitTime=0;state.driving=false;state.x=x;state.y=y;truck.speed=0;say("下车了");return;
        }
      }
      cue("deny"); say("车边太挤，挪一下车再下车");
    }else cue("deny");
  };
  // Targets are places, never the lane sample used by the driving simulation.
  function lesson(s,tree,hive,shop,safe,east){
    // Context actions remain available after the one-time coaching is done.
    if(s.chase&&s.carrying&&s.danger<6)return "G 丢木加速";
    if(s.tradeAction==="交货")return "B 交货";
    if(s.blocked>.64)return s.driving?"S 倒车，转动方向":"空格 跳过矮障碍";
    if(s.driving){
      if(s.truck.bounce>.56)return "路面起伏，松油门护木";
      if(s.windup)return "熊要扑车，转向避开";
      if(Math.abs(s.truck.speed)>.8)learned.add("drive");
      if(!learned.has("drive"))return "W 起步";
      if(safe&&Math.abs(s.truck.speed)<.4)return "V 下车";
      if(!s.trips&&s.cargo.length)return s.x<east?"走北货桥或南浅滩":"沿上山路牌找红顶木棚";
      return "";
    }
    if(s.chase){
      if(s.firstAlarm>0&&s.danger>6){
        if(s.carrying)return "G 丢木，先躲熊";
        return "停手！绕树躲开，别硬扛";
      }
      if(s.carrying)return s.woodAction==="装车"&&s.danger>5?"E 装车":"G 丢木加速";
      if(s.dodge>0||s.repelTime>0)return "";
      if(s.danger<=[0,3.1,2.7,4.5,6][s.jeans]&&s.denimReady<=0)
        return ["","Q 屁股顶开","Q 夹住晕熊","Q 回旋晕熊","Q 臭气晕熊"][s.jeans];
      if(s.windup)return s.dodgeReady<=0?"X 闪避":"空格 跳开";
      if(!learned.has("dodge"))return "X 朝移动方向闪避";
      if(!learned.has("jeans"))return "等熊靠近，按 Q 顶开";
      return s.woodAction==="装车"?"E 装车":s.boardAction&&s.cargo.length?"V 上车":"";
    }
    if(s.woodAction)return "E "+s.woodAction;
    if(shop)return shop==="V"?"B 查看展车":"B 进入"+nodes[shop].name;
    if(s.carrying)return s.cargo.length>=s.capacity?"G 放下木头":"把木头带到车旁";
    if(s.boardAction&&s.cargo.length)return "V 上车运木";
    if(hive)return "小心蜂窝";
    if(tree&&s.prediction){
      if(s.prediction.level>=1&&s.noise>0)return "先停手，等噪声降下来";
      if(s.noise>=redLine)return "已进红区，停手降噪";
      return "F "+equipped(s).action+"　还需 "+s.prediction.remaining+" 次";
    }
    if(s.boardAction)return "V 上车";
    if(s.trips||safe||s.cargo.length)return "";
    if(!learned.has("walk"))return "W A S D 走出木屋";
    if(!learned.has("run"))return "Shift 按住快跑";
    if(!learned.has("jump"))return "空格 跳跃";
    if(!learned.has("map"))return "M 展开纸图";
    if(!learned.has("locate"))return "T 看目的地光柱";
    return "";
  }
  function updateTarget(){
    const s=state, {tree,hive}=focus(),nearby=atTruck(3.4);
    const loaded=!!(s.carrying||s.cargo.length),atMill=nodes.T&&near(s,nodes.T,6.2);
    const drop=!s.carrying&&!s.driving&&nearest(s.drops,2.2),shop=shopAtPlayer();
    const boardable=nearby&&!s.carrying,canLoad=nearby&&s.carrying&&s.cargo.length<s.capacity;
    const go=(pos,label,stage)=>{s.target=pos?{x:pos.x,y:pos.y,label,stage}:null};
    if(loaded&&(atMill||s.driving||s.carrying&&(s.x>east||s.cargo.length>=s.capacity)))
      go(nodes.T,"山腰收木场",4);
    else if(s.carrying)go(s.truck,"把木头装上车",2);
    else if(s.cargo.length)go(s.truck,"上车运木",3);
    else if(drop)go(drop,"捡回木头",2);
    else if(shop)go(nodes[shop],nodes[shop].name,5);
    else if(roads.safe(s)){
      const store=roads.stores(s);
      if(s.lastShop==="Z")go(nodes.H,"回木屋或继续逛店",6);
      else if(store)go(store.destination,store.destination.name,5);
    }else if(!s.driving&&s.x>east)go(s.truck,"返回停车处",3);
    else{
      const t=tree||nearest(trees,999,b=>!b.cut&&(s.x>42||b.grove==="A"))||nearest(trees,999,b=>!b.cut);
      if(t)go(t,tree?tree.wood.name+" · "+Math.round(100*tree.hits/3)+"%":"砍一棵树",1);
      else go(nodes.H,"回木屋",6);
    }
    s.woodAction=drop?"捡木":canLoad?"装车":"";
    s.tradeAction=atMill&&loaded?"交货":shop?"进店":"";
    s.boardAction=s.driving?"下车":boardable?"上车":"";
    s.action=s.tradeAction||s.woodAction||s.boardAction||"";
    s.canCut=!!(hive||tree)&&!s.driving&&!s.carrying;
    s.prediction=s.canCut&&tree?nextHit(s,tree):null;
    s.hint=lesson(s,tree,hive,shop,roads.safe(s),east);
  }
  function locate(dt,request){
    const b=state.beacon,t=state.target;
    if(b&&(!t||t.stage!==b.stage||(b.time-=dt)<=0))state.beacon=null;
    if(request&&t){
      // A single snapshot. It never snaps to a closer tree or follows a turn.
      state.beacon={...t,time:7};

    }
  }
  const step = (dt, controls = {}) => {
    if(controls.map){
      cancelStroke();state.mapOpen=!state.mapOpen;learned.add("map");
      if(!state.mapOpen)updateTarget();
      return state;
    }
    if(state.mapOpen)return state;

    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .12);
    if(controls.locate)learned.add("locate");
    if(controls.reset){
      homeReset("回到木屋");
      if(!state.cargo.length)Object.assign(state.truck,{x:39,y:84,yaw:0});
      state.thirdPerson=false;updateTarget();return state;
    }
    const beforeX=state.x,beforeY=state.y;
    const look=Number(controls.look)||0;
    // Mouse look never steers the truck. The chase camera recentres once the
    // driver starts moving again, leaving a parked player free to look around.
    if(state.driving){
      if(look){
        const yaw=state.viewYaw+look;
        state.viewYaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
        state.orbitTime=1.35;
      }else{
        state.orbitTime=Math.max(0,state.orbitTime-dt);
        if(!state.orbitTime&&Math.abs(state.truck.speed)>1)state.viewYaw*=Math.exp(-dt*3.5);
      }
    }else{
      state.yaw+=look+(Number(controls.turn)||0);state.viewYaw=state.orbitTime=0;
    }
    state.pitch = clamp(state.pitch + (Number(controls.pitch) || 0), -.75, .75);
    if (state.driving) {
      const ride=rides[state.ride];
      const handling = vehicleHandling(state.cargo.length, Math.abs(state.truck.speed),{
        emptyTopSpeed:ride.speed, emptyLaunch:ride.launch, maxLoad:state.capacity, minTopSpeedRatio:1,
      });
      if (!state.engineAlert) {
        if(state.cargo.length)pursuit.alarm(true);
        state.engineAlert = true;
      }
      const throttle=clamp(Number(controls.forward)||0,-1,1);
      const desired=throttle*(throttle<0?4:handling.topSpeed);
      const brake=Math.abs(desired)<Math.abs(state.truck.speed)||state.truck.speed*desired<0;
      const limit=dt*(brake?15/(1+.18*state.cargo.length):handling.launch);
      state.truck.speed+=clamp(desired-state.truck.speed,-limit,limit);
      const steering=(Number(controls.turn) || 0) * .7 + (Number(controls.right) || 0) * ride.turn * dt;
      const old = { x: state.truck.x, y: state.truck.y };
      const rough=surface(old.x,old.y,state.truck.yaw);
      const jolt=Math.abs(rough.curvature)*state.truck.speed**2;
      state.truck.bounce=(state.truck.bounce||0)*Math.exp(-dt*7)+Math.min(1,jolt/18)*dt*7;
      const hitWall=!drive(state.truck.speed*dt,steering);
      state.yaw=state.truck.yaw;
      const speed=Math.abs(state.truck.speed);
      if(hitWall){cue("impact",speed);state.truck.speed*=-.1}
      if((hitWall&&speed>3||jolt>22&&speed>4.5)&&state.cargo.length&&!(state.shock>0)){
        if(!hitWall)cue("jolt");
        state.shock=1.6;
        const guarded=state.belt>0||state.pet==='raccoon';
        if(state.belt>0)state.belt--;
        for(const log of state.cargo)log.integrity=Math.max(0,log.integrity-(guarded?2:Math.round(speed*1.16)));
        if(speed>8&&!guarded&&(hitWall||state.cargo.at(-1).integrity<=55)){cue("drop");state.drops.push({...old,...state.cargo.pop()});say('冲击太大！停车捡回木头')}
        else say(guarded?'护住了木头':'颠簸损坏了木料，试试减速');
      }
      state.shock=Math.max(0,(state.shock||0)-dt);
      state.x = state.truck.x; state.y = state.truck.y;
    } else {
      const forward = Number(controls.forward) || 0, right = Number(controls.right) || 0;
      const mag = Math.hypot(forward, right);
      if(controls.jump&&state.air<=0){state.vertical=state.jumpVelocity=state.carrying?8.7:9.4;learned.add("jump")}
      if(controls.dodge&&state.dodgeReady<=0){
        state.dodge=.32;state.dodgeReady=state.feather>0?.68:1.32;
        state.dodgeYaw=state.yaw+(mag>.1?Math.atan2(right,forward):Math.PI/2);
        learned.add("dodge");cue("swipe");
      }
      const vz=state.vertical;
      state.air=Math.max(0,state.air+(vz-11*dt)*dt);
      state.vertical=state.air>0?vz-22*dt:0;
      state.running=!!controls.run&&mag>.1;
      if(state.running)learned.add("run");
      const stride=(state.carrying?3.8:5)*(state.running?1.6:1)*(state.fleet>0?1.25:1);
      const amount=Math.min(1,mag)*stride*(1-.38*waterDepth(layout,state.x,state.y))*dt;
      if(state.dodge>0)walk(state,Math.min(dt,state.dodge)*(state.carrying?9:14),state.dodgeYaw);
      else if(mag||vz)walk(state,amount,state.yaw+Math.atan2(right,forward));
      if(d2(state,home)>4)learned.add("walk");
    }
    state.blocked=Math.abs(controls.forward||0)+Math.abs(controls.right||0)>.4&&
      Math.hypot(state.x-beforeX,state.y-beforeY)<dt*.45?state.blocked+dt:0;
    if(controls.drop)dropWood();
    else if(controls.attack)attack();
    else if(actCooldown<=0&&(controls.wood||controls.board||controls.trade)){
      if(controls.wood)handleWood();
      else if(controls.board)board();
      else trade();
      actCooldown=.14;
    }
    state.firstAlarm=Math.max(0,state.firstAlarm-dt);
    const elapsed=state.quiet;
    state.quiet+=dt;
    if(!stroke&&!controls.strike&&(!controls.holdStrike||state.stopCut||state.carrying||state.heldTree===-1))
      state.noise=Math.max(0,state.noise-Math.max(0,state.quiet-Math.max(elapsed,quietDelay))*cooling);
    advanceStroke(dt,controls);
    gifts(dt);
    pursuit.tick(dt);
    now += dt*1000;
    for (const bee of bees) {
      bee.cooldown = Math.max(0,bee.cooldown-dt);
      if (resting(bee)) {
        const hitter = bears.find(b => b.chasing && !b.stun && near(bee,b,1.1));
        if (hitter) disturb(bee,hitter.id);
      }
      if (!bee.active) continue;
      const target = bee.swarm.targetId === "player" ? state : bears.find(b => b.id === bee.swarm.targetId);
      bee.swarm = stepHive(bee.swarm,{type:"tick", now, targetPosition:target && [target.x,target.y,0]});
      if (bee.swarm.mode === "swarm") {
        const travel = Math.min(1,dt*6.8/Math.max(.01,d2(bee,target)));
        bee.x += (target.x-bee.x)*travel;
        bee.y += (target.y-bee.y)*travel;
        if (!near(bee,target,.6)) continue;
        cue("sting",target===state);
        if (target === state) {
          state.hp--; say("被蜜蜂蜇了");
          if (!state.hp) homeReset("被蜂群赶回家");
        } else {
          pursuit.beeDistraction(target,3);
          say("护林熊撞到蜂窝了，快跑！");
        }
      }
      bee.active=false; bee.swarm={mode:"home"}; bee.cooldown=4;
      [bee.x,bee.y]=bee.home;
    }
    pursuit.status();
    const mode=state.driving?"drive":state.chase?"chase":"walk";
    if(cameraMode!==mode){manualView=null;cameraMode=mode}
    if(controls.camera)manualView=!state.thirdPerson;
    state.thirdPerson=manualView??(mode!=="walk");
    for(const key of ["dodge","dodgeReady","denimReady","toolTime"])state[key]=Math.max(0,state[key]-dt);
    state.repelTime=Math.max(0,state.repelTime-dt);
    state.wading=state.driving?0:waterDepth(layout,state.x,state.y);
    actCooldown = Math.max(0, actCooldown - dt);
    toastTime -= dt; if (toastTime <= 0) state.toast = "";
    updateTarget();
    locate(dt,controls.locate);
    return state;
  };
  updateTarget();
  return { state, step, canWalk, ground: (x, y) => surface(x, y).height, surface };
}
