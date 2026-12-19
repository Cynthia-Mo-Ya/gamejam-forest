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
    air:0, vertical:0, running:false, beacon:null, blocked:0,
    action:"", hint:"WASD 移动 · 拖动鼠标转身 · Shift 跑 · 空格跳", toast:"", swing: 0, swingTree: -1, strikeYaw:null,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  let toastTime = 0, actCooldown = 0, attackCooldown = 0;

  const say = (text, seconds = 2.2) => { state.toast = text; toastTime = seconds; };
  const homeReset = (why = "被熊撞回家") => {
    cue(why==="回到木屋"?"home":"caught");
    state.wading=state.repelTime=state.air=state.vertical=state.blocked=0;
    state.running=false;state.beacon=null;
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
    if(state.carrying){cue("deny");say("先装车或放下木材");return}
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
    state.carrying=null;cue("drop");say("木头已放下，靠近可以捡回");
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
    if(!targets.length){say("等熊靠近再用牛仔招式",1);return}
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
  function handleWood(){
    if(state.driving){say("先停稳下车，再搬木头");return}
    const drop=nearest(state.drops,2.2);
    if(!state.driving&&!state.carrying&&drop){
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
      state.air=state.vertical=state.blocked=0;state.running=false;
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
  // Targets are places, never the lane sample used by the driving simulation.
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
      if(t)go(t,tree?tree.wood.name+" · "+tree.hits+"/3":"砍一棵树",1);
      else go(nodes.H,"回木屋",6);
    }
    s.woodAction=drop?"捡木":canLoad?"装车":"";
    s.tradeAction=atMill&&loaded?"交货":shop?"进店":"";
    s.boardAction=s.driving?"下车":boardable?"上车":"";
    s.action=s.tradeAction||s.woodAction||s.boardAction||"";
    s.hint=s.windup>0?(s.driving?"熊要扑车！转弯加速或按 F 反击":"熊要扑了！F 反击 · Q 弹开"):
      s.blocked>.64?(s.driving?"S 倒车 · A / D 调整车头":"换个方向绕开 · 空格跳过矮障碍"):
      atMill&&loaded?"B 交货，领取金币和奖券":
      s.chase&&s.danger<=equipment[s.axe].range?"F 工具反击 · Q 牛仔招式":
      drop?"E 捡回木头":
      shop?"B 进入"+nodes[shop].name+"选购":
      canLoad?"E 装车 · G 放下木头":
      s.carrying&&s.cargo.length>=s.capacity?"车已装满 · G 放下木头再上车":
      s.carrying?"扛到车旁按 E 装车 · G 放下木头":
      s.driving&&roads.safe(s)?"靠边停车 · V 下车 · 到店门按 B":
      s.driving&&loaded?(s.x<east?"北货桥或南浅滩过河 · 中吊桥只通人":"看「上山」路牌 · 到木棚前圆台交货"):
      s.driving?"W 加速 · S 倒车 · A / D 转向 · 停稳按 V 下车":
      boardable&&loaded?"V 上车运木 · W 起步":
      s.chase?"Shift 跑开，绕树躲藏 · 熊靠近时按 F":
      hive?"击中蜂窝会招蜂 · 也能引熊撞蜂窝":
      tree?"左键或 F 砍树 · 停一下能降噪":
      boardable?"V 上车 · 林里用 F 砍树":
      s.wading>0?"涉水会减速 · 走向岸边":
      roads.safe(s)?"B 到店选购 · R 回木屋":
      s.x<27?"WASD 移动 · 拖动鼠标转身 · Shift 跑 · 空格跳":
      "到树干旁按 F 挥三下 · 树倒自动扛木";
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
    const {roars,snorts,impacts}=state;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .12);
    if(controls.reset){
      homeReset("回到木屋");
      if(!state.cargo.length)Object.assign(state.truck,{x:39,y:84,yaw:0});
      updateTarget();return state;
    }
    const beforeX=state.x,beforeY=state.y;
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
      if(controls.jump&&state.air<=0)state.vertical=state.carrying?6.65:7.65;
      const vz=state.vertical;
      state.air=Math.max(0,state.air+(vz-11*dt)*dt);
      state.vertical=state.air>0?vz-22*dt:0;
      state.running=!!controls.run&&mag>.1;
      const stride=(state.carrying?3.8:5)*(state.running?1.6:1);
      const amount=Math.min(1,mag)*stride*(1-.38*waterDepth(layout,state.x,state.y))*dt;
      if(mag||vz)walk(state,amount,state.yaw+Math.atan2(right,forward));
    }
    state.blocked=Math.abs(controls.forward||0)+Math.abs(controls.right||0)>.4&&
      Math.hypot(state.x-beforeX,state.y-beforeY)<dt*.45?state.blocked+dt:0;
    if(controls.drop)dropWood();
    else if(controls.strike&&attackCooldown<=0){useTool();attackCooldown=.23}
    else if(controls.attack&&attackCooldown<=0){attack();attackCooldown=.18}
    else if(actCooldown<=0&&(controls.wood||controls.board||controls.trade)){
      if(controls.wood)handleWood();
      else if(controls.board)board();
      else trade();
      actCooldown=.14;
    }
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
    locate(dt,controls.locate);
    return state;
  };
  updateTarget();
  return { state, step, canWalk, ground: (x, y) => surface(x, y).height, surface };
}
