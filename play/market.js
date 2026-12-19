import {petCatalog} from './pet-catalog.mjs';
import {fleet} from './fleet.js';
import {glove} from './snap.js';
import {damageByTool,timber,isSaw} from './harvest.js';
const tool=(id,name,price)=>{
  const damage=damageByTool[id],count=Math.ceil(timber.birch.hp/damage);
  if(isSaw(id))return [name,"按住连续锯切，每次造成 "+damage+" 点伤害",price,id];
  return [name,damage+" 点伤害，"+count+" 下砍倒白桦",price,id];
};
const gear = {
  L:[tool(1,"剪刀",0),tool(2,"短柄斧",8),tool(3,"手锯",16),tool(7,"电锯",22),tool(4,"油锯",28),tool(5,"机械臂",42),
    [glove.name,`响指震倒${glove.radius}米内一半树木，冷却${glove.cooldown}秒`,68,glove.level],tool(0,"空手",0)],
  I:[["弹力牛仔裤","近身弹开熊",0],["夹击牛仔裤","夹住追兵，短暂定身",10],["回旋牛仔裤","转圈扫开周围的熊",18],["臭气牛仔裤","放屁驱散追兵",22]],
  Y:[["花猫","轻声伐木",6,"cat"],["牧羊犬","用叫声引开熊",12,"dog"],["小浣熊","替你护货",14,"raccoon"],["河狸","帮你咬断树干",10,"beaver"]]
};
const slot={L:'axe',I:'jeans',Y:'pet'};
export function createMarket(s,layout,cue=()=>{},photo) {
  const el=(tag,text='')=>{const o=document.createElement(tag);o.textContent=text;return o};
  const layer=el('div'), menu=el('div');
  layer.className='trader screen';
  layer.setAttribute('aria-hidden','true');
  menu.setAttribute('role','dialog');
  menu.setAttribute('aria-modal','true');
  menu.className='modal-card';layer.append(menu);document.body.append(layer);
  const owned=s.owned??={L:[0],I:[1],Y:[]};
  let current='',note='',forSale=false;
  const close=()=>{
    cue('shopClose');s.shop='';current='';
    if(layer.contains(document.activeElement))document.activeElement.blur();
    layer.classList.remove('active');layer.setAttribute('aria-hidden','true');
  };
  window.addEventListener('keydown',e=>{if(current&&e.key==='Escape')close()});
  function draw() {
    const key=s.shop,petStore=key==='Y',preview=petStore&&!forSale,showroom=key==='V'||preview;
    menu.classList.toggle('pets',petStore);
    menu.classList.toggle('garage',showroom);
    const header=el('header'),leave=el('button','×'),list=el('section');
    leave.setAttribute('aria-label','离开');
    leave.addEventListener('click',close);
    header.append(el('b',layout.nodes[key].name),el('span',preview?'仅展示，暂未开放购买':showroom?'仅展示 · 价格待定':'金币 '+s.coins+'　券 '+s.tickets),leave);
    menu.replaceChildren(header,list);
    if(petStore){
      const tabs=el('nav');
      tabs.setAttribute('aria-label','宠物分类');
      for(const [label,sale] of [['新伙伴展示',false],['在售伙伴',true]]){
        const tab=el('button',label);
        tab.setAttribute('aria-pressed',String(forSale===sale));
        tab.addEventListener('click',()=>{
          if(forSale===sale)return;
          forSale=sale;note='';draw();
          menu.querySelector('nav [aria-pressed="true"]').focus();
        });
        tabs.append(tab);
      }
      menu.insertBefore(tabs,list);
    }
    if(showroom){
      for(const {id,name,capacity,note} of preview?petCatalog:fleet){
        const item=el('article');
        item.append(photo(id),el('b',name),el('small',note+(capacity?' · '+capacity+' 根':'')));
        if(preview)item.append(el('strong','价格待定'));
        list.append(item);
      }
      return;
    }
    const cards=key==='Z'?[['免费奖券','卖木后赠送 · 抽一次'],['交一根木材','消耗木材，抽一次']]:gear[key];
    menu.append(el('footer',note||(key==='Z'?'每次必得金币或护木绑带 · 只用局内物品':key==='L'?'以白桦为准 · 进红区先停手，噪声满格会引来熊':'点选购买并装备，已拥有的物品可以免费切换')));
    cards.forEach(([title,desc,price,kind],i)=>{
      const value=kind??i+1, mine=owned[key]?.includes(value);
      const active=s[slot[key]]===value, btn=document.createElement('button');
      btn.append(el('b',title),el('small',desc),el('strong',key==='Z'?'抽一次':active?'已装备':mine?'换上':price?price+' 金币':'免费领取'));
      btn.disabled=active;
      btn.addEventListener('click',()=>{
        if(key==='Z'){
          if(!i&&!s.tickets){note='还没有券，先去收木场交一趟货';cue('deny');return draw()}
          const byCar=Math.hypot(s.x-s.truck.x,s.y-s.truck.y)<8;
          if(i&&!s.carrying&&!(byCar&&s.cargo.length)){note='请扛一根木材过来，或将货车开到店门口';cue('deny');return draw()}
          if(!i)s.tickets--;else if(s.carrying){s.carrying=null;s.loading=false}else s.cargo.pop();
          cue('prize');const r=Math.random();
          if(r<.28){s.belt=(s.belt||0)+2;note='抽到两条绑带，颠簸时自动护住木头'}
          else{const n=r<.4?26:r<.72?12:7;s.coins+=n;note='抽到 '+n+' 枚金币！'}
        }else{
          if(!mine&&s.coins<price){note='还差 '+(price-s.coins)+' 枚金币';cue('deny');return draw()}
          if(!mine){s.coins-=price;owned[key].push(value)}
          cue(mine||!price?'equip':'buy');
          s[slot[key]]=value;
          note='已装备「'+title+'」';
        }
        draw();
      });
      list.append(btn);
    });
  }
  return ()=>{if(s.shop&&current!==s.shop){current=s.shop;forSale=false;cue('shopOpen');note='';draw();layer.classList.add('active');layer.setAttribute('aria-hidden','false');menu.querySelector('button').focus()}return !!current};
}
