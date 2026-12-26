import type {GameState} from '../../packages/simulation/state.ts';
import {element,setHidden,type Caption} from './hud-elements.ts';
import {treeDurability} from '../../packages/gameplay/harvest.ts';
import {moves} from '../../packages/gameplay/jeans.ts';
import {touchTransport} from './touch-controls.ts';

export function createPrompts(root:HTMLElement,touch:boolean,caption:Caption){
  const center=element(root,'.rg-center');
  const refs={
    toast: element(center,".rg-toast"), moveLearn:element(center,".rg-move-learn"),
    hint: element(center,".rg-hint"),
  };
  let toastUntil=0, lastHint='', lastHintLevel=-1, touchHint='';
  return (state:GameState,unlocked:number,teaching:boolean,hasOffer:boolean)=>{
    const moving=!!(state.driving||state.passenger||state.skating),rescuing=!!state.rescue;
    const learnedMove=moves[state.learnedMove];
    setHidden(refs.moveLearn,!learnedMove);
    if(learnedMove&&refs.moveLearn.dataset.move!==String(state.learnedMove)){
      refs.moveLearn.dataset.move=String(state.learnedMove);
      const title=document.createElement("b"),detail=document.createElement("span");
      title.textContent=state.toast;
      caption(detail,(touch?"从「顶开」滑到「"+learnedMove.touch+"」松手":"按 "+state.learnedMove+" 施放")+" · 已学 "+unlocked+" 招");
      refs.moveLearn.replaceChildren(title,detail);
    }else if(!learnedMove&&refs.moveLearn.dataset.move)refs.moveLearn.dataset.move="";
    const deliveryStep=state.trips?null:state.target?.stage;
    root.classList.toggle("is-locked",!!state.approach||state.lockedTree>=0);
    root.classList.toggle("is-approaching",!!state.approach);
    let hint=state.hint||"";
    if(touch&&(hint!==lastHint||unlocked!==lastHintLevel)){
      lastHint=hint;
      lastHintLevel=unlocked;
      touchHint=touchTransport(hint)
        .replace(/E (交货|转动|换装)/g,"点「$1」")
        .replace(/E (乘缆车|带滑板)回家/g,"点「缆车」回家")
        .replace("W 滑行 · Shift 加速 · 空格 随机花式","点「跳跃」玩随机花式")
        .replace("空格 随机花式","点「跳跃」玩随机花式")
        .replace("朝车斗按空格跳上去","朝车斗推摇杆并点「跳跃」")
        .replace("按住左键 锯切","按住树干连续锯切").replace("移动或转向取消","移动或滑动取消")
        .replace("R 打响指","点「响指」").replace("P 派工","点「派工」").replace("左键 ","点")
        .replace("W 加速 · S 倒车 · A / D 转向","左摇杆控制前进、倒车和转向").replace("S 倒车 · A / D 调整车头","摇杆向后倒车 · 左右调整车头")
        .replace("Shift 跑开","推满摇杆跑开").replace("空格跳过","点跳跃越过")
        .replace("Shift 按住加速","推满摇杆加速")
        .replace("W A S D 走出木屋","推左摇杆走出木屋").replace("Shift 按住快跑","左摇杆推到底快跑")
        .replace("空格 跳跃","点「跳跃」").replace("空格 ","跳跃 · ").replace("M 展开纸图","点右上角地图")
        .replace("W 起步","向上推摇杆起步")
        .replace("S 倒车","向下推摇杆倒车").replace("按 1 攻击",unlocked>1?"点「顶开」或按住滑动选招":"点「顶开」攻击").replace("X 朝移动方向闪避","推摇杆并点闪避")
        .replace("X 闪避","点「闪避」");
    }
    if(touch)hint=touchHint;
    // Borrow the hint's space during a trick. Pursuit warnings always take priority.
    const aim=state.throwAim;
    const trick=!aim&&state.skating&&!state.chase&&!state.windup&&state.trick?.name;
    if(trick)hint=trick;
    if(aim){
      const target=aim.target?.player?"当心队友":aim.target?.bear?"瞄准护林熊":aim.charge>=1?"已蓄满":"蓄力中";
      hint=target+(touch?" · 拖动瞄准，松手抛木":" · 松开右键抛木");
    }else if(teaching&&state.carrying&&!state.chase&&!trick)hint=touch?"点「放下」 · 长按抛木":"右键放下 · 长按抛木";
    else if(rescuing)hint='正在进行心肺复苏';
    else if(state.rescueTarget?.ready)hint=touch?'点「救援」坐下做心肺复苏':'按 E 坐下做心肺复苏';
    else if(state.rescueTarget&&!state.windup&&!trick){
      if(state.rescueTarget.near&&moving)hint=touch?'先下车或下板，再点「救援」':'按 F 下车或下板，再按 E 救援';
      else if(state.rescueTarget.near&&state.carrying)hint=touch?'放下原木后点「救援」':'右键放下原木，再按 E 救援';
      else if(!moving&&!state.carrying)hint=touch?'靠近倒地队友，点「救援」':'靠近倒地队友，按 E 救援';
    }
    const urgent=state.repelPrompt||state.windup||state.chase&&state.carrying&&state.danger<6;
    // The dotted route stays pinned even when the player cuts a different tree.
    const tree=teaching&&!urgent&&!learnedMove&&!state.skating&&state.prediction
      ?state.trees[state.prediction.treeIndex]:null;
    // Nearby logs can advance the lesson while this tree is still being cut.
    const showDurability=!!tree&&(deliveryStep===1||tree.hits>0);
    if(showDurability)hint=treeDurability(tree);
    refs.hint.classList.toggle("is-tree",showDurability);
    refs.hint.classList.toggle("is-trick",!!trick);
    if(refs.hint.dataset.caption!==hint){
      caption(refs.hint,hint);
      if(showDurability)refs.hint.style.setProperty("--durability",(1-tree.hits/tree.wood.hp)*100+"%");
      else if(hint&&!trick&&!aim)refs.hint.animate?.([{opacity:0,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:190});
    }
    // Keep the bear's head clear. The impact text takes the lower hint
    // slot, but an incoming attack always gets that space first.
    const toast=learnedMove||rescuing||urgent||aim?"":state.toast;
    if(!toast&&refs.toast.dataset.value)refs.toast.dataset.value="";
    if(toast&&toast!==refs.toast.dataset.value){
      refs.toast.dataset.value=toast;
      refs.toast.classList.toggle('is-hit-note',!!state.hitNote||state.bears.some(b=>b.heartTime>0));
      caption(refs.toast,touch?touchTransport(toast):toast);
      toastUntil=performance.now()+2200;
    }
    const note=!!toast&&performance.now()<toastUntil;
    const impact=note&&refs.toast.classList.contains('is-hit-note');
    refs.toast.classList.toggle("show",note&&!(impact&&state.windup));
    const hideForGuide=teaching&&!showDurability&&!urgent&&!state.carrying&&!state.atMirror;
    setHidden(refs.hint,hideForGuide||hasOffer||!hint||impact&&!state.windup);
    refs.hint.classList.toggle("urgent",!!(state.chase&&(state.carrying||state.windup)));
    root.classList.toggle("is-chase", Boolean(state.chase));
    root.classList.toggle("is-swing", (state.swing || 0) > 0);
  };
}
