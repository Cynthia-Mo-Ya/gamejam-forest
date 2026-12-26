import {maxHp} from '../rules/health.js';
import {timber,lockRange} from '../rules/harvest.js';
import {stock} from '../rules/market.js';
import {cableStops} from '../rules/cable-plan.js';
import {displayBeds} from '../rules/tailgate.js';
import {board as skateboard} from '../rules/fleet.js';
import {glove} from '../rules/snap.js';
import {newTable} from '../rules/casino.js';

// The opening needs its own poses, trees, bears and wardrobe. Only gameplay
// constructs the collision map, physics, pursuit AI and network hooks.
export function startState(terrain){
  const layout={...terrain,treeBridge:{phase:'standing',progress:0,age:0}};
  const nodes = layout.nodes ?? {};
  // The optional loaner starts at the loading bay, independent of the lift.
  const loanParking={x:39,y:84,yaw:0};
  const cableParking={...cableStops(layout)[1],yaw:0};
  const boardParking={x:35,y:96,yaw:.35};
  const home = { x: 18, y: 97, yaw:Math.atan2(-2,9) };
  const trees = (layout.trees ?? []).map((tree,index)=>{
    const kind=tree.kind??({A:"birch",B:"pine",C:"maple"}[tree.grove]||"oak");
    return {...tree,kind,index,cut:false,hits:0,marks:[],fall:null,wood:timber[kind]||timber.oak};
  });
  // Trunks stay in place for the lifetime of this layout. Keep the original
  // order for ties and live references so felling and regrowth take effect
  // immediately. The render pose can be between simulation ticks.
  const treeCandidates=[];
  let centerX,centerY,extent=0;
  function nearbyTrees(range=lockRange){
    const {x,y}=this;
    if(Math.abs(x-centerX)+range<=extent&&Math.abs(y-centerY)+range<=extent)return treeCandidates;
    centerX=x;centerY=y;
    extent=Math.max(lockRange,range)+4;
    treeCandidates.length=0;
    for(const tree of trees){
      if(Math.abs(tree.x-x)<=extent&&Math.abs(tree.y-y)<=extent)treeCandidates.push(tree);
    }
    return treeCandidates;
  }
  const bears = (layout.bears ?? []).map(bear => ({ ...bear, homeX: bear.x, homeY: bear.y }));
  const state = {
    dayTime:0,
    rideHome:null, hasRiddenLift:false,
    ramShake:0, ramLost:false, offers:stock(layout),bestOrder:0,orderGoal:300,owned:{L:[0],I:[],Y:[],V:[]}, crossed:"", braced:false,
    x: home.x, y: home.y, yaw: home.yaw, pitch: 0, coins: 0, hp: maxHp, defeat:null,
    lockedTree:-1,aimPoint:null,swingPoint:null,approach:null,autoMoving:false,stroke:null,sawHold:null,toolIdle:0,
    characterColor: 0xffde34, snapTime:0, snapCooldown:0,
    thirdPerson:!layout.loanTruck,axe: 0, punchSide: -1, jeans: 0, pet: "", shop: "", driving: false,
    tutorial:!layout.fullProgress&&layout.tutorial!==false,tryAttack:false,
    treeBridge:layout.treeBridge,repelPrompt:false,repelSkill:0,gasLeft:0,learnedMove:0,
    truck:layout.loanTruck?{ride:5,...loanParking,speed:0,tailgate:0}:null, cargo: [],
    // The same vehicle stays at its last stop when the rider steps off.
    skateboard:layout.loanTruck?null:{...boardParking},skating:false,starterBoard:null,
    passenger:null,passengerTruck:null,seatPending:false,
    get ride(){return this.passengerTruck?.ride??(this.driving?this.truck.ride:skateboard.id)},
    skateSpeed:0,skateYaw:0,carve:0,trick:null,
    get riderYaw(){return this.skating&&!this.approach&&!this.swing?this.yaw+this.carve:this.yaw},
    // Match the jump arc. A repeated press in the air can't restart the flip.
    get flip(){return this.trick?Math.max(0,Math.min(1,.5-.5*this.vertical/this.jumpVelocity)):0},
    roulette:newTable(),carrying:null,throwAim:null,throwTime:0,trees,bears,drops:[],chase:false,noise:0,chopNoiseActive:false,repelTime:0,wading:0,
    nearbyTrees,soaked:false,shakeTime:0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    displayBeds:displayBeds(layout),
    air:0, onRock:false, onBed:false, vertical:0, running:false, blocked:0,
    reaction:null,playerGuard:0,rescue:null,rescueTarget:null,rescueTargets:[],
    action:"", hint:"", toast:"", swing:0, swingId:0, swingDuration:0, swingTool:-1, previousPunch:0, swingTree:-1, toolTime:0, contactId:0,
    prediction:null, stopCut:false, firstAlarm:0,
    viewYaw:0, orbitTime:0, mapOpen:false,mapPaused:false,heldTree:-1,dodge:0,dodgeReady:0,dodgeYaw:0,denimReady:0,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  // A separate, in-memory playtest profile selected by the offline launcher.
  if(layout.fullProgress){
    for(const {shop,id} of state.offers){
      if(!state.owned[shop].includes(id))state.owned[shop].push(id);
    }
    Object.assign(state,{coins:9999,bestOrder:state.orderGoal,trips:15,axe:glove.level,jeans:4,pet:'Naiwa',
      truck:{ride:6,...cableParking,speed:0,tailgate:0}});
    Object.assign(state.treeBridge,{phase:'open',progress:1,age:4});
  }
  // Minimum distance to anything outside the last nearbyTrees search.
  const treeRadius=()=>extent-Math.max(Math.abs(state.x-centerX),Math.abs(state.y-centerY));
  return {layout,state,home,boardParking,loanParking,cableParking,treeRadius};
}
