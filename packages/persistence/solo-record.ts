import {timber} from '../gameplay/harvest.ts';
import {maxHp} from '../gameplay/health.ts';
import {bets,pockets} from '../gameplay/casino.ts';
import {glove} from '../gameplay/snap.ts';
import {regrowthDelay} from '../gameplay/regrowth.ts';
import {northLimit} from '../gameplay/north-cave.ts';
import type {Offer,Inventory} from '../gameplay/market.ts';

export const saveVersion=2;

type Place = {x:number; y:number; yaw:number};
type Driver = Place & {pitch:number; viewYaw:number; hp:number; driving:boolean; skating:boolean};
type Truck = Place & {ride:number; bend?:number; tailgate?:number; speed:number};
type Log = {kind:string; x:number; y:number; height:number; rotation:number[]; radius:number; multiplier?:number};
type SavedLog = Required<Log>;
type Tree = {index:number; x:number; y:number; kind:string; hits:number; regrowIn?:number; cut:boolean; wood:{hp:number}};
interface Progress {
  coins:number;
  bestOrder:number;
  hasRiddenLift:boolean;
  owned:Inventory;
  axe:number;
  jeans:number;
  pet:string;
  snapCooldown:number;
  crossed:string;
  braced:boolean;
}

export interface SoloRecord extends Progress {
  version:typeof saveVersion;
  session?:number;
  map:string;
  trips:number;
  player:Driver|null;
  truck:Required<Omit<Truck,'speed'>>|null;
  skateboard:Place|null;
  bridge:boolean;
  trees:(Omit<Tree,'cut'|'regrowIn'|'wood'> & {regrowIn:number|null})[];
  drops:SavedLog[];
  cargo:SavedLog[];
  carrying:SavedLog|null;
}

export interface SaveSource extends Progress, Driver {
  truck:Truck|null;
  skateboard:Place|null;
  defeat:object|null;
  trips?:number;
  treeBridge:{phase:string};
  trees:Tree[];
  drops:Log[];
  cargo:Log[];
  carrying:Log|null;
  roulette:{round:{rolling:boolean;logs:object[];index:number;bet:keyof typeof bets}|null};
}

export interface SoloSimulation {
  state:SaveSource & {
    offers:Offer[];
    tutorial:boolean;
    skateYaw:number;
    remotePeers?:object|null;
    playerId?:string|null;
  };
  layout:{
    width?:number; height?:number;
    customScene?:boolean; fullProgress?:boolean; loanTruck?:boolean; sceneData?:object;
  };
  physics:{
    markTreeCut(tree:Tree):void;
    spawnRemoteLog(spec:SavedLog & {basePrice:number}):Log;
    getLogBody(log:Log):{allowSleep:boolean}|null;
    pick(log:Log):void;
  };
  canWalk(x:number,y:number):boolean;
  step(dt:number):void;
}

const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const between=(n:number,lo:number,hi:number)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const pose=({x,y,yaw}:Place)=>({x,y,yaw});

// Only write persistent values. Rig, simulation and network objects contain
// references to each other and cannot be replayed into a fresh physics world.
export function snapshot(s:SaveSource,map:string):SoloRecord{
  const truck=s.truck,round=s.roulette.round;
  function wood({kind,x,y,height,rotation,radius,multiplier=1}:Log):SavedLog{
    return {kind,x,y,height,rotation,radius,multiplier};
  }
  const drops=[];
  for(const log of s.drops){
    const item=wood(log);
    // The wheel selects its pocket at launch. Settle only the saved copy,
    // so closing mid-spin cannot replay or undo a committed wager.
    if(round?.rolling&&round.logs.includes(log)){
      if(pockets[round.index]!==round.bet)continue;
      item.multiplier*=bets[round.bet].factor;
    }
    drops.push(item);
  }
  return {
    version:saveVersion,map,coins:s.coins,bestOrder:s.bestOrder,trips:s.trips??0,hasRiddenLift:s.hasRiddenLift,
    owned:s.owned,axe:s.axe,pet:s.pet,jeans:s.jeans,snapCooldown:s.snapCooldown,
    player:s.defeat||!s.hp?null:{...pose(s),pitch:s.pitch,viewYaw:s.viewYaw,hp:s.hp,
      driving:s.driving,skating:s.skating},
    truck:truck&&{...pose(truck),ride:truck.ride,bend:truck.bend??0,tailgate:truck.tailgate??0},
    skateboard:s.skateboard&&pose(s.skateboard),
    crossed:s.crossed,braced:s.braced,bridge:s.treeBridge.phase!=='standing',
    trees:s.trees.filter(t=>t.hits||t.cut).map(({index,x,y,kind,hits,cut,regrowIn})=>
      ({index,x,y,kind,hits,regrowIn:cut?regrowIn??NaN:null})),
    drops,cargo:s.cargo.map(wood),carrying:s.carrying&&wood(s.carrying)
  };
}

// Validate the complete record before changing even one tree. A tree index
// is only meaningful on the map where the player cut that particular trunk.
export function valid(value:unknown,sim:SoloSimulation,map:string):value is SoloRecord{
  if(!value||typeof value!=='object')return false;
  const data=value as SoloRecord;
  const {state:s,layout}=sim;
  if(data.version!==saveVersion||data.map!==map||![data.coins,data.bestOrder,data.trips].every(count)||
    typeof data.hasRiddenLift!=='boolean'||
    !between(data.snapCooldown,0,glove.cooldown)||!['','U','M'].includes(data.crossed)||
    typeof data.braced!=='boolean'||typeof data.bridge!=='boolean')return false;
  const {owned,player,truck,skateboard,trees,drops,cargo,carrying}=data;
  for(const shop of ['L','I','V','Y'] as const){
    const ids=owned?.[shop];
    if(!Array.isArray(ids)||new Set(ids).size!==ids.length||!ids.every(id=>
      shop==='L'&&id===0||s.offers.some(item=>item.shop===shop&&item.id===id)))return false;
  }
  if(!owned.L.includes(0)||!owned.L.includes(data.axe)||data.jeans!==0&&!owned.I.includes(data.jeans)||
    data.pet!==''&&!owned.Y.includes(data.pet))return false;
  const width=layout.width??192,height=layout.height??128;
  const placed=(p:Place|null)=>!!p&&between(p?.x,1,width-1)&&between(p.y,northLimit(layout,p.x),height-1)&&Number.isFinite(p.yaw);
  if(truck!==null&&(!placed(truck)||!between(truck.tailgate,0,1)||!between(truck.bend,-Math.PI,Math.PI)||
    !(owned.V.includes(truck.ride)||layout.loanTruck&&truck.ride===5)))return false;
  if(s.skateboard?!placed(skateboard):skateboard!==null)return false;
  if(player!==null&&(!placed(player)||!between(player.hp,1,maxHp)||!between(player.pitch,-1.52,.75)||
    !Number.isFinite(player.viewYaw)||typeof player.driving!=='boolean'||typeof player.skating!=='boolean'||
    player.driving&&(!truck||player.skating||carrying)||player.skating&&!skateboard))return false;
  if(!Array.isArray(trees)||trees.length>s.trees.length)return false;
  const seen=new Set();
  for(const item of trees){
    if(!item||!count(item.index))return false;
    const tree=s.trees[item.index];
    if(!tree||seen.has(item.index)||item.x!==tree.x||item.y!==tree.y||
      item.kind!==tree.kind||!between(item.hits,0,tree.wood.hp)||
      (item.hits===tree.wood.hp?item.regrowIn===null||!between(item.regrowIn,0,regrowthDelay(tree.kind,()=>1)):item.regrowIn!==null))return false;
    seen.add(item.index);
  }
  const log=(l:SavedLog)=>typeof l?.kind==='string'&&Object.hasOwn(timber,l.kind)&&
    between(l.x,-32,width+32)&&between(l.y,-32,height+32)&&between(l.height,-100,150)&&
    between(l.radius,.19,.32)&&count(l.multiplier)&&l.multiplier>=1&&count(timber[l.kind].value*l.multiplier)&&
    Array.isArray(l.rotation)&&l.rotation.length===4&&l.rotation.every(Number.isFinite)&&
    Math.abs(Math.hypot(...l.rotation)-1)<.01;
  return Array.isArray(drops)&&Array.isArray(cargo)&&(!cargo.length||!!truck)&&
    drops.every(log)&&cargo.every(log)&&(carrying===null||log(carrying));
}

function placePlayer(sim:SoloSimulation,p:Driver|null){
  if(!p)return; // A defeated bean restarts at home with full health.
  const s=sim.state;
  s.hp=p.hp;
  s.driving=p.driving;
  const {x,y,yaw}=s.driving&&s.truck?s.truck:p;
  if(s.driving&&!sim.canWalk(x,y))s.driving=false;
  // A jump, a truck bed or a rock can leave no walkable ground directly
  // under the player. Try the nearest clear spot, then keep the cabin spawn.
  for(let r=0;r<=6;r+=.5){
    for(let i=0;i<(r?12:1);i++){
      const a=i*Math.PI/6,px=x+r*Math.cos(a),py=y+r*Math.sin(a);
      if(!sim.canWalk(px,py))continue;
      Object.assign(s,{x:px,y:py,yaw,pitch:p.pitch,viewYaw:p.viewYaw,skating:p.skating});
      if(s.skating)s.skateYaw=yaw;
      return;
    }
  }
}

export function apply(sim:SoloSimulation,data:SoloRecord){
  const {state:s,physics}=sim;
  const {coins,bestOrder,trips,hasRiddenLift,owned,axe,jeans,pet,snapCooldown,crossed,braced}=data;
  Object.assign(s,{coins,bestOrder,trips,hasRiddenLift,owned,axe,jeans,pet,snapCooldown,crossed,braced});
  s.tutorial=false;
  // The terrain sampler, collision queries and scene keep these references.
  if(data.bridge)Object.assign(s.treeBridge,{phase:'open',progress:1,age:4});
  if(data.skateboard&&s.skateboard)Object.assign(s.skateboard,pose(data.skateboard));
  if(data.truck){
    const {ride,bend,tailgate}=data.truck;
    s.truck={...pose(data.truck),ride,bend,tailgate,speed:0};
  }
  for(const {index,hits,regrowIn} of data.trees){
    const tree=s.trees[index];
    if(regrowIn===null)tree.hits=hits;
    else{
      physics.markTreeCut(tree);
      tree.regrowIn=regrowIn;
    }
  }
  placePlayer(sim,data.player);
  // Dynamic bodies at rest, never remote proxies or stale throw targets.
  const spawn=({kind,x,y,height,radius,rotation,multiplier}:SavedLog)=>
    physics.spawnRemoteLog({kind,x,y,height,radius,rotation,multiplier,basePrice:timber[kind].value});
  for(const item of data.drops)spawn(item);
  for(const item of data.cargo){
    const log=spawn(item);
    s.drops.pop(); // spawnRemoteLog appends exactly one new body to drops.
    s.cargo.push(log);
    const body=physics.getLogBody(log);
    if(!body)throw new Error('恢复货物时未创建原木刚体');
    body.allowSleep=false;
  }
  if(data.carrying)physics.pick(spawn(data.carrying));
  sim.step(0);
}
