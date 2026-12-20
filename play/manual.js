import {moves} from './jeans.js';
import {keycap} from './combat-icons.js';

// Each row pairs a keyboard binding with the words on the touch controls.
// Only the logging page follows the four stages of the first delivery.
function topics(touch){
  return {
    basics:[
      ["移动","W A S D","左摇杆",touch?"推摇杆移动，推到底快跑。":"按住 Shift 快跑，滑板上也能加速。"],
      ["跳跃","空格","跳跃","越过矮障碍，在滑板上跳起能做花式。"],
      ["环视","移动鼠标","滑动右侧",touch?"拖动屏幕右侧，松手后停止转动。":"转动视角，按 Tab 释放鼠标。"],
      ["切换视角","V","人称",touch?"在「游戏设置」里切换第一和第三人称。":"按 V 切换人称。滚轮向上拉近镜头，向下拉远。"],
      ["查看地图","M","地图","边走边看位置，再按一次收起地图。"],
      ["指路","自动","自动","地面虚线会带你去当前目的地。"],
      ["拍照","C","拍照",touch?"齿轮里点「拍照」，双指缩放，点快门保存，长按取消。":"拖动取景，滚轮缩放。点快门保存，Esc 取消。"],
      ["声音","N","声音开关",touch?"在「游戏设置」里打开或关闭声音。":"关闭或恢复游戏声音。"],
      ["设置","Esc / H","设置齿轮",touch?"打开操作指南，点「继续游戏」返回。":"打开菜单，再按 Esc 或 H 继续游戏。"]
    ],
    logging:[
      ["砍树","左键","出拳","按住砍树，连点更快。用锯要按住。",1],
      ["搬木头","右键","抬起 / 放下","靠近原木扛起来，再点一下放下。",2],
      ["抛木头","长按右键","长按「放下」","沿弧线瞄准，松手抛出。砸中熊或队友都能让对方眩晕。"],
      ["上下滑板","F","上板 / 下板","扛木也能上板，撞到障碍会掉木头。",3],
      ["装车","空格→右键","跳跃 → 放下","扛木走到车尾，跳进车斗再放下木头。"],
      ["上下车","F","上车 / 下车","靠近车辆上车，松开油门停稳后再下车。"],
      ["联机搭车","F","搭车 / 下车","小卡车、半挂和电动车能带一名队友。停稳后靠近驾驶位搭车。"],
      ["驾驶","W A S D","左摇杆",touch?"前推加速，后拉倒车，左右推转向。":"向前加速，向后倒车，左右控制方向。"],
      ["交货","E","交货","把木头送到山腰收木场的红顶棚前。",4]
    ],
    bears:[
      ["降低噪声","松开左键","松手","噪声到黄区就停手，轻响也会惊动附近的熊。"],
      ["避开追击","绕行","绕行","空手或空车经过很安全。带着木头要绕开熊。"],
      ["闪避","X","闪避","熊低头或准备重扑时，朝侧面闪开。扛木时也能闪避。"],
      ["屁屁攻击","1","招式按钮","扛木也能出招。用后弹顶中同一只熊 5 次，它就会心碎逃走。"],
      ["近身还击","左键","出拳 / 工具","捶中熊会惹它还手。用工具能短暂打晕熊。"],
      ["脱身","去收木场","去收木场","收木场的驱熊钟会让追来的熊掉头。"]
    ],
    town:[
      ["购买工具","E","购买","攒够 30 金就能去工具铺买剪刀。"],
      ["换装","E","换装","站到镜子前，调整自己的模样。"],
      ["响指","R","响指","戴上手套，打个响指就能放倒附近的树。"],
      ["宠物帮忙","P","派工 / 召回","靠近树派宠物伐木，再按一次召回。"],
      ["过河","走中路","走中路","第一次走中路，大树会倒下搭成木桥。"],
      ["缆车回家","E","缆车","到山顶双缆站停稳，搭缆车回木屋。"]
    ]
  };
}

function setupMoves(panel,touch,caption){
  panel.className="rg-butt-guide";
  const note=document.createElement("p"),list=document.createElement("div");
  caption(note,touch?
    "点右侧招式按钮，扛木时也能用。换上不同的裤子就能换招。":
    "按 1 攻击，扛木时也能出招。买过对应的裤子就能按 2、3、4 出招，无需换装。");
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
  return owned=>{
    for(let id=1;id<moves.length;id++){
      const {card,status}=cards[id],move=moves[id];
      const learned=id===1||owned.includes(id);
      card.classList.toggle("is-learned",learned);
      status.textContent=id===1?move.garment:learned?(touch?"已学会 · "+move.garment:"已学会"):"购买"+move.garment;
    }
  };
}

export function setupManual(dialog,touch,caption,onPage){
  const pages=topics(touch);
  const tabs=[...dialog.querySelectorAll('[role=tab]')];
  const steps=new Map();
  let showMoves;
  const panels=tabs.map(tab=>{
    const name=tab.id.slice(4);
    const panel=document.createElement("section");
    panel.id="guide-"+name;
    panel.setAttribute("role","tabpanel");
    panel.setAttribute("aria-labelledby",tab.id);
    panel.tabIndex=0;
    tab.setAttribute("aria-controls",panel.id);
    dialog.querySelector("footer").before(panel);
    if(name==="display"){
      panel.append(dialog.querySelector("#display-options").content.cloneNode(true));
      return panel;
    }
    if(name==="moves"){
      showMoves=setupMoves(panel,touch,caption);
      return panel;
    }
    const list=document.createElement("ul");
    panel.append(list);
    for(const [title,key,button,detail,step] of pages[name]){
      const row=document.createElement("li");
      const action=document.createElement("b"),control=document.createElement("span"),note=document.createElement("p");
      action.textContent=title;
      caption(control,touch?button:key);
      caption(note,detail);
      row.append(action,control,note);
      if(step)steps.set(step,row);
      list.append(row);
    }
    return panel;
  });
  let selected=-1;
  function select(index){
    if(selected>=0)onPage(index);
    selected=index;
    tabs.forEach((tab,i)=>{
      const active=i===index;
      tab.setAttribute("aria-selected",String(active));
      tab.tabIndex=active?0:-1;
      panels[i].hidden=!active;
    });
    panels[index].scrollTop=0;
  }
  tabs.forEach((tab,i)=>tab.addEventListener("click",()=>select(i)));
  dialog.addEventListener("keydown",event=>{
    if(event.metaKey||event.ctrlKey||event.altKey||event.target.closest('.rg-settings, input'))return;
    let next;
    switch(event.key){
      case "ArrowLeft":next=(selected+tabs.length-1)%tabs.length;break;
      case "ArrowRight":next=(selected+1)%tabs.length;break;
      case "Home":next=0;break;
      case "End":next=tabs.length-1;break;
      default:return;
    }
    event.preventDefault();
    select(next);
    tabs[next].focus();
  });
  select(0);
  return (stage,owned=[])=>{
    showMoves(owned);
    for(const [number,row] of steps){
      if(number===stage)row.setAttribute("aria-current","step");
      else row.removeAttribute("aria-current");
    }
    dialog.showModal();
    panels[selected].scrollTop=0;
  };
}
