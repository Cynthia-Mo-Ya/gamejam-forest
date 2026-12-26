import type {Tree} from '../physics/timber-types.ts';
import type {GameMap,GameState,Layout} from './state.ts';
import {resident} from './bear-state.ts';
import {createForest} from '../world/forest.ts';
import {maxHp} from '../gameplay/health.ts';
import {timber} from '../gameplay/harvest.ts';
import {stock} from '../gameplay/market.ts';
import {cableStops} from '../gameplay/cable-plan.ts';
import {displayBeds} from '../gameplay/tailgate.ts';
import {board as skateboard} from '../gameplay/fleet.ts';
import {glove} from '../gameplay/snap.ts';
import {newTable} from '../gameplay/casino.ts';

// The opening needs its own poses, trees, bears and wardrobe. Only gameplay
// constructs the collision map, physics, pursuit AI and network hooks.
const groves:Record<string,string>={A:'birch',B:'pine',C:'maple'};
export function startState(terrain:GameMap){
  const layout:Layout={...terrain,treeBridge:{phase:'standing',progress:0,age:0}};
  const nodes = layout.nodes ?? {};
  // The optional loaner starts at the loading bay, independent of the lift.
  const loanParking={x:39,y:84,yaw:0};
  const cableParking={...cableStops(layout)[1],yaw:0};
  const boardParking={x:35,y:96,yaw:.35};
  const home = { x: 18, y: 97, yaw:Math.atan2(-2,9) };
  const trees:Tree[] = (layout.trees ?? []).map((tree,index)=>{
    const kind=tree.kind??(groves[tree.grove??'']||'oak');
    return {...tree,kind,index,cut:false,hits:0,marks:[],fall:null,wood:timber[kind]||timber.oak};
  });
  const bears = (layout.bears ?? []).map(resident);
  const forest=createForest(trees,bears);
  const state:GameState = {
    dayTime:0,playerId:null,playerSlot:0,jumpVelocity:0,shock:0,
    petPose:null,petWork:null,petHit:null,bearTracks:[],bellTime:0,
    bearRecoil:null,alerted:false,danger:Infinity,alarm:0,windup:0,invulnerable:0,
    approachTime:0,approachDistance:Infinity,approachDirection:0,approachName:'',
    deliveryChase:false,deliveryPace:0,boardAction:'',woodAction:'',cableAction:'',tradeAction:'',
    rideHome:null, hasRiddenLift:false,
    ramShake:0, ramLost:false, offers:stock(layout),bestOrder:0,orderGoal:300,owned:{L:[0],I:[],Y:[],V:[]}, crossed:"", braced:false,
    x: home.x, y: home.y, yaw: home.yaw, pitch: 0, coins: 0, hp: maxHp, defeat:null,
    lockedTree:-1,aimPoint:null,swingPoint:null,approach:null,autoMoving:false,stroke:null,sawHold:null,toolIdle:0,
    characterColor: 0xffde34, snapTime:0, snapCooldown:0,
    thirdPerson:!layout.loanTruck,axe: 0, punchSide: -1, jeans: 0, pet: "", shop: "", driving: false,
    tutorial:!layout.fullProgress&&layout.tutorial!==false,tryAttack:false,
    treeBridge:layout.treeBridge,repelPrompt:false,repelSkill:0,repelYaw:0,gasLeft:0,learnedMove:0,
    truck:layout.loanTruck?{ride:5,...loanParking,speed:0,tailgate:0}:null, cargo: [],
    // The same vehicle stays at its last stop when the rider steps off.
    skateboard:layout.loanTruck?null:{...boardParking},skating:false,starterBoard:null,
    passenger:null,passengerTruck:null,seatPending:false,
    get ride(){return this.passengerTruck?.ride??(this.driving&&this.truck?this.truck.ride:skateboard.id)},
    skateSpeed:0,skateYaw:0,carve:0,trick:null,
    get riderYaw(){return this.skating&&!this.approach&&!this.swing?this.yaw+this.carve:this.yaw},
    // Match the jump arc. A repeated press in the air can't restart the flip.
    get flip(){return this.trick?Math.max(0,Math.min(1,.5-.5*this.vertical/this.jumpVelocity)):0},
    roulette:newTable(),carrying:null,throwAim:null,throwTime:0,trees,bears,drops:[],chase:false,noise:0,chopNoiseActive:false,repelTime:0,wading:0,
    nearbyTrees:forest.nearbyTrees,soaked:false,shakeTime:0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    displayBeds:displayBeds(layout),
    air:0, onRock:false, onBed:false, vertical:0, running:false, blocked:0,
    reaction:null,playerGuard:0,rescue:null,rescueTarget:null,rescueTargets:[],
    action:"", hint:"", toast:"", swing:0, swingId:0, swingDuration:0, swingTool:-1, previousPunch:0, swingTree:-1, toolTime:0, contactId:0,
    prediction:null, stopCut:false, firstAlarm:0,
    viewYaw:0, orbitTime:0, mapOpen:false,mapPaused:false,heldTree:-1,dodge:0,dodgeReady:0,dodgeYaw:0,denimReady:0,
    quiet:0, lastAlertTree:-1, roars:0, impacts:0, snorts:0,
  };
  // A separate, in-memory test profile selected by the fixture launcher.
  if(layout.fullProgress){
    for(const {shop,id} of state.offers){
      if(!state.owned[shop].includes(id))state.owned[shop].push(id);
    }
    Object.assign(state,{coins:9999,bestOrder:state.orderGoal,trips:15,axe:glove.level,jeans:4,pet:'Naiwa',
      truck:{ride:6,...cableParking,speed:0,tailgate:0}});
    Object.assign(state.treeBridge,{phase:'open',progress:1,age:4});
  }
  forest.entities.create({player:state,position:state});
  return {layout,state,home,boardParking,loanParking,cableParking,forest,treeRadius:()=>forest.radius(state)};
}
