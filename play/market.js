import {catalog} from './harvest.js';
import {showroom,rides} from './fleet.js';

// All interactions and physical price cards read the same shelf coordinates.
// The tag height is relative to the finished floor in the shop.
export const jeans=[
  ['蹦床小短裤','初始款 · 伸长再回弹，弹飞一只熊',0],
  ['铁钳工装裤','夹住一只熊，眩晕 3.4 秒',10],
  ['龙卷喇叭裤','回旋一圈，推开周围的熊',18],
  ['漏气灯笼裤','臭气从破洞冲出，晕住周围的熊',22]
];
const pets=[
  ['cat','花猫','伐木噪声减少 48%',6,326,154,1.85],
  ['dog','牧羊犬','每次追逐吠叫引开熊一次',12,334,150.8,1.95],
  ['beaver','河狸','每击额外砍掉一格',10,326,150.8,1.95],
  ['Woodpecker','啄木鸟','帮忙啄树，每击多一格',15,334.5,159,2.45],
  ['Maodie','耄耋','静步同行，伐木噪声减半',14,331.5,159,2.45],
  ['Raccoon','小浣熊','稳住车货，减轻颠簸损伤',18,328.5,159,2.45],
  ['Naiwa','奶蛙','闪避冷却缩短至 0.68 秒',12,325.5,159,2.45]
];
const prices={3:9,4:15,5:20,6:32};
const slot={L:'axe',I:'jeans',Y:'pet',V:'ride'};

export function stock(layout){
  const offers=[];
  function add(shop,id,name,detail,price,x,y,h){
    offers.push({key:shop+id,shop,id,name,detail,price,x,y,h,slot:slot[shop]});
  }
  if(layout.nodes?.L)catalog.forEach(([name,detail,price,id],i)=>add('L',id??i,name,detail,price,333.6,55.75+i*1.7,2.37));
  if(layout.nodes?.I)jeans.forEach(([name,detail,price],i)=>add('I',i+1,name,detail,price,367.28,97.5+i*3,2.25));
  if(layout.nodes?.Y)for(const p of pets)add('Y',...p);
  if(layout.nodes?.V)for(const d of showroom(layout)){
    const v=rides[d.id];
    add('V',v.id,v.name,v.note+' · 载 '+v.capacity+' 根 · '+Math.round(v.speed*3.6)+' km/h',prices[v.id],d.tagX,d.tagY,d.tagH);
  }
  if(layout.nodes?.Z){
    add('Z',1,'奖券摇奖','用一张奖券换金币或护木带','1 张奖券',366.26,52.55,1.92);
    add('Z',2,'原木摇奖','用一根木头换金币或护木带','1 根木头',366.26,55.45,1.92);
  }
  return offers;
}

export function lookAtStock(s,inside,items){
  if(!inside||s.driving)return null;
  const vx=Math.cos(s.yaw),vy=Math.sin(s.yaw);
  let best=Infinity,chosen=null;
  for(const item of items){
    if(item.shop!==inside)continue;
    const dx=item.x-s.x,dy=item.y-s.y,dist=Math.hypot(dx,dy);
    const dot=(vx*dx+vy*dy)/Math.max(.001,dist);
    if(dist>3.45||dot<.35)continue;
    const score=dist+(1-dot)*5;
    if(score<best){best=score;chosen=item}
  }
  return chosen;
}
export function equippedItem(s,item){
  return (item.shop==='V'?s.truck?.ride:s[item.slot])===item.id;
}
export function verb(s,item){
  if(!item)return '';
  if(item.shop==='Z')return '抽奖';
  if(equippedItem(s,item))return '已装备';
  return s.owned[item.shop].includes(item.id)?'换上':'购买';
}
export function transact(s,item,say,cue,canPark){
  s.owned??={L:[0,1],I:[1],Y:[],V:[]};
  for(const key of ['L','I','Y','V'])s.owned[key]??=[];
  const {id,shop,name,slot,price}=item;
  function reject(text){say(text);cue('deny')}
  if(shop==='Z'){
    if(id===1){
      if(!s.tickets)return reject('卖木或集齐四种物资获得奖券');
      s.tickets--;
    }else{
      if(s.carrying)s.carrying=null;
      else if(s.cargo.length&&s.truck&&Math.hypot(s.truck.x-348,s.truck.y-54)<13)s.cargo.pop();
      else return reject('扛木进店，或把载货车停在抽奖铺前');
    }
    cue('prize');
    const r=Math.random();
    if(r<.28){s.belt+=2;say('抽到护木带 ×2')}
    else{const n=r<.4?26:r<.72?12:7;s.coins+=n;say('抽到 '+n+' 枚金币')}
    return;
  }
  if(equippedItem(s,item))return say('正在使用「'+name+'」');
  const owned=s.owned[shop].includes(id);
  if(!owned&&s.coins<price)return reject('还差 '+(price-s.coins)+' 枚金币');
  if(shop==='V'){
    if(s.cargo.length>rides[id].capacity)return reject('装不下现有木材，先交货再换车');
    if(s.cargo.length&&(!s.truck||Math.hypot(s.truck.x-312,s.truck.y-102)>15))return reject('请先把货车停到车行门前');
    const old=s.truck;
    const yaw=-Math.PI/2;
    s.truck={x:312,y:102,yaw,speed:0,bounce:0,bend:0,ride:id,tailgate:0};
    if(!canPark(312,102,yaw)){
      s.truck=old;
      return reject('交车位受阻，请稍后再试');
    }
  }
  if(!owned){s.coins-=price;s.owned[shop].push(id)}
  if(shop!=='V')s[slot]=id;
  cue(owned?'equip':'buy');
  say(shop==='V'?name+' 已停在车行正门外':'已装备「'+name+'」');
}
