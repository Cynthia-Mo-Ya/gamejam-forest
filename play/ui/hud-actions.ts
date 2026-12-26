import type {GameState} from '../../packages/simulation/state.ts';
import type {WheelBet} from '../../packages/core/state.js';
import {element,setHidden} from './hud-elements.ts';
import {keycap} from './combat-icons.ts';
import {equipped,isSaw} from '../../packages/gameplay/harvest.ts';
import {showAction} from './touch-controls.ts';
import {bets} from '../../packages/gameplay/casino.ts';
import {moveLevel,moves} from '../../packages/gameplay/jeans.ts';
import {glove} from '../../packages/gameplay/snap.ts';

export function createActions(root:HTMLElement,touch:boolean,bet:(color:WheelBet)=>void){
  const controls = element(root,".rg-controls");
  const stick=element(controls,'.rg-move');
  const stickCap=element(stick,'i'),look=element(controls,'.rg-look');
  // Only show the three shortcuts while wood is on the table. The player
  // keeps the same movement, pointer lock and look controls throughout.
  const colors=Object.keys(bets) as WheelBet[],betButtons=document.createElement('div');
  betButtons.className='rg-bets';betButtons.hidden=true;
  betButtons.setAttribute('role','group');betButtons.setAttribute('aria-label','选择轮盘颜色');
  for(const [i,id] of colors.entries()){
    const b=document.createElement('button'),{name,factor,color}=bets[id];
    b.dataset.bet=id;b.style.setProperty('--bet-color',color);
    b.setAttribute('aria-keyshortcuts',String(i+1));
    if(!touch)b.append(keycap(String(i+1)));
    b.append(name+' ×'+factor);
    b.onclick=()=>{bet(id);b.blur()};
    betButtons.append(b);
  }
  const choices=betButtons.querySelectorAll('button');
  root.append(betButtons);
  const ids=['strike','snap','pet','jump','dodge','cable','board','wood','trade'] as const;
  const actions={} as Record<typeof ids[number],HTMLButtonElement>;
  for(const id of ids)actions[id]=element<HTMLButtonElement>(controls,'button[data-action='+id+']');
  const skills=element(controls,".rg-skills");
  const attacks=moves.slice(1).map((move,index)=>{
    const button=document.createElement("button"),label=document.createElement("small");
    button.dataset.action="attack";
    button.dataset.move=String(index+1);
    if(index)button.tabIndex=-1;
    label.textContent=move!.touch;
    button.append(label);
    skills.append(button);
    return button;
  });

  let holdSaw=false,unlocked=0;
  function update(state:GameState,seated:boolean,cancelSkill:()=>void,cancelStick:()=>void){
    const table=state.roulette;
    setHidden(betButtons,!(table?.near&&(table.mine??table.logs).length&&!table.settling&&!table.round?.rolling&&!state.carrying));
    if(table&&!betButtons.hidden)for(const b of choices){
      const pressed=String(b.dataset.bet===table.bet);
      if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed);
    }
    root.classList.toggle('at-wheel',!!table?.near);
    const dodgeTime=state.dodgeReady>0?(Math.ceil(state.dodgeReady*10)/10).toFixed(1)+"秒":"闪避";
    const snapping=state.axe===glove.level,seconds=Math.ceil(state.snapCooldown||0);
    holdSaw=isSaw(state.axe)&&!seated&&!state.carrying;
    const tool=equipped(state);
    for(const name of ["board","wood","trade"] as const){
      const label=name==="wood"&&state.throwAim?"抛出":state[`${name}Action`];
      showAction(actions[name],!!label,label);
    }
    showAction(actions.cable,!!state.cableAction);
    showAction(actions.jump,!seated);
    showAction(actions.dodge,!seated,dodgeTime,state.dodgeReady>0);
    showAction(actions.strike,!seated&&!state.carrying,snapping?"出拳":holdSaw?"按住锯":tool.action);
    const level=moveLevel(state);
    if(unlocked!==level){
      cancelSkill();
      unlocked=level;
      skills.classList.toggle("has-moves",level>1);
      for(let i=0;i<attacks.length;i++)attacks[i].hidden=i>=level;
    }
    setHidden(skills,seated);
    const cooling=state.denimReady>0;
    if(seated||cooling)cancelSkill();
    if(attacks[0].disabled!==cooling)for(const button of attacks)button.disabled=cooling;
    stick.classList.toggle("running",state.running);
    root.classList.toggle("driving",seated);
    if(state.passenger)cancelStick();
    setHidden(stick,!!state.passenger);
    root.classList.toggle("is-skating",state.skating);
    showAction(actions.snap,snapping&&!seated&&!state.carrying&&!state.shop,
      seconds?seconds+"秒":"响指",seconds>0||!!state.repelTime);
    const canDispatch=(state.pet==="Naiwa"||state.pet==="Raccoon")&&state.canCut;
    showAction(actions.pet,!seated&&!state.shop&&!!(state.petWork||canDispatch),state.petWork?"召回":"派工");
  }
  return {
    update,actions,ids,skills,attacks,stick,stickCap,look,
    get holdSaw(){return holdSaw},
    get unlocked(){return unlocked},
    chooseNumber(slot:number){
      if(betButtons.hidden||slot>colors.length)return false;
      bet(colors[slot-1]);
      return true;
    }
  };
}
