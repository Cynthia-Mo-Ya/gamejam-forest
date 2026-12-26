import './physics-probe/game-world.mjs';
// Run with node tools/economy-probe.mjs. These are delivered loads and
// round-trip observations, not limits on physics or timers in the game.
import {pathToFileURL} from 'node:url';
import {createSim} from '../packages/simulation/sim.ts';
import {timber} from '../packages/gameplay/harvest.ts';
import {logPrice} from '../packages/gameplay/casino.ts';
import {cost,equippedItem,transact} from '../packages/gameplay/market.ts';
import {loadValleyLayout} from '../play/test-layout.mjs';

const transport={
  1:{far:62,near:44,pine:1,maple:0},
  3:{far:62,near:42,pine:1,maple:1},
  4:{far:75,near:50,pine:2,maple:1},
  5:{far:58,near:39,pine:2,maple:3},
  6:{far:69,near:47,pine:6,maple:4}
};
const openings={
  车:['V3','L2','YWoodpecker'],
  斧:['L2','V3','YWoodpecker'],
  鸟:['YWoodpecker','L2','V3']
};
const later=['V4','L3','V5','L7','YMaodie','YRaccoon','L4','V6','L5','YNaiwa','L6'];

function cutTimer(layout){
  const cache=new Map();
  return (axe,pet,kind)=>{
    const key=[axe,pet,kind].join('/');
    if(cache.has(key))return cache.get(key);
    const {state:s,step}=createSim({...layout,trees:[{x:82,y:70,kind}],bears:[]});
    Object.assign(s,{x:80,y:70,yaw:0,axe,pet});
    step(.01);
    for(let frame=1;frame<=6000;frame++){
      step(.01,{strike:frame===1,holdStrike:true});
      if(s.trees[0].cut){
        cache.set(key,frame/100);
        return frame/100;
      }
    }
    throw Error('Unfinished cut '+key);
  };
}

function run(layout,cutSeconds,priority,load){
  const {state:s}=createSim(layout);
  const plan=['L1',...openings[priority],...later];
  const purchases=[];
  s.trips=0;
  let seconds=0,spent=0,income=0;
  while(plan.length){
    const trip=++s.trips;
    const route=transport[s.truck?.ride??1];
    const maple=load==='混装'?route.maple:0;
    const logs=trip===1?{birch:1}:{pine:route.pine+route.maple-maple,maple};
    seconds+=(trip<=2||trip%2?route.far:route.near)+8;
    for(const [kind,count] of Object.entries(logs)){
      if(!count)continue;
      const paid=count*logPrice({kind,basePrice:timber[kind].value});
      income+=paid;
      s.coins+=paid;
      seconds+=count*(10+cutSeconds(s.axe,s.pet,kind));
    }
    // One wallet. A new vehicle, tool or helper only affects future trips.
    while(plan.length){
      const item=s.offers.find(o=>o.key===plan[0]);
      const price=cost(s,item);
      if(s.coins<price)break;
      let message;
      transact(s,item,text=>{message=text},()=>{},()=>true);
      if(!equippedItem(s,item))throw Error(item.name+' '+message);
      spent+=price;
      seconds+=25;
      purchases.push({shop:item.shop,name:item.name,trip,minutes:seconds/60,price,coins:s.coins});
      plan.shift();
    }
  }
  return {priority,load,trips:s.trips,minutes:seconds/60,spent,income,coins:s.coins,purchases};
}

export function economyRuns(layout){
  const cutSeconds=cutTimer(layout);
  return ['混装','云杉'].flatMap(load=>Object.keys(openings).map(key=>run(layout,cutSeconds,key,load)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify(economyRuns(await loadValleyLayout()),null,2));
}
