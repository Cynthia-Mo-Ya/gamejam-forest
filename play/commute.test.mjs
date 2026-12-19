import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import {createSim} from "./sim.js";
import {freight} from "./routes.js";
const layout=await loadValleyLayout();
const wood=()=>({kind:"birch",basePrice:10,integrity:100});
function ready(x,y,yaw=0,speed=0){
  const calls=[];
  const sim=createSim({...layout,loanTruck:true},kind=>calls.push(kind)),s=sim.state;
  Object.assign(s,{x,y,driving:true,engineAlert:true,yaw,cargo:[wood()]});
  Object.assign(s.truck,{x,y,yaw,speed});
  return {...sim,s,calls};
}

test("北石桥抵消一次撞击，倒回桥面不重复领取",()=>{
  const {step,s}=ready(193.8,51,0,12);
  step(.05,{forward:1});
  assert.ok(s.braced);
  Object.assign(s.truck,{x:243,y:85,yaw:Math.PI/2});
  for(let i=0;i<33;i++)step(.04,{forward:1});
  assert.equal(s.cargo[0].integrity,100);
  assert.ok(!s.braced);
  Object.assign(s.truck,{x:193.8,y:51,yaw:0});
  step(.05,{forward:1});
  assert.ok(!s.braced);
});

test("中木桥可直达，实测同油门走桥心损货，两侧车辙保全货物",t=>{
  for(const offset of [0,2.6,-2.6]){
    const {step,s}=ready(172,72+offset,0,13);
    for(let i=0;i<60;i++)step(.04,{forward:1});
    assert.ok(s.x>200&&s.truck.speed>=12.9);
    t.diagnostic("车辙横向偏移 "+offset+"m，完整度 "+s.cargo[0]?.integrity);
    assert.equal(s.cargo[0]?.integrity===100,offset!==0);
  }
});

test("南钢桥按车次响铃，取消熊的扑击但不造成伤害",()=>{
  const {step,s,calls}=ready(184.8,101,0,12);
  const b=s.bears[0];
  Object.assign(b,{visible:true,chasing:true,x:179,y:101,windup:.2});
  step(.05,{forward:1});
  assert.ok(b.distract>2.5&&b.chasing&&!b.stun&&!b.windup&&b.x<179);
  Object.assign(s.truck,{x:184.8,y:101});
  step(.05,{forward:1});
  assert.equal(calls.filter(c=>c==="bridgeBell").length,1);
});

test("交货不换天，抽奖铺继续开到山顶，未停稳不发车",()=>{
  const {step,s}=ready(276,82);
  step(.05,{trade:true});
  assert.equal(s.day,1);assert.equal(s.trips,1);
  assert.ok(!s.cableAction);
  Object.assign(s.truck,{x:348,y:54,yaw:-Math.PI/2});
  for(let i=0;i<34;i++)step(.05,{forward:1});
  assert.ok(s.cableAction&&s.y>34);
  step(.05,{cable:true});
  assert.ok(!s.rideHome);
  for(let i=0;i<20;i++)step(.05);
  assert.ok(s.cableAction&&s.truck.speed===0);
  step(.05,{locate:true});
  assert.equal(s.beacon.label,"山顶双缆站");
  step(.05,{cable:true});
  assert.ok(s.rideHome);
});

test("双缆同发，黑屏下换天，回木屋保留钱、装备和货物，刷新林地",()=>{
  const {step,s}=ready(348,34);
  Object.assign(s,{coins:36,pet:"cat",jeans:4,axe:3,trips:2,velvet:9,braced:true});
  s.encounters[0].cooldown=30;
  s.trees[0].hits=3;s.trees[0].cut=true;s.trees[1].hits=1;
  s.cargo[0].integrity=67;
  step(.05,{cable:true});
  for(let i=0;i<105;i++){
    step(.1,{map:true,reset:true,trade:true,forward:1,board:true,cable:true});
    if(i===100)assert.deepEqual([s.rideHome.progress,s.rideHome.fade,s.day],[1,0,1]);
  }
  assert.ok(!s.driving&&!s.mapOpen&&!s.shop&&s.rideHome.fade>0);
  assert.equal(s.day,1);
  for(let i=0;i<8;i++)step(.1);
  assert.equal(s.rideHome.fade,1);
  assert.equal(s.day,2);
  for(let i=0;i<30;i++)step(.1);
  assert.equal(s.rideHome,null);
  assert.deepEqual([s.x,s.y,s.truck.x,s.truck.y,s.truck.speed],[18,97,39,84,0]);
  assert.deepEqual([s.day,s.trips,s.coins,s.pet,s.jeans,s.axe,s.cargo[0].integrity],[2,2,36,"cat",4,3,67]);
  assert.ok(!s.chase&&!s.velvet&&!s.braced&&!s.thirdPerson);
  assert.ok(s.trees.every(t=>!t.cut&&!t.hits)&&s.encounters.every(a=>!a.cooldown));
  step(.05,{forward:1});assert.ok(s.x>18);
});

test("下车后可以带停在站里的车返程，不能隔空召车",()=>{
  const {s,step}=ready(348,34);
  s.driving=false;s.truck.y=54;
  step(.05,{cable:true});assert.ok(!s.rideHome);
  s.truck.y=35;s.carrying=wood();
  step(.05,{cable:true});
  for(let i=0;i<140;i++)step(.1);
  assert.ok(s.day===2&&s.carrying&&!s.drops.length);
});

test("中路从装车点到收木场可以正常驾驶并交货",t=>{
  const {s,step}=ready(120,72);
  const roads=freight(layout);
  let elapsed=0;
  while(elapsed<30&&Math.hypot(s.x-276,s.y-82)>3){
    const p=roads.guide(s);
    const delta=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    step(.05,{forward:1,right:Math.abs(turn)<.042?0:Math.sign(turn)});
    elapsed+=.05;
  }
  t.diagnostic("中木桥到收木场 "+elapsed.toFixed(1)+"s");
  assert.equal(s.crossed,"M");step(.05,{trade:true});
  assert.ok(s.coins>0);
});

test("滑板首日可单独搭缆车回家，次日仍只有滑板和已买装备",()=>{
  const {state:s,step}=createSim(layout);
  const board={...s.skateboard};
  Object.assign(s,{x:348,y:34,coins:10,jeans:2,skating:true});
  step(.05);step(.05,{cable:true});
  assert.ok(s.rideHome&&!s.skating&&!s.flip);
  for(let i=0;i<280;i++)step(.05);
  assert.ok(!s.rideHome&&s.day===2&&s.x===18&&!s.skating);
  assert.deepEqual(s.skateboard,board);
  assert.equal(s.truck,null);
  assert.equal(s.jeans,2);
  assert.equal(s.coins,10);
});

test("带车返程和重置时，滑板始终回到木屋路边，车辆留在站台",()=>{
  const {state:s,step}=createSim(layout);
  const start={...s.skateboard};
  s.truck={ride:5,x:348,y:34,yaw:0,speed:0,tailgate:0};
  Object.assign(s,{x:348,y:34,driving:true});
  Object.assign(s.skateboard,{x:64,y:92});
  step(.05,{cable:true});
  for(let i=0;i<280;i++)step(.05);
  assert.equal(s.day,2);
  for(const reset of [false,true]){
    if(reset){
      Object.assign(s.skateboard,{x:310,y:80});
      step(.05,{reset:true});
    }
    assert.deepEqual(s.skateboard,start);
    assert.deepEqual([s.truck.x,s.truck.y],layout.cable.to);
    assert.ok(Math.hypot(start.x-s.truck.x,start.y-s.truck.y)>10);
  }
});
