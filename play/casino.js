import {sellLog} from '../scene/logic/timber.mjs';
import {dividerTimes} from './roulette-motion.js';

// Local metres from the west entrance. One shared surface for all wagers.
export const rugU=2,rugDepth=9.94,rugWidth=4.62,rugLength=3.9,rugTop=.012;
export function onRug(door,x,y){
  return !!door&&Math.abs(x-door.x-rugDepth)<=rugLength/2&&Math.abs(y-door.y-rugU)<=rugWidth/2;
}
export const wheelU=-2.75,wheelDepth=9.63,wheelRadius=1.51,wheelHeight=.68;
export const spinSeconds=8.5;
export const bets={
  red:{name:'红',factor:2,color:'#a73738'},
  black:{name:'黑',factor:2,color:'#1c2430'},
  green:{name:'绿',factor:35,color:'#197052'}
};
export const pockets=['green',...Array.from({length:36},(_,i)=>i%2?'black':'red')];

export function logPrice(log){
  return log?sellLog(log.basePrice)*(log.multiplier??1):0;
}
export function canStake(log,bet){
  return Object.hasOwn(bets,bet)&&logPrice(log)>0&&
    Number.isSafeInteger(log.basePrice*(log.multiplier??1)*bets[bet].factor);
}

const stakeValue=logs=>logs.reduce((sum,log)=>sum+logPrice(log),0);
export function canStakeAll(logs,bet){
  return logs.length>0&&logs.every(log=>canStake(log,bet))&&
    Number.isSafeInteger(stakeValue(logs)*bets[bet].factor);
}
export const lockedStake=(table,log)=>table?.round?.rolling&&table.round.logs.includes(log);

export function newTable(){
  return {logs:[],settling:false,bet:null,round:null,near:false};
}

// Freeze the membership once. A late arrival stays on the rug for the next spin.
export function beginSpin(table,random=Math.random){
  if(table.round?.rolling||table.settling||!canStakeAll(table.logs,table.bet))return false;
  const draw=random()*pockets.length,index=Math.floor(draw);
  table.round={index,offset:(draw-index-.5)*.65,bet:table.bet,elapsed:0,rolling:true,logs:table.logs.slice()};
  return true;
}

export function stepSpin(table,dt){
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

export function createTable(layout,s,physics,say,cue,random){
  const door=layout.nodes?.Z;
  const table=s.roulette;
  function near(){
    if(!door||s.driving||s.chase)return false;
    const u=s.y-door.y,v=s.x-door.x;
    const dx=Math.max(0,Math.abs(u-rugU)-rugWidth/2);
    const dy=Math.max(0,Math.abs(v-rugDepth)-rugLength/2);
    // Once staked, the same round can be started or watched at the wheel.
    return Math.hypot(dx,dy)<=2.6||table.logs.length>0&&Math.hypot(u-wheelU,v-wheelDepth)<wheelRadius+2.65;
  }
  let tickAt=0;
  function interact(c){
    // Wood always goes through the same release and pickup as truck cargo.
    if(c.wood||!(c.trade||c.bet)||s.air||!near())return false;
    if(table.round?.rolling)return true;
    if(!table.logs.length||table.settling){
      if(c.trade)say(hint());
    }else if(s.carrying){
      say('先放下肩上的木头');
    }else if(c.bet){
      if(!canStakeAll(table.logs,c.bet))say('不能选择这个倍率');
      else if(table.bet!==c.bet){table.bet=c.bet;cue('wheel',1.1)}
    }else if(c.trade){
      if(!table.bet)say('先选红、黑或绿');
      else if(beginSpin(table,random)){
        for(const log of table.round.logs)physics.lockStake(log);
        tickAt=0;s.toast='';
      }else say('这批木头不能再押这个倍率了');
    }
    return true;
  }
  function tick(dt){
    const r=table.round;
    const settled=physics.settledStakes();
    const added=settled.some(log=>!table.logs.includes(log));
    table.logs=settled;
    table.settling=s.drops.some(log=>onMat(log)&&!settled.includes(log));
    if(!settled.length)table.bet=null;
    table.near=near();
    if(added&&table.near)cue('load');
    if(!r?.rolling)return;
    const result=stepSpin(table,dt);
    if(result){
      for(const log of r.logs)physics.resolveStake(log,result.won);
      const name=bets[result.color].name+'色';
      const count=r.logs.length;
      say(result.won?name+'命中！'+count+' 根原木 ×'+bets[result.color].factor:'落在'+name+'，失去押下的 '+count+' 根原木');
      if(table.near)cue(result.won?'prize':'deny');
      return result;
    }else{
      const t=r.elapsed/spinSeconds;
      if(t<.52&&r.elapsed>=tickAt){
        if(table.near)cue('wheel',1.32-.8*t);
        tickAt=r.elapsed+.072+.48*t*t;
      }
      if(table.near&&dividerTimes.some(at=>t>=at&&t-dt/spinSeconds<at))cue('wheel',1.25-.62*t);
    }
  }
  const onMat=log=>onRug(door,log.x,log.y);
  function hint(){
    const {round,logs,bet}=table;
    if(!table.near)return logs.length?'回地毯旁查看原木':s.carrying?'扛着原木走到右边的地毯上':'带原木到右边的地毯上';
    if(round?.rolling)return round.logs.length+' 根押'+bets[round.bet].name+'色'+(s.carrying?' · 新放的木头下局再押':'');
    if(s.carrying)return onMat(s.carrying)?'右键 放下':'走到地毯上 · 右键 放下';
    if(table.settling)return '等地毯上的原木停稳';
    if(!logs.length)return s.woodAction?'右键 抬起原木':'把原木放到右边的地毯上';
    const count=logs.length+' 根';
    const pickup=s.woodAction==='取回'?' · 右键 取回':'';
    if(!bet)return count+' · 选颜色'+pickup;
    if(!canStakeAll(logs,bet))return '换个倍率或取回原木';
    return count+' · E 转动'+pickup+' · 押错全失';
  }
  return {tick,interact,hint};
}
