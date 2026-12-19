import {timber,equipped,nextHit,quietDelay,cooling,redLine,lockRange,strokes,isSaw,sawHoldTime,sawReleaseTime} from './harvest.js';
import {logPhysics} from './log-physics.js';
import {atRear,displayBeds,displayDistance} from './tailgate.js';
import {board as skateboard,deckHeight,rides} from './fleet.js';
import {trickPicker} from './skate-tricks.js';
import {createDiscoveries} from "./discovery.js";
import {collisionMap} from './collision.js';
import {rooms,waterDepth,surface as groundAt} from './travel.js';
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
  const parking={x:39,y:84,yaw:0};
  const pickTrick=trickPicker();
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
    thirdPerson:!layout.loanTruck,axe: 0, punchSide: -1, jeans: 1, pet: "", belt: 0, shop: "", driving: false, engineAlert: false,
    owned:{L:[0],I:[1],Y:[]},
    truck:layout.loanTruck?{ride:5,...parking,speed:0,tailgate:0}:null, cargo: [],
    // The same vehicle stays at its last stop when the rider steps off.
    skateboard:layout.loanTruck?null:{...parking},skating:false,
    get ride(){return this.driving?this.truck.ride:skateboard.id},
    get capacity(){return rides[this.ride].capacity},
    skateSpeed:0,skateYaw:0,carve:0,trick:null,
    get riderYaw(){return this.skating&&!this.approach&&!this.swing?this.yaw+this.carve:this.yaw},
    // Match the jump arc. A repeated press in the air can't restart the flip.
    get flip(){return this.trick?clamp(.5-.5*this.vertical/this.jumpVelocity,0,1):0},
    carrying: null, trees, bears, bees, drops: [], chase: false, noise: 0, repelTime:0, wading:0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    displayBeds:displayBeds(layout),
    get displayId(){return this.onBed?nearDisplay()?.id:undefined},
    air:0, onBed:false, vertical:0, running:false, beacon:null, blocked:0,
    action:"", hint:"", toast:"", swing: 0, swingDuration:0, swingTree:-1, toolTime:0, contactId:0,
    prediction:null, stopCut:false, firstAlarm:0,
    viewYaw:0, orbitTime:0, mapOpen:false,strikeYaw:null,heldTree:-1,dodge:0,dodgeReady:0,dodgeYaw:0,denimReady:0,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  let lastTool=state.axe;
  let toastTime = 0, actCooldown = 0, attackCooldown = 0;
  let snapTargets=[];

  const say = (text, seconds = 2.2) => { state.toast = text; toastTime = seconds; };
  const gifts=createDiscoveries(layout,state,say,cue);
  const learned=new Set();
  let cameraMode="walk", manualView=null;
  const homeReset = (why = "被熊撞回家") => {
    cue(why==="回到木屋"?"home":"caught");
    state.viewYaw=state.orbitTime=0;
    state.onBed=false;state.trick=null;
    state.wading=state.repelTime=state.air=state.vertical=state.blocked=0;
    state.running=false;state.skateSpeed=state.carve=0;state.beacon=null;state.dodge=state.dodgeReady=state.denimReady=state.toolTime=0;
    state.firstAlarm=0;state.stopCut=false;state.heldTree=-1;attackCooldown=0;
    state.snapTime=0;snapTargets=[];
    state.lockedTree=-1;state.aimPoint=state.swingPoint=null;state.approach=state.stroke=state.sawHold=null;state.autoMoving=false;state.toolIdle=0;
    physics.release();
    if(state.truck)state.truck.tailgate=state.truck.speed=0;
    state.carrying=null;state.driving=state.skating=false;
    state.x = home.x; state.y = home.y; state.yaw=home.yaw; state.pitch=state.noise=state.quiet=state.swing=0;
    state.thirdPerson=!!state.skateboard;manualView=null;cameraMode="walk";
    state.hp=3; state.lastAlertTree=-1; state.strikeYaw=null; state.engineAlert=false;
    pursuit.reset();

    say(why);
  };
  const houses=rooms(layout);
  const roads=freight(layout);
  const east=Math.max(...(layout.river_axis??[[131]]).map(p=>p[0]))+7;
  const {obstacles,walk,drive,bedHeight,canDrive,canStand,canStrikeTree,stepAccess,truckAccess,nearTruck:atTruck,obstructed,bearBlocked}=collisionMap(layout,trees,state);
  const physics=logPhysics(layout,state,obstacles,cue);
  const displays=Object.values(state.displayBeds);
  const nearDisplay=()=>displays.find(t=>t.id===3?displayDistance(state,t)<1.4:atRear(state,t,t.id));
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
    const active=trees[state.approach?.hit.index??state.stroke?.hit?.index??state.lockedTree];
    if(active&&!active.cut&&near(state,active,lockRange))return {tree:active};
    const tree=aimAt(trees,2.45,t=>!t.cut);
    const hive=aimAt(bees,2.25,resting);
    return hive.score<tree.score ? {hive:hive.target} : {tree:tree.target};
  };
  function cancelStroke(){
    state.approach=state.stroke=state.sawHold=null;
    state.autoMoving=false;state.heldTree=-1;state.swingTree=-1;
    state.swing=state.toolTime=0;state.swingPoint=state.strikeYaw=null;
    attackCooldown=0;
  }
  const swing = (tree=null,hit=null) => {
    const tool=state.axe,profile=strokes[tool];
    if(!tool)state.punchSide*=-1;
    state.swingDuration=state.swing=profile?.duration??.32;
    state.heldTree=tree?.index??-1;
    state.toolTime=state.swing+.55;
    state.swingTree=tree?.index??-1;state.strikeYaw=null;
    state.swingPoint=hit?.point??null;
    state.stroke=profile?{tool,hit,treeIndex:state.swingTree,landed:false,...profile}:null;
    if(profile)cue('toolWindup',tool);
  };
  function applyHit(tree,hit){
    state.swingTree=tree.index;
    const next=nextHit(state,tree),damage=next.hits-tree.hits;
    state.contactId++;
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
    state.noise=next.level;
    let warning=false;
    if(state.noise>=1 && (state.lastAlertTree!==tree.index||!state.chase)){
      state.lastAlertTree=tree.index;
      warning=pursuit.alarm();
      if(warning){
        state.stopCut=true;
        stopSaw();
        if(!learned.has("alarm")){learned.add("alarm");state.firstAlarm=2.5}
      }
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
    if(state.carrying){cue("deny");say("先放下木材");return}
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
      const height=task.hit.point.y-groundAt(layout,state.x,state.y)-1.31-(state.skating?deckHeight:0);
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
    const held=controls.holding??controls.holdStrike??controls.strike;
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
    if(!counter&&state.carrying){say("先放下木材");return}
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
    const truckHere=state.truck&&nodes.T&&near(state.truck,nodes.T,6.2);
    if (!state.carrying&&state.cargo.length&&!truckHere) { cue("deny");say("把车开到收木场再卖车货"); return; }
    const logs = truckHere?[...state.cargo]:[];
    if (state.carrying) logs.push(state.carrying);
    if (state.chase) { cue("deny");say("先摆脱护林熊，才可交货"); return; }
    if (!logs.length) { cue("deny");say("没有木头可交货"); return; }
    const paid=logs.reduce((total, log) => total + sellLog(log.basePrice, log.integrity), 0);
    cue("sale");state.alerted=false;state.noise=0;state.lastShop="";
    state.coins+=paid;state.trips=(state.trips||0)+1;
    if(truckHere)state.cargo = [];
    state.carrying = null; state.tickets += 1;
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
    if(state.carrying){dropWood();return}
    if(state.trick?.handsFree){say("落地后再抬木头",.8);return}
    const log=reachableLog();
    if(log&&physics.pick(log)){
      // Let the player see their route after looking down to pick up a log.
      if(state.skateboard&&!state.onBed&&state.pitch<0)state.pitch=0;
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
  function nearBoard(){
    const p=state.skateboard;
    return p&&!state.air&&!state.onBed&&near(state,p,2.4)&&stepAccess(p.x,p.y);
  }
  function toggleSkateboard(){
    const s=state,p=s.skateboard;
    if(s.air||s.onBed){say("落地后再上下板",1);return}
    if(s.skating){
      // Leave the deck where it stopped. Try either side, then the ends,
      // so stepping off next to a fence always uses an open path.
      let exit;
      for(const offset of [-2.2,2.2,-1.35,1.35,Math.PI,0]){
        const angle=s.riderYaw+offset;
        const x=s.x+.85*Math.cos(angle),y=s.y+.85*Math.sin(angle);
        if(stepAccess(x,y)){exit={x,y};break}
      }
      if(!exit){say("旁边太挤，挪一下再下板",1);return}
      p.x=s.x;p.y=s.y;p.yaw=s.riderYaw;
      s.skating=false;s.x=exit.x;s.y=exit.y;
      cue('leave',skateboard.id);
    }else{
      if(!nearBoard()){say("走近滑板按 V 上板",1.3);return}
      s.x=p.x;s.y=p.y;s.yaw=s.skateYaw=p.yaw;s.pitch=0;
      s.skating=true;
      cue('board',skateboard.id);
    }
    cancelStroke();
    s.dodge=s.skateSpeed=s.carve=s.blocked=0;
    s.running=false;s.beacon=null;s.toast="";
    if(s.carrying)physics.moveGrip();
  }
  function board(){
    if(state.skateboard){toggleSkateboard();return}
    const truck=state.truck;
    if(!truck)return;
    if(!state.driving){
      if(state.carrying){say("先放下木头，再上车");return}
      if(!atTruck(3.4)){say("走到车身旁再上车");return}
      state.onBed=false;
      state.air=state.vertical=state.blocked=state.dodge=state.repelTime=0;state.running=false;
      state.viewYaw=state.orbitTime=0;cue("board",truck.ride);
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
    if(s.chase&&s.carrying&&s.danger<6)return "G 丢木 · X 闪避";
    if(s.tradeAction==="交货")return "B 交货";
    if(s.approach)return "正在靠近"+trees[s.approach.hit.index].wood.name+(isSaw(s.axe)?" · 松开取消":" · 移动或转向取消");
    if(s.stroke?.saw&&!s.stroke.ending)return "持续锯切 · 松开停止";
    if(s.skating&&s.onBed&&!s.carrying)return "滑回地面再下板";
    if(!s.driving&&!s.chase&&!s.onBed&&(s.carrying||!s.woodAction)){
      const display=nearDisplay();
      if(display)return display.id===3?"对准后座按空格跳上去":"朝车斗按空格跳上去";
    }
    if(s.carrying){
      if(s.onBed)return "Z / X 转木 · ↑ ↓ 升降 · E 放下";
      if(s.truck&&atRear(s,s.truck,s.truck.ride))return "朝车斗按空格跳上去";
      if(s.boardAction==="上板")return "V 上板 · E 放下";
      if(!s.skating)return s.target?.board?"T 找滑板 · 靠近按 V 上板":"T 看收木场 · E 放下";
      if(s.x>=nodes.Q?.x&&s.x<nodes.M?.x)return "滑过中吊桥 · T 看收木场";
      return s.x<east?"W 滑行 · Shift 加速 · 空格 随机花式 · V 下板":"沿山路滑到红顶棚 · T 看收木场";
    }
    if(!s.chase&&s.truck?.tailgate>0&&!s.onBed&&!s.driving&&!s.woodAction&&!s.cargo.length)
      return "朝车斗按空格跳上去 · V 驾驶";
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
      if(s.dodge>0||s.repelTime>0)return "";
      if(s.danger<=[0,3.1,2.7,4.5,6][s.jeans]&&s.denimReady<=0)
        return ["","Q 屁股顶开","Q 夹住晕熊","Q 回旋晕熊","Q 臭气晕熊"][s.jeans];
      if(s.windup)return s.dodgeReady<=0?"X 闪避":"空格 跳开";
      if(!learned.has("dodge"))return "X 朝移动方向闪避";
      if(!learned.has("jeans"))return "等熊靠近，按 Q 顶开";
      return s.boardAction&&s.cargo.length?"V 上车":"";
    }
    if(s.woodAction&&s.boardAction==="上板")return "V 上板 · E 抬起";
    if(s.woodAction)return s.boardAction&&s.cargo.length?"V 上车 · E 重新抬起":"E "+s.woodAction;
    if(s.boardAction==="上板")return "V 上板";
    if(!shop&&s.axe===glove.level)return s.snapCooldown>0?"响指冷却中 · "+Math.ceil(s.snapCooldown)+" 秒":"左键或 F 打响指 · 震倒附近一半树木";
    if(shop)return shop==="V"?"B 查看展车":"B 进入"+nodes[shop].name;
    if(s.drops.some(d=>d.falling))return "树正在倒下 · 落地后按 E 抬起";
    if(s.boardAction&&s.cargo.length)return "V 上车运木";
    if(hive)return "小心蜂窝";
    if(tree&&s.prediction){
      if(s.prediction.level>=1&&s.noise>0)return "先停手，等噪声降下来";
      if(s.noise>=redLine)return "已进红区，停手降噪";
      const action=isSaw(s.axe)?"按住左键或 F 锯切":"左键或 F "+equipped(s).action;
      return (s.lockedTree===tree.index?"已锁定"+tree.wood.name+" · ":"")+action+" · 还需 "+s.prediction.remaining+" 次";
    }
    if(s.skating)return "W 滑行 · Shift 加速 · 空格 随机花式 · V 下板";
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
    const atMill=nodes.T&&near(s,nodes.T,6.2);
    const deliverable=s.carrying||s.cargo.length&&s.truck&&nodes.T&&near(s.truck,nodes.T,6.2);
    const drop=!s.carrying&&!s.driving&&reachableLog(),shop=shopAtPlayer();
    const loose=!tree&&!s.driving&&nearest(s.drops,24);
    const boardable=nearby&&!s.carrying;
    s.boardAction=s.skating?(s.onBed?"":"下板"):nearBoard()?"上板":s.driving?"下车":boardable?"上车":"";
    const go=(pos,label,stage)=>{s.target=pos?{x:pos.x,y:pos.y,label,stage}:null};
    if(atMill&&deliverable||s.driving&&s.cargo.length)
      go(nodes.T,"山腰收木场",4);
    else if(s.carrying&&s.onBed)go(s.displayBeds[s.displayId]??s.truck,"摆好木头再放下",2);
    else if(s.carrying&&!s.skating&&s.skateboard&&(!nodes.T||d2(s,s.skateboard)<d2(s,nodes.T))){
      go(s.skateboard,s.boardAction==="上板"?"扛木上板":"扛木去找滑板",3);
      s.target.board=true;
    }else if(s.carrying)go(nodes.T,!s.skating?"送到收木场":s.x<east?"踩滑板送到收木场":"滑到山腰收木场",3);
    else if(s.cargo.length)go(s.truck,"上车运木",3);
    else if(drop)go(drop,"抬起原木",2);
    else if(loose&&!shop)go(loose,"靠近原木",2);
    else if(shop)go(nodes[shop],nodes[shop].name,5);
    else if(roads.safe(s)){
      const store=roads.stores(s);
      if(s.lastShop==="Z")go(nodes.H,"回木屋或继续逛店",6);
      else if(store)go(store.destination,store.destination.name,5);
    }else if(s.truck&&!s.driving&&s.x>east)go(s.truck,"返回停车处",3);
    else{
      const t=tree||nearest(trees,999,b=>!b.cut&&(s.x>42||b.grove==="A"))||nearest(trees,999,b=>!b.cut);
      if(t)go(t,s.axe===glove.level?"响指 · 半径 "+glove.radius+" 米":tree?tree.wood.name+" · 耐久 "+(tree.wood.hp-tree.hits)+"/"+tree.wood.hp:s.axe?"砍一棵树":"空手捶倒一棵树",1);
      else go(nodes.H,"回木屋",6);
    }
    s.woodAction=drop?"抬起":s.carrying?"放下":"";
    s.tradeAction=atMill&&deliverable?"交货":shop?"进店":"";
    s.action=s.tradeAction||s.woodAction||s.boardAction||"";
    s.canCut=!!(hive||tree)&&!s.driving&&!s.carrying&&s.axe!==glove.level;
    s.prediction=s.canCut&&tree?nextHit(s,tree):null;
    s.hint=lesson(s,tree,hive,shop,roads.safe(s),east);
  }
  function locate(dt,request){
    const b=state.beacon,t=state.target;
    if(b&&(!t||t.stage!==b.stage||t.board!==b.board||(b.time-=dt)<=0))state.beacon=null;
    if(request&&t){
      // A single snapshot. It never snaps to a closer tree or follows a turn.
      state.beacon={...t,time:7};

    }
  }
  function skate(dt,forward,right,mag,boost){
    // Use walking clearances on the narrow bridge. Ease up to cruising speed,
    // coast briefly on release and allow precise positioning at the tailgate.
    const s=state,loading=(s.truck&&atRear(s,s.truck,s.truck.ride))||nearDisplay();
    const top=loading?3.8:(s.running?skateboard.speed:6.5)*boost;
    const target=Math.min(1,mag)*top*(1-.38*waterDepth(layout,s.x,s.y));
    if(mag)s.skateYaw=s.yaw+Math.atan2(right,forward);
    const turning=loading||!mag?0:Math.atan2(forward<0?-right:right,Math.abs(forward));
    s.carve+=(turning-s.carve)*(1-Math.exp(-dt*9));
    s.skateSpeed=loading?target:mag?Math.min(target,s.skateSpeed+skateboard.launch*dt):Math.max(0,s.skateSpeed-28*dt);
    const x=s.x,y=s.y;
    if(s.skateSpeed||s.air)walk(s,s.skateSpeed*dt,s.skateYaw);
    if(dt>0)s.skateSpeed=Math.min(s.skateSpeed,Math.hypot(s.x-x,s.y-y)/dt);
  }
  const step = (dt, controls = {}) => {
    const {impacts}=state;
    if(controls.map){
      cancelStroke();state.mapOpen=!state.mapOpen;learned.add("map");
      if(!state.mapOpen)updateTarget();
      return state;
    }
    if(state.mapOpen)return state;

    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .12);
    if(controls.locate)learned.add("locate");
    state.snapCooldown=Math.max(0,state.snapCooldown-dt);
    if(state.snapCooldown<1e-8)state.snapCooldown=0;
    if(controls.reset){
      homeReset("回到木屋");
      if(state.skateboard)Object.assign(state.skateboard,parking);
      if(state.truck&&!state.cargo.length)Object.assign(state.truck,parking);
      updateTarget();return state;
    }
    // Use simulation time. Simply walking, looking or locking a tree does not
    // prolong a raised grip. Holding a saw starts the idle timer on release.
    const held=controls.holding??controls.holdStrike??false;
    if(!held){
      state.stopCut=false;state.heldTree=-1;
      // A tap completes its own stroke. Releasing a hold cancels only the
      // pending follow-up, never a contact that already dealt damage.
      if(state.stroke?.repeat&&!state.stroke.landed)cancelStroke();
    }
    if(controls.dodge&&!state.dodgeReady&&!state.driving)cancelStroke();
    const usingTool=controls.strike||held||lastTool!==state.axe;
    state.toolIdle=usingTool?0:Math.min(3,state.toolIdle+dt);
    lastTool=state.axe;
    const beforeX=state.x,beforeY=state.y;
    const task=state.approach;
    const busy=state.driving||state.carrying||state.axe===glove.level||state.repelTime>0;
    const counter=state.chase&&state.danger<=equipment[state.axe].range;
    const cancel=controls.dodge||controls.board||controls.wood||controls.drop||controls.trade||controls.attack||controls.camera||controls.cancel;
    // Holding W into a trunk must not push the hands through the bark during
    // the backswing. Strafing or backing off still cancels an approach.
    const aimed=task?.hit??(state.swing>0&&state.swingTree>=0?{index:state.swingTree}:controls.strike&&controls.hit);
    const target=trees[aimed?.index];
    const brace=!busy&&!counter&&!cancel&&target&&!target.cut&&controls.forward>0&&
      !controls.right&&!controls.jump&&d2(state,target)<=workDistance(target)+.04+8*dt;
    const forward=brace?0:Number(controls.forward)||0;
    const manual=!!(forward||controls.right||controls.jump||(!controls.aim&&(controls.turn||controls.look||controls.pitch)));
    const interrupt=manual||busy||cancel||counter||state.stopCut||state.dodge>0;
    state.autoMoving=false;
    state.lockedTree=busy?-1:controls.lock??-1;
    state.aimPoint=state.lockedTree>=0?controls.aimPoint??null:null;
    if(task&&(interrupt||task.tool!==state.axe||trees[task.hit.index].cut||
      !isSaw(task.tool)&&controls.aim&&controls.hit?.index!==task.hit.index))state.approach=null;
    const startSaw=sawTrigger(dt,controls,interrupt);
    const repeat=held&&state.heldTree>=0&&!task&&!interrupt&&!trees[state.heldTree]?.cut&&
      (controls.hit===undefined?focus().tree?.index:controls.hit?.index)===state.heldTree;
    const press=controls.strike&&(!held||state.heldTree<0||counter);
    const trigger=!state.stopCut&&!controls.dodge&&!state.dodge&&(isSaw(state.axe)&&!counter?startSaw:press||repeat);
    const look=Number(controls.look)||0;
    if(state.skating&&(state.approach||trigger||brace||controls.wood||controls.drop||controls.trade))state.skateSpeed=0;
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
    state.pitch = clamp(state.pitch + (Number(controls.pitch) || 0), state.driving?-.75:-1.52, .75);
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
        say(guarded?'护住了木头':'颠簸损坏了木料，试试减速');
      }
      state.shock=Math.max(0,(state.shock||0)-dt);
      state.x = state.truck.x; state.y = state.truck.y;
    } else {
      const right = Number(controls.right) || 0;
      const mag = Math.hypot(forward, right);
      if(controls.jump&&(!state.air||state.onBed)){
        state.trick=state.skating?pickTrick(!!(state.carrying||controls.wood)):null;
        if(state.trick)cue('pop',state.trick.id);
        state.onBed=false;
        state.vertical=state.jumpVelocity=state.carrying?8.7:9.4;
        learned.add("jump");
      }
      if(controls.dodge&&state.dodgeReady<=0){
        state.dodge=.32;state.dodgeReady=state.feather>0?.68:1.32;
        state.dodgeYaw=state.yaw+(mag>.1?Math.atan2(right,forward):Math.PI/2);
        learned.add("dodge");cue("swipe");
      }
      const vz=state.vertical;
      // Air is the support height above terrain. The board's deck adds
      // the same offset to the rider, camera and shoulder grip.
      if(!state.onBed){
        const floor=vz<0?bedHeight(state.x,state.y):0;
        const next=state.air+(vz-11*dt)*dt;
        state.onBed=floor>0&&state.air>=floor-.02&&next<=floor;
        state.air=state.onBed?floor:Math.max(0,next);
        state.vertical=state.air&&!state.onBed?vz-22*dt:0;
        if(state.trick&&(!state.air||state.onBed)){
          cue('land',state.trick.id);
          state.trick=null;
        }
      }
      state.running=!!controls.run&&mag>.1;
      if(state.running)learned.add("run");
      const boost=state.fleet>0?1.25:1;
      if(state.dodge>0)walk(state,Math.min(dt,state.dodge)*(state.carrying?9:14),state.dodgeYaw);
      else if(state.skating)skate(dt,forward,right,mag,boost);
      else if(mag||vz){
        const stride=(state.carrying?3.8:5)*(state.running?1.6:1)*boost;
        const amount=Math.min(1,mag)*stride*(1-.38*waterDepth(layout,state.x,state.y))*dt;
        walk(state,amount,state.yaw+Math.atan2(right,forward));
      }
      if(state.onBed){
        const floor=bedHeight(state.x,state.y);
        if(floor)state.air=floor;
        else state.onBed=false; // step off the edge, then fall under gravity
      }
      if(d2(state,home)>4)learned.add("walk");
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
      if(repeat&&state.stroke&&!state.stroke.saw)state.stroke.repeat=true;
    }
    else if(controls.attack)attack();
    else if(!preparing&&actCooldown<=0&&(controls.wood||controls.board||controls.trade)){
      if(controls.wood)handleWood();
      else if(controls.board)board();
      else trade();
      actCooldown=.14;
    }
    state.firstAlarm=Math.max(0,state.firstAlarm-dt);
    const elapsed=state.quiet;
    state.quiet+=dt;
    if(!state.stroke&&!controls.strike&&(!held||state.stopCut||state.carrying||state.heldTree===-1))
      state.noise=Math.max(0,state.noise-Math.max(0,state.quiet-Math.max(elapsed,quietDelay))*cooling);
    if(state.snapTime>0){
      const before=state.snapTime;
      state.snapTime=Math.max(0,before-dt);
      if(before>glove.duration-glove.contact&&state.snapTime<=glove.duration-glove.contact)releaseSnap();
    }
    updateStroke(dt);
    physics.tick(dt,controls);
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
    if(!state.skating){state.skateSpeed=state.carve=0;state.trick=null}
    else{
      const p=state.skateboard;
      p.x=state.x;p.y=state.y;p.yaw=state.riderYaw;
    }
    const mode=state.driving?"drive":state.chase?"chase":state.skating?"skate":state.carrying?"carry":"walk";
    if(cameraMode!==mode){manualView=null;cameraMode=mode}
    if(controls.camera)manualView=!state.thirdPerson;
    state.thirdPerson=manualView??(!!state.skateboard||mode!=="walk");
    for(const key of ["dodge","dodgeReady","denimReady","toolTime"])state[key]=Math.max(0,state[key]-dt);
    if(state.impacts>impacts){
      cue("counter",state.axe);
      state.repelTime=.72;
    }
    state.repelTime=Math.max(0,state.repelTime-dt);
    state.wading=state.driving?0:waterDepth(layout,state.x,state.y);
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
  return { state, step, resetTimber(){physics.reset();state.trick=null;state.skateSpeed=state.carve=0;state.approach=state.stroke=state.sawHold=null;state.lockedTree=-1;state.aimPoint=state.swingPoint=null;actCooldown=attackCooldown=0}, canWalk, ground: (x, y) => surface(x, y).height, surface };
}
