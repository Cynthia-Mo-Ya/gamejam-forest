import type {Context} from './context.ts';
import type {Point} from '../core/math.ts';
import type {Board,GameState,Peer} from './state.ts';
import {clamp,d2,near} from '../core/math.ts';
import {stopTurning} from '../gameplay/orbit.ts';
import {lookAtStock,transact} from '../gameplay/market.ts';
import {atRear,displayDistance} from '../gameplay/tailgate.ts';
import {board as skateboard,rides} from '../gameplay/fleet.ts';
import {findPassengerSeat,passengerExit,passengerStopped} from '../gameplay/passenger.ts';
import {waterDepth} from '../gameplay/travel.ts';
import {logPrice,lockedStake} from '../gameplay/casino.ts';


export function createTown(ctx:Context){
  const {layout,state,nodes,houses,boardParking,loanParking,cableParking,passengerStop,stationBoard,
    collision,cue,say,views,resetToastTime}=ctx;
  const {walk,canDrive,canStand,stepAccess,truckAccess,boardingDistance,nearTruck:atTruck,obstructed,separatePlayers}=collision;
  const displays=Object.values(state.displayBeds);
  const scissors=state.offers.find(item=>item.key==='L1');

  const nearDisplay=()=>displays.find(t=>t.id===3?displayDistance(state,t)<1.4:atRear(state,t,t.id));
  const shopAtPlayer=()=>{
    if(state.driving||state.passenger)return;
    const inside=houses.find(h=>h.contains(state.x,state.y));
    if(inside)return inside.id==='H'?undefined:inside.id;
    return undefined;
  };
  const needsScissors=()=>!!scissors&&(state.trips??0)>0&&!state.owned.L.includes(1);
  const suggestScissors=()=>!!scissors&&needsScissors()&&state.coins>=scissors.price;
  const sell=()=>{
    const net=ctx.net,physics=ctx.physics;
    const truckHere=state.truck&&nodes.T&&near(state.truck,nodes.T,6.2);
    if(!state.carrying&&state.cargo.length&&!truckHere){cue("deny");say("把车开到收木场再卖车货");return}
    if(truckHere&&state.truck&&state.cargo.length&&Math.abs(state.truck.speed)>.4){
      say("先停稳再交货");return;
    }
    const logs=truckHere?physics.saleCargo():[];
    if(truckHere&&state.cargo.length&&!logs.length&&!state.carrying){
      say("等木头在车上放稳");return;
    }
    if(state.carrying)logs.push(state.carrying);
    if(state.chase){cue("deny");say("先摆脱护林熊，才可交货");return}
    if(!logs.length){cue("deny");say("没有木头可交货");return}
    const paid=logs.reduce((total,log)=>total+logPrice(log),0);
    cue("sale");state.alerted=false;state.noise=0;state.chopNoiseActive=false;
    ctx.harvest.resetNoiseLimit();state.lastShop="";
    state.coins+=paid;
    if(!net?.isClient)state.trips=(state.trips||0)+1;
    state.tutorial=false;
    for(const log of logs)physics.removeLog(log);
    // Only timber counts toward the challenge, even when a log has won a multiplier.
    const value=logs.reduce((sum,log)=>sum+log.basePrice,0);
    const record=value>state.bestOrder;
    const achieved=state.bestOrder<state.orderGoal&&value>=state.orderGoal;
    state.bestOrder=Math.max(state.bestOrder,value);
    state.lastOrder={count:logs.length,paid,value,record,achieved};
    state.braced=false;state.crossed="";state.ramLost=false;
    net?.onSell?.(logs);
    let note=record?" · 单趟新纪录！":"";
    if(scissors&&needsScissors())note=suggestScissors()?" · 去工具铺买剪刀":" · 剪刀还差 "+(scissors.price-state.coins)+" 金";
    if(achieved)note=" · 300 金大单达成！";
    say("整单交货  +"+paid+" 金币"+note,achieved?4:2.5);
  };
  function reachableLog(){
    let best=null,score=Infinity;
    for(const log of [...state.drops,...state.cargo]){
      if(log.falling||log.inFlight||!log.axis||lockedStake(state.roulette,log))continue;
      if(state.roulette.mine&&state.roulette.logs.includes(log)&&!state.roulette.mine.includes(log))continue;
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
  function handleWood(seconds?:number){
    if(state.driving){say("先停稳下车，再搬木头");return}
    if(state.carrying){
      ctx.harvest.dropWood(seconds);return;
    }
    if(state.trick?.handsFree){say("落地后再抬木头",.8);return}
    const net=ctx.net,log=reachableLog();
    if(log&&log.carrierId&&net&&log.carrierId!==net.playerId){
      say("队友正扛着这根木头",1);return;
    }
    if(log&&ctx.physics.pick(log)){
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
    if(shop==="Z"){say(ctx.table.hint());return}
    const offer=lookAtStock(state,shop,state.offers);
    if(offer&&state.repelTime>0)return;
    const net=ctx.net;
    if(offer){
      if(net?.purchasePending)return say('正在结账，请稍候');
      if(offer.shop==='V'&&net?.sharedTrucks&&net.truckSlot!==state.playerId)
        return say('队友还在用车，等停车后再换车');
      transact(state,offer,say,cue,canDrive,net?.onSpend);
    }
    else say(shop?"走近商品看价格":"在收木场圆台交货，购物请走进店内");
  }
  function boardSpot(station:boolean,slot:number){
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
    const net=ctx.net;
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
  function nearBoard(){
    if(!state.skateboard||state.air||state.onBed)return;
    let best:Board|null=state.skateboard,range=d2(state,best);
    if(range>2.4||!stepAccess(best.x,best.y))best=null;
    if(state.starterBoard&&ctx.net)for(const {target:p} of ctx.net.peers.values()){
      const board=p.skateboard;
      if(!board?.starter||p.skating||p.rideHome)continue;
      const distance=d2(state,board);
      if(distance>2.4||best&&distance>=range||!stepAccess(board.x,board.y))continue;
      best=board;range=distance;
    }
    return best;
  }
  function toggleSkateboard(nearby?:Board|null){
    const s=state,p=s.skateboard;
    if(!p)return;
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
      if(s.starterBoard&&ctx.net?.requestBoard){
        s.seatPending=performance.now()+2500;
        ctx.net.requestBoard(nearby.starter??s.starterBoard);
        return;
      }
      s.x=p.x;s.y=p.y;s.skateYaw=s.yaw;
      s.skating=true;
      cue('board',skateboard.id);
    }
    ctx.harvest.cancelStroke();
    s.dodge=s.skateSpeed=s.carve=s.blocked=0;
    s.running=false;s.toast="";
    if(s.carrying)ctx.physics.moveGrip();
  }
  function setStartingBoard(board:Board){
    const s=state;
    if(!s.starterBoard||!s.skateboard)return;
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
    ctx.updateTarget();
  }
  function syncPassenger(){
    // The original owner can still be in the passenger seat when the
    // parked chassis returns to their simulation.
    const s=state,net=ctx.net;
    if(!s.passenger)return;
    const truck=s.passenger===s.playerId?s.truck:net?.peers.get(s.passenger)?.current.truck;
    if(!truck)return;
    s.passengerTruck=truck;
    s.x=truck.x;s.y=truck.y;s.yaw=truck.yaw;
  }
  function setPassenger(driverId:string|null){
    const s=state,net=ctx.net;
    s.seatPending=false;
    if(driverId===s.passenger)return;
    if(driverId){
      const driver=net?.peers.get(driverId);
      if(!driver?.target.truck||s.defeat||s.reaction)return;
      ctx.harvest.cancelStroke();stopTurning(s);ctx.petWork.reset();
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
      const exit=t&&passengerExit(t,canStand,obstructed);
      if(exit)Object.assign(s,exit);
      if(t)cue('leave',t.ride);
      s.passenger=s.passengerTruck=null;
      s.thirdPerson=views.walk;
      s.mapOpen=s.mapPaused=false;
      s.yaw+=s.viewYaw;
      say('下车了',1.2);
    }
    s.pitch=s.viewYaw=s.orbitTime=0;
    ctx.updateTarget();
  }
  function nearestTruck(){
    if(state.driving||state.passenger||state.skating||state.carrying)return;
    let distance=boardingDistance(state.truck,3.4);
    let best:GameState|Peer|null=distance<Infinity?state:null;
    const net=ctx.net;
    if(net?.sharedTrucks)for(const peer of net.peers.values()){
      const p=peer.target,t=p.truck;
      if(!peer.truckSlot||!t||!rides[t.ride]||p.driving||p.rideHome||!passengerStopped(t)||
          Math.abs(t.x-state.x)>11||Math.abs(t.y-state.y)>11)continue;
      const d=boardingDistance(t,3.4);
      if(d<distance){distance=d;best=peer}
    }
    return best;
  }
  function enterTruck(){
    const truck=state.truck;
    if(!truck)return;
    state.onBed=state.onRock=false;
    state.air=state.vertical=state.blocked=state.dodge=state.repelTime=state.repelSkill=0;state.running=false;
    state.gasLeft=0;state.clampTarget=state.springTarget=null;
    state.moveBasis=null;state.viewYaw=state.orbitTime=0;cue("board",truck.ride);
    state.driving=true;state.yaw=truck.yaw;state.pitch=0;state.x=truck.x;state.y=truck.y;
    say(state.cargo.length?"运木进镇会引来熊 · 到收木场听钟脱险":"W 起步 · 停稳按 F 下车");
  }
  function confirmDriver(){
    const s=state;
    const waiting=s.seatPending;
    s.seatPending=false;
    if(!waiting||s.defeat||s.reaction||s.rideHome||s.passenger||s.carrying||s.skating||!s.truck)return;
    enterTruck();
    ctx.updateTarget();
  }
  function board(){
    if(state.seatPending)return;
    const net=ctx.net;
    if(state.passenger){
      if(!net?.requestPassenger||!state.passengerTruck)return;
      const peer=net.peers.get(state.passenger);
      if(peer&&peer.lastSeen!=null&&performance.now()-peer.lastSeen<1000&&!passengerStopped(peer.target.truck)){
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
    if(driver&&net?.requestPassenger){
      state.seatPending=performance.now()+2500;
      net.requestPassenger(driver.id);
      return;
    }
    if(!state.driving&&state.skateboard){
      const nearby=state.skating?null:nearBoard();
      if(state.skating||nearby){toggleSkateboard(nearby);return}
    }
    if(!state.driving&&net?.sharedTrucks&&net.requestTruck){
      const target=nearestTruck();
      if(target){
        if(net.purchasePending){say("正在结账，请稍候");return}
        state.seatPending=performance.now()+2500;
        net.requestTruck('id' in target?target:null);
        return;
      }
    }
    const truck=state.truck;
    if(!truck&&state.skateboard){toggleSkateboard();return}
    if(!truck)return;
    if(!state.driving){
      if(state.carrying){say("先放下木头，再上车");return}
      if(!atTruck(3.4)){say("走到车身旁再上车");return}
      enterTruck();
      net?.sendState?.();
      return;
    }
    if(state.driving&&Math.abs(truck.speed)>=.4){cue("deny");say("松开油门，停稳后下车");return}
    if(state.driving&&Math.abs(truck.speed)<.4){
      for(const a of [Math.PI/2,-Math.PI/2,.94,-.94,2.18,-2.18,0,Math.PI]){
        const x=truck.x+2.3*Math.cos(a+truck.yaw),y=truck.y+2.3*Math.sin(a+truck.yaw);
        if(canStand(x,y)&&truckAccess(x,y)){
          cue("leave",state.ride);state.yaw+=state.viewYaw;state.viewYaw=state.orbitTime=0;state.driving=false;state.x=x;state.y=y;truck.speed=0;
          net?.sendState?.();say("下车了");return;
        }
      }
      cue("deny");say("车边太挤，挪一下车再下车");
    }else cue("deny");
  }
  function disembark(){
    if(state.truck)Object.assign(state.truck,cableParking,{bounce:0,bend:0,lean:0});
    // Keep the truck's boarding action available when both are owned.
    parkBoard(!state.truck);
    const net=ctx.net;
    Object.assign(state,passengerStop,{thirdPerson:views.walk,lastShop:"",shock:0,
      ramLost:false,crossed:"",braced:false});
    if(net?.boardSlot!=null){
      const spot=boardSpot(true,net.boardSlot);
      const x=state.x+.69*(spot.x-state.x),y=state.y+.69*(spot.y-state.y);
      if(canStand(x,y))Object.assign(state,{x,y});
      separatePlayers();
    }
    ctx.physics.arriveHome();
    resetToastTime();
    ctx.updateTarget();
  }
  function skate(dt:number,forward:number,right:number,mag:number,motionYaw:number,boost:number){
    // Use walking clearances on the narrow bridge. Ease up to cruising speed,
    // coast briefly on release and allow precise positioning at the tailgate.
    const s=state,loading=s.air<3&&((s.truck&&atRear(s,s.truck,s.truck.ride))||nearDisplay());
    const top=loading?3.8:6.5+(skateboard.speed-6.5)*boost;
    const target=Math.min(1,mag)*top*(1-.38*waterDepth(layout,s.x,s.y));
    if(mag)s.skateYaw=motionYaw;
    const turning=loading||!mag||s.thirdPerson?0:Math.atan2(forward<0?-right:right,Math.abs(forward));
    s.carve+=(turning-s.carve)*(1-Math.exp(-dt*9));
    s.skateSpeed=loading?target:mag?Math.min(target,s.skateSpeed+skateboard.launch*dt):Math.max(0,s.skateSpeed-28*dt);
    const x=s.x,y=s.y;
    if(s.skateSpeed||s.air)walk(s,s.skateSpeed*dt,s.skateYaw);
    if(dt>0)s.skateSpeed=Math.min(s.skateSpeed,Math.hypot(s.x-x,s.y-y)/dt);
  }
  return {
    shopAtPlayer,nearDisplay,needsScissors,suggestScissors,scissors,
    sell,reachableLog,handleWood,trade,boardSpot,parkBoard,nearBoard,
    toggleSkateboard,setStartingBoard,syncPassenger,setPassenger,
    nearestTruck,enterTruck,confirmDriver,board,disembark,skate,
  };
}
