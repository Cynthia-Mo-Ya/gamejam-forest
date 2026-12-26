import {yellowLine,noiseWarning} from './harvest.ts';
// Skipping the lesson only affects the current game.
export function needsIntro(profile:string,customScene=false){
  return !customScene&&profile!=='#full-progress';
}

interface Tutorial {tutorial:boolean;trips?:number}
export interface GuideState extends Tutorial {
  rescueTarget?:unknown;rescue?:unknown;defeat?:unknown;passenger?:string|null;
  target?:{stage?:number;board?:unknown}|null;boardAction?:string;shop?:string;cableAction?:string;
  onBed:boolean;axe:number;atMirror?:boolean;leftHome?:boolean;tradeAction?:string;
  carrying?:unknown;cargo:unknown[];driving:boolean;woodAction?:string;
  drops:{falling?:boolean}[];canCut?:boolean;skating:boolean;
  noise:number;chase:boolean;stopCut:boolean;prediction?:{level:number}|null;tryAttack:boolean;
}
type Objective=[stage:number,title:string,action:string];

export const inTutorial=(s:Tutorial)=>s.tutorial&&!s.trips;
export const leavingCabin=(s:GuideState)=>!s.leftHome&&!s.canCut;


export function objective(s:GuideState,touch:boolean):Objective|undefined{
  if(!inTutorial(s)||s.rescueTarget||s.rescue||s.defeat||s.passenger||s.boardAction==='搭车')return;
  const stage=s.target?.stage;
  if(!stage||stage>4||s.shop||s.cableAction||s.onBed||s.axe===6)return;
  // The dotted route always reads state.target; keep the action text steady.
  const show=(n:number,title:string,keys:string,finger=keys):Objective=>[n,title,touch?finger:keys];
  const find=(n:number,title:string,place:string)=>show(n,title,'跟着地面虚线靠近'+place);
  if(s.atMirror){
    // A fresh, empty-handed player starts facing the glass after editing.
    if(stage===1&&!s.leftHome&&!s.axe)return show(1,'走出木屋','移动鼠标转身，按 W 沿虚线出门','右侧滑动转身，推左摇杆出门');
    return;
  }
  if(s.tradeAction==='交货')return show(4,'交出第一根木头','按 E 卖给收木场','点「交货」卖给收木场');
  if(s.carrying||s.cargo.length){
    const title='运到收木场';
    if(s.carrying&&s.boardAction==='上板')return show(3,title,'按 F 扛木上板','点「上板」扛木滑行');
    if(!s.carrying&&!s.driving&&s.boardAction==='上车')return show(3,title,'按 F 上车','点「上车」');
    return find(3,title,s.target?.board?'滑板':!s.carrying&&!s.driving?'货车':'收木场');
  }
  if(stage===2){
    const title='扛起原木';
    if(s.woodAction==='抬起')return show(2,title,'按右键抬起','点「抬起」');
    if(s.drops.some(d=>d.falling))return show(2,title,'退后一步，等树倒稳');
    return find(2,title,'原木');
  }
  if(stage!==1||s.driving)return;
  if(leavingCabin(s))return show(1,'走出木屋','按 W 前进，移动鼠标环视','推左摇杆前进，右侧拖动环视');
  const title='砍倒第一棵树';
  if(s.canCut){
    if(s.skating)return show(1,title,'按 F 下板','点「下板」');
    const warning=noiseWarning(s);
    if(warning)return show(1,title,warning);
    if(s.stopCut||(s.prediction?.level??0)>=yellowLine&&s.noise>0)
      return show(1,title,'先停手，等噪声降低');
    return show(1,title,'按住左键，连点更快','按住「出拳」，连点更快');
  }
  if(s.tryAttack)return show(1,title,'按 1 攻击 · 沿虚线找树','点「顶开」· 沿虚线找树');
  return find(1,title,'树干');
}
