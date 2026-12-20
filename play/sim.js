import {orbit,face,stopTurning} from './orbit.js';
import {maxHp,stepRecovery} from './health.js';
import {canFell,timber,equipped,nextHit,addMark,quietDelay,cooling,alarmThreshold,yellowLine,noiseWarning,lockRange,strokes,isSaw,sawHoldTime,sawReleaseTime} from './harvest.js';
import {logPhysics} from './log-physics.js';
import {throwDelay,throwSpec} from './log-throw.js';
import {createPetWork} from './pet-work.js';
import {stock,lookAtStock,verb,transact} from './market.js';
import {moves,moveLevel,repelMode,repelRange} from './jeans.js';
import {duration,squeeze,spinStart,crosses,gasCloud,touchesGas,gasLife} from './denim-action.js';
import {passBridge,nearLift,liftPrompt,boardLift,rideStep,stepTreeBridge} from './commute.js';
import {deliveryRun,chasingPlayer} from './delivery.js';
import {inTutorial} from './guidance.js';
import {cableStops,terminal} from './cable-plan.js';
import {atRear,displayBeds,displayDistance} from './tailgate.js';
import {board as skateboard,deckHeight,rides} from './fleet.js';
import {findPassengerSeat,hasPassenger,passengerExit,passengerStopped} from './passenger.js';
import {trickPicker} from './skate-tricks.js';
import {collisionMap} from './collision.js';
import {bearContact} from './bear-body.js';
import {canBeHit,meleeReach,moveReaction,playerImpact,ramSpeed,reactions} from './player-combat.js';
import {cabinMirror,facingMirror} from './cabin-mirror.js';
import {rooms,smooth,waterDepth,surface as groundAt} from './travel.js';
import {stepWaterShake} from './water-shake.js';
import { freight } from "./routes.js";
import {glove,snapTrees} from "./snap.js";
import { createPursuit } from "./pursuit.js";
import {startDefeat,stepDefeat,defeatTime,landTime,leaveRescue,bedside} from './defeat.js';
import {awaitingRescue,canRescue,rescueWindow,rescueDuration,rescueImpact} from './rescue.js';
import {logPrice,createTable,newTable,canStakeAll,lockedStake} from './casino.js';
import { vehicleHandling } from "../scene/logic/timber.mjs";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (a, b, r) => d2(a, b) <= r;

/** A deliberately small, renderer-agnostic first playable simulation. */
export function createSim(layout,cue=()=>{},random=Math.random,PhysicsWorld) {
  layout={...layout,treeBridge:{phase:'standing',progress:0,age:0}};
  const nodes = layout.nodes ?? {};
  const mirror=cabinMirror(layout);
  // The optional loaner starts at the loading bay, independent of the lift.
  const loanParking={x:39,y:84,yaw:0};
  const cableParking={...cableStops(layout)[1],yaw:0};
  // Step off under the passenger rope, alongside the drive-through bay.
  const passengerStop={...cableParking,y:cableParking.y-terminal.lane};
  const stationBoard={x:passengerStop.x+1.6,y:passengerStop.y+1,yaw:0};
  const boardParking={x:35,y:96,yaw:.35};
  const pickTrick=trickPicker();
  const home = { x: 18, y: 97, yaw:Math.atan2(-2,9) };
  const trees = (layout.trees ?? []).map((tree,index)=>{
    const kind=tree.kind??({A:"birch",B:"pine",C:"maple"}[tree.grove]||"oak");
    return {...tree,kind,index,cut:false,hits:0,marks:[],fall:null,wood:timber[kind]||timber.oak};
  });
  // Trunks stay in place for the lifetime of this layout. Keep the original
  // order for ties and live references so felling and regrowth take effect
  // immediately. The render pose can be between simulation ticks.
  const treeCandidates=[],starterTrees=trees.filter(tree=>tree.grove==="A");
  let centerX,centerY,extent=0;
  function nearbyTrees(range=lockRange){
    const {x,y}=this;
    if(Math.abs(x-centerX)+range<=extent&&Math.abs(y-centerY)+range<=extent)return treeCandidates;
    centerX=x;centerY=y;
    extent=Math.max(lockRange,range)+4;
    treeCandidates.length=0;
    for(const tree of trees){
      if(Math.abs(tree.x-x)<=extent&&Math.abs(tree.y-y)<=extent)treeCandidates.push(tree);
    }
    return treeCandidates;
  }
  const bears = (layout.bears ?? []).map(bear => ({ ...bear, homeX: bear.x, homeY: bear.y }));
  let snapTargets=[];
  const state = {
    dayTime:0,
    rideHome:null, hasRiddenLift:false,
    ramShake:0, ramLost:false, offers:stock(layout),bestOrder:0,orderGoal:300,owned:{L:[0],I:[],Y:[],V:[]}, crossed:"", braced:false,
    x: home.x, y: home.y, yaw: home.yaw, pitch: 0, coins: 0, hp: maxHp, defeat:null,
    lockedTree:-1,aimPoint:null,swingPoint:null,approach:null,autoMoving:false,stroke:null,sawHold:null,toolIdle:0,
    characterColor: 0xffde34, snapTime:0, snapCooldown:0,
    thirdPerson:!layout.loanTruck,axe: 0, punchSide: -1, jeans: 0, pet: "", shop: "", driving: false,
    tutorial:!layout.fullProgress&&layout.tutorial!==false,tryAttack:false,
    treeBridge:layout.treeBridge,repelPrompt:false,repelSkill:0,gasLeft:0,learnedMove:0,
    truck:layout.loanTruck?{ride:5,...loanParking,speed:0,tailgate:0}:null, cargo: [],
    // The same vehicle stays at its last stop when the rider steps off.
    skateboard:layout.loanTruck?null:{...boardParking},skating:false,starterBoard:null,
    passenger:null,passengerTruck:null,seatPending:false,
    get ride(){return this.passengerTruck?.ride??(this.driving?this.truck.ride:skateboard.id)},
    skateSpeed:0,skateYaw:0,carve:0,trick:null,
    get riderYaw(){return this.skating&&!this.approach&&!this.swing?this.yaw+this.carve:this.yaw},
    // Match the jump arc. A repeated press in the air can't restart the flip.
    get flip(){return this.trick?clamp(.5-.5*this.vertical/this.jumpVelocity,0,1):0},
    roulette:newTable(),carrying:null,throwAim:null,throwTime:0,trees,bears,drops:[],chase:false,noise:0,chopNoiseActive:false,repelTime:0,wading:0,
    nearbyTrees,soaked:false,shakeTime:0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    displayBeds:displayBeds(layout),
    get displayId(){return this.onBed?nearDisplay()?.id:undefined},
    // The view can prepare cut geometry while the glove winds up. Only
    // releaseSnap commits the selection or sends it to the host.
    get pendingSnap(){return this.snapTime&&snapTargets.length?snapTargets:null},
    air:0, onRock:false, onBed:false, vertical:0, running:false, blocked:0,
    reaction:null,playerGuard:0,rescue:null,rescueTarget:null,rescueTargets:[],
    action:"", hint:"", toast:"", swing:0, swingId:0, swingDuration:0, swingTool:-1, previousPunch:0, swingTree:-1, toolTime:0, contactId:0,
    prediction:null, stopCut:false, firstAlarm:0,
    viewYaw:0, orbitTime:0, mapOpen:false,mapPaused:false,heldTree:-1,dodge:0,dodgeReady:0,dodgeYaw:0,denimReady:0,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  // A separate, in-memory playtest profile selected by the offline launcher.
  if(layout.fullProgress){
    for(const {shop,id} of state.offers){
      if(!state.owned[shop].includes(id))state.owned[shop].push(id);
    }
    Object.assign(state,{coins:9999,bestOrder:state.orderGoal,trips:15,axe:glove.level,jeans:4,pet:'Naiwa',
      truck:{ride:6,...cableParking,speed:0,tailgate:0}});
    Object.assign(state.treeBridge,{phase:'open',progress:1,age:4});
  }
  let lastTool=state.axe;
  let toastTime=0,attackCooldown=0,tapCooldown=0,queuedTap=null;
  let heldBear=null;
  let net=null,defeatId=0;
  function boardSpot(station,slot){
    if(!slot)return station?stationBoard:boardParking;
    if(station){
      // Eight decks fit within boarding distance of the passenger exit.
      const angle=Math.atan2(1,1.6)+(slot%8)*Math.PI/4;
      const radius=Math.hypot(1.6,1)+1.55*Math.floor(slot/8);
      return {x:passengerStop.x+radius*Math.cos(angle),y:passengerStop.y+radius*Math.sin(angle),yaw:0};
    }
    const lane=[0,-1,1,-2,2][slot%5];
    return {x:boardParking.x+1.65*Math.floor(slot/5),y:boardParking.y+1.65*lane,yaw:boardParking.yaw};
  }
  function parkBoard(station=false){
    state.starterBoard=null;
    if(!state.skateboard)return;
    let slot=net?.boardSlot??0;
    let spot=boardSpot(station,slot);
    if(net?.peers?.size){
      // A manually parked board can block a reserved spot. Keep fallback
      // spots disjoint too, even when several players reset in the same tick.
      const peers=[...net.peers.values()];
      const stride=1+Math.max(slot,...peers.map(p=>p.boardSlot??0));
      while(peers.some(({target:p})=>p.skateboard&&near(p.skateboard,spot,1.15))){
        slot+=stride;
        spot=boardSpot(station,slot);
      }
    }
    Object.assign(state.skateboard,spot);
  }
  function placeAtHome(){
    // The door faces east. Spread simultaneous arrivals across the open rug.
    const slot=state.playerSlot;
    if(slot){
      const x=home.x+1.1*(Math.floor(slot/4)%5),y=home.y-1.1*(slot%4);
      if(canStand(x,y))Object.assign(state,{x,y});
    }
    separatePlayers();
  }
  function setNet(hooks){
    if(state.passenger)setPassenger(null);
    state.seatPending=false;
    state.playerId=hooks?.playerId??null;
    state.serverWorld=!!hooks?.serverWorld;
    net=hooks;
    state.remotePeers=net?.peers??null;
    state.playerSlot=net?.boardSlot??0;
    if(net&&near(state,home,.01)&&!state.driving&&!state.skating)placeAtHome();
    state.rescue=state.rescueTarget=null;
    state.rescueTargets.length=0;
    if(!net&&state.defeat?.multiplayer&&!state.hp)leaveRescue(state.defeat);
    state.starterBoard=null;
    if(net&&!state.skating){
      parkBoard();
      if(net.freeBoards&&state.skateboard)state.starterBoard=state.playerId;
    }
  }

  let healthTree=null;
  const say = (text, seconds = 2.2, hitNote = false) => {
    healthTree=null;
    state.learnedMove=0;
    state.toast=text;
    state.hitNote=hitNote;
    toastTime=seconds;
  };
  const learned=new Set();
  let noiseLimit=null;
  const views={walk:!!state.skateboard,drive:true,passenger:true,shop:false};
  function stopPlayer(){
    cancelStroke();
    state.soaked=false;state.shakeTime=0;
    state.throwTime=0;
    state.rescue=state.rescueTarget=null;
    state.rescueTargets.length=0;
    state.mapOpen=state.mapPaused=false;
    state.reaction=state.bearRecoil=null;state.playerGuard=0;specialPeer=null;
    ramming.clear();
    stopTurning(state);
    state.moveBasis=null;state.viewYaw=state.orbitTime=0;
    state.trick=null;
    state.repelTime=state.vertical=state.blocked=0;
    state.tryAttack=false;
    state.repelSkill=state.gasLeft=0;state.springTarget=state.clampTarget=null;
    state.running=false;state.skateSpeed=state.carve=0;state.dodge=0;
    state.firstAlarm=0;state.stopCut=false;
    state.snapTime=0;snapTargets=[];
    state.lockedTree=-1;state.aimPoint=null;state.toolIdle=0;
    if(state.truck)state.truck.tailgate=state.truck.speed=0;
    state.driving=state.skating=false;
    state.pitch=state.noise=state.quiet=0;state.chopNoiseActive=false;noiseLimit=null;
    state.lastAlertTree=-1; state.ramShake=0; state.repelPrompt=false;
  }
  function clearActivity(){
    stopPlayer();
    state.onBed=state.onRock=false;state.wading=state.air=0;
    delivery.reset();
    petWork.reset();
    if(!net?.serverWorld)pursuit.reset();
  }
  const homeReset = (why = "被护林熊抓住，回到木屋复活") => {
    state.tutorial=false;
    clearActivity();
    const dropped=state.carrying;
    physics.release();
    if(dropped)net?.onLogDrop?.(dropped);
    Object.assign(state,home,{hp:maxHp,regenWait:null,dodgeReady:0,denimReady:0});
    const bed=state.defeat&&bedside(layout,canStand,state.playerSlot);
    if(bed){
      state.defeat.bed=bed;
      Object.assign(state,{x:bed.x,y:bed.y,yaw:bed.yaw});
    }else placeAtHome();
    views.walk=!!state.skateboard;views.drive=true;views.shop=false;state.thirdPerson=views.walk;
    say(why);
    updateTarget();
  };
  const houses=rooms(layout);
  const roads=freight(layout);
  const east=Math.max(...(layout.river_axis??[[131]]).map(p=>p[0]))+7;
  const {obstacles,walk,drive,separatePlayers,roofCeiling,supportHeight,bedHeight,canDrive,canStand,clearForLog,canStrikeTree,stepAccess,truckAccess,nearTruck:atTruck,obstructed,bearBlocked}=collisionMap(layout,trees,state);
  const physics=logPhysics(layout,state,obstacles,cue,PhysicsWorld,onLogHit,clearForLog);
  const table=createTable(layout,state,physics,say,cue,random);
  const displays=Object.values(state.displayBeds);
  const nearDisplay=()=>displays.find(t=>t.id===3?displayDistance(state,t)<1.4:atRear(state,t,t.id));
  const canWalk=(x,y,radius)=>state.driving?canDrive(x,y,state.truck.yaw):canStand(x,y,radius);
  const shopAtPlayer=()=>{
    if(state.driving||state.passenger)return;
    const inside=houses.find(h=>h.contains(state.x,state.y));
    if(inside)return inside.id==='H'?undefined:inside.id;

    return undefined;
  };
  state.strikeCargo=(bear,kind)=>physics.strikeCargo(bear,kind);
  function caught(bear){
    if(state.defeat)return;
    // End the lesson before respawn paths diverge (home or teammate rescue).
    state.tutorial=false;
    state.hp=0;
    if(state.skating){
      Object.assign(state.skateboard,{x:state.x,y:state.y,yaw:state.riderYaw});
      if(!state.onBed&&!state.onRock)state.air+=deckHeight+.05;
    }
    stopPlayer();
    startDefeat(state,bear,stepAccess,obstructed,net?++defeatId:0);
    const dropped=state.carrying;
    physics.release();
    if(dropped)net?.onLogDrop?.(dropped);
    if(net){
      petWork.reset();
      delivery.reset();
      net.sendState?.();
    }
  }
  const pursuit=createPursuit(state,bearBlocked,say,caught,roads.safe,cue,layout,walk);
  const delivery=deliveryRun(state,roads,pursuit,cue);
  const petWork=createPetWork(state,applyHit,say,canStand,canStrikeTree);
  // A chassis samples both wheel contacts on the same surface that is rendered.
  // The change in road slope, not a speed zone, determines the vertical impact.
  function surface(x,y,yaw=0){
    const span=1.65,dx=Math.cos(yaw)*span,dy=Math.sin(yaw)*span;
    const height=groundAt(layout,x,y);
    const front=groundAt(layout,x+dx,y+dy),rear=groundAt(layout,x-dx,y-dy);
    const curvature=(front+rear-2*height)/(span*span);
    return {height,curvature,grade:(front-rear)/(2*span)};
  }
  const nearest = (items, range, filter = () => true) => {
    let result = null, best = range;
    for(const item of items){
      if(Math.abs(item.x-state.x)>=best||Math.abs(item.y-state.y)>=best||!filter(item))continue;
      const distance=d2(state,item);
      if(distance<best){result=item;best=distance}
    }
    return result;
  };
  function nearestTree(){
    // Any trunk outside the cached square is at least this far away.
    const candidates=state.nearbyTrees();
    const radius=extent-Math.max(Math.abs(state.x-centerX),Math.abs(state.y-centerY));
    return nearest(candidates,radius,canFell)||nearest(trees,999,canFell);
  }
  function focus(){
    const active=trees[state.approach?.hit.index??state.stroke?.hit?.index??state.lockedTree];
    if(canFell(active)&&near(state,active,lockRange))return active;
    const c=Math.cos(state.yaw),v=Math.sin(state.yaw);
    let best=Infinity,target=null;
    for(const item of state.nearbyTrees()){
      const x=item.x-state.x,y=item.y-state.y;
      if(Math.abs(x)>2.45||Math.abs(y)>2.45||!canFell(item))continue;
      const distance=Math.hypot(x,y);
      if(distance>2.45)continue;
      const facing=(x*c+y*v)/Math.max(distance,.01);
      const score=distance+1.45*(1-facing);
      if(score<best){target=item;best=score}
    }
    return target;
  }
  function cancelStroke(){
    heldBear=null;
    state.approach=state.stroke=state.sawHold=null;
    state.autoMoving=false;state.heldTree=state.swingTree=state.swingTool=-1;
    state.swing=state.swingDuration=state.previousPunch=state.toolTime=0;state.swingPoint=null;
    attackCooldown=tapCooldown=0;queuedTap=null;
  }
  const swing = (tree=null,hit=null) => {
    state.swingId++;
    const tool=state.axe,profile=strokes[tool];
    const {cycle,tapInterval}=equipped(state);
    attackCooldown=cycle;tapCooldown=tapInterval??cycle;
    // The other fist can still be coming back when the next jab starts.
    state.previousPunch=!tool&&state.swingTool===tool?state.swing:0;
    state.swingTool=tool;
    if(!tool)state.punchSide*=-1;
    state.swingDuration=state.swing=profile?.duration??(tool?tapInterval:2*tapInterval);
    state.heldTree=tree?.index??-1;
    state.toolTime=state.swing+.55;
    state.swingTree=tree?.index??-1;
    state.swingPoint=hit?.point??null;
    state.stroke=profile?{tool,hit,treeIndex:state.swingTree,landed:false,...profile}:null;
    if(profile)cue('toolWindup',tool);
  };
  function treeHealth(tree,local=false){
    if(state.tutorial||(!local&&(!state.toast||healthTree!==tree)))return;
    if(tree.cut)return say(tree.wood.name+"倒下了 · 靠近原木按右键抬起");
    say(tree.wood.name+" · 耐久 "+(tree.wood.hp-tree.hits)+"/"+tree.wood.hp+(state.noise>=yellowLine?" · 停手能降噪":""));
    healthTree=tree;
  }
  function applyHit(tree,hit,petDamage){
    if(!canFell(tree))return;
    if(!petDamage){
      state.swingTree=tree.index;
      petWork.struck(tree);
    }
    const next=nextHit(state,tree,petDamage),damage=next.hits-tree.hits;
    // Only local contact starts the meter. A helper's stroke must not
    // make it flicker off while the player is still chopping.
    if(!petDamage&&damage>0)state.chopNoiseActive=true;
    const mark=hit?{x:hit.x,y:hit.y,z:hit.z,damage}:null;
    state.contactId++;
    cue("chop",{tool:petDamage?0:state.axe,last:next.hits===tree.wood.hp,kind:tree.kind});
    state.quiet=0;
    state.noise=next.level;
    if(state.noise>=yellowLine)noiseLimit??=alarmThreshold(random);
    const loud=noiseLimit!==null&&state.noise>=noiseLimit;
    if(net?.isClient){
      // Display the confirmed total, including strikes made by other players
      // while this one was in flight. The echo also paints the mark once.
      net.onTreeHit?.(tree.index,damage,mark,!!petDamage,loud);
      if(!net.serverWorld&&!petDamage)treeHealth(tree,true);
      return;
    }
    addMark(tree,mark,damage);
    tree.hits=next.hits;
    // A pause allows quiet harvesting. Rapid strikes and valuable timber
    // bring the warning forward, even with a one-hit tool.
    let warning=false;
    const close=pursuit.nearby(tree);
    if((close||loud)&&(state.lastAlertTree!==tree.index||!state.chase)){
      state.lastAlertTree=tree.index;
      warning=pursuit.alarm(false,tree,{nearby:close});
      if(warning&&!petDamage){
        state.stopCut=true;queuedTap=null;
        stopSaw();
        if(state.tutorial&&!learned.has("alarm")){learned.add("alarm");state.firstAlarm=2.5}
      }
    }
    if(tree.hits<tree.wood.hp){
      net?.onHostTreeState?.(tree,mark,null);
      if(!warning)treeHealth(tree,!petDamage);
      return;
    }
    const log=physics.fell(tree,{netId:net?.nextLogId?.()});
    net?.onHostTreeState?.(tree,mark,log);
    if(!warning&&!state.tutorial)say(tree.wood.name+"倒下了 · 靠近原木按右键抬起");
  };
  function treeAlarm(){
    state.stopCut=true;queuedTap=null;
    stopSaw();
    state.alarm=1.3;
    if(state.tutorial&&!learned.has("alarm")){learned.add("alarm");state.firstAlarm=2.5}
    const b=bears.find(b=>b.chasing)??bears[0];
    if(b)cue('alert',{kind:b.kind,id:b.id,distance:d2(state,b),pan:0,driving:false});
    say("伐木警报！护林熊正在赶来");
  }
  function strikeTree(tree,hit){
    state.approach=null;
    if(hit&&!canStrikeTree(tree,hit.point)){
      state.lockedTree=-1;say("有障碍挡住了树干",1);return;
    }
    if(hit&&state.thirdPerson)face(state,Math.atan2(tree.y-state.y,tree.x-state.x));
    swing(tree,hit);petWork.join(tree);
    if(!state.stroke)applyHit(tree,hit);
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
    let tree=hit===undefined?focus():hit&&trees[hit.index];
    if(hit===undefined&&!tree){
      // Direction-only input has no camera ray. Extend its reach only
      // for a trunk crossing the player's line of sight.
      const c=Math.cos(state.yaw),v=Math.sin(state.yaw);
      tree=nearest(state.nearbyTrees(),lockRange,t=>{
        const x=t.x-state.x,y=t.y-state.y;
        return canFell(t)&&x*c+y*v>0&&Math.abs(x*v-y*c)<t.wood.radius*(t.scale||1)+.12;
      });
    }
    if(!canFell(tree)||!near(state,tree,lockRange)){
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
    face(state,state.yaw+clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-dt*5,dt*5));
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
  // Resolve the same bear at wind-up and contact. A fist has to reach
  // the bear's actual silhouette, which differs at the flank and muzzle.
  const toolReach=(source=state)=>source.axe?1.53+(strokes[source.axe]?.reach??.66):2.6;
  function reachableBear(b,source=state){
    return b?.visible&&!b.hitFlee&&!b.gasFlee&&!b.flight&&!roads.safe(source)&&near(source,b,toolReach(source))&&
      (source.axe||bearContact(b,source.x,source.y,1))&&
      !obstructed(source,b)&&Math.abs((source.air||0)+groundAt(layout,source.x,source.y)-groundAt(layout,b.x,b.y))<1.4;
  }
  function meleeContact(b,source){
    if(!reachableBear(b,source)||!(Math.cos(Math.atan2(b.y-source.y,b.x-source.x)-source.yaw)>.4))return false;
    if(net?.isClient){
      // The host validates the contact pose for both fists and tools.
      net.onBearRepel(bears.indexOf(b),0);
      cue('bearHit',{kind:b.kind,id:b.id,melee:source.axe?'tool':'punch',distance:d2(source,b),pan:0});
      return true;
    }
    return source.axe?pursuit.hitWithTool(b,source):pursuit.punch(b,source);
  }
  function bearTarget(controls){
    if(state.carrying||state.shop||state.driving)return;
    if(controls.bearIndex!=null){
      const target=bears[controls.bearIndex];
      return reachableBear(target)?target:null;
    }
    if(controls.hit||controls.aim)return;
    const yaw=state.yaw+(state.viewYaw||0),c=Math.cos(yaw),v=Math.sin(yaw);
    return nearest(bears,toolReach(),b=>{
      const x=b.x-state.x,y=b.y-state.y;
      return x*c+y*v>.46*Math.hypot(x,y)&&reachableBear(b);
    });
  }
  function swingAtBear(b){
    if(state.thirdPerson)face(state,Math.atan2(b.y-state.y,b.x-state.x));
    swing();
    // Fists and scissors reach the bear halfway through the animation.
    if(!state.axe)cue('swipe');
    state.stroke??={tool:state.axe,duration:state.swing,contact:.5,landed:false};
    state.stroke.bear=b;
    heldBear=b;
  }
  function stopSaw(){
    const stroke=state.stroke;
    if(!stroke?.saw||stroke.ending)return;
    stroke.ending=true;
    stroke.frozen=stroke.landed?stroke.contact:1-state.swing/stroke.duration;
    state.swing=sawReleaseTime;
    attackCooldown=Math.min(attackCooldown,sawReleaseTime);
  }
  let specialPeer=null;
  const ramming=new Set();
  function playerInRange(peer,range){
    const p=peer.target;
    return peer.lastSeen!=null&&performance.now()-peer.lastSeen<1000&&canBeHit(p)&&
      clearReach(p,range);
  }
  function playerTarget(range,frontal=false){
    const view=state.yaw+state.viewYaw;
    let best=null;
    for(const peer of net?.peers?.values()??[]){
      const p=peer.target;
      if(frontal&&Math.cos(headingTo(p)-view)<=.55)continue;
      if(!playerInRange(peer,range))continue;
      best=peer;range=d2(state,p);
    }
    return best;
  }
  function hitPlayer(peer,action){
    if(!peer||net?.peers.get(peer.id)!==peer||!playerImpact(state,peer.target,action)||
        !playerInRange(peer,7))return false;
    net.onPlayerHit(peer.id,action);
    cue('impact',action==='melee'?3:6);
    return true;
  }
  // Test incoming speed before the solid body stops the vehicle.
  function checkRams(speed){
    if(!net?.peers?.size||speed<ramSpeed||state.reaction){
      ramming.clear();return;
    }
    for(const peer of net.peers.values()){
      if(ramming.has(peer.id)){
        if(!near(state,peer.target,6))ramming.delete(peer.id);
      }else if(hitPlayer(peer,'ram'))ramming.add(peer.id);
    }
  }
  function receivePlayerHit(peer,action,confirmed){
    if(state.defeat||!canBeHit(state))return false;
    // Use the server's contact direction even if the victim moved since
    // sampling. Local obstacles, dodges and recovery still protect them.
    const impact=confirmed??playerImpact(peer.target,state,action,.35);
    if(!impact||!clearReach(peer.target,7))return false;
    return reactToPlayer(peer,impact);
  }
  function receiveLogHit(throwerId,yaw){
    const peer=net?.peers.get(throwerId);
    if(!peer||throwerId===state.playerId||!Number.isFinite(yaw)||!canBeHit(state))return false;
    return reactToPlayer(peer,{kind:'log',yaw});
  }
  function confirmLogHit(name){
    cue('impact',5);
    say('原木砸晕了'+name+'！',1.3,true);
  }
  function reactToPlayer(peer,impact){
    const {duration,lift,label}=reactions[impact.kind];
    cancelStroke();stopTurning(state);
    state.throwAim=null;
    state.snapTime=state.repelTime=state.repelSkill=state.gasLeft=0;
    state.springTarget=state.clampTarget=specialPeer=null;
    state.running=false;state.trick=null;state.skateSpeed=state.carve=0;
    if(lift){
      state.skating=state.onBed=state.onRock=false;
      state.vertical=state.jumpVelocity=lift;
    }
    state.reaction={...impact,by:peer.id,left:duration};
    state.playerGuard=duration+.6;
    cue('impact',lift||3);
    say('被 '+peer.name+' '+label+'了！',1.1,impact.kind==='log');
    return true;
  }
  function onLogHit(log,target,owner,yaw){
    // A guest predicts the flight for immediate feedback. Only the host
    // commits the first contact, even if the thrower has since moved.
    if(net?.isClient)return;
    const local=owner===state.playerId,peer=net?.peers.get(owner);
    if(!local&&!peer)return;
    if(target.bear){
      pursuit.hitWithLog(target.bear,log,local?state:{...peer.target,playerId:owner});
    }else if(target.player===state.playerId){
      if(receiveLogHit(owner,yaw))net.sendState?.();
    }else{
      net.onLogHit(target.player,owner,yaw);
    }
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
      if(state.swing-dt>contactTime+1e-8)return;
      stroke.landed=true;
      if(stroke.saw){
        stroke.cutTime=contactTime-(state.swing-dt);
        stroke.nextHit=stroke.duration;
        state.swing=contactTime+dt;
      }
    }
    if(stroke.peer){
      hitPlayer(stroke.peer,'melee');
      stopSaw();
      return;
    }
    if(stroke.bear){
      if(!meleeContact(stroke.bear,state)){
        heldBear=null;stopSaw();
      }
      return;
    }
    const tree=trees[stroke.treeIndex];
    if(!canFell(tree)||!near(state,tree,2.45)||stroke.hit&&!canStrikeTree(tree,stroke.hit.point)){
      stopSaw();return;
    }
    applyHit(tree,stroke.hit);
    if(tree.cut)stopSaw();
  }
  const dropWood=seconds=>{
    if(!state.carrying||state.driving)return;
    const dropped=state.carrying;
    const spec=seconds>=throwDelay?throwSpec(state,seconds):null;
    physics.release();
    const thrown=spec&&physics.launchLog(dropped,spec);
    if(thrown)state.throwTime=.36;
    cue(thrown?"swipe":"drop");state.toast="";
    net?.onLogDrop?.(dropped,thrown?spec:undefined);
  };
  function startSnap(){
    if(state.snapCooldown>0){
      say("响指冷却中 · "+Math.ceil(state.snapCooldown)+" 秒",.9);
      return;
    }
    if(state.driving)return;
    if(state.carrying){say("先装车或放下木材");return}
    snapTargets=snapTrees(trees,state,random);
    if(!snapTargets.length){say(glove.radius+" 米内没有可伐的树");return}

    cancelStroke();state.toolIdle=0;
    state.swingId++;
    state.snapTime=state.swing=state.swingDuration=glove.duration;
    state.snapCooldown=glove.cooldown;
  }
  function releaseSnap(){
    snapTargets=snapTargets.filter(canFell);
    const total=snapTargets.length;
    cue("snap",total);
    if(!total)return;
    if(net?.isClient){
      const indices=snapTargets.map(t=>t.index);
      snapTargets=[];
      state.quiet=0;state.noise=1;state.chopNoiseActive=false;
      net.onSnapTrees?.(indices);
      say("响指震倒 "+total+" 棵树");
      return;
    }
    const felledLogs=[];
    for(const tree of snapTargets){
      const log=physics.fell(tree,{netId:net?.nextLogId?.()});
      if(log){
        felledLogs.push(log);
        net?.onHostTreeState?.(tree,null,log);
      }
    }
    state.quiet=0;state.noise=1;state.chopNoiseActive=false;
    state.lastAlertTree=snapTargets[0].index;
    snapTargets=[];
    const warning=pursuit.alarm(false,state,{snap:true,total});
    say("响指震倒 "+total+" 棵树 · "+(warning?"护林熊正在赶来":"等木头落地后按右键抬起"));
  }
  const clearReach=(b,r)=>near(state,b,r)&&!obstructed(state,b)&&
    Math.abs((state.air||0)+groundAt(layout,state.x,state.y)-(b.air||0)-groundAt(layout,b.x,b.y))<1.4;
  function rescuerFor(id,fall){
    for(const peer of net?.peers?.values()??[]){
      const r=peer.target.rescue;
      if(r&&r.targetId===id&&r.defeatId===fall&&performance.now()-peer.lastSeen<1000)return peer;
    }
  }
  function rescueTarget(targets){
    if(targets)targets.length=0;
    if(!net?.peers?.size||state.defeat||state.rescue)return null;
    let best=null,range=Infinity;
    for(const {id,target:p,lastSeen} of net.peers.values()){
      if(!awaitingRescue(p)||lastSeen==null||performance.now()-lastSeen>1000)continue;
      if(rescuerFor(id,p.defeat.id))continue;
      const distance=d2(state,p);
      const ready=canRescue(state,p)&&clearReach(p,3.1);
      // Mark every available teammate, but keep a single interaction target.
      const candidate={id,x:p.x,y:p.y,near:distance<=3.1,ready};
      targets?.push(candidate);
      if(best?.ready&&!ready)continue;
      if(best?.ready===ready&&distance>=range)continue;
      range=distance;
      best=candidate;
    }
    return best;
  }
  function startRescue(id){
    const {x,y,yaw,air,defeat}=net.peers.get(id).target;
    cancelStroke();stopTurning(state);
    state.rescue={targetId:id,defeatId:defeat.id,x,y,yaw,air,elapsed:0};
    state.rescueTarget=null;
    state.rescueTargets.length=0;
    state.running=false;
    net.sendState();
  }
  function stepRescue(dt){
    const r=state.rescue,peer=net?.peers.get(r.targetId),p=peer?.target;
    // Simultaneous helpers agree on one actor before either lands.
    const other=rescuerFor(r.targetId,r.defeatId);
    if(!p||p.defeat?.id!==r.defeatId||performance.now()-peer.lastSeen>1000||
        (other&&other.id<net.playerId)||!canRescue(state,p)||!clearReach(p,3.1)){
      state.rescue=null;
      return;
    }
    const before=r.elapsed;
    r.elapsed=Math.min(rescueDuration,before+dt);
    if(before<rescueImpact&&r.elapsed>=rescueImpact)cue('compress');
    if(r.elapsed>=rescueDuration){
      net.onRescue(r.targetId,r.defeatId);
      state.rescue=null;
    }
  }
  function revive(peer,id){
    const d=state.defeat;
    const r=peer.target.rescue;
    if(!d?.multiplayer||d.returning||d.id!==id||defeatTime(d)>=rescueWindow||
       !r||r.targetId!==net.playerId||r.defeatId!==id||r.elapsed<rescueDuration||
       !canRescue(peer.target,state)||!clearReach(peer.target,3.1))return false;
    Object.assign(state,{defeat:null,hp:maxHp,regenWait:null,invulnerable:3,playerGuard:3,
      thirdPerson:views.walk,viewYaw:0,orbitTime:0,dodgeReady:0});
    cue('revive');
    say(peer.name+'把你救起来了！');
    updateTarget();
    return true;
  }
  const inRange=(b,r)=>b.visible&&clearReach(b,r);
  const withinReach=(b,mode)=>!b.hitFlee&&!b.gasFlee&&(b.chasing||mode>=2&&!roads.safe(state))&&
    inRange(b,repelRange[mode]);
  const headingTo=b=>Math.atan2(b.y-state.y,b.x-state.x);
  // A swept contact can span multiple packets or simulation frames.
  const contacted=new Set();
  function contact(b,mode,message,seconds){
    if(contacted.has(b)||b.hitFlee||b.resist>0||b.gasFlee>0)return false;
    if(net?.isClient){
      net.onBearRepel?.(bears.indexOf(b),mode);
    }else if(!impactBear(b,mode,state))return false;
    contacted.add(b);
    if(b.hitFlee>0)say(b.name+'逃回林里了！',1.5);
    else say(message,seconds);
    return true;
  }
  const attack = request => {
    if(state.driving||state.denimReady>0||state.trick||state.repelTime>0)return;
    // Keyboard and touch both select a move. An unnumbered attack still
    // uses the worn pair for callers that request the default action.
    const mode=request===true?repelMode(state.jeans):request;
    if(!Number.isInteger(mode)||!duration[mode])return;
    if(mode>moveLevel(state)){
      say('去牛仔裤店升到「'+moves[mode].garment+'」解锁这招',1.6);cue('deny');return;
    }
    const targets=bears.filter(b=>withinReach(b,mode))
      .sort((a,b)=>Number(a.resist>0)-Number(b.resist>0)||d2(a,state)-d2(b,state));
    specialPeer=targets.length?null:playerTarget(repelRange[mode]);
    if(!targets.length&&!specialPeer&&state.chase){say("等熊靠近再顶开",1);return}
    contacted.clear();
    state.repelSkill=mode;state.repelTime=duration[mode];state.toolTime=0;
    state.denimReady=mode===4?gasLife+.45:Math.max(1.15,state.repelTime+.2);
    const first=targets[0]??specialPeer?.target;
    state.repelYaw=first?headingTo(first):state.yaw+Math.PI;
    cancelStroke();
    state.tryAttack=false;
    state.springTarget=mode===1?targets[0]??null:null;
    state.springReach=mode===1&&first?clamp(d2(state,first)-1.06,.38,2.05):1.45;
    if(mode===1){
      cue("stretch");
      // Reserve the short wind-up without moving or hurting the bear.
      if(state.springTarget&&!state.springTarget.resist)state.springTarget.bracing=.20;
      return;
    }
    state.clampTarget=mode===2?targets[0]:null;
    state.clampReach=first?d2(state,first):2.25;
    if(mode===4)state.gasLeft=gasLife;
    // The nearest bear braces for the wind-up. A second bear keeps moving
    // and may leave the sweep, or walk into it from the other side.
    if(targets[0]&&!first.resist)first.bracing=mode===2?squeeze:mode===3?spinStart:.4;
    cue("repel",mode);
  };
  function updateDenim(dt){
    const id=state.repelSkill,t=duration[id]-state.repelTime;
    if(id===2&&specialPeer&&state.repelTime>0&&t<squeeze&&playerInRange(specialPeer,repelRange[2])){
      state.repelYaw=headingTo(specialPeer.target);
      state.clampReach=d2(state,specialPeer.target);
      if(t+dt>=squeeze)hitPlayer(specialPeer,'repel');
    }
    if(id===2&&state.repelTime>0&&state.clampTarget){
      const b=state.clampTarget;
      if(t<squeeze&&withinReach(b,id)){
        state.repelYaw=headingTo(b);
        state.clampReach=d2(state,b);
        if(t+dt>=squeeze&&!contact(b,2,'夹晕了，趁现在快跑！'))say('熊站稳了，快闪避！');
      }
      if(t+dt>=squeeze)state.clampTarget=null;
    }
    if(id===3&&state.repelTime>0){
      for(const b of bears){
        if(b.resist||!withinReach(b,id)||!crosses(t,t+dt,headingTo(b)-state.repelYaw,d2(state,b)))continue;
        contact(b,3,'甩飞了！',.85);
      }
      for(const peer of net?.peers?.values()??[]){
        const p=peer.target;
        if(!contacted.has(peer)&&crosses(t,t+dt,headingTo(p)-state.repelYaw,d2(state,p))&&
           hitPlayer(peer,'repel'))contacted.add(peer);
      }
    }
    if(state.gasLeft>0){
      state.gasLeft=Math.max(0,state.gasLeft-dt);
      const cloud=gasCloud(state);
      for(const b of bears)if(touchesGas(cloud,b)&&inRange(b,repelRange[4]))contact(b,4,'熊被熏跑了！',1);
      for(const peer of net?.peers?.values()??[]){
        if(!contacted.has(peer)&&hitPlayer(peer,'repel'))contacted.add(peer);
      }
    }
  }
  const scissors=state.offers.find(item=>item.key==='L1');
  const needsScissors=()=>scissors&&state.trips>0&&!state.owned.L.includes(1);
  const suggestScissors=()=>needsScissors()&&state.coins>=scissors.price;
  const sell = () => {
    const truckHere=state.truck&&nodes.T&&near(state.truck,nodes.T,6.2);
    if (!state.carrying&&state.cargo.length&&!truckHere) { cue("deny");say("把车开到收木场再卖车货"); return; }
    if(truckHere&&state.cargo.length&&Math.abs(state.truck.speed)>.4){
      say("先停稳再交货");return;
    }
    const logs=truckHere?physics.saleCargo():[];
    if(truckHere&&state.cargo.length&&!logs.length&&!state.carrying){
      say("等木头在车上放稳");return;
    }
    if (state.carrying) logs.push(state.carrying);
    if (state.chase) { cue("deny");say("先摆脱护林熊，才可交货"); return; }
    if (!logs.length) { cue("deny");say("没有木头可交货"); return; }
    const paid=logs.reduce((total, log) => total + logPrice(log), 0);
    cue("sale");state.alerted=false;state.noise=0;state.chopNoiseActive=false;noiseLimit=null;state.lastShop="";
    state.coins+=paid;state.trips=(state.trips||0)+1;
    state.tutorial=false;
    for(const log of logs)physics.removeLog(log);
    // Only timber counts toward the challenge, even when a log has won a multiplier.
    const value=logs.reduce((sum,log)=>sum+log.basePrice,0);
    const record=value>state.bestOrder;
    const achieved=state.bestOrder<state.orderGoal&&value>=state.orderGoal;
    state.bestOrder=Math.max(state.bestOrder,value);
    state.lastOrder={count:logs.length,paid,value,record,achieved};
    state.braced=false;state.crossed="";state.ramLost=false;
    net?.onSell?.(logs,paid,value);
    let note=record?" · 单趟新纪录！":"";
    if(needsScissors())note=suggestScissors()?" · 去工具铺买剪刀":" · 剪刀还差 "+(scissors.price-state.coins)+" 金";
    if(achieved)note=" · 300 金大单达成！";
    say("整单交货  +"+paid+" 金币"+note,achieved?4:2.5);
  };
  function reachableLog(){
    let best=null,score=Infinity;
    for(const log of [...state.drops,...state.cargo]){
      if(log.falling||log.inFlight||!log.axis||lockedStake(state.roulette,log))continue;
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
  function handleWood(seconds){
    if(state.driving){say("先停稳下车，再搬木头");return}
    if(state.carrying){
      dropWood(seconds);return;
    }
    if(state.trick?.handsFree){say("落地后再抬木头",.8);return}
    const log=reachableLog();
    if(log&&log.carrierId&&net&&log.carrierId!==net.playerId){
      say("队友正扛着这根木头",1);return;
    }
    if(log&&physics.pick(log)){
      // Let the player see their route after looking down to pick up a log.
      if(state.thirdPerson&&state.skateboard&&!state.onBed&&state.pitch<0)state.pitch=0;
      cue("pickup");state.toast="";
      net?.onLogPick?.(log);
      return;
    }
    if(state.roulette.near&&state.roulette.logs.length){
      say(state.roulette.round?.rolling?"等弹珠停稳再取木":"走近地毯上的原木再取回");
      return;
    }
    say("等木头落地，靠近后按右键抬起");
  }
  function trade(){
    if(nodes.T&&near(state,nodes.T,6.2)){sell();return}
    const shop=shopAtPlayer();
    if(shop==="Z"){say(table.hint());return}
    const offer=lookAtStock(state,shop,state.offers);
    if(offer&&state.repelTime>0)return;
    if(offer){
      if(net?.purchasePending)return say('正在结账，请稍候');
      transact(state,offer,say,cue,canDrive,net?.onSpend);
    }
    else say(shop?"走近商品看价格":"在收木场圆台交货，购物请走进店内");
  }
  function nearBoard(){
    if(!state.skateboard||state.air||state.onBed)return;
    let best=state.skateboard,range=d2(state,best);
    if(range>2.4||!stepAccess(best.x,best.y))best=null;
    if(state.starterBoard)for(const {target:p} of net.peers.values()){
      const board=p.skateboard;
      if(!board?.starter||p.skating||p.rideHome)continue;
      const distance=d2(state,board);
      if(distance>2.4||best&&distance>=range||!stepAccess(board.x,board.y))continue;
      best=board;range=distance;
    }
    return best;
  }
  function toggleSkateboard(nearby){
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
      if(!nearby){say("走近滑板按 F 上板",1.3);return}
      if(s.starterBoard){
        s.seatPending=performance.now()+2500;
        net.requestBoard(nearby.starter??s.starterBoard);
        return;
      }
      s.x=p.x;s.y=p.y;s.skateYaw=s.yaw;
      s.skating=true;
      cue('board',skateboard.id);
    }
    cancelStroke();
    s.dodge=s.skateSpeed=s.carve=s.blocked=0;
    s.running=false;s.toast="";
    if(s.carrying)physics.moveGrip();
  }
  function setStartingBoard(board){
    const s=state;
    if(!s.starterBoard)return;
    const {starter,...spot}=board;
    Object.assign(s.skateboard,spot);
    s.starterBoard=starter??null;
    // Someone else took our original deck. The replacement is still free.
    if(!starter){
      const waiting=s.seatPending;
      s.seatPending=false;
      if(waiting&&!s.defeat&&!s.reaction&&!s.rideHome&&!s.passenger&&!s.driving&&!s.skating&&nearBoard())
        toggleSkateboard(s.skateboard);
    }
    updateTarget();
  }
  function syncPassenger(){
    const s=state,truck=net?.peers.get(s.passenger)?.current.truck;
    if(!truck)return;
    s.passengerTruck=truck;
    s.x=truck.x;s.y=truck.y;s.yaw=truck.yaw;
  }
  function setPassenger(driverId){
    const s=state;
    s.seatPending=false;
    if(driverId===s.passenger)return;
    if(driverId){
      const driver=net?.peers.get(driverId);
      if(!driver?.target.truck||s.defeat||s.reaction)return;
      cancelStroke();stopTurning(s);petWork.reset();
      s.passenger=driverId;
      // A board reply can arrive before the first interpolation frame.
      driver.current.truck??={...driver.target.truck};
      syncPassenger();
      s.onBed=s.onRock=s.running=s.repelPrompt=false;
      s.air=s.vertical=s.blocked=s.gasLeft=s.repelSkill=0;s.tryAttack=false;
      s.lockedTree=-1;s.moveBasis=s.rescueTarget=null;
      s.rescueTargets.length=0;
      s.thirdPerson=views.passenger;
      cue('board',s.ride);
      say(s.ride===3?'坐上了电动车后座':'坐上了'+rides[s.ride].name+'副驾');
    }else{
      const t=s.passengerTruck;
      const exit=passengerExit(t,canStand,obstructed);
      if(exit)Object.assign(s,exit);
      cue('leave',t.ride);
      s.passenger=s.passengerTruck=null;
      s.thirdPerson=views.walk;
      s.mapOpen=s.mapPaused=false;
      s.yaw+=s.viewYaw;
      say('下车了',1.2);
    }
    s.pitch=s.viewYaw=s.orbitTime=0;
    updateTarget();
  }
  function board(){
    if(state.seatPending)return;
    if(state.passenger){
      const peer=net.peers.get(state.passenger);
      if(peer&&performance.now()-peer.lastSeen<1000&&!passengerStopped(peer.target.truck)){
        cue('deny');say('等车停稳再下车',1.4);return;
      }
      if(!passengerExit(state.passengerTruck,canStand,obstructed)){
        cue('deny');say('车边太挤，挪一下车再下车');return;
      }
      state.seatPending=performance.now()+2500;
      net.requestPassenger(null);
      return;
    }
    const driver=findPassengerSeat(state,net?.peers,obstructed);
    if(driver){
      state.seatPending=performance.now()+2500;
      net.requestPassenger(driver.id);
      return;
    }
    if(!state.driving&&state.skateboard){
      const nearby=!state.skating&&nearBoard();
      if(state.skating||nearby||!state.truck){toggleSkateboard(nearby);return}
    }
    const truck=state.truck;
    if(!truck)return;
    if(!state.driving){
      if(state.carrying){say("先放下木头，再上车");return}
      if(!atTruck(3.4)){say("走到车身旁再上车");return}
      state.onBed=state.onRock=false;
      state.air=state.vertical=state.blocked=state.dodge=state.repelTime=state.repelSkill=0;state.running=false;
      state.gasLeft=0;state.clampTarget=state.springTarget=null;
      state.moveBasis=null;state.viewYaw=state.orbitTime=0;cue("board",truck.ride);
      state.driving = true; state.yaw=truck.yaw;state.pitch=0; state.x = truck.x; state.y = truck.y;
      net?.sendState?.();
      say(state.cargo.length?"运木进镇会引来熊 · 到收木场听钟脱险":"W 起步 · 停稳按 F 下车");
      return;
    }
    if(state.driving&&Math.abs(state.truck.speed)>=.4){cue("deny");say("松开油门，停稳后下车");return}
    if (state.driving && Math.abs(state.truck.speed) < .4) {
      for(const a of [Math.PI/2,-Math.PI/2,.94,-.94,2.18,-2.18,0,Math.PI]){
        const x=truck.x+2.3*Math.cos(a+truck.yaw),y=truck.y+2.3*Math.sin(a+truck.yaw);
        if(canStand(x,y)&&truckAccess(x,y)){
          cue("leave",state.ride);state.yaw+=state.viewYaw;state.viewYaw=state.orbitTime=0;state.driving=false;state.x=x;state.y=y;truck.speed=0;
          net?.sendState?.();say("下车了");return;
        }
      }
      cue("deny"); say("车边太挤，挪一下车再下车");
    }else cue("deny");
  };
  // Targets are places, never the lane sample used by the driving simulation.
  function lesson(s,tree,shop,safe,east){
    // Context actions remain available after the one-time coaching is done.
    if(s.repelPrompt&&!shop)return "按 1 攻击";
    if(s.cableAction)return liftPrompt(layout,s);
    if(s.chase&&s.carrying&&s.danger<6)return s.dodgeReady?"横移躲开 · 长按右键抛木":"X 闪避 · 长按右键抛木";
    if(s.tradeAction==="交货")return "E 交货";
    if(shop==="Z"&&!s.chase)return table.hint();
    if(s.approach)return "正在靠近"+trees[s.approach.hit.index].wood.name+(isSaw(s.axe)?" · 松开取消":" · 移动或转向取消");
    if(s.stroke?.saw&&!s.stroke.ending)return "持续锯切 · 松开停止";
    if(s.skating&&(s.onBed||s.onRock)&&!s.carrying)return "滑回地面再下板";
    if(!s.driving&&!s.chase&&!s.onBed&&(s.carrying||!s.woodAction)){
      const display=nearDisplay();
      if(display)return display.id===3?"对准后座按空格跳上去，向侧架放木":"朝车斗按空格跳上去";
    }
    if(s.target?.scissors&&!s.chase){
      if(shop)return s.offer?"":"剪刀在后墙最左边，走近对准它";
      if(s.driving&&near(s,nodes.L,12))return "停稳后按 F 下车，进工具铺买剪刀";
      return "去工具铺 · 剪刀 "+scissors.price+" 金币";
    }
    if(shop&&!s.onBed)return s.offer?"":"走近商品看价格";
    const route=inTutorial(s)?"沿虚线":"";
    if(s.carrying){
      if(s.onBed)return "站稳后右键放下";
      if(s.truck?.ride===3&&atTruck(3.4))return "对准后座按空格跳上去，向侧架放木";
      if(s.truck&&atRear(s,s.truck,s.truck.ride))return "朝车斗按空格跳上去";
      if(s.boardAction==="上板")return "F 上板 · 右键放下 · 长按抛木";
      if(!s.skating)return route+(s.target?.board?"找滑板":"去收木场")+" · 右键放下 · 长按抛木";
      if(s.x>=nodes.Q?.x&&s.x<nodes.M?.x)return "北走石桥 · 中路沿倒树过河";
      return s.x<east?"W 滑行 · Shift 加速 · 空格 随机花式 · F 下板":route+"滑到红顶棚";
    }
    if(!s.chase&&s.truck?.tailgate>0&&!s.onBed&&!s.driving&&!s.woodAction&&!s.cargo.length)
      return "朝车斗按空格跳上去 · F 驾驶";
    if(s.blocked>.64)return s.driving?"S 倒车，转动方向":"空格 跳过矮障碍";
    if(s.driving){
      if(s.windup)return "A 或 D 侧转，躲开撞击！";
      if(s.truck.bounce>.56)return "路面起伏，松油门护木";
      if(nodes.O&&near(s,nodes.O,23))return "前方双缆站 · 人车一起回家";
      if(Math.abs(s.truck.speed)>.8)learned.add("drive");
      if(s.tutorial&&!learned.has("drive"))return "W 起步";
      if(s.cargo.length&&!s.crossed&&nodes.M&&s.x>nodes.M.x-36&&s.x<nodes.M.x&&Math.abs(s.y-nodes.M.y)<8)
        return s.treeBridge.phase==='open'?"沿树干中心直行":"等树倒稳，沿树干过河";
      if(s.cargo.length&&s.x<east&&!s.crossed)return "北石桥护货 · 中路倒树过河";
      if(!s.trips&&s.cargo.length)return "沿上山路牌找红顶木棚";
      if(s.cargo.length)return route+"去收木场";
      if(safe&&Math.abs(s.truck.speed)<.4)return "F 下车";
      if(safe&&s.trips&&near(s,nodes.T,20))return "沿商铺上山，尽头坐缆车";
      return "";
    }
    if(s.chase){
      if(s.firstAlarm>0&&s.danger>6){
        if(s.carrying)return s.dodgeReady?"绕树躲开":"X 闪避，先躲熊";
        return "停手！绕树躲开，别硬扛";
      }
      if(s.dodge>0||s.repelTime>0)return "";
      if(s.windup)return s.dodgeReady<=0?"X 闪避":"空格 跳开";
      if(s.tutorial&&!learned.has("dodge"))return "X 朝移动方向闪避";
      return s.boardAction&&s.cargo.length?"F 上车":"";
    }
    if(s.skating&&s.skateSpeed>1&&!s.woodAction&&!s.swing)return "空格 随机花式 · F 下板";
    if(s.woodAction&&s.boardAction==="上板")return "F 上板 · 右键 抬起";
    if(s.woodAction)return s.boardAction&&s.cargo.length?"F 上车 · 右键 重新抬起":"右键 "+s.woodAction;
    if(s.boardAction==="上板")return "F 上板";
    if(!shop&&s.axe===glove.level)return "左键 出拳 · "+(s.snapCooldown>0?"响指 "+Math.ceil(s.snapCooldown)+" 秒":"R 打响指");
    if(s.drops.some(d=>d.falling))return "树正在倒下 · 落地后按右键抬起";
    if(s.boardAction&&s.cargo.length)return "F 上车运木";
    if(tree&&s.prediction){
      const warning=noiseWarning(s);
      if(warning)return warning;
      if(s.prediction.level>=yellowLine&&s.noise>0)return "下一击可能惊熊";
      const action=isSaw(s.axe)?"按住左键 锯切":"左键 "+equipped(s).action;
      return (s.lockedTree===tree.index?"已锁定"+tree.wood.name+" · ":"")+action;
    }
    if(s.skating)return "W 滑行 · Shift 加速 · 空格 随机花式 · F 下板";
    if(s.boardAction)return "F 上车";
    // Movement tips live in the manual. The first trip has one pinned goal.
    return "";
  }
  function updateTarget(){
    if(state.passenger){
      const s=state;
      s.action=s.boardAction="下车";
      s.shop=s.tradeAction=s.woodAction=s.cableAction="";
      s.target=s.prediction=s.offer=null;
      s.atMirror=s.canCut=false;
      s.hint=(s.ride===3?"后座":"副驾")+" · "+(passengerStopped(s.passengerTruck)?"F 下车":"停稳后按 F 下车");
      return;
    }
    const s=state,tree=focus(),nearby=atTruck(3.4);
    const loaded=!!(s.carrying||s.cargo.length),atMill=nodes.T&&near(s,nodes.T,6.2);
    const deliverable=s.carrying||s.cargo.length&&s.truck&&nodes.T&&near(s.truck,nodes.T,6.2);
    const drop=!s.carrying&&!s.driving&&reachableLog(),shop=shopAtPlayer();
    const loose=(!tree||s.tutorial)&&!s.driving&&nearest(s.drops,24);
    const boardable=nearby&&!s.carrying;
    const driver=findPassengerSeat(s,net?.peers,obstructed);
    const nearbyBoard=!s.skating&&!s.driving&&nearBoard();
    s.boardAction=driver?"搭车":s.skating?(s.onBed||s.onRock?"":"下板"):s.driving?"下车":nearbyBoard?"上板":boardable?"上车":"";
    const go=(pos,label,stage,key=stage+':'+label)=>{
      if(!pos){s.target=null;return}
      // A route is semantic, not a fresh nearest-object query every frame.
      // Keep its object while its coordinates update (for a parked board or
      // truck), so looking aside cannot make the dotted line hop.
      const target=s.target?.key===key?s.target:{key};
      Object.assign(target,{x:pos.x,y:pos.y,label,stage});
      s.target=target;
      if(pos===nodes.L)target.scissors=suggestScissors();
    };
    s.cableAction=nearLift(layout,s)?"回家":"";
    if(s.cableAction)go(nodes.O,"山顶双缆站",6);
    else if(s.driving&&!roads.safe(s)&&(s.chase||s.x>nodes.Q?.x)&&!loaded)go(nodes.T,"山腰收木场",4);
    else if(atMill&&deliverable||s.driving&&s.cargo.length)
      go(nodes.T,"山腰收木场",4);
    else if(shop==="Z"&&s.x>=nodes.Z.x)go(nodes.Z,nodes.Z.name,5);
    else if(s.carrying&&s.onBed)go(s.displayBeds[s.displayId]??s.truck,"摆好木头再放下",2);
    else if(s.carrying&&!s.skating&&!s.deliveryChase&&s.skateboard&&(!nodes.T||d2(s,s.skateboard)<d2(s,nodes.T))){
      go(nearbyBoard||s.skateboard,s.boardAction==="上板"?"扛木上板":"扛木去找滑板",3,'carry-board');
      s.target.board=true;
    }else if(s.carrying)go(nodes.T,!s.skating?"送到收木场":s.x<east?"踩滑板送到收木场":"滑到山腰收木场",3);
    else if(s.cargo.length)go(s.truck,"上车运木",3);
    else if(drop)go(drop,"抬起原木",2);
    else if(loose&&!shop)go(loose,"靠近原木",2);
    else if(shop)go(nodes[shop],nodes[shop].name,5);
    else if(atMill&&suggestScissors())go(nodes.L,"工具铺",5);
    else if(atMill&&needsScissors())go(nearestTree()??nodes.H,"回林里砍树",1);
    else if(roads.safe(s)){
      const store=roads.stores(s);
      if(nodes.O&&(s.lastShop==="Z"||near(s,nodes.O,24)))go(nodes.O,"山顶双缆站",6);
      else if(store)go(store.destination,store.destination.name,5);
    }else if(s.truck&&!s.driving&&s.x>east)go(s.truck,"返回停车处",3);
    else{
      const pinned=s.tutorial&&/^tree:/.test(s.target?.key??'')&&trees[Number(s.target.key.slice(5))];
      const t=canFell(pinned)?pinned:tree||(s.x<=42&&nearest(starterTrees,999,canFell))||nearestTree();
      if(t)go(t,tree?tree.wood.name+" · 耐久 "+(tree.wood.hp-tree.hits)+"/"+tree.wood.hp:s.axe?"砍一棵树":"空手捶倒一棵树",1,'tree:'+t.index);
      else go(nodes.H,"回木屋",6);
    }
    s.woodAction=drop?"抬起":s.carrying?"放下":"";
    s.shop=shop||"";
    if(shop)s.lastShop=shop;
    s.offer=lookAtStock(s,shop,s.offers);
    const intent=verb(s,s.offer);
    s.tradeAction=atMill&&deliverable?"交货":intent==="已装备"?"":intent;
    if(shop==="Z"){
      const {logs,bet,round,near,settling}=s.roulette;
      s.tradeAction="";
      if(near&&!round?.rolling){
        if(drop&&logs.includes(drop))s.woodAction="取回";
        if(!s.carrying&&!settling&&canStakeAll(logs,bet))s.tradeAction="转动";
      }
    }
    s.atMirror=facingMirror(s,mirror);
    if(s.atMirror)s.tradeAction="换装";
    s.rescueTarget=rescueTarget(s.rescueTargets);
    if(s.rescueTarget?.ready)s.tradeAction="救援";
    s.action=s.tradeAction||s.woodAction||s.boardAction||"";
    s.canCut=!!tree&&!s.driving&&!s.carrying&&!s.snapTime;
    s.prediction=s.canCut&&tree?nextHit(s,tree):null;
    s.leftHome=learned.has("walk");
    s.hint=driver?"F 搭车 · "+rides[driver.target.truck.ride].name+(driver.target.truck.ride===3?"后座":"副驾"):
      s.atMirror?"E 换装 · 打开表情屋":lesson(s,tree,shop,roads.safe(s),east);
    if(!driver&&!s.chase&&!shop&&!s.driving&&!s.carrying&&!s.approach&&s.canCut&&!s.stroke&&
      (s.pet==="Naiwa"||s.pet==="Raccoon"&&tree.hits>=tree.wood.hp/2)&&!s.petWork){
      s.hint+=(s.hint?" · ":"")+"P 派工";
    }
  }
  function disembark(){
    if(state.truck)Object.assign(state.truck,cableParking,{bounce:0,bend:0,lean:0});
    // Keep the truck's boarding action available when both are owned.
    parkBoard(!state.truck);
    Object.assign(state,passengerStop,{thirdPerson:views.walk,lastShop:"",shock:0,
      ramLost:false,crossed:"",braced:false});
    if(net?.boardSlot!=null){
      const spot=boardSpot(true,net.boardSlot);
      const x=state.x+.69*(spot.x-state.x),y=state.y+.69*(spot.y-state.y);
      if(canStand(x,y))Object.assign(state,{x,y});
      separatePlayers();
    }
    physics.arriveHome();
    toastTime=0;
    updateTarget();
  }
  function skate(dt,forward,right,mag,motionYaw){
    // Use walking clearances on the narrow bridge. Ease up to cruising speed,
    // coast briefly on release and allow precise positioning at the tailgate.
    const s=state,loading=s.air<3&&((s.truck&&atRear(s,s.truck,s.truck.ride))||nearDisplay());
    const top=loading?3.8:s.running?skateboard.speed:6.5;
    const target=Math.min(1,mag)*top*(1-.38*waterDepth(layout,s.x,s.y));
    if(mag)s.skateYaw=motionYaw;
    const turning=loading||!mag||s.thirdPerson?0:Math.atan2(forward<0?-right:right,Math.abs(forward));
    s.carve+=(turning-s.carve)*(1-Math.exp(-dt*9));
    s.skateSpeed=loading?target:mag?Math.min(target,s.skateSpeed+skateboard.launch*dt):Math.max(0,s.skateSpeed-28*dt);
    const x=s.x,y=s.y;
    if(s.skateSpeed||s.air)walk(s,s.skateSpeed*dt,s.skateYaw);
    if(dt>0)s.skateSpeed=Math.min(s.skateSpeed,Math.hypot(s.x-x,s.y-y)/dt);
  }
  const step = (dt, controls = {}) => {
    state.openMirror=false;
    state.throwAim=null;
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .12);
    if(!net)state.dayTime+=dt;
    state.throwTime=Math.max(0,state.throwTime-dt);
    if(state.defeat){
      const fall=state.defeat;
      const helper=fall.multiplayer&&!state.hp&&!fall.returning&&rescuerFor(net.playerId,fall.id);
      stepDefeat(state,dt,physics,cue,homeReset,controls.returnHome&&!helper);
      const d=state.defeat;
      if(d?.multiplayer&&!state.hp&&d.elapsed>=landTime){
        if(net.isClient)net.tickClientBears?.(dt);
        else{pursuit.tick(dt);pursuit.status()}
        const previous=d.rescuer;
        d.rescuer=helper?.current?.rescue;
        if((previous?.elapsed??0)<rescueImpact&&d.rescuer?.elapsed>=rescueImpact)cue('compress');
      }
      if(!d)separatePlayers();
      return state;
    }
    if(state.rideHome){
      rideStep(state,dt,disembark);
      return state;
    }
    if(state.seatPending&&performance.now()>state.seatPending){
      state.seatPending=false;
      say("请求超时，请重试",1.5);
    }
    if(state.rescue||state.seatPending)controls={};
    if(state.passenger){
      syncPassenger();
      const {board,map,look,turn,orbiting,pitch,camera,reset}=controls;
      controls={board,map,look:(look||0)+(turn||0),orbiting,pitch,camera,reset};
    }
    if(controls.map||state.mapOpen){
      if(controls.map){
        cancelStroke();state.mapOpen=!state.mapOpen;
      }
      // Keep the reading pause at rest, in the cab and mid-trick. As
      // soon as the player moves, use the regular locomotion and physics
      // tick, including the board's short roll after releasing the stick.
      const {forward,right,run,turn,look,mouseLook}=controls;
      const moving=forward||right||turn||look||state.skateSpeed;
      const pause=state.driving||!!state.passenger||!!state.trick||!moving;
      state.mapPaused=state.mapOpen&&pause;
      if(pause){
        if(!state.driving&&!state.trick)state.running=false;
        if(!state.mapOpen)updateTarget();
        return state;
      }
      controls={forward,right,run,turn,look,mouseLook};
    }
    state.playerGuard=Math.max(0,state.playerGuard-dt);
    const recoil=state.bearRecoil;
    // Both reactions can finish during movement. Their last frame still interrupts healing.
    const reactingAtStart=!!(state.reaction||recoil);
    if(state.reaction||recoil&&recoil.duration-recoil.left<recoil.travel)
      controls={reset:controls.reset,look:controls.look,pitch:controls.pitch,
        mouseLook:controls.mouseLook,orbiting:controls.orbiting};

    if(controls.trade&&net){
      const target=rescueTarget();
      if(target?.ready)startRescue(target.id);
      if(state.rescue||state.rescueTarget?.ready)controls={};
    }
    if(controls.trade&&facingMirror(state,mirror)){
      cancelStroke();
      state.openMirror=true;
      return state;
    }
    if((controls.cable||controls.trade)&&nearLift(layout,state)&&!state.shop){
      if(boardLift(layout,state,say,cue)){
        clearActivity();
      }
      return state;
    }
    state.snapCooldown=Math.max(0,state.snapCooldown-dt);
    if(state.snapCooldown<1e-8)state.snapCooldown=0;
    if(controls.reset){
      if(state.passenger){
        net.requestPassenger(null,true);
        setPassenger(null);
      }
      cue("home");
      parkBoard();
      if(state.truck&&!state.cargo.length&&!hasPassenger(net?.peers,state.playerId))
        Object.assign(state.truck,layout.loanTruck?loanParking:cableParking);
      homeReset("回到木屋");return state;
    }
    // Use simulation time. Simply walking, looking or locking a tree does not
    // prolong a raised grip. Holding a saw starts the idle timer on release.
    const held=controls.holding??controls.holdStrike??false;
    if(!held||controls.released){
      heldBear=null;
      state.stopCut=false;state.heldTree=-1;
      // A tap completes its own stroke. Releasing a hold cancels only the
      // pending follow-up, never a contact that already dealt damage.
      if(state.stroke?.repeat&&!state.stroke.landed)cancelStroke();
    }
    if(controls.dodge){
      if(state.dodgeReady>0||state.driving)controls={...controls,dodge:false};
      else cancelStroke();
    }
    const usingTool=controls.strike||controls.snap||held||lastTool!==state.axe;
    state.toolIdle=usingTool?0:Math.min(3,state.toolIdle+dt);
    lastTool=state.axe;
    state.ramShake=Math.max(0,(state.ramShake||0)-dt);
    if(!net?.serverWorld)stepTreeBridge(layout,state,dt,say,cue);
    const beforeX=state.driving?state.truck.x:state.x,beforeY=state.driving?state.truck.y:state.y;
    // A pickup press never becomes a throw. A lost grip, pause or new
    // piece of wood invalidates the original press before it can fire.
    const woodPress=state.carrying&&!controls.cancel&&controls.woodLog===state.carrying;
    if(woodPress&&controls.woodRelease!=null)controls={...controls,wood:true};
    const aiming=woodPress&&(controls.woodRelease??controls.woodHold)>=throwDelay;
    const task=state.approach;
    const busy=state.driving||state.passenger||state.carrying||state.snapTime>0||state.repelTime>0;
    const cancel=controls.dodge||controls.board||controls.wood||controls.bet||controls.trade||controls.attack||controls.camera||controls.cancel;
    // Holding W into a trunk must not push the hands through the bark during
    // the backswing. Strafing or backing off still cancels an approach.
    const aimed=task?.hit??(state.swing>0&&state.swingTree>=0?{index:state.swingTree}:controls.strike&&controls.hit);
    const target=trees[aimed?.index];
    const brace=!busy&&!cancel&&canFell(target)&&controls.forward>0&&
      !controls.right&&!controls.jump&&d2(state,target)<=workDistance(target)+.04+8*dt;
    const forward=brace?0:Number(controls.forward)||0;
    const manual=!!(forward||controls.right||controls.jump||(!controls.aim&&(controls.turn||controls.look||controls.pitch)));
    const interrupt=manual||busy||cancel||state.stopCut||state.dodge>0;
    state.autoMoving=false;
    state.lockedTree=!busy&&canFell(trees[controls.lock])?controls.lock:-1;
    state.aimPoint=state.lockedTree>=0?controls.aimPoint??null:null;
    if(task&&(interrupt||task.tool!==state.axe||trees[task.hit.index].cut||
      !isSaw(task.tool)&&controls.aim&&controls.hit?.index!==task.hit.index))state.approach=null;
    const startSaw=sawTrigger(dt,controls,interrupt);
    const repeatBear=held&&heldBear&&!interrupt&&reachableBear(heldBear);
    const repeat=held&&state.heldTree>=0&&!task&&!interrupt&&!trees[state.heldTree]?.cut&&
      (controls.hit===undefined?focus()?.index:controls.hit?.index)===state.heldTree;
    const saw=isSaw(state.axe);
    const press=!saw&&controls.strike&&(!held||state.heldTree<0);
    // Keep at most one early click, tied to the bark it was aimed at.
    // Never move the follow-up to a newly exposed tree or walk after it.
    if(queuedTap&&(press||task||interrupt||state.shop||controls.snap||queuedTap.tool!==state.axe||
      queuedTap.tree.cut||!near(state,queuedTap.tree,queuedTap.range)||
      (queuedTap.centered&&controls.lock!=null&&controls.lock!==queuedTap.tree.index)))queuedTap=null;
    if(press&&!task&&!interrupt&&!state.shop&&tapCooldown>1e-8&&tapCooldown<=.10+1e-8){
      const tree=controls.hit===undefined?focus():trees[controls.hit?.index];
      if(canFell(tree)&&tree.index===state.swingTree){
        queuedTap={tree,tool:state.axe,hit:controls.hit,centered:controls.lock===tree.index,
          range:controls.hit?workDistance(tree)+.04:2.45};
      }
    }
    const tap=press||!!queuedTap;
    const trigger=!state.snapTime&&!controls.attack&&!state.shop&&!state.driving&&!state.repelTime&&!state.stopCut&&!controls.dodge&&!state.dodge&&(saw?startSaw:tap||repeat||repeatBear);
    if(state.skating&&(state.approach||trigger||brace||controls.wood||controls.bet||controls.trade))state.skateSpeed=0;
    const motionYaw=orbit(state,controls,forward,dt);
    if(aiming&&state.thirdPerson)face(state,state.yaw+state.viewYaw);
    state.pitch = clamp(state.pitch + (Number(controls.pitch) || 0), state.driving||state.passenger?-.75:-1.52, .75);
    if(!state.driving)ramming.clear();
    if (state.passenger) {
      if(controls.board)board();
    } else if (state.driving) {
      const ride=rides[state.ride];
      const truck=state.truck;
      const handling=vehicleHandling(physics.cargoLoad(),truck.speed,ride);
      const throttle=clamp(Number(controls.forward)||0,-1,1);
      const desired=throttle*(throttle<0?4:handling.topSpeed);
      const brake=Math.abs(desired)<Math.abs(state.truck.speed)||state.truck.speed*desired<0;
      const limit=dt*(brake?handling.brake:handling.launch);
      state.truck.speed+=clamp(desired-state.truck.speed,-limit,limit);
      const travel=truck.speed/ride.speed;
      const steer=(Number(controls.turn)||0)*.7+(Number(controls.right)||0)*ride.turn*dt;
      const steering=steer*(1-.18*(truck.topHeavy||0)*Math.abs(travel))
        +dt*.17*(truck.bias||0)*travel;
      const old = { x: state.truck.x, y: state.truck.y };
      const rough=surface(old.x,old.y,state.truck.yaw);
      // Keep road handling unchanged. On steep banks, project wheel
      // travel onto the map along the heading, never across the slope.
      const steep=smooth((Math.abs(rough.grade)-.25)/.35);
      const horizontalSpeed=truck.speed/Math.hypot(1,rough.grade*steep);
      const jolt=Math.abs(rough.curvature)*horizontalSpeed**2;
      state.truck.bounce=(state.truck.bounce||0)*Math.exp(-dt*7)+Math.min(1,jolt/18)*dt*7;
      const hitWall=!drive(horizontalSpeed*dt,steering);
      if(state.orbitTime){
        const offset=state.viewYaw+state.yaw-state.truck.yaw;
        state.viewYaw=Math.atan2(Math.sin(offset),Math.cos(offset));
      }
      state.yaw=state.truck.yaw;
      state.x = truck.x; state.y = truck.y;
      checkRams(dt?truck.speed:0);
      const speed=Math.abs(state.truck.speed);
      if(hitWall){cue("impact",speed);state.truck.speed*=.12}
      if((hitWall&&speed>3||jolt>22&&speed>4.5)&&state.cargo.length&&!(state.shock>0)){
        if(!hitWall)cue("jolt");
        state.shock=1.6;
        say("车身颠簸，松油门稳住木头");
      }
      state.shock=Math.max(0,(state.shock||0)-dt);
    } else {
      const right = Number(controls.right) || 0;
      const mag = Math.hypot(forward, right);
      if(controls.jump&&(!state.air||state.onBed||state.onRock)){
        state.trick=state.skating?pickTrick(!!(state.carrying||controls.wood)):null;
        if(state.trick)cue('pop',state.trick.id);
        state.onBed=state.onRock=false;
        state.vertical=state.jumpVelocity=state.carrying?8.7:9.4;
      }
      if(controls.dodge&&state.dodgeReady<=0){
        state.dodge=.32;state.dodgeReady=3;
        state.dodgeYaw=mag>.1?motionYaw:state.yaw+Math.PI/2;
        learned.add("dodge");cue("swipe");
      }
      const vz=state.vertical;
      // Air is the support height above terrain. The board's deck adds
      // the same offset to the rider, camera and shoulder grip.
      if(!state.onBed&&!state.onRock){
        const bed=vz<0?bedHeight(state.x,state.y):0;
        const top=vz<=0&&state.air?supportHeight(state.x,state.y):0;
        const floor=Math.max(bed,top),next=state.air+(vz-11*dt)*dt;
        const landed=floor>0&&state.air>=floor-.02&&next<=floor;
        state.onBed=landed&&bed>=top;
        state.onRock=landed&&top>bed;
        state.air=landed?floor:Math.max(0,next);
        state.vertical=state.air&&!landed?vz-22*dt:0;
        if(state.trick&&(!state.air||landed)){
          cue('land',state.trick.id);
          state.trick=null;
        }
      }
      state.running=!!controls.run&&mag>.1;
      separatePlayers();
      if(state.reaction)moveReaction(state,dt,walk);
      else if(state.dodge>0){
        const speed=state.carrying?9:14;
        walk(state,Math.min(dt,state.dodge)*speed,state.dodgeYaw);
      }
      else if(state.skating)skate(dt,forward,right,mag,motionYaw);
      else if(mag||vz){
        const stride=(state.carrying?3.8:5)*(state.running?1.6:1);
        const speed=Math.min(1,mag)*stride*(1-.38*waterDepth(layout,state.x,state.y));
        walk(state,speed*dt,motionYaw);
      }
      if(state.onBed){
        const floor=bedHeight(state.x,state.y);
        if(floor)state.air=floor;
        else state.onBed=false; // step off the edge, then fall under gravity
      }
      // A second jump from a high furnishing can reach the sloped rafters.
      // Reserve headroom for the standing avatar above its feet.
      const room=houses.find(h=>h.contains(state.x,state.y));
      if(state.air){
        let limit=room&&room.id!=="H"?room.ceiling-1.48:roofCeiling(state.x,state.y,state.air);
        if(state.skating)limit-=deckHeight;
        if(state.air>limit){
          state.air=limit;
          state.vertical=Math.min(0,state.vertical);
        }
      }
      if(!learned.has("walk")&&room?.id!=="H"&&d2(state,home)>4){
        learned.add("walk");
        if(state.tutorial&&!state.denimReady&&houses.some(h=>h.id==="H"&&h.contains(beforeX,beforeY)))
          state.tryAttack=true;
      }
    }
    state.blocked=Math.abs(forward)+Math.abs(controls.right||0)>.4&&
      Math.hypot(state.x-beforeX,state.y-beforeY)<dt*.45?state.blocked+dt:0;
    const preparing=state.snapTime>glove.duration-glove.contact;
    passBridge(layout,state,{x:beforeX,y:beforeY},say,cue);
    delivery.tick(dt,beforeX,beforeY,!net?.isClient);
    const usingTable=!state.approach&&!preparing&&table.interact(controls);
    if(controls.snap&&state.axe===glove.level&&!state.shop&&!state.repelTime&&!state.dodge&&!state.snapTime)startSnap();
    else if(state.approach)advance(dt);
    else if(usingTable)state.stopCut=true;
    else if(trigger&&!cancel&&!(task&&manual)&&(tap?tapCooldown:attackCooldown)<=1e-8&&!preparing){
      if(startSaw)state.sawHold.started=true;
      const opponent=repeatBear?heldBear:bearTarget(controls);
      const peer=!opponent&&!queuedTap&&!repeat&&!state.carrying&&!controls.hit&&
        playerTarget(meleeReach(state.axe),true);
      if(opponent){
        queuedTap=null;
        swingAtBear(opponent);
      }else if(peer){
        if(state.thirdPerson)face(state,headingTo(peer.target));
        swing();
        state.stroke??={tool:state.axe,duration:state.swing,contact:.4,landed:false};
        state.stroke.peer=peer;
        if(!strokes[state.axe])cue('swipe');
      }else if(queuedTap){
        strikeTree(queuedTap.tree,queuedTap.hit);
        queuedTap=null;
      }else if(!state.carrying)beginCut(startSaw?state.sawHold.hit:controls.hit,manual);
      if(!tap&&repeat&&state.stroke&&!state.stroke.saw)state.stroke.repeat=true;
    }
    else if(!preparing&&controls.attack)attack(controls.attack);
    else if(!state.passenger&&!preparing&&(controls.wood||controls.board||controls.trade)){
      if(controls.wood)handleWood(woodPress?controls.woodRelease:undefined);
      else if(controls.board)board();
      else trade();
    }
    state.firstAlarm=Math.max(0,state.firstAlarm-dt);
    const elapsed=state.quiet;
    state.quiet+=dt;
    if(!state.petWork&&!state.stroke&&!controls.strike&&(!held||state.stopCut||state.carrying||state.heldTree===-1))
      state.noise=Math.max(0,state.noise-Math.max(0,state.quiet-Math.max(elapsed,quietDelay))*cooling);
    if(!state.noise)state.chopNoiseActive=false;
    if(state.noise<yellowLine)noiseLimit=null;
    if(state.snapTime>0){
      const before=state.snapTime;
      state.snapTime=Math.max(0,before-dt);
      if(before>glove.duration-glove.contact&&state.snapTime<=glove.duration-glove.contact)releaseSnap();
    }
    updateStroke(dt);
    petWork.tick(dt,controls,controls.pet?focus():null);
    const scraped=physics.tick(dt);
    if(scraped){
      net?.onLogDrop?.(scraped);
      cue("drop");
      say("木头蹭掉了，回去捡起来吧");
    }
    if(table.tick(dt))net?.onStakesSettled?.();
    // Contact is at full extension, 200 ms after the spring starts. Turning, stepping
    // away or getting a new obstacle in between can still cancel a hit.
    if(state.repelSkill===1&&state.repelTime>.520001&&state.repelTime-dt<=.520001){
      cue("repel",1);
      const b=state.springTarget;
      if(specialPeer&&hitPlayer(specialPeer,'repel')){
        state.repelYaw=headingTo(specialPeer.target);
      }
      if(b?.visible&&b.chasing&&near(state,b,3.25)&&!obstructed(state,b)){
        state.repelYaw=Math.atan2(b.y-state.y,b.x-state.x);
        state.springReach=clamp(d2(state,b)-1.06,.38,2.05);
        if(!contact(b,1,"把熊弹开了，快撤！"))say("熊站稳了，快闪避！");
      }
      state.springTarget=null;
    }
    updateDenim(dt);
    const hpBefore=state.hp;
    if(net?.isClient){
      net.tickClientBears?.(dt);
      pursuit.recoil(dt);
    }else pursuit.tick(dt);
    if(state.hp<hpBefore){
      if(state.bearRecoil){
        cancelStroke();
        state.running=false;state.skateSpeed=state.carve=0;state.trick=null;
      }
      cue('hurt',hpBefore-state.hp);
    }
    stepRecovery(state,dt,reactingAtStart||state.hp<hpBefore);
    if(state.defeat)return state;
    if(state.rescue){
      if(state.hp<hpBefore)state.rescue=null;
      else stepRescue(dt);
    }
    if(!net?.isClient)pursuit.status();
    if(!state.skating){state.skateSpeed=state.carve=0;state.trick=null}
    else{
      const p=state.skateboard;
      p.x=state.x;p.y=state.y;p.yaw=state.riderYaw;
    }
    state.repelTime=Math.max(0,state.repelTime-dt);
    if(!state.repelTime&&!state.gasLeft)state.repelSkill=0;
    // Show the full move without changing the player's saved view.
    // Lingering smoke and cooldowns don't keep the camera in third person.
    const mode=state.passenger?"passenger":state.driving?"drive":shopAtPlayer()?"shop":"walk";
    if(controls.camera)views[mode]=!views[mode];
    const thirdPerson=!!state.rescue||state.repelTime>0||views[mode];
    if(!thirdPerson&&state.thirdPerson&&!state.driving&&!state.passenger){state.yaw+=state.viewYaw;state.viewYaw=state.orbitTime=0}
    state.thirdPerson=thirdPerson;
    if(aiming&&state.carrying===controls.woodLog&&controls.woodRelease==null&&!state.bearRecoil)
      state.throwAim=physics.previewThrow(throwSpec(state,controls.woodHold));
    for(const key of ["dodge","dodgeReady","denimReady","toolTime"])state[key]=Math.max(0,state[key]-dt);
    if(state.dodgeReady<1e-8)state.dodgeReady=0;
    if(controls.board||controls.strike||state.chase||state.carrying)state.tryAttack=false;
    state.wading=state.driving||state.passenger||state.onRock?0:waterDepth(layout,state.x,state.y);
    stepWaterShake(state,dt);
    attackCooldown=Math.max(0,attackCooldown-dt);
    tapCooldown=Math.max(0,tapCooldown-dt);
    state.previousPunch=Math.max(0,state.previousPunch-dt);
    state.swing=Math.max(0,state.swing-dt);
    // Speed up only the return stroke after a tap. The impact time and
    // a held tool's cadence are unchanged.
    const stroke=state.stroke;
    if(stroke?.landed&&stroke.tool&&!stroke.saw&&(!held||queuedTap)){
      const contact=stroke.duration*stroke.contact;
      const recovery=equipped(state).tapInterval-contact;
      state.swing=Math.min(state.swing,tapCooldown*(stroke.duration-contact)/recovery);
    }
    if(state.swing<1e-8){
      state.swing=state.previousPunch=0;
      state.stroke=state.swingPoint=null;
    }
    if(state.lockedTree>=0&&trees[state.lockedTree]?.cut)state.lockedTree=-1;
    toastTime-=dt;
    if(toastTime<=0)state.toast="";
    if(!state.toast)state.learnedMove=0;
    const promptMode=controls.touch?moveLevel(state):1;
    state.repelPrompt=state.chase&&!state.driving&&!state.passenger&&!state.denimReady&&!state.repelTime&&
      !state.trick&&!state.dodge&&state.snapTime<=glove.duration-glove.contact&&
      bears.some(b=>chasingPlayer(b,state)&&!(b.resist>0)&&withinReach(b,promptMode));
    updateTarget();
    return state;
  };
  function applyRemoteTreeHit(index,damage,mark,from){
    const tree=trees[index];
    if(!canFell(tree))return null;
    const actual=Math.min(tree.wood.hp-tree.hits,Math.max(1,damage||1));
    addMark(tree,mark,actual);
    tree.hits+=actual;
    if(from?.playerId&&pursuit.nearby(tree,from)){
      pursuit.alarm(false,tree,{nearby:true,targetId:from.playerId});
    }
    let log=null;
    if(tree.hits>=tree.wood.hp){
      log=physics.fell(tree,{netId:net?.nextLogId?.(),from});
    }
    treeHealth(tree);
    return {tree,log};
  }
  function applyRemoteSnap(indices,from){
    const felled=[];
    for(const index of indices){
      const tree=trees[index];
      if(!canFell(tree))continue;
      const log=physics.fell(tree,{netId:net?.nextLogId?.(),from});
      if(log)felled.push({tree,log});
    }
    if(felled.length&&from?.playerId){
      pursuit.alarm(false,from,{snap:true,total:felled.length,targetId:from.playerId});
    }
    return felled;
  }
  function impactBear(b,mode,source){
    if(mode===1)return pursuit.launch(b,.6,source);
    return pursuit.denimHit(b,mode===2?'clamp':mode===3?'spin':'gas',source);
  }
  function applyRemoteBearRepel(bearIndex,mode,source){
    const bear=bears[bearIndex];
    if(mode===0){
      if(!source||net?.isClient||source.driving||source.carryingKind||source.carrying||source.mapOpen||
        source.rideHome||source.reaction||source.dodge||!(source.swing>0)||source.swingTool!==source.axe||
        !Number.isInteger(source.axe)||!(source.axe===0||source.axe===1||strokes[source.axe]))return false;
      if(source.axe===0&&!(source.stroke?.tool===0&&source.stroke.landed))return false;
      return meleeContact(bear,source);
    }
    if(!bear?.visible||!source||!Number.isInteger(mode)||mode<1||mode>4||
      !near(source,bear,repelRange[mode]+.45)||obstructed(source,bear)||bear.hitFlee||bear.gasFlee)return false;
    if(mode===4&&Number.isFinite(source.repelYaw)&&!touchesGas(gasCloud(source),bear,.45))return false;
    return impactBear(bear,mode,source);
  }
  updateTarget();
  return { layout,state, step, physics, setNet, setStartingBoard, setPassenger, syncPassenger, say, homeReset,caught,revive,receivePlayerHit,
    applyRemoteTreeHit, applyRemoteSnap, applyRemoteBearRepel, receiveLogHit, confirmLogHit, treeHealth, treeAlarm, pursuit,
    resetTimber(){petWork.reset();physics.reset();Object.assign(state.roulette,newTable());state.trick=null;state.skateSpeed=state.carve=0;cancelStroke();state.lockedTree=-1;state.aimPoint=null}, canWalk, ground: (x, y) => surface(x, y).height, surface };
}
