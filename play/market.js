import {catalog} from './harvest.js';
import {showroom,rides} from './fleet.js';
import {jeans,jeanStands} from './jeans.js';
import {petCatalog} from './pet-catalog.mjs';
export {jeans};

// Door-local coordinates shared with the fixtures. Keep the bare-hand
// option on the side bench, away from the seven priced wall displays.
export const toolBays=[
  [1,1.08,.21],[2,1.09,.45],[3,1.28,-.71],[7,1.6,-.59],
  [4,1.65,-.59],[5,1.17,.47],[6,1.17,.19]
];
const prices={3:20,4:60,5:140,6:460};
const slot={L:'axe',I:'jeans',Y:'pet',V:'ride'};

// The best unlocked item is the credit on that track, regardless of what
// is currently equipped. Denim is purchased by the pair.
const tracks={
  L:new Map(catalog.map(([, ,price,id])=>[id,price])),
  Y:new Map(petCatalog.map(({id,price})=>[id,price])),
  V:new Map(Object.entries(prices).map(([id,price])=>[Number(id),price]))
};
function invested(s,shop){
  const track=tracks[shop];
  let total=0;
  for(const id of s.owned?.[shop]??[]){
    total=Math.max(total,track.get(id==='raccoon'?'Raccoon':id)??0);
  }
  return total;
}
export function cost(s,item){
  if(s.owned?.[item.shop]?.includes(item.id))return 0;
  if(!tracks[item.shop]?.has(item.id))return item.price;
  return Math.max(0,item.price-invested(s,item.shop));
}
export function grantScissors(s){
  if(s.owned.L.includes(1))return false;
  s.owned.L.push(1);
  if(!s.axe)s.axe=1;
  return true;
}

export function stock(layout){
  const offers=[];
  function add(shop,id,name,detail,price,x,y,stand){
    offers.push({key:shop+id,shop,id,name,detail,price,x,y,stand,slot:slot[shop]});
  }
  const {L,I,Y}=layout.nodes??{};
  if(L){
    let edge=-4.52;
    const bays={0:[-3.94,7]};
    for(const [id,width] of toolBays){
      // Keep reach on the near edge of the shelf so the cash desk does
      // not put the central displays beyond the interaction range.
      bays[id]=[edge+width/2,12.62];
      edge+=width;
    }
    for(const [name,detail,price,id] of catalog){
      const [u,v]=bays[id];
      add('L',id,name,detail,price,L.x+v,L.y+u);
    }
  }
  if(I)jeans.forEach(([name,detail,price],i)=>add('I',i+2,name,detail,price,I.x+9.6,I.y+jeanStands[i]));
  // The four animated companions are the entire pet shop inventory.
  if(Y)petCatalog.forEach(({id,name,note,price},i)=>{
    add('Y',id,name,note,price,Y.x+4.5-3*i,Y.y+11);
  });
  if(layout.nodes?.V)for(const d of showroom(layout)){
    const v=rides[d.id];
    add('V',v.id,v.name,v.note,prices[v.id],d.tagX,d.tagY,d);
  }
  return offers;
}

// Project onto the long axis of an exhibit, so approaching a truck from
// either bumper works as well as walking up to the cab from the side.
export function priceAnchor(s,item){
  const stand=item.stand;
  if(!stand)return item;
  const {x,y,yaw,length,offset}=stand,c=Math.cos(yaw),v=Math.sin(yaw);
  const reach=length/2-.45;
  const along=(s.x-x)*c+(s.y-y)*v-offset;
  const t=offset+Math.max(-reach,Math.min(reach,along));
  return {x:x+c*t,y:y+v*t};
}

export function lookAtStock(s,inside,items){
  if(!inside||s.driving)return null;
  const vx=Math.cos(s.yaw),vy=Math.sin(s.yaw);
  let best=Infinity,chosen=null;
  for(const item of items){
    if(item.shop!==inside)continue;
    const {x,y}=priceAnchor(s,item);
    const dx=x-s.x,dy=y-s.y,dist=Math.hypot(dx,dy);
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
  if(equippedItem(s,item))return item.shop==='Y'?'送回':item.shop==='I'?'脱下':'已装备';
  if(item.key==='L1'&&!s.owned.L.includes(1)&&!s.trips)return '首单赠送';
  return cost(s,item)>0?'购买':'换上';
}
// The action hint already covers gifts, owned and equipped items.
export function priceLabel(s,item){
  const amount=cost(s,item);
  return amount>0?(amount<item.price?'补 ':'')+'◎ '+amount:'';
}
export function transact(s,item,say,cue,canPark){
  s.owned??={L:[0],I:[1],Y:[],V:[]};
  for(const key of ['L','I','Y','V'])s.owned[key]??=[];
  const {id,shop,name,slot}=item;
  const action=verb(s,item),price=cost(s,item);
  function reject(text){say(text);cue('deny')}
  if(action==='已装备')return say('正在使用「'+name+'」');
  if(action==='首单赠送')return reject('交付第一单木材后自动获得剪刀');
  if(action==='脱下'){
    s.jeans=1;cue('equip');return say('已脱下牛仔裤，恢复初始顶开');
  }
  if(action==='送回'){
    s.pet='';s.petWork=null;cue('equip');
    return say(name+' 回到宠物店了');
  }
  if(s.coins<price)return reject('还差 '+(price-s.coins)+' 枚金币');
  if(shop==='V'){
    if(s.cargo.length)return reject('先卸下车上的木材再换车');
    const old=s.truck;
    const yaw=-Math.PI/2;
    s.truck={x:312,y:102,yaw,speed:0,bounce:0,bend:0,ride:id,tailgate:0};
    if(!canPark(312,102,yaw)){
      s.truck=old;
      return reject('交车位受阻，请稍后再试');
    }
  }
  s.coins-=price;
  const owned=s.owned[shop],track=tracks[shop];
  if(track?.has(id)){
    const total=Math.max(item.price,invested(s,shop));
    for(const [level,value] of track){
      if(value<=total&&!owned.includes(level))owned.push(level);
    }
  }else if(!owned.includes(id))owned.push(id);
  if(shop==='Y')s.petWork=null;
  if(shop!=='V')s[slot]=id;
  cue(price?'buy':'equip');
  say(shop==='V'?name+' 已停在车行正门外':'已装备「'+name+'」');
}
