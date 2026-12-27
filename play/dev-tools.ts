import {listen,onSessionEnd} from './runtime/session.ts';
import {editPlayer,editLocal,type DevChange,type EditableTree,type LocalSandbox} from '../packages/simulation/dev-commands.ts';
export {teleport} from '../packages/simulation/dev-commands.ts';
import {canFell} from '../packages/gameplay/harvest.ts';
import {maxHp} from '../packages/gameplay/health.ts';
import type {SoloThread} from './runtime/solo-client.ts';
import type {Point} from '../packages/core/math.ts';
interface Network {connected:boolean; devChange(action:string,value?:DevChange['value'],index?:number):void}
interface Hud {canDebug:boolean; start():void; suspend():void}
type Simulation=LocalSandbox & {layout:{nodes?:Record<string,Point & {name:string}>}};

// Loaded only when the development server marks the page.
export function nearestTree(s:Point & {trees:EditableTree[];lockedTree:number}){
  const selected=s.trees[s.lockedTree];
  if(canFell(selected))return selected;
  let result,range=15;
  for(const tree of s.trees){
    const d=Math.hypot(tree.x-s.x,tree.y-s.y);
    if(canFell(tree)&&d<range){range=d;result=tree}
  }
  return result;
}

export function installDevTools(sim:Simulation,net:Network,hud:Hud){
  const s=sim.state,manual=document.querySelector<HTMLDialogElement>('#game-menu')!;
  const button=document.createElement('button');
  button.className='rg-dev-open';
  button.type='button';
  button.textContent='修改器';
  button.title='开发修改器 (F2)';
  manual.querySelector('footer')!.append(button);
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
  const find=<T extends HTMLElement=HTMLElement>(selector:string)=>panel.querySelector<T>(selector)!;
  const note=(text:string)=>{find('output').textContent=text};
  const gear:(()=>void)[]=[];
  let local:(command:DevChange)=>boolean|Promise<boolean>=command=>editLocal(sim,command);
  function change(action:string,value?:DevChange['value'],index?:number){
    if(!net.connected)return local({action,value,index});
    if(action!=='coins'&&action!=='tree'&&!editPlayer(sim,action,value))return false;
    net.devChange(action,value,index);
    return true;
  }
  for(const [shop,label,slot] of [['L','工具','axe'],['I','裤子','jeans'],['Y','宠物','pet']] as const){
    const field=document.createElement('label'),select=document.createElement('select');
    const items=s.offers.filter(item=>item.shop===shop).map(({name,id})=>({name,id}));
    if(shop!=='L')items.unshift({name:shop==='Y'?'不带宠物':'原皮',id:shop==='Y'?'':0});
    field.append(label,select);
    for(const item of items)select.add(new Option(item.name,String(item.id)));
    select.onchange=async()=>{
      const {id,name}=items[select.selectedIndex];
      await change(slot,id);
      note('已切换为'+name);
    };
    gear.push(()=>{select.value=String(s[slot])});
    find('.dev-gear').append(field);
  }
  const place=find<HTMLSelectElement>('[name=place]');
  for(const key of ['A','B','C','D','K','H','T','L','I','V','Y','Z','O','M','U','Q']){
    const node=sim.layout.nodes?.[key];
    if(node)place.add(new Option(node.name,key));
  }
  const guard=find<HTMLInputElement>('[name=guard]'),coins=find<HTMLInputElement>('[name=coins]');
  guard.onchange=async()=>{await change('guard',guard.checked);note(guard.checked?'已免疫护林熊伤害':'已关闭无敌')};
  find('[data-heal]').onclick=async()=>{
    await change('heal');
    note('体力已回满');
  };
  find('[data-cool]').onclick=async()=>{
    await change('cooldown');
    note('已清空响指、闪避和裤子招式冷却');
  };
  find('[data-unlock]').onclick=async()=>{
    await change('unlock');
    note('已解锁全部装备，车辆可到车行免费领取');
  };
  find('[data-go]').onclick=async()=>{
    const node=sim.layout.nodes?.[place.value];
    if(!node)return;
    note(await change('teleport',place.value)?'已传送至'+node.name:'请先结束当前动作，下车并放下木头');
    refresh();
  };
  async function setCoins(value:number){
    await change('coins',value);
    coins.value=String(value);
    note(net.connected?'团队金币以面板顶部的同步数值为准。':'已设置本局金币');
    refresh();
  }
  find('[data-coins]').onclick=()=>{if(coins.reportValidity())setCoins(coins.valueAsNumber)};
  find('[data-rich]').onclick=()=>setCoins(9999);
  async function health(remaining?:number){
    const tree=nearestTree(s);
    if(!tree)return;
    const value=remaining??tree.wood.hp;
    if(!await change('tree',value,tree.index))return note('这棵树已经不能修改。');
    note(tree.wood.name+' #'+tree.index+' · 目标耐久 '+value+'/'+tree.wood.hp);
    refresh();
  }
  find('[data-weak]').onclick=()=>health(1);
  find('[data-restore]').onclick=()=>health();
  function refresh(){
    find('.dev-stats').textContent=`体力 ${s.hp}/${maxHp}　金币 ${s.coins}　坐标 ${s.x.toFixed(1)}, ${s.y.toFixed(1)}`;
    const t=nearestTree(s);
    find('.dev-tree').textContent=t?`${t.wood.name} #${t.index}　耐久 ${t.wood.hp-t.hits}/${t.wood.hp}`:'15 米内没有可砍的树';
    find<HTMLButtonElement>('[data-weak]').disabled=find<HTMLButtonElement>('[data-restore]').disabled=!t;
    find('.dev-scope').textContent=net.connected?'全房间共享 · 金币和树木':'本局资源';
  }
  let timer:ReturnType<typeof setInterval>;
  function open(){
    if(!hud.canDebug||panel.open)return;
    hud.suspend();
    if(manual.open)manual.close();
    guard.checked=!!s.devInvincible;
    coins.value=String(s.coins);
    for(const update of gear)update();
    note('树木优先选择准星锁定的目标，其次选择最近的一棵。');
    refresh();
    panel.showModal();
    timer=setInterval(refresh,200);
  }
  button.onclick=open;
  find('[data-close]').onclick=()=>panel.close();
  panel.onclose=()=>{clearInterval(timer);hud.start()};
  listen(window,'keydown',event=>{
    if(event.code!=='F2'||event.repeat||(!panel.open&&!hud.canDebug))return;
    event.preventDefault();
    if(panel.open)panel.close();
    else open();
  });
  onSessionEnd(()=>{
    clearInterval(timer);
    panel.onclose=null;
    panel.remove();
    button.remove();
  });
  return {
    get open(){return panel.open},
    bindThread(thread:SoloThread){if(thread.edit)local=thread.edit}
  };
}
