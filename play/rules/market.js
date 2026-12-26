import {catalog} from './harvest.js';
import {showroom,rides,fleet} from './fleet.js';
import {jeans,jeanStands,moves} from './jeans.js';
import {petCatalog} from './pet-catalog.mjs';
export {jeans};

// Door-local coordinates shared with the fixtures. Keep the bare-hand
// option on the side bench, away from the seven priced wall displays.
export const toolBays=[
  [1,1.08,.21],[2,1.09,.45],[3,1.28,-.71],[7,1.6,-.59],
  [4,1.65,-.59],[5,1.17,.47],[6,1.17,.19]
];
const prices={3:120,4:260,5:560,6:1250};
const slot={L:'axe',I:'jeans',Y:'pet',V:'ride'};

// The best unlocked item is the credit on that track, regardless of what
// is currently equipped.
const tierMap=items=>new Map(items.map(([name,,price,id])=>[id,{name,price}]));
const tracks={
  L:tierMap(catalog),
  I:tierMap(jeans),
  Y:new Map(petCatalog.map(p=>[p.id,p])),
  V:new Map(fleet.map(({id,name})=>[id,{name,price:prices[id]}]))
};
function invested(s,shop){
  const track=tracks[shop];
  let total=0;
  for(const id of s.owned?.[shop]??[]){
    total=Math.max(total,track.get(id==='raccoon'?'Raccoon':id)?.price??0);
  }
  return total;
}
export function cost(s,item){
  if(s.owned?.[item.shop]?.includes(item.id))return 0;
  if(!tracks[item.shop]?.has(item.id))return item.price;
  return Math.max(0,item.price-invested(s,item.shop));
}

// Follow display order, not asset IDs (electric saw 7 comes before gas 4).
// Point at the first missing purchase, even when previewing the final tier.
export function prerequisite(s,item){
  const track=tracks[item.shop];
  if(!track?.has(item.id))return '';
  const paid=invested(s,item.shop);
  if(item.price<=paid)return '';
  for(const [id,tier] of track){
    if(tier.price>paid)return id===item.id?'':tier.name;
  }
  return '';
}

export function stock(layout){
  const offers=[];
  function add(shop,id,name,detail,price,x,y,stand){
    offers.push({key:shop+id,shop,shopName:layout.nodes[shop].name,id,name,detail,price,x,y,stand,slot:slot[shop]});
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
  if(I)jeans.forEach(([name,detail,price,id],i)=>add('I',id,name,detail,price,I.x+9.6,I.y+jeanStands[i]));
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
  // In third person dragging the camera can leave the avatar facing away.
  const yaw=s.yaw+(s.thirdPerson?s.viewYaw||0:0);
  const vx=Math.cos(yaw),vy=Math.sin(yaw);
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
  if(equippedItem(s,item))return item.shop==='Y'?'送回':item.shop==='I'?'卸下':'已装备';
  if(prerequisite(s,item))return '';
  const due=cost(s,item);
  if(!due)return '换上';
  return due<item.price&&item.shop!=='V'?'升级':'购买';
}
// The action hint already covers owned and equipped items.
export function priceLabel(s,item){
  const amount=cost(s,item);
  return amount>0?(amount<item.price?'补 ':'')+'◎ '+amount:'';
}
export function transact(s,item,say,cue,canPark,spend){
  s.owned??={L:[0],I:[],Y:[],V:[]};
  for(const key of ['L','I','Y','V'])s.owned[key]??=[];
  const {id,shop,name}=item;
  const action=verb(s,item),price=cost(s,item);
  function reject(text){say(text);cue('deny')}
  if(action==='已装备')return say('正在使用「'+name+'」');
  if(action==='卸下'){
    s.jeans=0;cue('equip');
    return say('换回原皮 · 已学招式仍可用');
  }
  if(action==='送回'){
    s.pet='';s.petWork=null;cue('equip');
    return say(name+' 回到宠物店了');
  }
  if(!action)return reject('先买'+prerequisite(s,item));
  if(s.coins<price)return reject('还差 '+(price-s.coins)+' 枚金币');
  let delivery;
  if(shop==='V'){
    if(s.cargo.length)return reject('先卸下车上的木材再换车');
    const yaw=-Math.PI/2;
    // Collision clearance uses the candidate ride's footprint. Install it
    // only for this synchronous probe, then restore the parked vehicle
    // while the LAN wallet decides whether payment is accepted.
    const old=s.truck;
    delivery={x:312,y:102,yaw,speed:0,bounce:0,bend:0,ride:id,tailgate:0};
    s.truck=delivery;
    let clear;
    try{clear=canPark(delivery.x,delivery.y,yaw)}
    finally{s.truck=old}
    if(!clear)return reject('交车位受阻，请稍后再试');
  }
  if(price&&spend){
    // A teammate may have spent the same coins. This includes vehicles:
    // do not replace the old parked ride until the room confirms payment.
    return spend(price,name,()=>equip(s,item,price,say,cue,delivery));
  }
  s.coins-=price;
  equip(s,item,price,say,cue,delivery);
}
function equip(s,item,price,say,cue,delivery){
  const {id,shop,name,slot}=item;
  const owned=s.owned[shop];
  if(!owned.includes(id))owned.push(id);
  if(shop==='Y')s.petWork=null;
  if(shop==='V')s.truck=delivery;
  else s[slot]=id;
  cue(price?'buy':'equip');
  // An older inventory may list only the top pair. Lower pairs are free
  // swaps in that case, even the first time they appear in the list.
  if(price>0&&shop==='I'){
    say('学会了「'+moves[id].name+'」',3.3);
    s.learnedMove=id;
    return;
  }
  say(shop==='V'?name+' 已停在'+item.shopName+'正门外':'已装备「'+name+'」');
}
