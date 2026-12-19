import {damageByTool,timber,lockRange,strokes,isSaw,sawHoldTime,sawReleaseTime} from './harvest.js';
import {logPhysics} from './log-physics.js';
import {gates} from './tailgate.js';
import {rides} from './fleet.js';
import {collisionMap} from './collision.js';
import {rooms,waterDepth,surface as groundAt} from './travel.js';
import { elevation } from "./mountain.js";
import { freight } from "./routes.js";
import { createPursuit, equipment } from "./pursuit.js";
import {glove,snapTrees} from "./snap.js";
import { sellLog, vehicleHandling, stepHive } from "../scene/logic/timber.mjs";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (a, b, r) => d2(a, b) <= r;

const HIVE_HOSTS = [15, 19, 88, 92, 201, 244];

/** A deliberately small, renderer-agnostic first playable simulation. */
export function createSim(layout,cue=()=>{}) {
  const nodes = layout.nodes ?? {};
  const home = { x: 18, y: 97, yaw:Math.atan2(-2,9) };
  const trees = (layout.trees ?? []).map((tree,index)=>{
    const kind=tree.kind??({A:"birch",B:"pine",C:"maple"}[tree.grove]||"oak");
    return {...tree,kind,index,cut:false,hits:0,marks:[],fall:null,wood:timber[kind]||timber.oak};
  });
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
    lockedTree:-1,aimPoint:null,swingPoint:null,approach:null,autoMoving:false,stroke:null,sawHold:null,toolIdle:0,
    characterColor: 0xffde34, snapTime:0, snapCooldown:0,
    thirdPerson:false,axe: 0, punchSide: -1, jeans: 1, pet: "", ride: 5, belt: 0, shop: "", driving: false, engineAlert: false,
    owned:{L:[0],I:[1],Y:[]},
    truck: { x: 39, y: 84, yaw: 0, speed: 0, tailgate: 0 }, cargo: [], capacity: rides[5].capacity, loading:false,
    carrying: null, trees, bears, bees, drops: [], chase: false, noise: 0, repelTime:0, wading:0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    air:0, vertical:0, running:false, beacon:null, blocked:0,
    action:"", hint:"WASD 移动 · 拖动鼠标转身 · Shift 跑 · 空格跳", toast:"", swing: 0, swingTree: -1, strikeYaw:null,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  let manualView=null,wasChasing=false,lastTool=state.axe;
  let toastTime = 0, actCooldown = 0, attackCooldown = 0;
  let snapTargets=[];

  const say = (text, seconds = 2.2) => { state.toast = text; toastTime = seconds; };
  const homeReset = (why = "被熊撞回家") => {
    cue(why==="回到木屋"?"home":"caught");
    state.wading=state.repelTime=state.air=state.vertical=state.blocked=0;
    state.running=false;state.beacon=null;
    state.snapTime=0;snapTargets=[];
    state.lockedTree=-1;state.aimPoint=state.swingPoint=null;state.approach=state.stroke=state.sawHold=null;state.autoMoving=false;state.toolIdle=0;
    physics.release();
    state.truck.tailgate=0;
    state.carrying = null; state.driving = false; state.truck.speed = 0;
    state.x = home.x; state.y = home.y; state.yaw=home.yaw; state.pitch=state.noise=state.quiet=state.swing=0;
    state.thirdPerson=false;manualView=null;
    state.hp=3; state.lastAlertTree=-1; state.strikeYaw=null; state.engineAlert=false;
    pursuit.reset();

    say(why);
  };
  const houses=rooms(layout);
  const roads=freight(layout);
  const east=Math.max(...(layout.river_axis??[[131]]).map(p=>p[0]))+7;
  const {obstacles,walk,drive,canDrive,canStand,canStrikeTree,truckAccess,nearTruck:atTruck,obstructed,bearBlocked}=collisionMap(layout,trees,state);
  const physics=logPhysics(layout,state,obstacles,cue);
  const canWalk=(x,y)=>state.driving?canDrive(x,y,state.truck.yaw):canStand(x,y);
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
    const active=trees[state.approach?.hit.index??state.stroke?.hit?.index??state.lockedTree];
    if(active&&!active.cut&&near(state,active,lockRange))return {tree:active};
    const tree=aimAt(trees,2.45,t=>!t.cut);
    const hive=aimAt(bees,2.25,resting);
    return hive.score<tree.score ? {hive:hive.target} : {tree:tree.target};
  };
  const swing = (tree=null,hit=null) => {
    const tool=state.axe,profile=strokes[tool];
    if(!tool)state.punchSide*=-1;
    state.swing=profile?.duration??.32;
    state.swingTree=tree?.index??-1;state.strikeYaw=null;
    state.swingPoint=hit?.point??null;
    state.stroke=profile?{tool,hit,treeIndex:state.swingTree,landed:false,...profile}:null;
    if(profile)cue('toolWindup',tool);
  };
  function applyHit(tree,hit){
    state.swingTree=tree.index;
    const damage=Math.min(tree.wood.hp-tree.hits,damageByTool[state.axe]+(state.pet==="beaver"?1:0));
    if(hit){
      const {x,y,z}=hit;
      const previous=tree.marks.findIndex(p=>Math.hypot(p.x-x,p.y-y,p.z-z)<.055);
      const prior=previous<0?0:tree.marks.splice(previous,1)[0].damage;
      tree.marks.push({x,y,z,damage:damage+prior});
      if(tree.marks.length>12)tree.marks.shift();
    }
    tree.hits+=damage;
    cue("chop",{tool:state.axe,last:tree.hits===tree.wood.hp,kind:tree.kind});
    // A pause allows quiet harvesting. Rapid strikes and valuable timber
    // bring the warning forward, even with a one-hit tool.
    state.quiet=0;
    state.noise=Math.min(1,state.noise+tree.wood.noise*3*damage/tree.wood.hp*(state.pet==="cat"?.52:1));
    let warning=false;
    if(state.noise>=1 && (state.lastAlertTree!==tree.index||!state.chase)){
      state.lastAlertTree=tree.index;
      warning=pursuit.alarm();
    }
    if(tree.hits<tree.wood.hp){
      if(!warning)say(tree.wood.name+" · 耐久 "+(tree.wood.hp-tree.hits)+"/"+tree.wood.hp+(state.noise>.6?" · 停手能降噪":""));
      return;
    }
    physics.fell(tree);
    if(!warning)say(tree.wood.name+"倒下了 · 靠近原木按 E 抬起");
  };
  function strikeTree(tree,hit){
    state.approach=null;
    if(hit&&!canStrikeTree(tree,hit.point)){
      state.lockedTree=-1;say("有障碍挡住了树干",1);return;
    }
    swing(tree,hit);
    if(!state.stroke)applyHit(tree,hit);
    attackCooldown=state.stroke?.duration??.23;
  }
  // Test the entire straight approach at walking width. Never route a
  // player around an obstacle, through a truck or across another trunk.
  function clearApproach(tree,distance){
    const dx=tree.x-state.x,dy=tree.y-state.y;
    const length=Math.hypot(dx,dy);
    if(length<.001)return false;
    const travel=length-distance;
    for(let n=Math.ceil(travel/.16);n>0;n--){
      const k=Math.min(travel,n*.16)/length;
      if(!canStand(state.x+dx*k,state.y+dy*k))return false;
    }
    return true;
  }
  function workDistance(tree){
    return tree.wood.radius*(tree.scale||1)+(strokes[state.axe]?.reach??.86);
  }
  function beginCut(hit,manual){
    if(state.carrying){cue("deny");say("先装车或放下木材");return}
    const target=focus();
    let tree=hit===undefined?target.tree:hit&&trees[hit.index];
    if(hit===undefined&&!tree&&!target.hive){
      // Direction-only input has no camera ray. Extend its reach only
      // for a trunk crossing the player's line of sight.
      const c=Math.cos(state.yaw),v=Math.sin(state.yaw);
      tree=nearest(trees,lockRange,t=>{
        const x=t.x-state.x,y=t.y-state.y;
        return !t.cut&&x*c+y*v>0&&Math.abs(x*v-y*c)<t.wood.radius*(t.scale||1)+.12;
      });
    }
    if(!tree&&target.hive){
      swing();disturb(target.hive,"player");say("蜂窝被击中，蜜蜂只追你");return;
    }
    if(!tree||tree.cut||!near(state,tree,lockRange)){
      swing();if(!state.stroke)cue("swipe");say("对准树干，在 "+lockRange+" 米内出手",.8);return;
    }
    const distance=workDistance(tree);
    const range=d2(state,tree);
    // A precise aim carries a point on the bark. For direction-only input
    // the ordinary unassisted melee range still applies.
    const reach=hit?distance:2.45;
    // Close hits bend the elbows in the pose solver, without moving the player.
    if(range>reach+.04){
      if(manual||state.air){say("停下并对准树干，自动靠近",.8);return}
      if(!clearApproach(tree,distance)){
        state.lockedTree=-1;say("前面有障碍，换个角度再砍",1);return;
      }
      state.approach={tool:state.axe,hit:hit??{index:tree.index},distance,stuck:0};
      return;
    }

    strikeTree(tree,hit);
  }
  function advance(dt){
    const task=state.approach,tree=trees[task.hit.index];
    const yaw=Math.atan2(tree.y-state.y,tree.x-state.x);
    const angle=yaw-state.yaw;
    state.yaw+=clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-dt*5,dt*5);
    const before=d2(state,tree);
    // Clamp the last stride even if contact or another input closed the gap.
    const step=4.9*dt*(1-.38*waterDepth(layout,state.x,state.y));
    if(before>task.distance)walk(state,Math.min(before-task.distance,step),yaw);
    const after=d2(state,tree);
    state.autoMoving=before-after>.001;
    if(task.hit.point&&!state.thirdPerson){
      const height=task.hit.point.y-groundAt(layout,state.x,state.y)-1.31;
      const pitch=Math.atan2(height,Math.max(.5,after-tree.wood.radius*(tree.scale||1)));
      state.pitch+=clamp(clamp(pitch,-1.05,.74)-state.pitch,-dt*2.6,dt*2.6);
    }
    task.stuck=state.autoMoving?0:task.stuck+dt;
    if(task.stuck>.17){
      state.approach=null;say("有障碍，换个角度再砍",1);return;
    }
    if(after<=task.distance+.04)strikeTree(tree,task.hit.x==null?null:task.hit);
  }
  function stopSaw(){
    const stroke=state.stroke;
    if(!stroke?.saw||stroke.ending)return;
    stroke.ending=true;
    stroke.frozen=stroke.landed?stroke.contact:1-state.swing/stroke.duration;
    state.swing=sawReleaseTime;
    attackCooldown=Math.min(attackCooldown,sawReleaseTime);
  }
  // A press owns one tree and one contact point. Finishing a trunk never
  // transfers a running saw to the next trunk behind it.
  function sawTrigger(dt,controls,interrupt){
    const held=controls.holding??controls.strike;
    if(!held||!isSaw(state.axe)||state.sawHold?.tool!==state.axe){
      state.sawHold=null;
    }
    if(held&&isSaw(state.axe)){
      state.sawHold??={tool:state.axe,hit:controls.hit,age:0,started:false};
      state.sawHold.age+=dt;
      if(interrupt)state.sawHold.started=true;
    }
    if(!state.sawHold||interrupt){
      if(isSaw(state.approach?.tool))state.approach=null;
      stopSaw();
    }
    return state.sawHold&&!state.sawHold.started&&state.sawHold.age>=sawHoldTime;
  }
  function updateStroke(dt){
    const stroke=state.stroke;
    if(!stroke)return;
    if(!state.swing||state.axe!==stroke.tool||state.driving||state.carrying||state.repelTime>0){
      state.stroke=null;return;
    }
    if(stroke.ending)return;
    const contactTime=stroke.duration*(1-stroke.contact);
    if(stroke.landed){
      if(!stroke.saw)return;
      stroke.cutTime+=dt;
      state.swing=contactTime+dt;
      if(stroke.cutTime<stroke.nextHit)return;
      stroke.nextHit+=stroke.duration;
    }else{
      if(state.swing-dt>contactTime)return;
      stroke.landed=true;
      if(stroke.saw){
        stroke.cutTime=contactTime-(state.swing-dt);
        stroke.nextHit=stroke.duration;
        state.swing=contactTime+dt;
      }
    }
    const tree=trees[stroke.treeIndex];
    if(!tree||tree.cut||!near(state,tree,2.45)||stroke.hit&&!canStrikeTree(tree,stroke.hit.point)){
      stopSaw();return;
    }
    applyHit(tree,stroke.hit);
    if(tree.cut)stopSaw();
  }
  const dropWood=()=>{
    if(!state.carrying||state.driving)return;
    physics.release();cue("drop");state.toast="";
  };
  function startSnap(){
    if(state.snapCooldown>0){
      say("响指冷却中 · "+Math.ceil(state.snapCooldown)+" 秒",.9);
      return;
    }
    const counter=state.chase&&pursuit.strike();
    if(!counter&&state.driving)return;
    if(!counter&&state.carrying){say("先装车或放下木材");return}
    snapTargets=state.driving||state.carrying?[]:snapTrees(trees,state);
    if(!snapTargets.length&&!counter){say(glove.radius+" 米内没有可伐的树");return}
    if(!counter)state.strikeYaw=null;
    state.swingTree=-1;
    state.snapTime=state.swing=glove.duration;
    state.snapCooldown=glove.cooldown;
  }
  function releaseSnap(){
    const total=snapTargets.length;
    cue("snap",total);
    if(!total)return;
    for(const tree of snapTargets)physics.fell(tree);
    state.quiet=0;state.noise=1;
    state.lastAlertTree=snapTargets[0].index;
    snapTargets=[];
    const warning=pursuit.alarm();
    say("响指震倒 "+total+" 棵树 · "+(warning?"护林熊正在赶来":"等木头落地后按 E 抬起"));
  }
  const useTool=(hit,manual)=>{
    if(state.swing>.155)return;
    if(state.axe===glove.level){startSnap();return}
    if(state.driving){
      if(!state.chase)return;
      if(pursuit.strike())state.swing=.32;
      else say("等熊贴近车尾再挥击",1);
      return;
    }
    if(state.chase){
      if(pursuit.strike()){state.swing=.32;state.swingTree=-1;return}
      if(state.carrying){swing();cue("swipe");say("熊靠近时再挥击");return}
    }
    beginCut(hit,manual);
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
    state.cargo = []; state.carrying = null; state.loading=false; state.tickets += 1;
    state.hint = "去工具铺升级，或回林里继续砍";
    say("整单交货  +"+paid+" 金币   +1 奖券");
  };
  function reachableLog(){
    let best=null,score=Infinity;
    for(const log of [...state.drops,...state.cargo]){
      if(log.falling||!log.axis)continue;
      const {x,y,axis}=log,dx=state.x-x,dy=state.y-y;
      const u=clamp(dx*axis.x+dy*axis.z,-1.2,1.2);
      const p={x:x+u*axis.x,y:y+u*axis.z};
      const distance=d2(state,p);
      if(distance>2.35||obstructed(state,p))continue;
      const facing=(dx*Math.cos(state.yaw)+dy*Math.sin(state.yaw))/Math.max(.01,Math.hypot(dx,dy));
      const value=distance+1.35*(1+facing);
      if(value<score){score=value;best=log}
    }
    return best;
  }
  function handleWood(){
    if(state.driving){say("先停稳下车，再搬木头");return}
    if(state.carrying){
      if(!state.loading&&!physics.load())dropWood();
      return;
    }
    const log=reachableLog();
    if(log&&physics.pick(log)){
      cue("pickup");state.toast="";return;
    }
    say("等木头落地，靠近后按 E 抬起");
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
          cue("leave",state.ride);state.driving=false;state.x=x;state.y=y;truck.speed=0;say("下车了");return;
        }
      }
      cue("deny"); say("车边太挤，挪一下车再下车");
    }else cue("deny");
  };
  // Targets are places, never the lane sample used by the driving simulation.
  function updateTarget(){
    const s=state, {tree,hive}=focus(),nearby=atTruck(3.4);
    const loaded=!!(s.carrying||s.cargo.length),atMill=nodes.T&&near(s,nodes.T,6.2);
    const drop=!s.carrying&&!s.driving&&reachableLog(),shop=shopAtPlayer();
    const loose=!tree&&!s.driving&&nearest(s.drops,24);
    const boardable=nearby&&!s.carrying;
    const go=(pos,label,stage)=>{s.target=pos?{x:pos.x,y:pos.y,label,stage}:null};
    if(loaded&&(atMill||s.driving||s.carrying&&(s.x>east||s.cargo.length>=s.capacity)))
      go(nodes.T,"山腰收木场",4);
    else if(s.carrying){
      const truck=s.truck,x=gates[5].x-1.55;
      go({x:truck.x+x*Math.cos(truck.yaw),y:truck.y+x*Math.sin(truck.yaw)},"从车尾装木头",2);
    }
    else if(s.cargo.length)go(s.truck,"上车运木",3);
    else if(drop)go(drop,"抬起原木",2);
    else if(loose&&!shop)go(loose,"靠近原木",2);
    else if(shop)go(nodes[shop],nodes[shop].name,5);
    else if(roads.safe(s)){
      const store=roads.stores(s);
      if(s.lastShop==="Z")go(nodes.H,"回木屋或继续逛店",6);
      else if(store)go(store.destination,store.destination.name,5);
    }else if(!s.driving&&s.x>east)go(s.truck,"返回停车处",3);
    else{
      const t=tree||nearest(trees,999,b=>!b.cut&&(s.x>42||b.grove==="A"))||nearest(trees,999,b=>!b.cut);
      if(t)go(t,s.axe===glove.level?"响指 · 半径 "+glove.radius+" 米":tree?tree.wood.name+" · 耐久 "+(tree.wood.hp-tree.hits)+"/"+tree.wood.hp:s.axe?"砍一棵树":"空手捶倒一棵树",1);
      else go(nodes.H,"回木屋",6);
    }
    s.woodAction=drop?"抬起":s.loading?"":s.carrying?(physics.canLoad()?"装车":"松手"):"";
    s.tradeAction=atMill&&loaded?"交货":shop?"进店":"";
    s.boardAction=s.driving?"下车":boardable?"上车":"";
    s.action=s.tradeAction||s.woodAction||s.boardAction||"";
    s.hint=s.windup>0?(s.driving?"熊要扑车！转弯加速或按 F 反击":"熊要扑了！F 反击 · Q 弹开"):
      s.approach?"正在靠近"+trees[s.approach.hit.index].wood.name+(isSaw(s.axe)?" · 松开取消":" · 移动或转向取消"):
      s.stroke?.saw&&!s.stroke.ending?"持续锯切 · 松开停止":
      s.loading?"正在推入车斗 · G 放下":
      s.woodAction==="装车"?"E 装车 · G 就地放下":
      s.blocked>.64&&!s.carrying?(s.driving?"S 倒车 · A / D 调整车头":"换个方向绕开 · 空格跳过矮障碍"):
      atMill&&loaded?"B 交货，领取金币和奖券":
      s.carrying?(s.cargo.length>=s.capacity?"车斗已满 · G 放下":"靠近车尾，面朝车斗 · 后栏自动打开 · G 放下"):
      drop&&s.axe===glove.level?"E 抬起原木":
      s.axe===glove.level&&!s.carrying&&!shop&&(!s.driving||s.chase)&&!boardable?
        (s.snapCooldown>0?"响指冷却 · "+Math.ceil(s.snapCooldown)+" 秒":"左键或 F 打响指 · 震倒附近一半树木"):
      s.chase&&s.danger<=equipment[s.axe].range?"F 反击 · Q 牛仔招式":
      drop?(boardable&&loaded?"V 上车 · E 重新抬起":"E 抬起原木"):
      shop==="V"?"B 查看车行展车 · 价格待定":
      shop?"B 进入"+nodes[shop].name+"选购":
      s.drops.some(d=>d.falling)?"树正在倒下 · 落地后按 E 抬起":
      s.driving&&roads.safe(s)?"靠边停车 · V 下车 · 到店门按 B":
      s.driving&&loaded&&s.x>162&&s.x<199&&s.y>90?"浅滩两岸有坡 · 松油门减速，防止木头弹出":
      s.driving&&loaded?(s.x<east?"北货桥或南浅滩过河 · 中吊桥只通人":"看「上山」路牌 · 到木棚前圆台交货"):
      s.driving?"W 加速 · S 倒车 · A / D 转向 · 停稳按 V 下车":
      boardable&&loaded?"V 上车运木 · W 起步":
      s.chase?"Shift 跑开，绕树躲藏 · 熊靠近时按 F":
      hive?"击中蜂窝会招蜂 · 也能引熊撞蜂窝":
      tree&&s.lockedTree===tree.index?"已锁定"+tree.wood.name+(isSaw(s.axe)?" · 按住左键或 F 锯切":" · 左键或 F "+(d2(s,tree)>workDistance(tree)+.04?"靠近并攻击":"攻击")):
      tree?(isSaw(s.axe)?"按住左键或 F 锯切":s.axe?"左键或 F 砍树":"左键或 F 出拳")+" · 停一下能降噪":
      boardable?(s.axe?"V 上车 · 林里用 F 砍树":"V 上车 · 林里用 F 捶树"):
      s.wading>0?"涉水会减速 · 走向岸边":
      roads.safe(s)?"B 到店选购 · R 回木屋":
      s.x<27?"WASD 移动 · 拖动鼠标转身 · Shift 跑 · 空格跳":
      s.axe?"点击树干或按 F 砍树":"靠近白桦 · 点击树干或按 F 出拳";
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
    const {impacts}=state;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .12);
    state.snapCooldown=Math.max(0,state.snapCooldown-dt);
    if(state.snapCooldown<1e-8)state.snapCooldown=0;
    if(controls.reset){
      homeReset("回到木屋");
      if(!state.cargo.length)Object.assign(state.truck,{x:39,y:84,yaw:0});
      updateTarget();return state;
    }
    // Use simulation time. Simply walking, looking or locking a tree does not
    // prolong a raised grip. Holding a saw starts the idle timer on release.
    const usingTool=controls.strike||controls.holding||lastTool!==state.axe;
    state.toolIdle=usingTool?0:Math.min(3,state.toolIdle+dt);
    lastTool=state.axe;
    const beforeX=state.x,beforeY=state.y;
    const task=state.approach;
    const busy=state.driving||state.carrying||state.axe===glove.level||state.repelTime>0;
    const counter=state.chase&&state.danger<=equipment[state.axe].range;
    const cancel=controls.board||controls.wood||controls.drop||controls.trade||controls.attack||controls.camera||controls.cancel;
    // Holding W into a trunk must not push the hands through the bark during
    // the backswing. Strafing or backing off still cancels an approach.
    const aimed=task?.hit??(state.swing>0&&state.swingTree>=0?{index:state.swingTree}:controls.strike&&controls.hit);
    const target=trees[aimed?.index];
    const brace=!busy&&!counter&&!cancel&&target&&!target.cut&&controls.forward>0&&
      !controls.right&&!controls.jump&&d2(state,target)<=workDistance(target)+.04+8*dt;
    const forward=brace?0:Number(controls.forward)||0;
    const manual=!!(forward||controls.right||controls.jump||(!controls.aim&&(controls.turn||controls.pitch)));
    const interrupt=manual||busy||cancel||counter;
    state.autoMoving=false;
    state.lockedTree=busy?-1:controls.lock??-1;
    state.aimPoint=state.lockedTree>=0?controls.aimPoint??null:null;
    if(task&&(interrupt||task.tool!==state.axe||trees[task.hit.index].cut||
      !isSaw(task.tool)&&controls.aim&&controls.hit?.index!==task.hit.index))state.approach=null;
    const startSaw=sawTrigger(dt,controls,interrupt);
    const trigger=isSaw(state.axe)&&!counter?startSaw:controls.strike;
    state.yaw += Number(controls.turn) || 0;
    state.pitch = clamp(state.pitch + (Number(controls.pitch) || 0), state.driving?-.75:-1.52, .75);
    if (state.driving) {
      const ride=rides[state.ride];
      const handling = vehicleHandling(state.cargo.length, Math.abs(state.truck.speed),{
        emptyTopSpeed:ride.speed, emptyLaunch:ride.launch, maxLoad:state.capacity,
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
      const steering=(Number(controls.turn) || 0) * .7 + (Number(controls.right) || 0) * ride.turn * dt;

      const rough =  surface(state.truck.x, state.truck.y);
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
        say(guarded?'护住了木头':'颠簸损坏了木料，试试减速');
      }
      state.shock=Math.max(0,(state.shock||0)-dt);
      state.x = state.truck.x; state.y = state.truck.y;
    } else {
      const right = Number(controls.right) || 0;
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
    state.blocked=Math.abs(forward)+Math.abs(controls.right||0)>.4&&
      Math.hypot(state.x-beforeX,state.y-beforeY)<dt*.45?state.blocked+dt:0;
    const preparing=state.snapTime>glove.duration-glove.contact;
    if(state.approach)advance(dt);
    else if(controls.drop&&!preparing)dropWood();
    else if(trigger&&!controls.rotate&&!controls.cancel&&!(task&&manual)&&attackCooldown<=0&&!preparing){
      attackCooldown=.23;
      if(startSaw)state.sawHold.started=true;
      useTool(startSaw?state.sawHold.hit:controls.hit,manual);
    }
    else if(controls.attack&&attackCooldown<=0){attack();attackCooldown=.18}
    else if(!preparing&&actCooldown<=0&&(controls.wood||controls.board||controls.trade)){
      if(controls.wood)handleWood();
      else if(controls.board)board();
      else trade();
      actCooldown=.14;
    }
    if(state.snapTime>0){
      const before=state.snapTime;
      state.snapTime=Math.max(0,before-dt);
      if(before>glove.duration-glove.contact&&state.snapTime<=glove.duration-glove.contact)releaseSnap();
    }
    updateStroke(dt);
    physics.tick(dt,controls);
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
    if(wasChasing!==state.chase){manualView=null;wasChasing=state.chase}
    if(controls.camera&&!state.driving)manualView=!state.thirdPerson;
    state.thirdPerson=manualView??!!state.chase;
    if(state.impacts>impacts){
      cue("counter",state.axe);
      state.repelTime=.72;
    }
    state.repelTime=Math.max(0,state.repelTime-dt);
    state.wading=state.driving?0:waterDepth(layout,state.x,state.y);
    state.quiet+=dt;
    if(state.quiet>1.6)state.noise=Math.max(0,state.noise-dt*.22);
    actCooldown = Math.max(0, actCooldown - dt); attackCooldown = Math.max(0, attackCooldown - dt);
    state.swing=Math.max(0,state.swing-dt);
    if(!state.swing)state.stroke=state.swingPoint=null;
    if(state.lockedTree>=0&&trees[state.lockedTree]?.cut)state.lockedTree=-1;
    toastTime-=dt;if(toastTime<=0)state.toast="";
    updateTarget();
    locate(dt,controls.locate);
    return state;
  };
  updateTarget();
  return { state, step, resetTimber(){physics.reset();state.approach=state.stroke=state.sawHold=null;state.lockedTree=-1;state.aimPoint=state.swingPoint=null;actCooldown=attackCooldown=0}, canWalk, ground: (x, y) => surface(x, y).height, surface };
}
