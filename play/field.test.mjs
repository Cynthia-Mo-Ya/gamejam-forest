import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import {createSim} from "./sim.js";
import {logPrice} from "./casino.js";
const layout=await loadValleyLayout();
const log={basePrice:10,radius:.24,kind:"birch"};

test("四类原补给点不再发放物资，旧地图数据也不能重新启用它们",()=>{
  assert.ok(!("encounters" in layout));
  const oldPoints=[
    {x:20,y:22,kind:"deer"},{x:50,y:24,kind:"fox"},
    {x:92,y:24,kind:"owl"},{x:116,y:25,kind:"hare"}
  ];
  for(const map of [layout,{...layout,encounters:oldPoints}]){
    const events=[];
    const {step,state:s}=createSim(map,name=>events.push(name));
    for(const {x,y} of oldPoints){
      Object.assign(s,{x,y});
      step(.1);
      for(const key of ["encounters","velvet","belt","feather","fleet"])assert.ok(!(key in s),key);
      assert.equal(s.coins,0);
    }
    assert.ok(!events.includes("equip"));
  }
});

test("步行开局默认第三人称，拿图能继续走，收图、换视角和一次性教学互不冲突",()=>{
  const {step,state:s}=createSim(layout);
  assert.ok(!s.skating&&s.thirdPerson&&!s.carrying&&s.skateboard);
  assert.match(s.hint,/W A S D.*走出木屋/);
  for(let i=0;i<20;i++)step(.1,{forward:1});
  assert.equal(s.hint,"按 1 攻击");
  step(.05,{locate:true});assert.equal(s.trialTime,0);assert.ok(s.beacon);assert.match(s.hint,/Shift/);
  step(.1,{forward:1,run:true});assert.match(s.hint,/空格/);
  step(.1,{jump:true});assert.match(s.hint,/纸图/);
  step(.1,{map:true});const x=s.x;
  step(.12,{forward:1,camera:true,strike:true,reset:true});
  assert.ok(s.x>x&&s.mapOpen&&s.thirdPerson&&!s.swing);
  step(.05,{map:true});assert.doesNotMatch(s.hint,/光柱/);
  step(.05,{camera:true,locate:true});assert.ok(!s.thirdPerson&&s.beacon);
  step(.05,{reset:true});assert.equal(s.hint,"");
  assert.ok(s.thirdPerson&&!s.skating&&!s.truck);
});

test("拿图前后左右走、转向和奔跑与空手一致，第一和第三人称都能操作",()=>{
  for(const thirdPerson of [false,true]){
    const normal=createSim({}),reading=createSim({});
    for(const sim of [normal,reading])Object.assign(sim.state,{x:84,y:70,yaw:0,thirdPerson});
    reading.step(.05,{map:true});
    for(const input of [{forward:1},{right:1},{forward:-1},{right:-1},
      {look:.37,forward:1},{turn:-.5,forward:1,right:1,run:true}]){
      for(let i=0;i<4;i++){
        const controls={mouseLook:true,...input};
        const expected=normal.step(.05,controls),actual=reading.step(.05,controls);
        assert.ok(actual.mapOpen);
        for(const key of ["x","y","yaw","viewYaw","running"])assert.equal(actual[key],expected[key],key);
      }
    }
  }
});

test("读图能从木屋走出，树干仍挡路，不能砍伐、跳跃、闪避或上板",()=>{
  const {state:s,step}=createSim(layout);
  step(.05,{map:true});
  for(let i=0;i<30;i++)step(.1,{forward:1});
  assert.ok(s.mapOpen&&s.x>layout.nodes.H.x+4);
  Object.assign(s,{x:s.skateboard.x,y:s.skateboard.y});
  step(.05,{board:true});
  assert.ok(!s.skating);

  const sim=createSim({trees:[{x:82,y:70,kind:"birch"}]});
  const p=sim.state;
  Object.assign(p,{x:80,y:70,yaw:0});
  sim.step(.05,{map:true});
  for(let i=0;i<24;i++)sim.step(.05,{strike:true,holding:true,hit:{index:0}});
  assert.ok(!p.swing&&!p.approach&&!p.trees[0].hits);
  sim.step(.05,{jump:true,dodge:true});
  assert.ok(!p.air&&!p.dodge);
  for(let i=0;i<20;i++)sim.step(.05,{forward:1,run:true});
  assert.ok(p.x>80&&p.x<82&&p.mapOpen);
});

test("边走边看图可以过两座桥，接近中路照常触发倒树并走到东岸",()=>{
  for(const id of ["U","M"]){
    const {x,y}=layout.nodes[id],{state:s,step}=createSim({...layout,bears:[]});
    Object.assign(s,{x:x-(id==="U"?20:42),y,yaw:0});
    step(.05,{map:true});
    for(let i=0;i<180&&s.x<x+15;i++){
      step(.05,{forward:1,run:true});
      assert.ok(s.mapOpen&&!s.wading);
    }
    assert.ok(s.x>=x+15,id+" 未通过");
    assert.equal(s.treeBridge.phase,id==="U"?"standing":"open");
  }
});

test("滑板读图可以继续滑行，板和人物坐标一致，松手后能停稳",()=>{
  const {state:s,step}=createSim({...layout,bears:[]});
  Object.assign(s,{x:s.skateboard.x,y:s.skateboard.y,yaw:0});
  step(.05,{board:true});
  assert.ok(s.skating);
  const x=s.x;
  for(let i=0;i<18;i++){
    step(.05,{map:i===3,forward:1,run:true,board:i===10});
    assert.ok(s.skating&&s.skateboard.x===s.x&&s.skateboard.y===s.y);
  }
  assert.ok(s.mapOpen&&s.x>x+4);
  for(let i=0;i<16;i++)step(.05);
  assert.equal(s.skateSpeed,0);
  assert.ok(s.mapOpen&&s.skating);
});

test("驾车时拿图不会溜车，收起后才能继续前进",()=>{
  const {state:s,step}=createSim({...layout,loanTruck:true,bears:[]});
  Object.assign(s,{x:s.truck.x,y:s.truck.y-2,yaw:0});
  step(.05,{board:true});
  assert.ok(s.driving);
  for(let i=0;i<4;i++)step(.05,{forward:1});
  assert.ok(s.truck.speed>0);
  step(.05,{map:true});
  const pose=()=>[s.x,s.y,s.yaw,s.truck.x,s.truck.y,s.truck.yaw,s.truck.speed];
  const parked=pose();
  for(let i=0;i<12;i++)step(.05,{forward:1,right:1,turn:.1,board:true});
  assert.ok(s.mapOpen&&s.driving);
  assert.deepEqual(pose(),parked);
  step(.05,{map:true});step(.05,{forward:1});
  assert.ok(!s.mapOpen&&s.x>parked[0]);
});

test("步行切换到驾驶时自动进入第三人称，仍能切回第一人称",()=>{
  const {step,state:s}=createSim({...layout,loanTruck:true});
  assert.ok(!s.thirdPerson&&!s.skating&&!s.skateboard);
  Object.assign(s,{x:39,y:82});
  step(.05,{board:true});assert.ok(s.thirdPerson&&s.driving);
  step(.05,{camera:true});assert.ok(!s.thirdPerson&&s.driving);
});

test("扛木时不能顶熊，右键放木后可立即用原皮 1 顶开熊，X 方向闪避有冷却",()=>{
  const {step,state:s}=createSim(layout);
  Object.assign(s,{x:84,y:70,yaw:0,carrying:{...log}});
  const bear=s.bears[0];
  Object.assign(bear,{visible:true,chasing:true,x:86.5,y:70,windup:.8});
  step(.05,{attack:true});assert.ok(s.hint.includes("右键")&&!bear.stun);
  step(.05,{wood:true});assert.equal(s.drops.length,1);
  step(.05,{strike:true});assert.ok(!bear.stun&&!s.carrying);
  step(.05,{attack:true});
  for(let i=0;i<11;i++)step(.05);
  assert.ok(bear.stun&&bear.x>87&&s.jeans===0);
  step(.05,{dodge:true,right:-1});assert.ok(s.y<69.5&&s.dodge>0);
  for(let i=0;i<6;i++)step(.05);
  step(.05,{dodge:true});assert.equal(s.dodge,0);
  assert.ok(s.dodgeReady>0&&s.hp===3);
});

test("同车稳态巡航按油门控制，坑洼高速颠簸更强，原木售价保持不变",()=>{
  function across(x,speed,load){
    const sounds=[];
    const {state:s,step}=createSim({...layout,loanTruck:true,bears:[]},name=>sounds.push(name));
    // Probe suspension and alerts with a fixed mass. The physical cargo
    // suite separately checks which logs actually stay on a moving bed.
    const logs=Array.from({length:load},()=>({...log}));
    Object.assign(s,{x,y:86,driving:true,engineAlert:true,cargo:logs.slice()});
    Object.assign(s.truck,{x,y:86,yaw:Math.PI/2,speed});
    let peak=0;
    for(let i=0;i<190&&s.y<107;i++){
      step(.04,{forward:speed/13});
      assert.ok(Math.abs(s.truck.speed-speed)<.001,"unexpected speed at "+s.x+","+s.y);
      peak=Math.max(peak,s.truck.bounce);
    }
    assert.ok(s.y>=107);
    for(const piece of logs)assert.equal(logPrice(piece),10);
    return {peak,jolt:sounds.includes("jolt")};
  }
  const fast=across(243,13,1),slow=across(243,4,1),smooth=across(237,13,3);
  assert.ok(fast.jolt&&!slow.jolt&&!smooth.jolt);
  assert.ok(fast.peak>slow.peak&&slow.peak>smooth.peak);
  assert.equal(smooth.peak,across(237,13,0).peak);
});

test("看图时左摇杆斜推，右手水平拖动只增加实际拖动角度",()=>{
  const {state:s,step}=createSim({});
  Object.assign(s,{x:84,y:70,yaw:0});
  step(.05,{map:true,forward:.5,right:.5});
  const heading=s.yaw;
  for(let i=0;i<10;i++)step(.05,{forward:.5,right:.5,turn:.04});
  assert.ok(Math.abs(s.yaw-heading-.4)<1e-6);
});
