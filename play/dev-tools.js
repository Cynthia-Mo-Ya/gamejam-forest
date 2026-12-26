import {canFell} from './rules/harvest.js';
import {maxHp} from './rules/health.js';
// Loaded only when the development server marks the page.
export function nearestTree(s){
  const selected=s.trees[s.lockedTree];
  if(canFell(selected))return selected;
  let result,range=15;
  for(const tree of s.trees){
    const d=Math.hypot(tree.x-s.x,tree.y-s.y);
    if(canFell(tree)&&d<range){range=d;result=tree}
  }
  return result;
}

export function teleport(sim,node){
  const s=sim.state;
  if(s.passenger||s.driving||s.rideHome||s.carrying||s.defeat||s.rescue||s.reaction)return false;
  // Search outwards from the map marker, which can be inside a trunk or wall.
  for(let r=0;r<=8;r+=.5)for(let i=0;i<16;i++){
    const x=node.x+r*Math.cos(i*Math.PI/8),y=node.y+r*Math.sin(i*Math.PI/8);
    if(!sim.canWalk(x,y))continue;
    Object.assign(s,{x,y,air:0,vertical:0,skateSpeed:0,onBed:false,onRock:false,lockedTree:-1,
      approach:null,stroke:null,petWork:null,sawHold:null,heldTree:-1,autoMoving:false});
    if(s.skating)Object.assign(s.skateboard,{x,y});
    return true;
  }
  return false;
}

export function installDevTools(sim,net,hud){
  const s=sim.state,manual=document.querySelector('#game-menu');
  const button=document.createElement('button');
  button.className='rg-dev-open';
  button.type='button';
  button.textContent='修改器';
  button.title='开发修改器 (F2)';
  manual.querySelector('footer').append(button);
  const panel=document.createElement('dialog');
  panel.className='rg-dev';
  panel.setAttribute('aria-labelledby','dev-title');
  panel.innerHTML=`
    <header><h2 id="dev-title">开发修改器</h2><button data-close>返回游戏　F2</button></header>
    <div class="dev-body">
      <div class="dev-stats"></div>
      <section>
      <h3>个人设置</h3>
      <div class="dev-row"><label><input type="checkbox" name="guard"> 无敌</label>
        <button data-heal>回满体力</button><button data-cool>清空冷却</button></div>
      <div class="dev-gear"></div>
      <div class="dev-row"><button data-unlock>解锁全部商品</button>
        <select aria-label="目的地" name="place"></select><button data-go>传送</button></div>
      </section>
      <section>
      <h3 class="dev-scope"></h3>
      <div class="dev-row"><label>金币 <input name="coins" type="number" min="0" max="999999" step="1" required></label>
        <button data-coins>设置</button><button data-rich>设为 9999</button></div>
      <div class="dev-row"><span class="dev-tree"></span>
        <button data-weak>剩 1 点</button><button data-restore>恢复耐久</button></div>
      </section>
      <output role="status"></output>
    </div>`;
  document.body.append(panel);
  const find=selector=>panel.querySelector(selector);
  const note=text=>{find('output').textContent=text};
  const gear=[];
  for(const [shop,label,slot] of [['L','工具','axe'],['I','裤子','jeans'],['Y','宠物','pet']]){
    const field=document.createElement('label'),select=document.createElement('select');
    const items=s.offers.filter(item=>item.shop===shop);
    if(shop!=='L')items.unshift({name:shop==='Y'?'不带宠物':'原皮',id:shop==='Y'?'':0});
    field.append(label,select);
    for(const item of items)select.add(new Option(item.name,item.id));
    select.onchange=()=>{
      const {id,name}=items[select.selectedIndex];
      if(id&&!s.owned[shop].includes(id))s.owned[shop].push(id);
      s[slot]=id;
      if(shop==='Y')s.petWork=null;
      note('已切换为'+name);
    };
    gear.push(()=>{select.value=s[slot]});
    find('.dev-gear').append(field);
  }
  const place=find('[name=place]');
  for(const key of ['A','B','C','D','K','H','T','L','I','V','Y','Z','O','M','U','Q']){
    const node=sim.layout.nodes[key];
    if(node)place.add(new Option(node.name,key));
  }
  const guard=find('[name=guard]'),coins=find('[name=coins]');
  guard.onchange=()=>{s.devInvincible=guard.checked;note(guard.checked?'已免疫护林熊伤害':'已关闭无敌')};
  find('[data-heal]').onclick=()=>{
    if(s.defeat)sim.homeReset('已回木屋复活');
    s.hp=maxHp;s.regenWait=null;note('体力已回满');
  };
  find('[data-cool]').onclick=()=>{
    s.snapCooldown=s.dodgeReady=s.denimReady=0;
    if(net.connected)net.devChange('cooldown');
    note('已清空响指、闪避和裤子招式冷却');
  };
  find('[data-unlock]').onclick=()=>{
    for(const {shop,id} of s.offers)if(!s.owned[shop].includes(id))s.owned[shop].push(id);
    note('已解锁全部装备，车辆可到车行免费领取');
  };
  find('[data-go]').onclick=()=>{
    const node=sim.layout.nodes[place.value];
    note(teleport(sim,node)?'已传送至'+node.name:'请先结束当前动作，下车并放下木头');
    refresh();
  };
  function setCoins(value){
    if(net.connected)net.devChange('coins',value);
    else s.coins=value;
    coins.value=value;
    note(net.connected?'团队金币以面板顶部的同步数值为准。':'已设置本局金币');
    refresh();
  }
  find('[data-coins]').onclick=()=>{if(coins.reportValidity())setCoins(coins.valueAsNumber)};
  find('[data-rich]').onclick=()=>setCoins(9999);
  function health(remaining){
    const tree=nearestTree(s);
    if(!tree)return;
    const value=remaining??tree.wood.hp;
    if(net.connected)net.devChange('tree',value,tree.index);
    else{
      tree.hits=tree.wood.hp-value;
      tree.marks.length=0;
      sim.treeHealth(tree);
    }
    note(tree.wood.name+' #'+tree.index+' · 目标耐久 '+value+'/'+tree.wood.hp);
    refresh();
  }
  find('[data-weak]').onclick=()=>health(1);
  find('[data-restore]').onclick=()=>health();
  function refresh(){
    find('.dev-stats').textContent=`体力 ${s.hp}/${maxHp}　金币 ${s.coins}　坐标 ${s.x.toFixed(1)}, ${s.y.toFixed(1)}`;
    const t=nearestTree(s);
    find('.dev-tree').textContent=t?`${t.wood.name} #${t.index}　耐久 ${t.wood.hp-t.hits}/${t.wood.hp}`:'15 米内没有可砍的树';
    find('[data-weak]').disabled=find('[data-restore]').disabled=!t;
    find('.dev-scope').textContent=net.connected?'全房间共享 · 金币和树木':'本局资源';
  }
  let timer;
  function open(){
    if(!hud.canDebug||panel.open)return;
    hud.suspend();
    if(manual.open)manual.close();
    guard.checked=!!s.devInvincible;
    coins.value=s.coins;
    for(const update of gear)update();
    note('树木优先选择准星锁定的目标，其次选择最近的一棵。');
    refresh();
    panel.showModal();
    timer=setInterval(refresh,200);
  }
  button.onclick=open;
  find('[data-close]').onclick=()=>panel.close();
  panel.onclose=()=>{clearInterval(timer);hud.start()};
  window.addEventListener('keydown',event=>{
    if(event.code!=='F2'||event.repeat)return;
    event.preventDefault();
    if(panel.open)panel.close();
    else open();
  });
  return panel;
}
