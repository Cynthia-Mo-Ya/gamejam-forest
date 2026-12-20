// Each row pairs a keyboard binding with the words on the touch controls.
// Only the logging page follows the four stages of the first delivery.
function topics(touch){
  return {
    basics:[
      ["移动","W A S D","左摇杆",touch?"推摇杆移动，推到底快跑。":"按住 Shift 快跑，滑板上也能加速。"],
      ["跳跃","空格","跳跃","越过矮障碍，在滑板上跳起能做花式。"],
      ["环视","移动鼠标","滑动右侧",touch?"拖动屏幕右侧，松手后停止转动。":"转动视角，按 Esc 释放鼠标。"],
      ["切换视角","V","视角","在第一人称和第三人称之间切换。"],
      ["查看地图","M","地图","边走边看位置，再按一次收起地图。"],
      ["指路","T","光柱","点亮当前目的地的光柱，跟着箭头走。"],
      ["声音","N","喇叭","关闭或恢复游戏声音。"],
      ["暂停","H","菜单",touch?"打开操作指南，点「继续游戏」返回。":"打开操作指南，再按 H 或 Esc 继续。"]
    ],
    logging:[
      ["砍树","左键","出拳","按住砍树，连点更快。用锯要按住。",1],
      ["搬木头","右键","抬起 / 放下","靠近原木扛起来，再按一次放下。",2],
      ["上下滑板","F","上板 / 下板","扛木也能上板，撞到障碍会掉木头。",3],
      ["装车","空格→右键","跳跃 → 放下","扛木走到车尾，跳进车斗再放下木头。"],
      ["上下车","F","上车 / 下车","靠近车辆上车，松开油门停稳后再下车。"],
      ["驾驶","W A S D","左摇杆",touch?"前推加速，后拉倒车，左右推转向。":"向前加速，向后倒车，左右控制方向。"],
      ["交货","E","交货","把木头送到山腰收木场的红顶棚前。",4]
    ],
    bears:[
      ["降低噪声","松开左键","松手","噪声到黄区就停手，轻响也会惊动附近的熊。"],
      ["避开追击","绕行","绕行","运木进镇容易引来熊，空车不会。"],
      ["闪避","X","闪避","熊低头或准备重扑时，朝侧面闪开。"],
      ["顶开","Q","白色箭头","放下木头，等白框出现时顶开熊。"],
      ["用工具反击","左键","工具按钮","用工具打中同一只熊三次，心碎后它会逃走。"],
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

export function setupManual(dialog,touch,caption){
  const pages=topics(touch);
  const tabs=[...dialog.querySelectorAll('[role=tab]')];
  const steps=new Map();
  const panels=tabs.map(tab=>{
    const name=tab.id.slice(4);
    const panel=document.createElement("section"),list=document.createElement("ul");
    panel.append(list);
    panel.id="guide-"+name;
    panel.setAttribute("role","tabpanel");
    panel.setAttribute("aria-labelledby",tab.id);
    panel.tabIndex=0;
    tab.setAttribute("aria-controls",panel.id);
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
    dialog.querySelector("footer").before(panel);
    return panel;
  });
  let selected=0;
  function select(index){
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
    if(event.metaKey||event.ctrlKey||event.altKey)return;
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
  return stage=>{
    for(const [number,row] of steps){
      if(number===stage)row.setAttribute("aria-current","step");
      else row.removeAttribute("aria-current");
    }
    dialog.showModal();
    panels[selected].scrollTop=0;
  };
}
