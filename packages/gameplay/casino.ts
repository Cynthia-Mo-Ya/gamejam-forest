import type {Cue} from '../core/sound-events.ts';
import type {WheelBet,RouletteLog,RouletteRound,RouletteTable,RouletteClock,RouletteState} from '../core/state.js';
import type {Point} from '../core/math.ts';
import type {Actions} from '../core/controls.ts';
import type {Geography} from '../core/geography.ts';
import {sellLog} from '../../scene/logic/timber.mjs';
import {dividerTimes} from './roulette-motion.ts';

type Stake=Pick<RouletteLog,'basePrice'|'multiplier'>;
type Visitor=Partial<Point> & {driving?:boolean;chase?:unknown};
type VisibleRound=RouletteRound & {id?:number;by?:string;confirmed?:number};
interface WheelPlayer extends Visitor {
  roulette:RouletteTable<VisibleRound>;playerId:string|null;air:number;carrying?:Point|null;
  drops:RouletteLog[];woodAction?:string;toast:string;serverWorld?:boolean;
}
interface WheelPhysics {
  lockStake(log:RouletteLog):void;
  resolveStake(log:RouletteLog,won:boolean):void;
  settledStakes():RouletteLog[];
}
interface WheelConnection {isClient?:boolean;onWheel?(bet:WheelBet,logs?:RouletteLog[]):void}

// Local metres from the west entrance. One shared surface for all wagers.
export const rugU=2,rugDepth=9.94,rugWidth=4.62,rugLength=3.9,rugTop=.012;
export function onRug(door:Point|undefined,x:number,y:number){
  return !!door&&Math.abs(x-door.x-rugDepth)<=rugLength/2&&Math.abs(y-door.y-rugU)<=rugWidth/2;
}
export const wheelU=-2.75,wheelDepth=9.63,wheelRadius=1.51,wheelHeight=.68;
export function nearTable(door:Point|undefined,p:Visitor,hasLogs=false){
  if(!door||p.x==null||p.y==null||p.driving||p.chase)return false;
  const u=p.y-door.y,v=p.x-door.x;
  const dx=Math.max(0,Math.abs(u-rugU)-rugWidth/2);
  const dy=Math.max(0,Math.abs(v-rugDepth)-rugLength/2);
  return Math.hypot(dx,dy)<=2.6||hasLogs&&Math.hypot(u-wheelU,v-wheelDepth)<wheelRadius+2.65;
}
export const spinSeconds=8.5;
export const bets:Record<WheelBet,{name:string;factor:number;color:string}>={
  red:{name:'红',factor:2,color:'#a73738'},
  black:{name:'黑',factor:2,color:'#1c2430'},
  green:{name:'绿',factor:35,color:'#197052'}
};
export const pockets:WheelBet[]=['green',...Array.from({length:36},(_,i):WheelBet=>i%2?'black':'red')];

export function logPrice(log:Stake|null|undefined){
  return log?sellLog(log.basePrice)*(log.multiplier??1):0;
}
export function canStake(log:Stake,bet:string|null):bet is WheelBet{
  return isBet(bet)&&logPrice(log)>0&&
    Number.isSafeInteger(log.basePrice*(log.multiplier??1)*bets[bet].factor);
}

const isBet=(value:string|null):value is WheelBet=>value!==null&&Object.hasOwn(bets,value);
const stakeValue=(logs:Stake[])=>logs.reduce((sum,log)=>sum+logPrice(log),0);
export function canStakeAll(logs:Stake[],bet:string|null):bet is WheelBet{
  return logs.length>0&&isBet(bet)&&logs.every(log=>canStake(log,bet))&&
    Number.isSafeInteger(stakeValue(logs)*bets[bet].factor);
}
export const lockedStake=(table:RouletteTable|undefined,log:RouletteLog)=>table?.round?.rolling&&table.round.logs.includes(log);

export function newTable<L extends RouletteLog=RouletteLog>():RouletteTable<Omit<VisibleRound,'logs'> & {logs:L[]}>{
  return {logs:[],mine:null,by:null,settling:false,bet:null,round:null,near:false,unavailable:false};
}

// Freeze the membership once. A late arrival stays on the rug for the next spin.
export function drawSpin<L extends RouletteLog>(
  table:Pick<RouletteTable,'round'|'settling'|'bet'> & {logs:L[]},random=Math.random
){
  if(table.round?.rolling||table.settling||!canStakeAll(table.logs,table.bet))return null;
  const draw=random()*pockets.length,index=Math.floor(draw);
  return {index,offset:(draw-index-.5)*.65,bet:table.bet,elapsed:0,rolling:true,logs:table.logs.slice()};
}
export function beginSpin(table:RouletteTable,random=Math.random){
  const round=drawSpin(table,random);
  if(!round)return false;
  table.round=round;
  return true;
}

export function stepSpin(table:RouletteTable,dt:number){
  const round=table.round;
  if(!round?.rolling)return;
  round.elapsed=Math.min(spinSeconds,round.elapsed+dt);
  if(round.elapsed<spinSeconds-1e-8)return;
  round.elapsed=spinSeconds;
  round.rolling=false;
  const color=pockets[round.index],won=color===round.bet;
  if(won){
    for(const log of round.logs)log.multiplier=(log.multiplier??1)*bets[color].factor;
  }else{
    table.logs=table.logs.filter(log=>!round.logs.includes(log));
    table.bet=null;
  }
  return {color,won,value:won?stakeValue(round.logs):0};
}

export function createTable(layout:Geography,s:WheelPlayer,physics:WheelPhysics,
  say:(message:string)=>void,cue:Cue,random=Math.random){
  const door=layout.nodes?.Z;
  const table=s.roulette;
  const near=()=>nearTable(door,s,table.logs.length>0);
  let tickAt=0,nextDivider=0;
  // A room clock can stall or jump. Consume each divider once, even when
  // out of earshot, and play at most one impact per simulation step.
  function crossDividers(t:number){
    const first=nextDivider;
    while(nextDivider<dividerTimes.length&&t>=dividerTimes[nextDivider])nextDivider++;
    return nextDivider!==first;
  }
  function interact(c:Actions,net?:WheelConnection|null){
    // Wood always goes through the same release and pickup as truck cargo.
    if(c.wood||!(c.trade||c.bet)||s.air||!near())return false;
    if(table.round?.rolling)return true;
    const stakes=table.mine??table.logs;
    if(!stakes.length||table.settling){
      if(c.trade)say(hint());
    }else if(s.carrying){
      say('先放下肩上的木头');
    }else if(c.bet){
      if(!canStakeAll(stakes,c.bet))say('不能选择这个倍率');
      else if(table.bet!==c.bet||table.by!==s.playerId){
        table.bet=c.bet;table.by=s.playerId;
        cue('wheel',1.1);
        net?.onWheel?.(c.bet);
      }
    }else if(c.trade){
      if(!table.bet||table.by!==s.playerId)say('先选红、黑或绿');
      else if(net?.isClient)net.onWheel?.(table.bet,stakes);
      else if(beginSpin(table,random)&&table.round){
        for(const log of table.round.logs)physics.lockStake(log);
        tickAt=nextDivider=0;s.toast='';
      }else say('这批木头不能再押这个倍率了');
    }
    return true;
  }
  function announce(color:WheelBet,won:boolean,count:number,own=true){
    // The last lost log may already have left the mat in this packet.
    const watching=nearTable(door,s,true);
    if(!watching&&!own)return;
    const name=bets[color].name+'色';
    say(won?name+'命中！'+count+' 根原木 ×'+bets[color].factor:'落在'+name+'，失去押下的 '+count+' 根原木');
    if(watching)cue(won?'prize':'deny');
  }
  // In a room only the server can change the stake list or settle a round.
  // Preserve round identity so that the renderer does not restart the wheel.
  function receive(packet:RouletteState|RouletteClock,logsById:ReadonlyMap<string,RouletteLog>,snapshot=false){
    if('clock' in packet){
      const r=table.round;
      if(r?.rolling&&r.id===packet.clock){
        r.confirmed=packet.elapsed;
        r.elapsed=Math.max(r.elapsed,packet.elapsed);
      }
      return;
    }
    const {stakes,by,bet,round}=packet;
    const all=[],mine=[];
    for(const [id,owner] of stakes){
      const log=logsById.get(id);
      if(!log)continue;
      all.push(log);
      if(owner===s.playerId)mine.push(log);
    }
    if(!snapshot&&table.near&&mine.some(log=>!table.logs.includes(log)))cue('load');
    Object.assign(table,{logs:all,mine,by,bet,settling:s.playerId!=null&&packet.waiting.includes(s.playerId)});
    table.near=near();
    if(!round){table.round=null;return}
    const previous=table.round;
    const same=previous?.id===round.id;
    if(!same){
      tickAt=round.elapsed;
      nextDivider=0;
      crossDividers(round.elapsed/spinSeconds);
    }
    const ended=same&&previous.rolling&&!round.rolling;
    const elapsed=same?Math.max(previous.elapsed,round.elapsed):round.elapsed;
    const visible={...round,elapsed,confirmed:round.elapsed,logs:round.ids.map(id=>logsById.get(id)).filter(log=>log!==undefined)};
    if(same)Object.assign(previous,visible);
    else table.round=visible;
    if(ended&&!snapshot){
      const color=pockets[round.index];
      announce(color,color===round.bet,round.ids.length,round.by===s.playerId);
    }
  }
  function tick(dt:number){
    const r=table.round;
    if(!s.serverWorld){
      const settled=physics.settledStakes();
      const added=settled.some(log=>!table.logs.includes(log));
      table.logs=settled;
      table.settling=s.drops.some(log=>onMat(log)&&!settled.includes(log));
      if(!settled.length)table.bet=null;
      table.near=near();
      if(added&&table.near)cue('load');
    }else table.near=near();
    if(!r?.rolling)return;
    if(s.serverWorld)r.elapsed=Math.min(spinSeconds,(r.confirmed??r.elapsed)+.1,r.elapsed+dt);
    else{
      const result=stepSpin(table,dt);
      if(result){
        for(const log of r.logs)physics.resolveStake(log,result.won);
        announce(result.color,result.won,r.logs.length);
        return result;
      }
    }
    const t=r.elapsed/spinSeconds;
    if(t<.52&&r.elapsed>=tickAt){
      if(table.near)cue('wheel',1.32-.8*t);
      tickAt=r.elapsed+.072+.48*t*t;
    }
    if(crossDividers(t)&&table.near)cue('wheel',1.25-.62*t);
  }
  const onMat=(log:Point)=>onRug(door,log.x,log.y);
  function hint(){
    const {round,logs,bet}=table;
    if(table.unavailable)return '请更新联机服务后再抽奖';
    if(!table.near)return logs.length?'回地毯旁查看原木':s.carrying?'扛着原木走到右边的地毯上':'带原木到右边的地毯上';
    if(round?.rolling){
      const who=round.by&&round.by!==s.playerId?'队友用 ':'';
      return who+round.logs.length+' 根押'+bets[round.bet].name+'色'+(s.carrying?' · 新放的木头下局再押':'');
    }
    if(s.carrying)return onMat(s.carrying)?'右键 放下':'走到地毯上 · 右键 放下';
    if(table.settling)return '等地毯上的原木停稳';
    if(!logs.length)return s.woodAction?'右键 抬起原木':'把原木放到右边的地毯上';
    const mine=table.mine??logs;
    if(!mine.length)return bet?'队友选了'+bets[bet].name+'色':'队友的原木已停稳 · 放下自己的原木可参与';
    const count=mine.length+' 根';
    const pickup=s.woodAction==='取回'?' · 右键 取回':'';
    if(!bet)return count+' · 选颜色'+pickup;
    if(table.by!==s.playerId)return '队友选了'+bets[bet].name+'色 · 选色押自己的 '+count;
    if(!canStakeAll(mine,bet))return '换个倍率或取回原木';
    return count+' · E 转动'+pickup+' · 押错全失';
  }
  return {tick,interact,hint,receive};
}
