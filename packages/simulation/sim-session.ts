import type {Point} from '../core/math.ts';
import type {Controls} from '../core/controls.ts';
import type {WorldConstructor} from '../physics/rapier.ts';
import type {GameMap,GameState} from './state.ts';
import type {Cue} from '../core/sound-events.ts';
import type {Context,Connection} from './context.ts';
import {near,d2,clamp} from '../core/math.ts';
import {createMovement} from './sim-movement.ts';
import {startState} from './start-state.ts';
import {face,stopTurning} from '../gameplay/orbit.ts';
import {maxHp,stepRecovery} from '../gameplay/health.ts';
import {canFell,strokes,isSaw} from '../gameplay/harvest.ts';
import {logPhysics} from '../physics/log-physics.ts';
import {throwDelay,throwSpec} from '../physics/log-throw.ts';
import {createPetWork} from './pet-work.ts';
import {moveLevel} from '../gameplay/jeans.ts';
import {approachesBridge,passBridge,nearLift,boardLift,rideStep,stepTreeBridge} from '../gameplay/commute.ts';
import {deliveryRun,chasingPlayer} from '../gameplay/delivery.ts';
import {terminal} from '../gameplay/cable-plan.ts';
import {deckHeight} from '../gameplay/fleet.ts';
import {hasPassenger} from '../gameplay/passenger.ts';
import {collisionMap} from '../physics/collision.ts';
import {meleeReach} from '../physics/player-combat.ts';
import {cabinMirror,facingMirror} from '../gameplay/cabin-mirror.ts';
import {rooms,waterDepth} from '../gameplay/travel.ts';
import {stepWaterShake} from '../gameplay/water-shake.ts';
import {freight} from '../gameplay/routes.ts';
import {createForestReceiver} from '../gameplay/forest-sync.ts';
import {glove} from '../gameplay/snap.ts';
import {createPursuit} from './pursuit.ts';
import {startDefeat,stepDefeat,landTime,leaveRescue,bedside} from '../gameplay/defeat.ts';
import {rescueImpact} from '../gameplay/rescue.ts';
import {createTable,newTable} from '../gameplay/casino.ts';
import {createHarvest} from './sim-harvest.ts';
import {createCombat} from './sim-combat.ts';
import {createTown} from './sim-town.ts';

const timers=['dodge','dodgeReady','denimReady','toolTime'] as const;

interface SessionOptions {
  cue?:Cue;
  random?:()=>number;
  PhysicsWorld?:WorldConstructor;
  prompts?:typeof import('./sim-prompts.ts').createPrompts;
}

// One set of rules. Rooms have no local HUD, sound device or route to draw.
export function createSession(terrain:GameMap,{cue=()=>{},random=Math.random,PhysicsWorld,prompts}:SessionOptions={}){
  const {layout,state,home,boardParking,loanParking,cableParking,treeRadius,forest}=startState(terrain);
  const {trees,bears}=state;
  const nodes=layout.nodes??{};
  const mirror=cabinMirror(layout);
  // Step off under the passenger rope, alongside the drive-through bay.
  const passengerStop={...cableParking,y:cableParking.y-terminal.lane};
  const stationBoard={x:passengerStop.x+1.6,y:passengerStop.y+1,yaw:0};
  let lastTool=state.axe,toastTime=0,net:Connection|null=null,defeatId=0;
  const learned=new Set<string>();
  const views={walk:!!state.skateboard,drive:true,passenger:true,shop:false};
  const houses=rooms(layout);
  const roads=freight(layout);
  const bridgeApproach={};
  const collision=collisionMap(layout,trees,state,terrain);
  const {walk,separatePlayers,canDrive,canStand,clearForLog,canStrikeTree,stepAccess,obstructed,bearBlocked}=collision;

  let harvest:Context['harvest'],combat:Context['combat'],town:ReturnType<typeof createTown>;
  let physics:Context['physics'],table:Context['table'],pursuit:Context['pursuit'];
  let delivery:ReturnType<typeof deliveryRun>,petWork:Context['petWork'];

  Object.defineProperties(state,{
    displayId:{enumerable:true,configurable:true,get(){return this.onBed?town?.nearDisplay()?.id:undefined}},
    // The view can prepare cut geometry while the glove winds up. Only
    // releaseSnap commits the selection or sends it to the host.
    pendingSnap:{enumerable:true,configurable:true,get(){return harvest?.getPendingSnap(this.snapTime)??null}},
  });

  const say=(text:string,seconds=2.2,hitNote=false)=>{
    harvest?.clearHealthTree();
    state.learnedMove=0;
    state.toast=text;
    state.hitNote=hitNote;
    toastTime=seconds;
  };
  function placeAtHome(){
    // The door faces east. Spread simultaneous arrivals across the open rug.
    const slot=state.playerSlot;
    if(slot){
      const x=home.x+1.1*(Math.floor(slot/4)%5),y=home.y-1.1*(slot%4);
      if(canStand(x,y))Object.assign(state,{x,y});
    }
    separatePlayers();
  }
  function setNet(hooks:Connection|null){
    if(state.passenger)town.setPassenger(null);
    state.seatPending=false;
    state.playerId=hooks?.playerId??null;
    state.serverWorld=!!hooks?.isClient;
    net=hooks;
    state.remotePeers=net?.peers??null;
    state.playerSlot=net?.boardSlot??0;
    if(net&&near(state,home,.01)&&!state.driving&&!state.skating)placeAtHome();
    state.rescue=state.rescueTarget=null;
    state.rescueTargets.length=0;
    if(!net&&state.defeat?.multiplayer&&!state.hp)leaveRescue(state.defeat);
    state.starterBoard=null;
    if(net&&!state.skating){
      town.parkBoard();
      if(net.freeBoards&&state.skateboard)state.starterBoard=state.playerId;
    }
  }
  function stopPlayer(){
    harvest.cancelStroke();
    state.soaked=false;state.shakeTime=0;
    state.throwTime=0;
    state.rescue=state.rescueTarget=null;
    state.rescueTargets.length=0;
    state.mapOpen=state.mapPaused=false;
    state.reaction=state.bearRecoil=null;state.playerGuard=0;
    combat.resetCombat();
    stopTurning(state);
    state.moveBasis=null;state.viewYaw=state.orbitTime=0;
    state.trick=null;
    state.repelTime=state.vertical=state.blocked=0;
    state.tryAttack=false;
    state.repelSkill=state.gasLeft=0;state.springTarget=state.clampTarget=null;
    state.running=false;state.skateSpeed=state.carve=0;state.dodge=0;
    state.firstAlarm=0;state.stopCut=false;
    state.snapTime=0;harvest.clearSnap();
    state.lockedTree=-1;state.aimPoint=null;state.toolIdle=0;
    if(state.truck)state.truck.tailgate=state.truck.speed=0;
    state.driving=state.skating=false;
    state.pitch=state.noise=state.quiet=0;state.chopNoiseActive=false;harvest.resetNoiseLimit();
    state.lastAlertTree=-1;state.ramShake=0;state.repelPrompt=false;
  }
  function clearActivity(){
    stopPlayer();
    state.onBed=state.onRock=false;state.wading=state.air=0;
    delivery.reset();
    petWork.reset();
    if(!net?.isClient)pursuit.reset();
  }
  const homeReset=(why="被护林熊抓住，回到木屋复活")=>{
    state.tutorial=false;
    clearActivity();
    const dropped=state.carrying;
    physics.release();
    if(dropped)net?.onLogDrop?.(dropped);
    Object.assign(state,home,{hp:maxHp,regenWait:null,dodgeReady:0,denimReady:0});
    const bed=state.defeat&&bedside(layout,canStand,state.playerSlot);
    if(bed&&state.defeat){
      state.defeat.bed=bed;
      Object.assign(state,{x:bed.x,y:bed.y,yaw:bed.yaw});
    }else placeAtHome();
    views.walk=!!state.skateboard;views.drive=true;views.shop=false;state.thirdPerson=views.walk;
    say(why);
    updateTarget();
  };
  const canWalk=(x:number,y:number,radius?:number)=>state.driving&&state.truck?canDrive(x,y,state.truck.yaw):canStand(x,y,radius);
  function caught(bear:Point){
    if(state.defeat)return;
    // End the lesson before respawn paths diverge (home or teammate rescue).
    state.tutorial=false;
    state.hp=0;
    if(state.skating&&state.skateboard){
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
  const ctx:Context={
    layout,state,trees,bears,nodes,houses,roads,treeRadius,learned,views,
    boardParking,loanParking,cableParking,passengerStop,stationBoard,
    collision,cue,random,say,
    get net(){return net},
    get physics(){return physics},
    get pursuit(){return pursuit},
    get petWork(){return petWork},
    get table(){return table},
    get harvest(){return harvest},
    get combat(){return combat},
    updateTarget(){updateTarget()},
    resetToastTime(){toastTime=0},
  };
  harvest=createHarvest(ctx);
  combat=createCombat(ctx);
  town=createTown(ctx);
  physics=logPhysics(layout,state,collision.obstacles,cue,PhysicsWorld,combat.onLogHit,clearForLog,forest.lifecycle);
  table=createTable(layout,state,physics,say,cue,random);
  state.strikeCargo=(bear,kind)=>physics.strikeCargo(bear,kind);
  pursuit=createPursuit(state,bearBlocked,say,caught,roads.safe,cue,layout,walk);
  delivery=deliveryRun(state,roads,pursuit,cue,()=>net?.onForestBell?.());
  petWork=createPetWork(state,harvest.applyHit,say,canStand,canStrikeTree);
  const updatePrompts=prompts?.(ctx,harvest,town,table,mirror);
  if(!updatePrompts)state.target=null;
  function updateTarget(shop=town.shopAtPlayer()??""){
    // Shop boundaries gate attacks. Rescue takes priority over trading.
    // Keep both decisions independent of navigation and button labels.
    state.shop=shop;
    if(!state.passenger){
      if(shop)state.lastShop=shop;
      state.rescueTarget=combat.rescueTarget(updatePrompts?state.rescueTargets:undefined);
      state.leftHome=learned.has("walk");
    }
    updatePrompts?.();
  }
  const {move,surface}=createMovement(ctx,home,physics,combat,town);

  const step=(dt:number,controls:Controls={}):GameState=>{
    state.openMirror=false;
    state.throwAim=null;
    dt=clamp(Number.isFinite(dt)?dt:0,0,.12);
    if(!net)state.dayTime+=dt;
    state.throwTime=Math.max(0,state.throwTime-dt);
    if(state.defeat){
      const fall=state.defeat;
      const helper=fall.multiplayer&&!state.hp&&!fall.returning&&net?.playerId
        ?combat.rescuerFor(net.playerId,fall.id):undefined;
      stepDefeat(state,dt,physics,cue,homeReset,controls.returnHome&&!helper);
      // The owner's work was cancelled on defeat. Keep the waiting pet's
      // position in the LAN pose throughout rescue and the wake-up sequence.
      if(net?.isClient&&state.pet)petWork.tick(dt,{});
      const d=state.defeat;
      if(d?.multiplayer&&!state.hp&&d.elapsed>=landTime){
        if(net?.isClient)net.tickClientBears?.(dt);
        else{pursuit.tick(dt);pursuit.status()}
        const previous=d.rescuer;
        d.rescuer=helper?.current?.rescue;
        if((previous?.elapsed??0)<rescueImpact&&(d.rescuer?.elapsed??0)>=rescueImpact)cue('compress');
      }
      if(!d)separatePlayers();
      return state;
    }
    if(state.rideHome){
      rideStep(state,dt,town.disembark);
      return state;
    }
    if(state.seatPending&&performance.now()>state.seatPending){
      state.seatPending=false;
      say("请求超时，请重试",1.5);
    }
    if(state.rescue||state.seatPending)controls={};
    if(state.passenger){
      town.syncPassenger();
      const {board,map,look,turn,orbiting,pitch,camera,reset}=controls;
      controls={board,map,look:(look||0)+(turn||0),orbiting,pitch,camera,reset};
    }
    if(controls.map||state.mapOpen){
      if(controls.map){
        harvest.cancelStroke();state.mapOpen=!state.mapOpen;
      }
      // Keep the reading pause at rest, in the cab and mid-trick. As
      // soon as the player moves, use the regular locomotion and physics
      // tick, including the board's short roll after releasing the stick.
      const {forward,right,run,turn,look,mouseLook,touch}=controls;
      const moving=forward||right||turn||look||state.skateSpeed;
      const pause=state.driving||!!state.passenger||!!state.trick||!moving;
      state.mapPaused=state.mapOpen&&pause;
      if(pause){
        if(!state.driving&&!state.trick)state.running=false;
        if(!state.mapOpen)updateTarget();
        return state;
      }
      controls={forward,right,run,turn,look,mouseLook,touch};
    }
    state.playerGuard=Math.max(0,state.playerGuard-dt);
    const recoil=state.bearRecoil;
    // Both reactions can finish during movement. Their last frame still interrupts healing.
    const reactingAtStart=!!(state.reaction||recoil);
    if(state.reaction||recoil&&recoil.duration-recoil.left<recoil.travel)
      controls={reset:controls.reset,look:controls.look,pitch:controls.pitch,
        mouseLook:controls.mouseLook,touch:controls.touch,orbiting:controls.orbiting};

    if(controls.trade&&net){
      const target=combat.rescueTarget();
      if(target?.ready)combat.startRescue(target.id);
      if(state.rescue||state.rescueTarget?.ready)controls={};
    }
    if(controls.trade&&facingMirror(state,mirror)){
      harvest.cancelStroke();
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
        net?.requestPassenger?.(null,true);
        town.setPassenger(null);
      }
      cue("home");
      town.parkBoard();
      if(state.truck&&(!net?.sharedTrucks||net.truckSlot===state.playerId)&&!state.cargo.length&&!hasPassenger(net?.peers,state.playerId))
        Object.assign(state.truck,layout.loanTruck?loanParking:cableParking);
      homeReset("回到木屋");return state;
    }
    // Use simulation time. Simply walking, looking or locking a tree does not
    // prolong a raised grip. Holding a saw starts the idle timer on release.
    const held=controls.holding??controls.holdStrike??false;
    if(!held||controls.released){
      harvest.clearHeldBear();
      state.stopCut=false;state.heldTree=-1;
      // A tap completes its own stroke. Releasing a hold cancels only the
      // pending follow-up, never a contact that already dealt damage.
      if(state.stroke?.repeat&&!state.stroke.landed)harvest.cancelStroke();
    }
    if(controls.dodge){
      if(state.dodgeReady>0||state.driving)controls={...controls,dodge:false};
      else harvest.cancelStroke();
    }
    const usingTool=controls.strike||controls.snap||held||lastTool!==state.axe;
    state.toolIdle=usingTool?0:Math.min(3,state.toolIdle+dt);
    lastTool=state.axe;
    state.ramShake=Math.max(0,(state.ramShake||0)-dt);
    if(!net?.isClient){
      const bridge=state.treeBridge;
      const trigger=bridge.phase==='standing'&&approachesBridge(layout,state,bridgeApproach);
      stepTreeBridge(bridge,dt,trigger,say,cue);
    }
    const origin=state.driving&&state.truck?state.truck:state;
    const beforeX=origin.x,beforeY=origin.y;
    // A pickup press never becomes a throw. A lost grip, pause or new
    // piece of wood invalidates the original press before it can fire.
    const woodPress=!!state.carrying&&!controls.cancel&&controls.woodLog===state.carrying;
    if(woodPress&&controls.woodRelease!=null)controls={...controls,wood:true};
    const aiming=woodPress&&(controls.woodRelease??controls.woodHold??0)>=throwDelay;
    const task=state.approach;
    const busy=state.driving||state.passenger||state.carrying||state.snapTime>0||state.repelTime>0;
    const cancel=controls.dodge||controls.board||controls.wood||controls.bet||controls.trade||controls.attack||controls.camera||controls.cancel;
    // Holding W into a trunk must not push the hands through the bark during
    // the backswing. Strafing or backing off still cancels an approach.
    const aimed=task?.hit??(state.swing>0&&state.swingTree>=0?{index:state.swingTree}:controls.strike?controls.hit:null);
    const target=aimed?trees[aimed.index]:null;
    const brace=!busy&&!cancel&&target&&canFell(target)&&(controls.forward??0)>0&&
      !controls.right&&!controls.jump&&d2(state,target)<=harvest.workDistance(target)+.04+8*dt;
    const forward=brace?0:Number(controls.forward)||0;
    const manual=!!(forward||controls.right||controls.jump||(!controls.aim&&(controls.turn||controls.look||controls.pitch)));
    const interrupt=manual||!!busy||!!cancel||state.stopCut||state.dodge>0;
    state.autoMoving=false;
    state.lockedTree=!busy&&controls.lock!=null&&canFell(trees[controls.lock])?controls.lock:-1;
    state.aimPoint=state.lockedTree>=0?controls.aimPoint??null:null;
    if(task&&(interrupt||task.tool!==state.axe||trees[task.hit.index].cut||
      !isSaw(task.tool)&&controls.aim&&controls.hit?.index!==task.hit.index))state.approach=null;
    const startSaw=harvest.sawTrigger(dt,controls,interrupt);
    const heldBear=harvest.getHeldBear();
    const repeatBear=held&&heldBear&&!interrupt&&combat.reachableBear(heldBear);
    const repeat=held&&state.heldTree>=0&&!task&&!interrupt&&!trees[state.heldTree]?.cut&&
      (controls.hit===undefined?harvest.focus()?.index:controls.hit?.index)===state.heldTree;
    const saw=isSaw(state.axe);
    const press=!saw&&!!controls.strike&&(!held||state.heldTree<0);
    // Keep at most one early click, tied to the bark it was aimed at.
    // Never move the follow-up to a newly exposed tree or walk after it.
    const tap=harvest.queueTapIfEarly(press,task,interrupt,controls);
    const trigger=!state.snapTime&&!controls.attack&&!state.shop&&!state.driving&&!state.repelTime&&!state.stopCut&&!controls.dodge&&!state.dodge&&(saw?startSaw:tap||repeat||repeatBear);
    if(state.skating&&(state.approach||trigger||brace||controls.wood||controls.bet||controls.trade))state.skateSpeed=0;
    move(dt,controls,forward,aiming,beforeX,beforeY);
    state.blocked=Math.abs(forward)+Math.abs(controls.right||0)>.4&&
      Math.hypot(state.x-beforeX,state.y-beforeY)<dt*.45?state.blocked+dt:0;
    const preparing=state.snapTime>glove.duration-glove.contact;
    passBridge(layout,state,{x:beforeX,y:beforeY},say,cue);
    delivery.tick(dt,beforeX,beforeY,!net?.isClient);
    const usingTable=!state.approach&&!preparing&&table.interact(controls,net);
    if(controls.snap&&state.axe===glove.level&&!state.shop&&!state.repelTime&&!state.dodge&&!state.snapTime)harvest.startSnap();
    else if(state.approach)harvest.advance(dt);
    else if(usingTable)state.stopCut=true;
    else if(trigger&&!cancel&&!(task&&manual)&&harvest.readyToAttack(tap)&&!preparing){
      if(startSaw&&state.sawHold)state.sawHold.started=true;
      const opponent=repeatBear?heldBear:combat.bearTarget(controls);
      const peer=!opponent&&!harvest.hasQueuedTap()&&!repeat&&!state.carrying&&!controls.hit&&
        combat.playerTarget(meleeReach(state.axe),true);
      if(opponent){
        harvest.clearQueuedTap();
        combat.swingAtBear(opponent);
      }else if(peer){
        if(state.thirdPerson)face(state,combat.headingTo(peer.target));
        harvest.swing();
        state.stroke??={tool:state.axe,duration:state.swing,treeIndex:-1,contact:.4,landed:false};
        state.stroke.peer=peer;
        if(!strokes[state.axe])cue('swipe');
      }else if(harvest.hasQueuedTap()){
        const q=harvest.takeQueuedTap();
        if(q)harvest.strikeTree(q.tree,q.hit);
      }else if(!state.carrying)harvest.beginCut(startSaw?state.sawHold?.hit:controls.hit,manual);
      if(!tap&&repeat&&state.stroke&&!state.stroke.saw)state.stroke.repeat=true;
    }
    else if(!preparing&&controls.attack)combat.attack(controls.attack);
    else if(!state.passenger&&!preparing&&(controls.wood||controls.board||controls.trade)){
      if(controls.wood)town.handleWood(woodPress?controls.woodRelease:undefined);
      else if(controls.board)town.board();
      else town.trade();
    }
    state.firstAlarm=Math.max(0,state.firstAlarm-dt);
    harvest.decayNoise(dt,controls,held);
    if(state.snapTime>0){
      const before=state.snapTime;
      state.snapTime=Math.max(0,before-dt);
      if(before>glove.duration-glove.contact&&state.snapTime<=glove.duration-glove.contact)harvest.releaseSnap();
    }
    harvest.updateStroke(dt);
    petWork.tick(dt,controls,controls.pet?harvest.focus():null);
    const scraped=physics.tick(dt);
    if(scraped){
      net?.onLogDrop?.(scraped);
      cue("drop");
      say("木头蹭掉了，回去捡起来吧");
    }
    table.tick(dt);
    // Contact is at full extension, 200 ms after the spring starts. Turning, stepping
    // away or getting a new obstacle in between can still cancel a hit.
    if(state.repelSkill===1&&state.repelTime>.520001&&state.repelTime-dt<=.520001){
      cue("repel",1);
      const b=state.springTarget,specialPeer=combat.getSpecialPeer();
      if(specialPeer&&combat.hitPlayer(specialPeer,'repel')){
        state.repelYaw=combat.headingTo(specialPeer.target);
      }
      if(b?.visible&&b.chasing&&near(state,b,3.25)&&!obstructed(state,b)){
        state.repelYaw=Math.atan2(b.y-state.y,b.x-state.x);
        state.springReach=clamp(d2(state,b)-1.06,.38,2.05);
        if(!combat.contact(b,1,"把熊弹开了，快撤！"))say("熊站稳了，快闪避！");
      }
      state.springTarget=null;
    }
    combat.updateDenim(dt);
    const hpBefore=state.hp;
    if(net?.isClient){
      net.tickClientBears?.(dt);
      pursuit.recoil(dt);
    }else pursuit.tick(dt);
    if(state.hp<hpBefore){
      if(state.bearRecoil){
        harvest.cancelStroke();
        state.running=false;state.skateSpeed=state.carve=0;state.trick=null;
      }
      cue('hurt',hpBefore-state.hp);
    }
    stepRecovery(state,dt,reactingAtStart||state.hp<hpBefore);
    if(state.defeat)return state;
    if(state.rescue){
      if(state.hp<hpBefore)state.rescue=null;
      else combat.stepRescue(dt);
    }
    if(!net?.isClient)pursuit.status();
    if(!state.skating){state.skateSpeed=state.carve=0;state.trick=null}
    else if(state.skateboard){
      const p=state.skateboard;
      p.x=state.x;p.y=state.y;p.yaw=state.riderYaw;
    }
    state.repelTime=Math.max(0,state.repelTime-dt);
    if(!state.repelTime&&!state.gasLeft)state.repelSkill=0;
    // Show the full move without changing the player's saved view.
    // Lingering smoke and cooldowns don't keep the camera in third person.
    const shop=town.shopAtPlayer()??"";
    const mode=state.passenger?"passenger":state.driving?"drive":shop?"shop":"walk";
    if(controls.camera)views[mode]=!views[mode];
    const thirdPerson=!!state.rescue||state.repelTime>0||views[mode];
    if(!thirdPerson&&state.thirdPerson&&!state.driving&&!state.passenger){state.yaw+=state.viewYaw;state.viewYaw=state.orbitTime=0}
    state.thirdPerson=thirdPerson;
    if(aiming&&state.carrying===controls.woodLog&&controls.woodRelease==null&&!state.bearRecoil)
      state.throwAim=physics.previewThrow(throwSpec(state,controls.woodHold??0));
    for(const key of timers)state[key]=Math.max(0,state[key]-dt);
    if(state.dodgeReady<1e-8)state.dodgeReady=0;
    if(controls.board||controls.strike||state.chase||state.carrying)state.tryAttack=false;
    state.wading=state.driving||state.passenger||state.onRock?0:waterDepth(layout,state.x,state.y);
    stepWaterShake(state,dt);
    harvest.decayCooldowns(dt,held);
    if(state.lockedTree>=0&&trees[state.lockedTree]?.cut)state.lockedTree=-1;
    toastTime-=dt;
    if(toastTime<=0)state.toast="";
    if(!state.toast)state.learnedMove=0;
    if(updatePrompts){
      const promptMode=controls.touch?moveLevel(state):1;
      state.repelPrompt=state.chase&&!state.driving&&!state.passenger&&!state.denimReady&&!state.repelTime&&
        !state.trick&&!state.dodge&&state.snapTime<=glove.duration-glove.contact&&
        bears.some(b=>chasingPlayer(b,state)&&!(b.resist>0)&&combat.withinReach(b,promptMode));
    }
    updateTarget(shop);
    return state;
  };

  updateTarget();
  return {
    layout,state,step,physics,setNet,entities:forest.entities,
    setStartingBoard:town.setStartingBoard,
    confirmDriver:town.confirmDriver,
    setPassenger:town.setPassenger,
    syncPassenger:town.syncPassenger,
    say,homeReset,caught,
    revive:combat.revive,
    receivePlayerHit:combat.receivePlayerHit,
    applyRemoteTreeHit:harvest.applyRemoteTreeHit,
    applyRemoteSnap:harvest.applyRemoteSnap,
    applyRemoteBearRepel:combat.applyRemoteBearRepel,
    receiveLogHit:combat.receiveLogHit,
    confirmLogHit:combat.confirmLogHit,
    treeHealth:harvest.treeHealth,
    treeAlarm:harvest.treeAlarm,
    pursuit,
    receiveWheel:table.receive,
    receiveForest:createForestReceiver(state,cue),
    resetTimber(){petWork.reset();physics.reset();Object.assign(state.roulette,newTable());state.trick=null;state.skateSpeed=state.carve=0;harvest.cancelStroke();state.lockedTree=-1;state.aimPoint=null},
    canWalk,ground:(x:number,y:number)=>surface(x,y).height,surface,
  };
}
