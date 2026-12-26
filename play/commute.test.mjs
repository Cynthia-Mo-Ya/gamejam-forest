import {preload} from './test-cargo.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import {createSim} from "../packages/simulation/sim.ts";
import {terminal} from "../packages/gameplay/cable-plan.ts";
import {freight} from "../packages/gameplay/routes.ts";
const layout=await loadValleyLayout();
const [stationX,stationY]=layout.cable.to;
const summit=layout.nodes.O;
const cableApproach=layout.edges['5O'].path[0];
const passengerStop=[stationX,stationY-terminal.lane];
const wood=()=>({kind:"birch",basePrice:10});
function ready(x,y,yaw=0,speed=0,bears=layout.bears){
  const calls=[];
  const sim=createSim({...layout,loanTruck:true,bears},kind=>calls.push(kind)),s=sim.state;
  Object.assign(s,{x,y,driving:true,engineAlert:true,yaw});
  Object.assign(s.truck,{x,y,yaw,speed});
  return {...sim,s,calls,load:()=>preload(sim,layout)};
}

test("北石桥抵消一次撞击，倒回桥面不重复领取",()=>{
  const {x,y}=layout.nodes.U;
  const {step,s,load}=ready(x-.2,y,0,12);load();
  step(.05,{forward:1});
  assert.ok(s.braced);
  s.shock=1.6;step(.04);
  assert.ok(!s.braced);
  Object.assign(s.truck,{x:x-.2,y,yaw:0});
  step(.05,{forward:1});
  assert.ok(!s.braced);
});

test("到收木场钟响一次，取消最后一击并结束追逐",()=>{
  const {step,s,calls}=ready(276,95.15,-Math.PI/2,6);
  const b=s.bears[0];
  Object.assign(b,{visible:true,chasing:true,x:276,y:98.1,attack:'ram',windup:.01});
  step(.05,{forward:1});
  assert.equal(s.chase,false);
  assert.ok(!b.chasing&&b.retreat&&!b.windup&&b.safeFlee>0);
  assert.ok(!s.ramShake&&s.bellTime>0);
  for(let i=0;i<75;i++)step(.05);
  assert.equal(calls.filter(c=>c==="millBell").length,1);
  assert.equal(s.bellTime,0);
});

test("交货后继续开到山顶，未停稳不发车",()=>{
  const {step,s,load}=ready(276,82);load();
  step(.05,{trade:true});
  assert.equal(s.trips,1);
  assert.ok(!s.cableAction);
  Object.assign(s,{x:summit.x,y:summit.y});
  Object.assign(s.truck,{x:summit.x,y:summit.y,yaw:Math.PI/2,speed:2});
  step(.05,{cable:true});
  assert.ok(!s.rideHome);
  assert.equal(s.hasRiddenLift,false);
  assert.match(s.toast,/停稳/);
  for(let i=0;i<20;i++)step(.05);
  assert.ok(s.cableAction&&s.truck.speed===0);
  assert.equal(s.hint,"E 乘缆车回家");
  step(.05);
  assert.equal(s.target.label,"山顶双缆站");
  step(.05,{cable:true});
  assert.ok(s.rideHome&&s.hasRiddenLift);
});

test("双缆停靠即在客厢下方恢复操作，保留血量、装备、货物和砍伐进度",()=>{
  const {step,s,load,calls}=ready(summit.x,summit.y);
  const cargo=load();
  Object.assign(s,{hp:2,coins:36,pet:"cat",jeans:4,axe:3,trips:2,braced:true});
  const [stump,partial]=s.trees;
  Object.assign(stump,{cut:true,hits:stump.wood.hp});
  partial.hits=1;
  partial.marks.push({x:1,y:1,z:0,damage:1});

  step(.05,{cable:true});
  assert.ok(!("day" in s)&&!("day" in s.rideHome));
  for(let i=0;i<100;i++){
    assert.ok(s.rideHome&&s.rideHome.progress<1);
    step(.1,{map:true,reset:true,trade:true,forward:1,board:true,cable:true});
  }
  assert.equal(s.rideHome,null);
  assert.ok(!s.driving&&!s.mapOpen&&!s.shop&&!s.cableAction);
  assert.ok(!calls.includes("home")&&!calls.includes("caught"));
  assert.equal(s.hp,2);
  assert.deepEqual([s.x,s.y],passengerStop);
  assert.deepEqual([s.truck.x,s.truck.y,s.truck.speed],[stationX,stationY,0]);
  assert.deepEqual([s.trips,s.coins,s.pet,s.jeans,s.axe,s.cargo[0]===cargo],[2,36,"cat",4,3,true]);
  assert.ok(!s.chase&&!s.braced&&!s.thirdPerson);
  assert.ok(stump.cut&&stump.hits===stump.wood.hp);
  assert.equal(partial.hits,1);
  assert.deepEqual(partial.marks,[{x:1,y:1,z:0,damage:1}]);
  step(.05,{forward:1});assert.ok(s.x>stationX);
});

test("下车后可以带停在站里的车返程，不能隔空召车",()=>{
  const {s,step}=ready(summit.x,summit.y);
  s.driving=false;Object.assign(s.truck,{x:cableApproach[0],y:cableApproach[1]});
  step(.05,{cable:true});assert.ok(!s.rideHome);
  Object.assign(s.truck,{x:summit.x,y:summit.y+1});s.carrying=wood();
  step(.05,{cable:true});
  for(let i=0;i<140;i++)step(.1);
  assert.deepEqual([s.x,s.y],passengerStop);
  assert.ok(!s.rideHome&&s.carrying&&!s.drops.length);
});

test("缆车只运走肩上的原木和车货，地上的原木仍在林里",()=>{
  const trees=[84,78,72].map(y=>({kind:"birch",x:32,y,scale:1}));
  const {state:s,step}=createSim({...layout,trees,bears:[]});
  const wait=n=>{for(let i=0;i<n;i++)step(.05)};
  for(const t of s.trees){
    Object.assign(s,{x:t.x-1.5,y:t.y,yaw:0,axe:5});
    step(.05,{strike:true});wait(75);
    assert.ok(t.cut);
  }
  const [cargo,held,loose]=s.drops;
  function pick(log){
    Object.assign(s,{x:log.x-1.5,y:log.y,yaw:0});
    step(.05,{wood:true});wait(15);
    assert.equal(s.carrying,log);
  }
  pick(cargo);
  s.truck={ride:4,x:s.x+1.5,y:s.y+.5,yaw:0,speed:0,tailgate:0};
  step(.05,{wood:true});wait(12);
  assert.equal(s.cargo[0],cargo);
  pick(held);
  const pos={x:loose.x,y:loose.y};
  const {x,y}=layout.nodes.O;
  Object.assign(s,{x,y});Object.assign(s.truck,{x,y:y+1});
  step(.05,{cable:true});wait(200);
  assert.equal(s.rideHome,null);
  assert.deepEqual([s.x,s.y],passengerStop);
  assert.ok(s.trees.every(t=>t.cut));
  assert.equal(s.drops.length,1);
  assert.equal(s.drops[0],loose);
  assert.ok(Math.hypot(loose.x-pos.x,loose.y-pos.y)<.1);
  assert.equal(s.cargo[0],cargo);
  assert.ok(Math.hypot(cargo.x-s.truck.x,cargo.y-s.truck.y)<2);
  assert.equal(s.carrying,held);
  assert.ok(Math.hypot(held.x-s.x,held.y-s.y)<1);
  wait(60);
  assert.ok(!s.rideHome&&s.carrying===held&&s.cargo[0]===cargo&&s.drops[0]===loose);
});

test("中路从装车点到收木场可以正常驾驶并交货",t=>{
  const {s,step,load}=ready(120,72,0,0,[]);const log=load();
  const roads=freight(layout);
  let elapsed=0;
  while(elapsed<50&&Math.hypot(s.x-276,s.y-82)>3){
    const p=roads.guide(s);
    const bridge=s.x>151&&s.x<201;
    const delta=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    // Line up with the trunk and slow into the unloading yard.
    const slow=bridge||s.x>271&&s.y<110;
    step(.05,{forward:slow?.48:.72,right:Math.max(-1,Math.min(1,turn/.26))});
    elapsed+=.05;
  }
  t.diagnostic("倒树桥到收木场 "+elapsed.toFixed(1)+"s");
  assert.equal(s.crossed,"M");
  for(let i=0;i<42;i++)step(.05);
  assert.deepEqual(s.cargo,[log]);
  step(.05,{trade:true});
  assert.equal(s.coins,log.basePrice);
});

test("滑板可单独搭缆车回家，返程保留滑板和已买装备",()=>{
  const {state:s,step}=createSim(layout);
  const board=s.skateboard;
  Object.assign(s,{x:summit.x,y:summit.y,coins:10,jeans:2,skating:true});
  step(.05);
  assert.equal(s.hint,"E 带滑板回家");
  step(.05,{trade:true});
  assert.ok(s.rideHome&&!s.skating&&!s.flip);
  for(let i=0;i<200;i++)step(.05);
  assert.ok(!s.rideHome&&!s.skating);
  assert.deepEqual([s.x,s.y],passengerStop);
  assert.equal(s.skateboard,board);
  assert.equal(s.boardAction,"上板");
  step(.05,{board:true});
  assert.ok(s.skating);
  assert.equal(s.truck,null);
  assert.equal(s.jeans,2);
  assert.equal(s.coins,10);
});

test("带车返程和重置时，滑板始终回到木屋路边，车辆留在站台",()=>{
  const {state:s,step}=createSim(layout);
  const start={...s.skateboard};
  s.truck={ride:5,x:summit.x,y:summit.y,yaw:0,speed:0,tailgate:0};
  Object.assign(s,{x:summit.x,y:summit.y,driving:true});
  Object.assign(s.skateboard,{x:64,y:92});
  step(.05,{cable:true});
  for(let i=0;i<280;i++)step(.05);
  assert.equal(s.rideHome,null);
  assert.deepEqual([s.x,s.y],passengerStop);
  for(const reset of [false,true]){
    if(reset){
      Object.assign(s.skateboard,{x:310,y:80});
      step(.05,{reset:true});
      assert.deepEqual([s.x,s.y],[18,97]);
    }
    assert.deepEqual(s.skateboard,start);
    assert.deepEqual([s.truck.x,s.truck.y],layout.cable.to);
    assert.ok(Math.hypot(start.x-s.truck.x,start.y-s.truck.y)>10);
  }
});

test("木屋站下车处可通行，所有车型都能直接上车驶离",()=>{
  for(const ride of [3,4,5,6]){
    const {state:s,step,canWalk}=createSim(layout);
    Object.assign(s,{x:summit.x,y:summit.y,driving:true});
    s.truck={ride,x:s.x,y:s.y,yaw:1,speed:0,tailgate:0};
    step(.05,{cable:true});
    for(let i=0;i<100;i++)step(.1);
    assert.deepEqual([s.x,s.y],passengerStop);
    assert.ok(canWalk(s.x,s.y));
    assert.equal(s.boardAction,"上车");
    step(.05,{board:true});
    assert.ok(s.driving);
    for(let i=0;i<35;i++)step(.05,{forward:1});
    assert.ok(s.x>stationX+terminal.halfWidth);
  }
});
