import {collisionMap} from './collision.js';
import {rooms,waterDepth} from './travel.js';
import { elevation } from "./mountain.js";
import { freight } from "./routes.js";
import { createPursuit, equipment } from "./pursuit.js";
import { sellLog, vehicleHandling, stepHive } from "../scene/logic/timber.mjs";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (a, b, r) => d2(a, b) <= r;
const timber = {
  birch:{name:"白桦",value:10,noise:.36},oak:{name:"橡树",value:12,noise:.44},
  pine:{name:"云杉",value:14,noise:.52},maple:{name:"红枫",value:18,noise:.69}
};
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
    truck: { x: 39, y: 84, yaw: 0, speed: 0 }, cargo: [], capacity: 3,
    carrying: null, trees, bears, bees, drops: [], chase: false, noise: 0, repelTime:0, wading:0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    action: "", hint: "去白桦林 · 靠近树干按 E 三次", toast: "从木屋出发", swing: 0, swingTree: -1, strikeYaw:null,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  let toastTime = 0, actCooldown = 0, attackCooldown = 0;

  const say = (text, seconds = 2.2) => { state.toast = text; toastTime = seconds; };
  const homeReset = (why = "被熊撞回家") => {
    cue(why==="回到木屋"?"home":"caught");
    state.wading=state.repelTime=0;
    if (state.carrying) state.drops.push({ x: state.x, y: state.y, ...state.carrying });
    state.carrying = null; state.driving = false; state.truck.speed = 0;
    state.x = home.x; state.y = home.y; state.yaw=home.yaw; state.pitch=state.noise=state.quiet=state.swing=0;
    state.hp=3; state.lastAlertTree=-1; state.strikeYaw=null; state.engineAlert=false;
    pursuit.reset();

    say(why);
  };
  const houses=rooms(layout);
  const roads=freight(layout);
  const east=Math.max(...(layout.river_axis??[[131]]).map(p=>p[0]))+7;
  const {walk,drive,canDrive,canStand,truckAccess,obstructed,bearBlocked}=collisionMap(layout,trees,state);
  const canWalk=(x,y)=>state.driving?canDrive(x,y,state.truck.yaw):canStand(x,y);
  const atTruck=(r)=>near(state,state.truck,r)&&truckAccess(state.x,state.y);
  const shopAtPlayer=()=>{
    if(state.driving)return;
    const inside=houses.find(h=>h.contains(state.x,state.y));
    if(inside)return inside.id==='H'?undefined:inside.id;
    if(atTruck(3.1))return;
    return ['L','Y','I','V','Z'].find(k=>nodes[k]&&near(state,nodes[k],6.4));
  };
  const pursuit=createPursuit(state,bearBlocked,say,homeReset,roads.safe,cue);
  const surface = (x, y) => ({
    height: elevation(x,y)+(x >= 60 && x <= 90 && y < 100 ? .75 : 0) + (x >= 99 && x <= 125 && y < 101 ? .45 : 0),
    hazard: (x >= 68 && x <= 84 && y >=94 && y < 99) || (x >= 111 && x <= 117 && y >= 97 && y < 101),
  });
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
  const swing = () => {
    state.swing=.32; state.swingTree=-1; state.strikeYaw=null;
  };
  const cutTree = () => {
    if(state.driving||state.swing>.155)return;
    if(state.carrying){cue("deny");say("先装车或按 G 放下木材");return}
    swing();
    const {tree,hive}=focus();
    if(hive){
      disturb(hive,"player"); say("蜂窝被击中，蜜蜂只追你"); return;
    }
    if(!tree){cue("swipe");say("靠近任意一棵树，朝树干挥工具");return}
    state.swingTree=tree.index;
    const damage=Math.min(3-tree.hits,state.axe+(state.pet==="beaver"?1:0));
    tree.hits+=damage;
    cue("chop",{tool:state.axe,last:tree.hits===3,kind:tree.kind});
    // A pause allows quiet harvesting. Rapid strikes and valuable timber
    // bring the warning forward, even with a one-hit tool.
    state.quiet=0;
    state.noise=Math.min(1,state.noise+tree.wood.noise*damage*(state.pet==="cat"?.52:1));
    let warning=false;
    if(state.noise>=1 && (state.lastAlertTree!==tree.index||!state.chase)){
      state.lastAlertTree=tree.index;
      warning=pursuit.alarm();
    }
    if(tree.hits<3){
      if(!warning)say(tree.wood.name+"  "+tree.hits+"/3"+(state.noise>.6?" · 停手能降噪":""));
      return;
    }
    tree.cut=true;
    state.carrying={integrity:100,basePrice:tree.wood.value,kind:tree.kind};
    if(!warning)say("已扛起"+tree.wood.name+" · 完整售价 "+tree.wood.value+" 金币");
  };
  const dropWood=()=>{
    if(!state.carrying||state.driving)return;
    const x=state.x+1.1*Math.cos(state.yaw),y=state.y+1.1*Math.sin(state.yaw);
    const pos=!canStand(x,y)||obstructed(state,{x,y})?{x:state.x,y:state.y}:{x,y};
    state.drops.push({...pos,...state.carrying});
    state.carrying=null;cue("drop");say("木头已放下，可以跑快点了 · E 捡回");
  };
  const useTool=()=>{
    if(state.swing>.155)return;
    if(state.driving){
      if(!state.chase)return;
      if(pursuit.strike())state.swing=.32;
      else say("等熊贴近车尾再挥击",1);
      return;
    }
    if(state.chase){
      swing();
      if(pursuit.strike())return;
      if(state.carrying){cue("swipe");say("熊靠近时再挥击");return}
      state.swing=0;
    }
    cutTree();
  };
  const attack = () => {
    const mode=state.jeans;
    const range=[0,3.1,2.7,4.5,6][mode];
    const targets=bears.filter(b=>b.visible&&b.chasing&&near(state,b,range)&&!obstructed(state,b))
      .sort((a,b)=>d2(a,state)-d2(b,state));
    if(!targets.length){if(!state.chase)cutTree();return}
    state.repelTime=.72;cue("repel",mode);
    if(mode<=2)targets.length=1;
    for(const bear of targets)pursuit.repel(bear,[0,4,.25,3.2,2][mode],[0,1.25,3.4,1.7,2.2][mode]);
    say(["","把熊弹开了","夹住了熊，趁机快跑","回旋扫开周围的熊","臭气赶走了追兵"][mode]);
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
    state.hint = "去工具铺升级，或回林里继续砍";
    say("整单交货  +"+paid+" 金币   +1 奖券");
  };
  const interact = () => {
    const truck = state.truck;
    const drop=nearest(state.drops,2.2);
    if(!state.driving&&!state.carrying&&drop){
      const {x,y,...wood}=drop;
      state.carrying=wood;cue("pickup"); state.drops.splice(state.drops.indexOf(drop),1);
      say("捡回木材 · 完整度 "+wood.integrity+"%");return;
    }
    if (state.carrying && atTruck(3.1) && state.cargo.length < state.capacity) { state.cargo.push(state.carrying);cue("load"); state.carrying = null; say("木头装上车了"); return; }
    if (nodes.T && near(state, nodes.T, 6.2) && (state.cargo.length || state.carrying)) { sell(); return; }
    const node=shopAtPlayer();
    if(node){
      state.shop = node; state.lastShop=node; say(`打开${nodes[node].name ?? node}`); return;
    }
    if(!state.driving&&!state.carrying&&!atTruck(3.1)){
      const {tree,hive}=focus();
      if(tree||hive){cutTree();return}
    }
    if (!state.driving && atTruck(3.1)) {
      cue("board",state.ride);
      state.driving = true; state.engineAlert = true; state.yaw=truck.yaw;state.pitch=0; state.x = truck.x; state.y = truck.y;
      if(!state.cargo.length || !pursuit.alarm(true))say(state.chase?"冲到山腰收木场甩掉追兵！":"上车了 · 贴缓坡运木更稳");
      return;
    }
    if(state.driving&&Math.abs(state.truck.speed)>=.4){cue("deny");say("松开油门，停稳后下车");return}
    if (state.driving && Math.abs(state.truck.speed) < .4) {
      for(const a of [Math.PI/2,-Math.PI/2,.94,-.94,2.18,-2.18,0,Math.PI]){
        const x=truck.x+2.3*Math.cos(a+truck.yaw),y=truck.y+2.3*Math.sin(a+truck.yaw);
        if(canStand(x,y)&&truckAccess(x,y)){
          cue("leave",state.ride);state.driving=false;state.x=x;state.y=y;say("下车了");return;
        }
      }
      cue("deny"); say("车边太挤，挪一下车再下车");
    }else cue("deny");
  };
  const updateTarget = () => {
    const {tree,hive}=focus();
    const t=tree||nearest(trees,999,b=>!b.cut&&(state.x>28||b.grove==="A"))||nearest(trees,999,b=>!b.cut);
    const loaded=state.carrying||state.cargo.length;
    const drop=nearest(state.drops,2.2);
    const shop=shopAtPlayer();
    const nearby=atTruck(3.1), atMarket=nodes.T&&near(state,nodes.T,6.2);
    const go=(p,label)=>{if(p)state.target={x:p.x,y:p.y,label,remaining:p.remaining}};
    if(state.carrying&&!state.driving&&!state.cargo.length&&state.x>112&&!nearby&&roads.walking(state)){
      const target=roads.walking(state);
      go(target,target.label);
    }else if(state.carrying&&!state.driving&&state.cargo.length<state.capacity)go(state.truck,'把木材装上车');
    else if(state.cargo.length&&!state.driving)go(state.truck,'出发运木');
    else if(loaded&&state.driving){
      const target=roads.guide(state);
      if(target)go(target,target.label);
      else go(nodes.T,'收木场交货');
    }else if(drop)go(drop,'捡回木材');
    else if(roads.safe(state)&&!loaded){
      const target=roads.stores(state);
      go(target,target?.label);
    }else if(state.driving&&state.x>east){
      const target=roads.guide(state);go(target,target?.label);
    }else if(state.trips&&state.x>east&&!tree)go(nodes.H,'逛商店或回家');
    else if(t)go(t,tree?tree.wood.name+" · "+tree.hits+"/3":"砍一棵树");
    else go(nodes.H,"回木屋");
    state.action=drop&&!state.carrying&&!state.driving?'捡木':
      state.carrying&&nearby&&state.cargo.length<state.capacity?'装车':atMarket&&loaded?'交货':
      shop?'进店':state.driving?'下车':nearby?'上车':
      hive&&!state.carrying?'打蜂窝':tree&&!state.carrying?'砍树':'交互';
    state.hint=state.windup>0&&state.driving?'熊要扑车！加速转弯或按 F 反击':
      state.windup>0&&!state.driving?'熊要扑了！F 挥工具反击 · 空格弹开':
      state.driving&&state.chase?'沿反光桩上山 · 到山腰收木场甩掉熊':
      state.chase&&state.danger<=equipment[state.axe].range?'按 F 用'+equipment[state.axe].name+'反击 · 空格弹熊':
      state.chase?'绕树躲藏 · 熊靠近时按 F 挥击':
      state.action==='捡木'?'E 捡回木材 · F 继续砍树':
      state.action==='打蜂窝'?'打蜂窝会招蜂 · 把熊引来撞窝也行':
      state.action==='进店'?'E 进入'+nodes[shop].name:
      state.wading>0?'涉水中 · 走到对岸即可上岸':
      state.action==='交货'?'按 E 交货，领取金币和奖券':
      state.driving?'前进加速 · 左右转向 · 停车按 E 下车':
      state.carrying?'E 装车 · G 放下木材 · 也能直接扛到镇上':
      nearby?'按 E 上车 · 南浅滩和北桥通车':
      roads.safe(state)?'沿盘山路逛店 · R 回木屋':
      state.x<27?'从前门出发，到林口找金色标记':'E 砍树 · 左键或 F 挥工具 · 空格弹熊';
  };
  const step = (dt, controls = {}) => {
    const {roars,snorts,impacts}=state;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .12);
    if(controls.reset){
      homeReset("回到木屋");
      if(!state.cargo.length)Object.assign(state.truck,{x:39,y:84,yaw:0});
      updateTarget();return state;
    }
    state.yaw += Number(controls.turn) || 0;
    state.pitch = clamp(state.pitch + (Number(controls.pitch) || 0), -.75, .75);
    if (state.driving) {
      const handling = vehicleHandling(state.cargo.length, Math.abs(state.truck.speed),{
        emptyTopSpeed:[0,6,8,10,9,13,15][state.ride], maxLoad: state.capacity,
      });
      if (!state.engineAlert) {
        if(state.cargo.length)pursuit.alarm(true);
        state.engineAlert = true;
      }
      const throttle=clamp(Number(controls.forward)||0,-1,1);
      const offRoad=roads.guide(state)?.off;
      const {x,y,yaw}=state.truck;
      const grade=elevation(x+Math.cos(yaw),y+Math.sin(yaw))-elevation(x,y);
      const hillFactor=clamp(1-grade*(.38+.11*state.cargo.length),.76,1.09);
      const desired=throttle*(throttle<0?4:handling.topSpeed*(offRoad?.42:1)*hillFactor);
      const brake=Math.abs(desired)<Math.abs(state.truck.speed)||state.truck.speed*desired<0;
      const limit=dt*(brake?15/(1+.18*state.cargo.length):handling.launch);
      state.truck.speed+=clamp(desired-state.truck.speed,-limit,limit);
      const steering=(Number(controls.turn) || 0) * .7 + (Number(controls.right) || 0) * 1.45 * dt;
      const old = { x: state.truck.x, y: state.truck.y };
      const rough = surface(state.truck.x, state.truck.y);
      const hitWall=!drive(state.truck.speed*dt,steering);
      state.yaw=state.truck.yaw;
      const speed=Math.abs(state.truck.speed);
      if(hitWall){cue("impact",speed);state.truck.speed*=-.1}
      if((hitWall&&speed>3||rough.hazard&&speed>5.2)&&state.cargo.length&&!(state.shock>0)){
        if(!hitWall)cue("jolt");
        state.shock=1.6;
        const guarded=state.belt>0||state.pet==='raccoon';
        if(state.belt>0)state.belt--;
        for(const log of state.cargo)log.integrity=Math.max(0,log.integrity-(guarded?2:Math.round(speed*1.7)));
        if(speed>8&&!guarded&&(hitWall||state.cargo.at(-1).integrity<=65)){cue("drop");state.drops.push({...old,...state.cargo.pop()});say('冲击太大！停车捡回木头')}
        else say(guarded?'护住了木头':'颠簸损坏了木料，试试减速');
      }
      state.shock=Math.max(0,(state.shock||0)-dt);
      state.x = state.truck.x; state.y = state.truck.y;
    } else {
      const forward = Number(controls.forward) || 0, right = Number(controls.right) || 0;
      const mag = Math.hypot(forward, right);
      if (mag) { const angle = state.yaw + Math.atan2(right, forward); walk(state, Math.min(1,mag)*(state.carrying?3.8:5)*(1-.38*waterDepth(layout,state.x,state.y))*dt, angle); }
    }
    if(controls.drop)dropWood();
    else if(controls.strike&&attackCooldown<=0){useTool();attackCooldown=.23}
    else if(controls.act&&actCooldown<=0){interact();actCooldown=.16}
    else if(controls.attack&&attackCooldown<=0){attack();attackCooldown=.18}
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
          pursuit.repel(target,0,3);
          say("护林熊撞到蜂窝了，快跑！");
        }
      }
      bee.active=false; bee.swarm={mode:"home"}; bee.cooldown=4;
      [bee.x,bee.y]=bee.home;
    }
    pursuit.status();
    if(state.roars>roars){
      const b=nearest(bears,Infinity,b=>b.visible&&b.chasing);
      if(b)cue("alert",{driving:state.driving,pan:.78*Math.sin(Math.atan2(b.y-state.y,b.x-state.x)-state.yaw)});
    }
    if(state.snorts>snorts)cue("windup");
    if(state.impacts>impacts){
      cue("counter",state.axe);
      state.repelTime=.72;
    }
    state.repelTime=Math.max(0,state.repelTime-dt);
    state.wading=state.driving?0:waterDepth(layout,state.x,state.y);
    state.quiet+=dt;
    if(state.quiet>1.6)state.noise=Math.max(0,state.noise-dt*.22);
    actCooldown = Math.max(0, actCooldown - dt); attackCooldown = Math.max(0, attackCooldown - dt);
    state.swing = Math.max(0, state.swing - dt); toastTime -= dt; if (toastTime <= 0) state.toast = "";
    updateTarget();
    return state;
  };
  return { state, step, canWalk, ground: (x, y) => surface(x, y).height, surface };
}
