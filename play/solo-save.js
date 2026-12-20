import {timber} from './harvest.js';
import {maxHp} from './health.js';
import {bets,pockets} from './casino.js';
import {glove} from './snap.js';
import {regrowthDelay} from './regrowth.js';
import {northLimit} from './north-cave.js';

const key='timber-valley.solo.v1';
const count=n=>Number.isSafeInteger(n)&&n>=0;
const between=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const pose=({x,y,yaw})=>({x,y,yaw});

// Only write persistent values. Rig, simulation and network objects contain
// references to each other and cannot be replayed into a fresh physics world.
function snapshot(s,map){
  const truck=s.truck,round=s.roulette.round;
  function wood({kind,x,y,height,rotation,radius,multiplier=1}){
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
    map,coins:s.coins,bestOrder:s.bestOrder,trips:s.trips??0,hasRiddenLift:s.hasRiddenLift,
    owned:s.owned,axe:s.axe,pet:s.pet,jeans:s.jeans,snapCooldown:s.snapCooldown,
    player:s.defeat||!s.hp?null:{...pose(s),pitch:s.pitch,viewYaw:s.viewYaw,hp:s.hp,
      driving:s.driving,skating:s.skating},
    truck:truck&&{...pose(truck),ride:truck.ride,bend:truck.bend??0,tailgate:truck.tailgate??0},
    skateboard:s.skateboard&&pose(s.skateboard),
    crossed:s.crossed,braced:s.braced,bridge:s.treeBridge.phase!=='standing',
    trees:s.trees.filter(t=>t.hits||t.cut).map(({index,x,y,kind,hits,cut,regrowIn})=>
      ({index,x,y,kind,hits,regrowIn:cut?regrowIn:null})),
    drops,cargo:s.cargo.map(wood),carrying:s.carrying&&wood(s.carrying)
  };
}

// Trees moved in published scenes keep their IDs. Accept only known old positions.
const previousPositions=new Map([
  ['tree-292',[202.32,86.95]],
  ['tree-095',[99.27,67.28]],['tree-098',[105.6,62.8]],
  ['tree-255',[99.37,48.09]],['copy-68',[148.65082423046238,75.26801629082004]]
]);
function samePosition(tree,item){
  if(item.x===tree.x&&item.y===tree.y)return true;
  const old=previousPositions.get(tree.instanceId);
  return old&&item.x===old[0]&&item.y===old[1];
}

// Validate the complete record before changing even one tree. A tree index
// is only meaningful on the map where the player cut that particular trunk.
function valid(data,sim,map){
  const {state:s,layout}=sim;
  if(data?.map!==map||![data.coins,data.bestOrder,data.trips].every(count)||
    (data.hasRiddenLift!==undefined&&typeof data.hasRiddenLift!=='boolean')||
    !between(data.snapCooldown,0,glove.cooldown)||!['','U','M'].includes(data.crossed)||
    typeof data.braced!=='boolean'||typeof data.bridge!=='boolean')return false;
  const {owned,player,truck,skateboard,trees,drops,cargo,carrying}=data;
  for(const shop of ['L','I','V','Y']){
    const ids=owned?.[shop];
    if(!Array.isArray(ids)||new Set(ids).size!==ids.length||!ids.every(id=>
      shop==='L'&&id===0||s.offers.some(item=>item.shop===shop&&item.id===id)))return false;
  }
  if(!owned.L.includes(0)||!owned.L.includes(data.axe)||data.jeans!==0&&!owned.I.includes(data.jeans)||
    data.pet!==''&&!owned.Y.includes(data.pet))return false;
  const width=layout.width??192,height=layout.height??128;
  const placed=p=>between(p?.x,1,width-1)&&between(p.y,northLimit(layout,p.x),height-1)&&Number.isFinite(p.yaw);
  if(truck!==null&&(!placed(truck)||!between(truck.tailgate,0,1)||!between(truck.bend,-Math.PI,Math.PI)||
    !(owned.V.includes(truck.ride)||layout.loanTruck&&truck.ride===5)))return false;
  if(s.skateboard?!placed(skateboard):skateboard!==null)return false;
  if(player!==null&&(!placed(player)||!between(player.hp,1,maxHp)||!between(player.pitch,-1.52,.75)||
    !Number.isFinite(player.viewYaw)||typeof player.driving!=='boolean'||typeof player.skating!=='boolean'||
    player.driving&&(!truck||player.skating||carrying)||player.skating&&!skateboard))return false;
  if(!Array.isArray(trees)||trees.length>s.trees.length)return false;
  const seen=new Set();
  for(const item of trees){
    const tree=s.trees[item?.index];
    if(!tree||!count(item.index)||seen.has(item.index)||!samePosition(tree,item)||
      item.kind!==tree.kind||!between(item.hits,0,tree.wood.hp)||
      (item.hits===tree.wood.hp?!between(item.regrowIn,0,regrowthDelay(tree.kind,()=>1)):item.regrowIn!==null))return false;
    seen.add(item.index);
  }
  const log=l=>typeof l?.kind==='string'&&Object.hasOwn(timber,l.kind)&&
    between(l.x,-32,width+32)&&between(l.y,-32,height+32)&&between(l.height,-100,150)&&
    between(l.radius,.19,.32)&&count(l.multiplier)&&l.multiplier>=1&&count(timber[l.kind].value*l.multiplier)&&
    Array.isArray(l.rotation)&&l.rotation.length===4&&l.rotation.every(Number.isFinite)&&
    Math.abs(Math.hypot(...l.rotation)-1)<.01;
  return Array.isArray(drops)&&Array.isArray(cargo)&&(!cargo.length||!!truck)&&
    drops.every(log)&&cargo.every(log)&&(carrying===null||log(carrying));
}

function placePlayer(sim,p){
  if(!p)return; // A defeated bean restarts at home with full health.
  const s=sim.state;
  s.hp=p.hp;
  s.driving=p.driving;
  const {x,y,yaw}=s.driving?s.truck:p;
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

function apply(sim,data){
  const {state:s,physics}=sim;
  for(const field of ['coins','bestOrder','trips','owned','axe','jeans','pet','snapCooldown','crossed','braced'])
    s[field]=data[field];
  s.hasRiddenLift=data.hasRiddenLift??false;
  s.tutorial=false;
  // The terrain sampler, collision queries and scene keep these references.
  if(data.bridge)Object.assign(s.treeBridge,{phase:'open',progress:1,age:4});
  if(data.skateboard)Object.assign(s.skateboard,pose(data.skateboard));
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
  const spawn=({kind,x,y,height,radius,rotation,multiplier})=>
    physics.spawnRemoteLog({kind,x,y,height,radius,rotation,multiplier,basePrice:timber[kind].value});
  for(const item of data.drops)spawn(item);
  for(const item of data.cargo){
    const log=spawn(item);
    s.drops.pop(); // spawnRemoteLog appends exactly one new body to drops.
    s.cargo.push(log);
    physics.getLogBody(log).allowSleep=false;
  }
  if(data.carrying)physics.pick(spawn(data.carrying));
  sim.step(0);
}

export function soloSave(sim,scope=globalThis){
  const {layout,state:s}=sim;
  const prefix=`valley:${layout.width}:${layout.height}:`;
  const map=prefix+s.trees.length;
  // Published maps also carry sceneDraft. Only editor previews are private.
  const preview=layout.playtest??!!layout.sceneDraft;
  const solo=()=>!layout.fullProgress&&!preview&&!s.remotePeers&&s.playerId==null;
  let started=false,restored=false,last;
  function read(){
    if(started||restored||!solo())return;
    try{
      const text=scope.localStorage.getItem(key);
      const data=JSON.parse(text);
      // Both older maps share the first 552 IDs. The reverted expansion's
      // remaining trees are unrelated to the new trees at those indices.
      if(layout.playtest===false&&s.trees.length===573&&data?.map!==map){
        const limit=data?.map===prefix+651?651:data?.map===prefix+552?552:0;
        if(!limit||!Array.isArray(data.trees)||data.trees.length>limit||
          data.trees.some(t=>!count(t?.index)||t.index>=limit))return;
        if(limit===651)data.trees=data.trees.filter(t=>t.index<552);
        data.map=map;
      }
      if(valid(data,sim,map))return {data,text};
    }catch{} // Storage can be unavailable even to read.
  }
  function restore(){
    const slot=read();
    if(!slot)return false;
    apply(sim,slot.data);
    // A different tab can save during the film, before start() runs.
    last=slot.text;
    restored=true;
    return true;
  }
  function save(){
    if(!started||!solo())return false;
    try{
      const storage=scope.localStorage,previous=storage.getItem(key);
      // A newer game in another tab owns the slot now.
      if(last===undefined)last=previous;
      if(previous!==last)return false;
      const data=snapshot(s,map);
      if(!valid(data,sim,map))return false;
      // Two newly started games can otherwise have byte-identical state.
      data.session=scope.performance?.timeOrigin;
      const text=JSON.stringify(data);
      if(text!==last)storage.setItem(key,text);
      last=text;
      return true;
    }catch{return false}
  }
  function start(){
    if(started||!solo())return false;
    started=true;
    const saved=save();
    if(scope.document){
      scope.setInterval(save,5000);
      scope.document.addEventListener('visibilitychange',()=>{if(scope.document.hidden)save()});
      scope.addEventListener('pagehide',save);
    }
    return saved;
  }
  return {get available(){return !!read()},restore,start,flush:save};
}
