import {moves} from '../rules/jeans.js';
import {keycap} from './combat-icons.js';

// Each row pairs a keyboard binding with the words on the touch controls.
// Only the logging page follows the four stages of the first delivery.
function topics(touch){
  return {
    basics:[
      ["移动","W A S D","左摇杆",touch?"从落指处拖动，向上推就朝镜头前方走，推到底快跑。":"按住 Shift 快跑，滑板上也能加速。"],
      ["跳跃","空格","跳跃","越过矮障碍，在滑板上跳起能做花式。"],
      ["环视","移动鼠标","滑动右侧",touch?"单指拖动环视，双指张开拉近，并拢拉远。":"转动视角，按 Tab 释放鼠标。"],
      ["切换视角","V","游戏视角",touch?"在「常用设置」里切换第一和第三人称。":"按 V 切换人称。滚轮向上拉近镜头，向下拉远。"],
      ["查看地图","M","地图","边走边看位置，再按一次收起地图。"],
      ["指路","自动","自动","地面虚线只在新手教学中显示。首次交货或跳过教学后，可打开地图认路。"],
      ["拍照","游戏菜单","拍照",touch?"齿轮里点「拍照」，双指缩放，点快门保存，长按取消。":"在游戏菜单里点「拍照」，拖动取景，滚轮缩放。点快门保存，Esc 取消。"],
      ["声音","N","游戏声音",touch?"在「常用设置」里打开或关闭声音。":"关闭或恢复游戏声音。"],
      ["游戏菜单","Esc / H","右上角齿轮",touch?"点齿轮打开菜单，点「继续游戏」返回。":"打开菜单，再按 Esc 或 H 继续游戏。"]
    ],
    logging:[
      ["砍树","左键","出拳","按住砍树，连点更快。用锯要按住。",1],
      ["搬木头","右键","抬起 / 放下","靠近原木扛起来，再点一下放下。",2],
      ["抛木头","长按右键","长按「放下」",touch?"出现弧线后，用按住按钮的手指拖动瞄准，松手抛出。":"沿弧线瞄准，松手抛出。砸中熊或队友都能让对方眩晕。"],
      ["上下滑板","F","上板 / 下板","联机开局可任选空板，靠近哪块就上哪块。扛木也能上板，撞到障碍会掉木头。",3],
      ["装车","空格→右键","跳跃 → 放下","扛木走到车尾，跳进车斗再放下木头。"],
      ["上下车","F","上车 / 下车","靠近空车就能驾驶，联机时也能开队友的车。松开油门，停稳后下车。"],
      ["联机搭车","F","搭车 / 下车","小卡车、半挂和电动车能带一名队友。停稳后靠近驾驶位搭车，两人各自下车。"],
      ["驾驶","W A S D","左摇杆",touch?"前推加速，后拉倒车，左右推转向。":"向前加速，向后倒车，左右控制方向。"],
      ["交货","E","交货","把木头送到山腰收木场的红顶棚前。",4]
    ],
    bears:[
      ["降低噪声","松开左键","松手","噪声到黄区就停手，轻响也会惊动附近的熊。"],
      ["避开追击","绕行","绕行","空手或空车经过很安全。带着木头要绕开熊。"],
      ["闪避","X","闪避","熊低头或准备重扑时，朝侧面闪开。扛木时也能闪避。"],
      ["屁屁攻击","1","顶开","扛木也能出招。用后弹顶中同一只熊 5 次，它就会心碎逃走。"],
      ["近身还击","左键","出拳 / 工具","捶中熊会惹它还手。用工具能短暂打晕熊。"],
      ["脱身","去收木场","去收木场","收木场的驱熊钟会让追来的熊掉头。"]
    ],
    town:[
      ["购买工具","E","购买","攒够 30 金就能去工具铺买剪刀。"],
      ["升级与换用","E","升级 / 换上","工具、宠物和裤子按顺序升级，只补差价。回店可免费换回。"],
      ["换装","E","换装","站到镜子前，调整自己的模样。"],
      ["响指","R","响指","戴上手套，打个响指就能放倒附近的树。"],
      ["宠物帮忙","P","派工 / 召回","砍树时自动帮忙。可单独派奶蛙砍树、让小浣熊收尾，作业中可召回。"],
      ["过河","走中路","走中路","第一次走中路，大树会倒下搭成木桥。"],
      ["缆车回家","E","缆车","到山顶双缆站停稳，搭缆车回木屋。"]
    ]
  };
}

function setupMoves(panel,touch,caption){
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
    card.dataset.move=id;
    card.append(button,name,effect,status);
    list.append(card);
    return {card,status};
  });
  return level=>{
    for(let id=1;id<moves.length;id++){
      const {card,status}=cards[id],move=moves[id];
      const learned=id<=level;
      card.classList.toggle("is-learned",learned);
      status.textContent=id===1?move.garment:learned?"已学会":"升到"+move.garment;
    }
  };
}

// Keep keyboard navigation local to its tab list. Sliders, radio groups and
// the lighting selector use the same arrow keys for their own values.
function setupTabs(list,onPage,entry){
  const tabs=[...list.children];
  const panels=tabs.map(tab=>{
    const panel=document.getElementById('guide-'+tab.id.slice(4));
    tab.setAttribute('aria-controls',panel.id);
    panel.setAttribute('aria-labelledby',tab.id);
    return panel;
  });
  let selected;
  function select(next){
    if(selected===next)return;
    if(selected&&list.closest('dialog').open)onPage(tabs.indexOf(next));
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
  function navigate(event){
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

export function setupManual(dialog,touch,caption,onPage){
  const pages=topics(touch);
  const help=dialog.querySelector('#guide-help');
  const topicsList=help.querySelector('[role=tablist]');
  const steps=new Map();
  let showMoves;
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
  setupTabs(topicsList,onPage);
  const categories=dialog.querySelector('.rg-categories');
  const selectGeneral=setupTabs(categories,onPage,dialog.querySelector('.rg-resume'));
  const narrow=matchMedia('(max-width: 539px)');
  const orient=()=>categories.setAttribute('aria-orientation',narrow.matches?'horizontal':'vertical');
  narrow.addEventListener('change',orient);
  orient();
  const title=dialog.querySelector('h2'),back=dialog.querySelector('.rg-resume span');
  const helpTab=dialog.querySelector('#tab-help');
  function openManual(stage,level=1){
    showMoves(level);
    for(const [number,row] of steps){
      if(number===stage)row.setAttribute('aria-current','step');
      else row.removeAttribute('aria-current');
    }
    dialog.showModal();
  }
  // The cover uses the live controls but has no session actions or help.
  function openSettings(){
    dialog.classList.add('is-options');
    title.textContent='游戏设置';
    back.textContent='返回';
    helpTab.hidden=true;
    dialog.addEventListener('close',()=>{
      dialog.classList.remove('is-options');
      title.textContent='游戏菜单';
      back.textContent='继续游戏';
      helpTab.hidden=false;
      selectGeneral();
    },{once:true});
    dialog.showModal();
  }
  return {openManual,openSettings};
}
