import {showDialog} from '../runtime/dialog.ts';
import {listen} from '../runtime/session.ts';
import {moves} from '../../packages/gameplay/jeans.ts';
import {element,type Caption} from './hud-elements.ts';
import type {mountGuide as MountGuide} from '../../packages/ui/guide.tsx';
import {keycap} from './combat-icons.ts';

import {topics} from '../../packages/ui/guide-data.ts';

declare const __DOUYIN__:boolean;
type Guide=typeof MountGuide;
type PlayPageSound=(index:number)=>void;

function setupMoves(panel:HTMLElement,touch:boolean,caption:Caption){
  panel.className="rg-butt-guide";
  const note=document.createElement("p"),list=document.createElement("div");
  caption(note,(touch?"轻点「顶开」使出后弹。按住滑到已学招式，松手施放，滑出范围取消。扛木时也能出招。":"扛木时也能出招，按 1 至 4 施放已学招式。")+
    "裤子每升一级，就多学一招。换回旧款或原皮也能用。");
  list.className="rg-move-list";
  panel.append(note,list);
  const effects=["","弹开近处的熊，5 次心碎","夹晕近处的熊，3 次心碎","甩飞周围的熊，3 次心碎","熊碰到白烟就会逃走"];
  const cards=moves.map((move,id)=>{
    if(!move)return null;
    const card=document.createElement("article"),button=touch?document.createElement("span"):keycap(String(id));
    const name=document.createElement("b"),effect=document.createElement("p"),status=document.createElement("small");
    if(touch)button.textContent=move.touch;
    name.textContent=move.name;
    effect.textContent=effects[id];
    card.className="rg-move-card";
    card.dataset.move=String(id);
    card.append(button,name,effect,status);
    list.append(card);
    return {card,status};
  });
  return (level:number)=>{
    for(let id=1;id<moves.length;id++){
      const {card,status}=cards[id]!,move=moves[id]!;
      const learned=id<=level;
      card.classList.toggle("is-learned",learned);
      status.textContent=id===1?move.garment:learned?"已学会":"升到"+move.garment;
    }
  };
}

// Keep keyboard navigation local to its tab list. Sliders, radio groups and
// the lighting selector use the same arrow keys for their own values.
function setupTabs(list:HTMLElement,onPage:PlayPageSound,entry?:HTMLElement){
  const tabs=[...list.querySelectorAll<HTMLButtonElement>(':scope > [role=tab]')];
  const panels=tabs.map(tab=>{
    const panel=element(document,'#guide-'+tab.id.slice(4));
    tab.setAttribute('aria-controls',panel.id);
    panel.setAttribute('aria-labelledby',tab.id);
    return panel;
  });
  let selected:HTMLButtonElement;
  function select(next:HTMLButtonElement){
    if(selected===next)return;
    if(selected&&list.closest('dialog')?.open)onPage(tabs.indexOf(next));
    selected=next;
    tabs.forEach((tab,i)=>{
      const active=tab===next;
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active?0:-1;
      panels[i].hidden=!active;
      if(active)panels[i].scrollTop=0;
    });
  }
  tabs.forEach(tab=>tab.onclick=()=>select(tab));
  function navigate(event:KeyboardEvent){
    if(event.metaKey||event.ctrlKey||event.altKey)return;
    const visible=tabs.filter(tab=>!tab.hidden);
    const current=visible.indexOf(selected);
    let next;
    switch(event.key){
      case 'ArrowUp':case 'ArrowLeft':next=(current+visible.length-1)%visible.length;break;
      case 'ArrowDown':case 'ArrowRight':next=(current+1)%visible.length;break;
      case 'Home':next=0;break;
      case 'End':next=visible.length-1;break;
      default:return;
    }
    event.preventDefault();
    select(visible[next]);
    selected.focus();
  }
  list.addEventListener('keydown',navigate);
  entry?.addEventListener('keydown',navigate);
  select(tabs[0]);
  return ()=>select(tabs[0]);
}

// The embedded player has no React DOM runtime. It shares all help content
// with the browser and only updates the highlighted tutorial step.
const embeddedGuide:Guide=(sections,pages,touch,caption)=>{
  const steps=new Map<number,HTMLLIElement>();
  for(const [name,panel] of Object.entries(sections)){
    const list=document.createElement('ul');
    panel.append(list);
    for(const [title,key,button,detail,step] of pages[name]){
      const row=document.createElement('li');
      const action=document.createElement('b'),control=document.createElement('span'),note=document.createElement('p');
      action.textContent=title;
      caption(control,touch?button:key);
      caption(note,detail);
      row.append(action,control,note);
      if(step)steps.set(step,row);
      list.append(row);
    }
  }
  return stage=>{
    for(const [number,row] of steps){
      if(number===stage)row.setAttribute('aria-current','step');
      else row.removeAttribute('aria-current');
    }
  };
};

export function setupManual(dialog:HTMLDialogElement,touch:boolean,caption:Caption,onPage:PlayPageSound,mountGuide?:Guide){
  const pages=topics(touch);
  if(typeof __DOUYIN__!=='undefined'&&__DOUYIN__){
    pages.basics=pages.basics.filter(([title])=>title!=='拍照');
    pages.logging=pages.logging.filter(([title])=>title!=='联机搭车');
  }
  const help=element(dialog,'#guide-help');
  const topicsList=element(help,'[role=tablist]');
  const sections:Record<string,HTMLElement>={};
  let showMoves:ReturnType<typeof setupMoves>;
  for(const tab of topicsList.children){
    const name=tab.id.slice(4);
    const panel=document.createElement('section');
    panel.id='guide-'+name;
    panel.setAttribute('role','tabpanel');
    panel.tabIndex=0;
    help.append(panel);
    if(name==='moves'){
      showMoves=setupMoves(panel,touch,caption);
      continue;
    }
    sections[name]=panel;
  }
  let selectStage:ReturnType<Guide>|undefined;
  function showGuide(stage:number|undefined,level:number){
    selectStage??=(mountGuide??embeddedGuide)(sections,pages,touch,caption);
    selectStage(stage);
    showMoves(level);
  }
  setupTabs(topicsList,onPage);
  const categories=element(dialog,'.rg-categories');
  const selectGeneral=setupTabs(categories,onPage,element(dialog,'.rg-resume'));
  const narrow=matchMedia('(max-width: 539px)');
  const orient=()=>categories.setAttribute('aria-orientation',narrow.matches?'horizontal':'vertical');
  listen(narrow,'change',orient);
  orient();
  const title=element(dialog,'h2'),back=element(dialog,'.rg-resume span');
  const helpTab=element(dialog,'#tab-help');
  function openManual(stage:number|undefined,level=1){
    showGuide(stage,level);
    showDialog(dialog);
  }
  // The cover uses the live controls but has no session actions or help.
  function openSettings(help=false){
    dialog.classList.add('is-options');
    title.textContent=help?'玩法帮助':'游戏设置';
    back.textContent='返回';
    helpTab.hidden=!help;
    if(help){
      showGuide(undefined,1);
      helpTab.click();
    }
    dialog.addEventListener('close',()=>{
      dialog.classList.remove('is-options');
      title.textContent='游戏菜单';
      back.textContent='继续游戏';
      helpTab.hidden=false;
      selectGeneral();
    },{once:true});
    showDialog(dialog);
  }
  return {openManual,openSettings};
}
