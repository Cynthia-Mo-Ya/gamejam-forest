import {preload} from './test-cargo.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import {createSim} from "../packages/simulation/sim.js";
import {collisionMap} from "../packages/physics/collision.ts";

const layout=await loadValleyLayout();
const log={basePrice:10,kind:"birch"};

test("木屋直行能出门，按住跑比走快，斜跑不额外加速，跳跃最高点和落点正常",()=>{
  const sim=createSim(layout),s=sim.state;
  for(let i=0;i<34;i++)sim.step(.05,{forward:1,run:true});
  assert.ok(s.x>30);
  const walk=(run,right=0)=>{
    const {step,state:t}=createSim(layout);
    step(.1,{forward:1,run,right});
    return Math.hypot(t.x-18,t.y-97);
  };
  assert.ok(walk(true)>walk(false)*1.5);
  assert.ok(Math.abs(walk(true,1)-walk(true))<.001);
  sim.step(.05,{jump:true});let peak=0;
  for(let i=0;i<18;i++){
    sim.step(.05,{jump:i===4});
    peak=Math.max(s.air,peak);
  }
  assert.ok(peak>1.95&&peak<2.05);
  assert.equal(s.air,0);assert.equal(s.vertical,0);
});

test("扛木靠近只开栏，跳进车斗仍需手动放下",()=>{
  for(const kind of ["birch","pine"]){
    const {state:s,step}=createSim({...layout,loanTruck:true}),wood={...log,kind};
    Object.assign(s,{x:s.truck.x-3.7,y:s.truck.y,yaw:0,carrying:wood});
    for(let i=0;i<10;i++)step(.05);
    assert.ok(!s.skateboard&&!s.skating);
    assert.equal(s.truck.tailgate,1);
    assert.equal(s.woodAction,"放下");
    assert.match(s.hint,/空格/);
    for(let i=0;i<20;i++)step(.05,{forward:i<12?1:0,jump:i===0});
    assert.ok(s.onBed&&s.air>0&&!s.driving);
    assert.equal(s.carrying,wood);
    assert.equal(s.cargo.length,0);
    assert.match(s.hint,/右键.*放下/);
    step(.05,{wood:true});
    assert.equal(s.carrying,null);
    assert.ok(s.drops.includes(wood));
  }
});

test("放木、上下车、交易不串键，驾驶时不跳，圆台下车不误卖",()=>{
  const sim=createSim({...layout,loanTruck:true}),{state:s,step}=sim;
  const press=key=>{step(.04,{[key]:true});step(.12);step(.12)};
  Object.assign(s,{x:s.truck.x,y:s.truck.y-1.65,carrying:{...log}});
  press("board");press("trade");assert.ok(s.carrying&&!s.driving);
  press("wood");assert.equal(s.cargo.length,0);assert.ok(!s.driving&&!s.carrying);
  // A separate, already loaded truck exercises the board/trade input boundary.

  press("board");assert.ok(s.driving);
  press("jump");assert.equal(s.air,0);
  Object.assign(s.truck,{x:276,y:82,yaw:-Math.PI/2});
  Object.assign(s,{x:276,y:82});preload(sim,layout);
  press("board");assert.ok(!s.driving&&s.cargo.length===1&&!s.coins);
  press("trade");assert.equal(s.coins,10);
  Object.assign(s,{x:323,y:60});press("wood");assert.equal(s.shop,"");
  press("trade");assert.equal(s.shop,"");
  Object.assign(s,{x:325,y:60});step(.05);assert.equal(s.shop,"L");assert.ok(!s.offer);
});

test("只有挥工具会砍树，防身招式和木材键不会触发砍伐",()=>{
  const {state:s,step}=createSim(layout);
  const tree=s.trees[0];
  Object.assign(s,{x:tree.x-1.5,y:tree.y,yaw:0});
  step(.1,{wood:true});step(.1,{attack:true});step(.12);step(.12);
  assert.equal(tree.hits,0);
  for(let n=0;n<5;n++)step(.1);
  step(.1,{strike:true});assert.equal(tree.hits,1);
});

test("连续按右键、F、X 时能立刻带木上板并闪避，视角单独切换",()=>{
  const {state:s,step,physics}=createSim({...layout,trees:[],bears:[]});
  const dt=1/60;
  Object.assign(s,{x:34,y:96,yaw:0});
  physics.fell({x:33.5,y:96,kind:'birch',index:0,wood:{hp:50,radius:.235,value:10}});
  for(let i=0;i<180;i++)step(dt);
  const wood=s.drops[0];
  assert.ok(wood&&!wood.falling);
  step(dt,{wood:true});
  assert.equal(s.carrying,wood);
  step(dt,{board:true});
  assert.ok(s.skating&&s.thirdPerson);
  step(dt,{dodge:true,right:1});
  assert.ok(s.dodge>0&&s.y>96);
  assert.equal(s.carrying,wood);
  step(dt,{camera:true});
  assert.ok(!s.thirdPerson&&s.skating);
  step(dt,{wood:true});
  assert.ok(!s.carrying&&s.drops.includes(wood));
});

test("自动地面虚线持续读取交货目标",()=>{
  const {state:s,step}=createSim({...layout,loanTruck:true});
  Object.assign(s,{driving:true,cargo:[{...log}]});
  Object.assign(s.truck,{x:126,y:51,yaw:0});
  step(.1);
  for(let i=0;i<60;i++)step(.1,{forward:1});
  assert.deepEqual([s.target.x,s.target.y],[276,82]);
  assert.ok(s.x>160);
  for(let i=0;i<61;i++)step(.1);
  assert.deepEqual([s.target.x,s.target.y],[276,82]);
});

test("小卡车斜擦北石桥边缘后仍能出桥，反向倒车也能退出",()=>{
  const {x,y}=layout.nodes.U;
  for(const sign of [1,-1]){
    const {state:s}=createSim({...layout,loanTruck:true}),field=collisionMap(layout,s.trees,s);
    Object.assign(s.truck,{x:x-8*sign,y:y+4.9,yaw:sign*.21});
    for(let i=0;i<60;i++)assert.ok(field.drive(.4*sign,0),"卡在 "+s.truck.x+","+s.truck.y);
    assert.ok(sign*(s.truck.x-x)>12);
    assert.ok(s.truck.y<y+6.1);
  }
});

test("鼠标环视跟随步行，开车左右看不会转动车头，停车观察与行驶回正",()=>{
  const {state:s,step}=createSim({...layout,loanTruck:true});
  const yaw=s.yaw;
  step(.04,{look:.37,pitch:.18});
  assert.equal(s.yaw,yaw+.37);assert.equal(s.pitch,.18);
  Object.assign(s,{x:s.truck.x,y:s.truck.y-1.6});step(.04,{board:true});
  const forward=s.truck.yaw;
  step(.05,{look:1.1,pitch:-.21});
  assert.ok(Math.abs(s.viewYaw-1.1)<.001&&s.pitch<0&&s.thirdPerson);
  for(let i=0;i<35;i++)step(.05);
  assert.ok(Math.abs(s.viewYaw-1.1)<.001);
  for(let i=0;i<46;i++)step(.05,{forward:1});
  assert.ok(s.viewYaw<.04);assert.equal(s.truck.yaw,forward);
});
test("真实起跳越过木屋北栏，落地可行走，扛木亦能跳",()=>{
  for(const carrying of [null,log]){
    const {state:s,step,canWalk}=createSim(layout);
    Object.assign(s,{x:20,y:82.4,yaw:-Math.PI/2,carrying});
    for(let i=0;i<26;i++)step(.04,{forward:1,jump:i===0});
    assert.ok(s.y<80.5&&s.air===0&&canWalk(s.x,s.y),JSON.stringify([s.y,s.air]));
  }
});
test("任意穿搭只在第一招能命中时提示按 1，熊抵抗和技能冷却时隐藏",()=>{
  for(const jeans of [0,2,3,4]){
    const reach=3.1;
    const {state:s,step}=createSim({...layout,trees:[]});
    const b=s.bears[0];
    Object.assign(s,{x:80,y:70,yaw:0,jeans});
    Object.assign(b,{x:80+reach+.1,y:70,visible:true,chasing:true,cooldown:1,stun:1});
    step(.02);assert.equal(s.repelPrompt,false);
    b.x=80+reach-.1;
    b.resist=.3;step(.02);assert.equal(s.repelPrompt,false);
    b.resist=0;s.denimReady=.3;step(.02);assert.equal(s.repelPrompt,false);
    s.denimReady=0;step(.02);assert.equal(s.repelPrompt,true);
    assert.equal(s.hint,"按 1 攻击");
    step(.02,{attack:1});assert.equal(s.repelPrompt,false);
  }
});

test("触屏按最高已学招式的距离提示，换回旧裤子后仍能点白烟，键盘提示只对应 1 后弹",()=>{
  const {state:s,step}=createSim({...layout,trees:[]});
  Object.assign(s,{x:80,y:70,yaw:0,jeans:2});
  s.owned.I=[2,3,4];
  Object.assign(s.bears[0],{x:84,y:70,visible:true,chasing:true,cooldown:1,stun:1});
  step(.02);assert.equal(s.repelPrompt,false);
  step(.02,{touch:true});assert.equal(s.repelPrompt,true);
  step(.02,{touch:true,attack:4});assert.equal(s.repelSkill,4);
  assert.equal(s.jeans,2);
  assert.equal(s.repelPrompt,false);
});

test("后弹五次、夹击或旋转三次才赶走熊，每次命中只更新一颗心",()=>{
  for(const jeans of [0,2,3]){
    const {state:s,step}=createSim({...layout,trees:[]});
    const b=s.bears[0];
    Object.assign(s,{x:80,y:70,yaw:0,jeans,chase:true,alerted:true});
    Object.assign(b,{x:88,y:70,visible:true,chasing:true,entry:{x:99,y:70}});
    step(.04,{attack:true});
    assert.equal(b.bumps,0);
    assert.equal(b.heartDamage,0);
    const stages=jeans?[1,2,3]:[1,1,2,2,3];
    for(const [i,stage] of stages.entries()){
      Object.assign(b,{x:82,y:70,windup:.7,stun:0,resist:0,launchHeight:0,flight:null,heartTime:0});
      Object.assign(s,{denimReady:0,repelTime:0});
      step(.04,{attack:true});
      for(let j=0;j<12;j++)step(.04);
      assert.equal(b.bumps,i+1);
      assert.equal(b.windup,0);
      assert.equal(b.heartStage,stage);
      assert.ok(b.heartTime>0&&b.visible&&b.resist>2);
      assert.equal(b.chasing,stage!==3);
      assert.equal(b.hitFlee>0,stage===3);
    }
    assert.match(s.toast,/逃回林里/);
    assert.ok(b.retreat);
  }
});

test('原皮后弹只留出短暂脱身距离，恢复追击后同一只熊仍抵抗连顶',()=>{
  const {state:s,step}=createSim({...layout,trees:[]});
  Object.assign(s,{x:80,y:70,yaw:0,chase:true});
  const bear=s.bears[0];
  Object.assign(bear,{x:82.5,y:70,visible:true,chasing:true,windup:.8,tutorial:true});
  for(let i=0;i<4;i++)step(.05,{attack:i===0});
  assert.equal(bear.windup,0);
  assert.ok(bear.stun>.54&&bear.stun<=.6);
  for(let i=0;i<8;i++)step(.05);
  assert.ok(Math.abs(bear.x-85.1)<.01);
  assert.equal(bear.launchHeight,0);
  for(let i=0;i<6;i++)step(.05);
  assert.ok(!bear.stun&&bear.chasing&&bear.resist>2);
});

test('移动、准星锁定不会打断两秒收手计时，出手、换工具或持续按锯会重新计时',()=>{
  const {state:s,step}=createSim({width:192,height:128,trees:[]});
  step(.05,{strike:true,hit:null});
  for(let i=0;i<41;i++)step(.05,{right:1,lock:0});
  assert.ok(s.toolIdle>2);
  step(.05,{strike:true,hit:null});
  assert.equal(s.toolIdle,0);
  for(let i=0;i<50;i++)step(.05);
  s.axe=3;step(.05);assert.equal(s.toolIdle,0);
  for(let i=0;i<50;i++)step(.05,{strike:true,holding:true,hit:null});
  assert.equal(s.toolIdle,0);
  for(let i=0;i<39;i++)step(.05);
  assert.ok(s.toolIdle>1.9&&s.toolIdle<2);
  step(.1);assert.ok(s.toolIdle>2);
});

test('未命中的挥击不伤熊，初始 1 在伸长后命中并让熊离地',()=>{
  for(let axe=0;axe<=7;axe++){
    const {state:s,step}=createSim({...layout,trees:[]});
    Object.assign(s,{x:80,y:70,yaw:0,axe,chase:true});
    const bear=s.bears[0];
    Object.assign(bear,{x:82.5,y:70,visible:true,chasing:true,windup:.8});
    step(.04,{strike:true,hit:null});
    assert.equal(bear.stun,0);assert.equal(bear.bumps,0);
    step(.05,{attack:true});assert.equal(bear.bumps,0);
    for(let i=0;i<3;i++)step(.05);
    assert.equal(bear.bumps,1);assert.ok(bear.launchHeight>0);
    for(let i=0;i<8;i++)step(.05);
    assert.equal(bear.launchHeight,0);assert.ok(bear.x>83);
  }
});
