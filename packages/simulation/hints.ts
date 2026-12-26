import type {Context} from './context.ts';
import type {Point} from '../core/math.ts';
import type {createTown} from './sim-town.ts';
import type {GameState} from './state.ts';
import type {Tree} from '../physics/timber-types.ts';
import {equipped,isSaw,noiseWarning,yellowLine} from '../gameplay/harvest.ts';
import {liftPrompt} from '../gameplay/commute.ts';
import {inTutorial} from '../gameplay/guidance.ts';
import {atRear} from '../gameplay/tailgate.ts';
import {glove} from '../gameplay/snap.ts';

type Options=Pick<Context,'layout'|'learned'|'table'> &
  Pick<ReturnType<typeof createTown>,'nearDisplay'|'scissors'> & {
    atTruck:(distance:number)=>boolean;near:(a:Point,b:Point,r:number)=>boolean;
  };

// Capture stable dependencies once. Only the current focus changes each tick.
export function createHints({layout,learned,table,nearDisplay,atTruck,scissors,near}:Options){
  const nodes=layout.nodes??{};
  return function lesson(s:GameState,tree:Tree|null,shop:string,safe:boolean,east:number){
    // Context actions remain available after the one-time coaching is done.
    if(s.repelPrompt&&!shop)return "按 1 攻击";
    if(s.cableAction)return liftPrompt(layout,s);
    if(s.chase&&s.carrying&&s.danger<6)return s.dodgeReady?"横移躲开 · 长按右键抛木":"X 闪避 · 长按右键抛木";
    if(s.tradeAction==="交货")return "E 交货";
    if(shop==="Z"&&!s.chase)return table.hint();
    if(s.approach)return "正在靠近"+s.trees[s.approach.hit.index].wood.name+(isSaw(s.axe)?" · 松开取消":" · 移动或转向取消");
    if(s.stroke?.saw&&!s.stroke.ending)return "持续锯切 · 松开停止";
    if(s.skating&&(s.onBed||s.onRock)&&!s.carrying)return "滑回地面再下板";
    if(!s.driving&&!s.chase&&!s.onBed&&(s.carrying||!s.woodAction)){
      const display=nearDisplay();
      if(display)return display.id===3?"对准后座按空格跳上去，向侧架放木":"朝车斗按空格跳上去";
    }
    if(s.target?.scissors&&scissors&&!s.chase){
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
    if(!s.chase&&(s.truck?.tailgate??0)>0&&!s.onBed&&!s.driving&&!s.woodAction&&!s.cargo.length)
      return "朝车斗按空格跳上去 · F 驾驶";
    if(s.blocked>.64)return s.driving?"S 倒车，转动方向":"空格 跳过矮障碍";
    if(s.driving&&s.truck){
      if(s.windup)return "A 或 D 侧转，躲开撞击！";
      if((s.truck.bounce??0)>.56)return "路面起伏，松油门护木";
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
  };
}
