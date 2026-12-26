import test from "node:test";
import assert from "node:assert/strict";
import { createSim } from "../packages/simulation/sim.js";
import {startState} from '../packages/simulation/start-state.ts';
import {glove,snapTrees} from "../packages/gameplay/snap.ts";

const layout = {
  width: 192, height: 128,
  nodes: { H:{x:27,y:95}, E:{x:42,y:82}, T:{x:154,y:72}, U:{x:134,y:51}, M:{x:128,y:72}, L:{x:177,y:56}, I:{x:171,y:72}, V:{x:163,y:87}, Y:{x:157,y:60}, Z:{x:180,y:87} },
  river_axis:[[131,-6],[131,34],[134,51],[128,72],[131,89],[125,101],[125,134]],
  buildings_minxy_maxxy: {}, trees: [{x:28,y:95,grove:"A"},{x:60,y:50,grove:"C"}, ...Array.from({length:245},(_,i)=>({x:10+i%100,y:10+Math.floor(i/100)*10}))],
  bears: [{id:"Ranger1",x:32,y:95,kind:"ranger"}],
};

test('开场和实际游戏从同一初始模型取景，树木、熊、背包和过河进度互不覆盖',()=>{
  const {state:game}=createSim({...layout,tutorial:false});
  const {state:film}=startState({...layout,tutorial:false});
  for(const key of ['x','y','yaw','trees','offers','displayBeds','treeBridge','skateboard','ride'])
    assert.deepEqual(film[key],game[key]);
  assert.equal(film.strikeCargo,undefined);
  film.trees[0].marks.push({depth:1});
  film.bears[0].visible=false;
  film.owned.L.push(3);
  film.treeBridge.phase='open';
  assert.deepEqual(game.trees[0].marks,[]);
  assert.notEqual(game.bears[0].visible,false);
  assert.deepEqual(game.owned.L,[0]);
  assert.equal(game.treeBridge.phase,'standing');
  assert.equal(game.nearbyTrees(16)[0],game.trees[0]);
  assert.equal(film.nearbyTrees(16)[0],film.trees[0]);
});

test("附近树木按原顺序选取，切换镜头范围、砍倒和重生后立即生效",()=>{
  const trees=[{x:82,y:69,kind:"oak"},{x:82,y:71,kind:"birch"},{x:81,y:70,protected:true},
    {x:85.5,y:75.5},{x:92,y:70},{x:130,y:70}];
  const {state:s,step,physics}=createSim({...layout,trees,bears:[],tutorial:false});
  Object.assign(s,{x:80,y:70,yaw:0});
  step(1/60);
  assert.equal(s.target.key,"tree:0");
  const local=s.nearbyTrees();
  assert.ok(local.includes(s.trees[2])&&local.includes(s.trees[3]));
  assert.ok(!local.includes(s.trees[5]));
  assert.ok(s.nearbyTrees(12).includes(s.trees[4]));
  const view=Object.assign(Object.create(s),{x:125});
  assert.ok(view.nearbyTrees().includes(s.trees[5]));
  assert.ok(s.nearbyTrees().includes(s.trees[0]));
  physics.markTreeCut(s.trees[0]);
  step(1/60);
  assert.equal(s.target.key,"tree:1");
  physics.regrowTree(s.trees[0]);
  step(1/60);
  assert.equal(s.target.key,"tree:0");
});

test("远处导航优先新手林；目标砍倒后能跨过近处候选范围找到真正最近的树",()=>{
  const trees=[{x:45,y:70,grove:"A"},{x:34,y:70},{x:15,y:70}];
  const {state:s,step,physics}=createSim({...layout,trees,bears:[],tutorial:false});
  Object.assign(s,{x:30,y:70,yaw:0});
  step(1/60);
  assert.equal(s.target.key,"tree:0");
  physics.markTreeCut(s.trees[0]);
  step(1/60);
  assert.equal(s.target.key,"tree:1");
  physics.markTreeCut(s.trees[1]);
  step(1/60);
  assert.equal(s.target.key,"tree:2");
});

test("普通新局和全通关试玩都从白天起点开始计时", () => {
  for (const fullProgress of [false, true]) {
    const sim = createSim({...layout, fullProgress});
    assert.equal(sim.state.dayTime, 0);
    sim.step(.1);
    assert.equal(sim.state.dayTime, .1);
  }
});

test("开局只拥有空手，空手左右交替捶 50 下后白桦倒地并只惊动一只熊", () => {
  const sim = createSim({...layout,bears:[{...layout.bears[0],x:64}]},undefined,()=>.8);
  assert.equal(sim.state.axe,0);
  assert.deepEqual(sim.state.owned.L,[0]);
  sim.state.x=27; sim.state.y=95;
  for(let index=0;index<50;index++){
    assert.ok(!sim.state.trees[0].cut);
    const side=index%2?-1:1;
    sim.step(.12,{strike:true});
    assert.equal(sim.state.punchSide,side);
    assert.equal(sim.state.trees[0].hits,index+1);
    sim.step(.12,{});
  }
  assert.equal(sim.state.carrying,null);
  assert.equal(sim.state.drops[0].basePrice,10);
  assert.equal(sim.state.bears.filter(b=>b.chasing).length, 1);
});
test("有限手套只抽取半径内仍站立的树，含边界、奇数向上取整且不重复",()=>{
  const trees=[{x:2,y:1,cut:true},{x:0,y:-glove.radius},{x:glove.radius+.01,y:0},
    {x:1,y:3},{x:-2,y:0},{x:0,y:4},{x:4,y:-1}];
  const center={x:0,y:0};
  assert.deepEqual(snapTrees(trees.slice(0,3),center),[trees[1]]);
  for(const random of [()=>0,()=>.9999]){
    const chosen=snapTrees(trees,center,random);
    assert.equal(new Set(chosen).size,3);
    assert.ok(!chosen.includes(trees[0])&&!chosen.includes(trees[2]));
  }
});

test("响指在接触时生效，木材能捡回，切换装备和回家不刷新冷却",()=>{
  const trees=[{x:80,y:71,kind:"birch"},{x:81,y:70,kind:"oak"},{x:96,y:70,kind:"pine"}];
  const {state,step}=createSim({...layout,trees,bears:[]});
  Object.assign(state,{axe:glove.level,x:80,y:70});
  step(.12,{snap:true});
  assert.equal(state.drops.length,0);
  step(.12);
  assert.equal(state.drops.length,1);
  assert.equal(state.trees.filter(tree=>tree.cut&&tree.hits===tree.wood.hp).length,1);
  assert.ok(!state.trees[2].cut);
  assert.equal(state.drops[0].kind,state.trees.find(tree=>tree.cut).kind);
  step(.11,{wood:true});
  assert.equal(state.carrying,null);
  for(let i=0;i<11;i++)step(.1);
  Object.assign(state,{x:state.drops[0].x-1,y:state.drops[0].y});
  step(.11,{wood:true});
  assert.equal(state.drops.length,0);
  assert.equal(state.carrying?.kind,state.trees.find(tree=>tree.cut).kind);
  step(.1);step(.1,{wood:true});
  assert.equal(state.carrying,null);
  state.axe=2;step(.1,{reset:true});
  Object.assign(state,{axe:glove.level,x:80,y:70});
  for(let index=0;index<10;index++)step(.1,{snap:true});
  assert.equal(state.trees.filter(tree=>tree.cut).length,1);
  assert.ok(state.snapCooldown>glove.cooldown-3);
  for(let index=0;index<glove.cooldown*10;index++)step(.1);
  assert.equal(state.snapCooldown,0);
  step(.12,{snap:true});step(.12);
  assert.equal(state.trees.filter(tree=>tree.cut).length,2);
});

test("附近没有树时打响指不消耗冷却",()=>{
  const {state,step}=createSim({...layout,trees:[],bears:[]});
  state.axe=glove.level;
  step(.1,{snap:true});
  assert.equal(state.snapCooldown,0);
  assert.equal(state.snapTime,0);
  assert.match(state.toast,/没有可伐/);
});

test("有限手套普通拳与响指分键，响指冷却时仍能按住连续出拳",()=>{
  const trees=[{x:80,y:73,kind:"birch"},{x:81,y:70,kind:"maple"}];
  const {state:s,step}=createSim({...layout,trees,bears:[]},()=>{},()=>0);
  Object.assign(s,{x:80,y:70,yaw:0,axe:glove.level});
  step(.01,{snap:true});
  for(let i=1;i<80;i++)step(.01);
  assert.ok(s.trees[0].cut&&!s.trees[1].cut);
  const remaining=s.snapCooldown;
  for(let i=0;i<124;i++){
    step(.01,{strike:i===0,holding:true,lock:1});
    const hits=i<15?0:1+Math.floor((i-15)/36);
    assert.equal(s.trees[1].hits,Math.min(250,65*hits));
  }
  assert.equal(s.drops.length,2);
  assert.ok(s.snapCooldown>40&&s.snapCooldown<remaining);
});

test("响指蓄力期间伙伴先砍倒树木，同一棵树只落下一根木头",()=>{
  const trees=[{x:81,y:70,kind:"birch"}];
  const {state:s,step}=createSim({...layout,trees,bears:[]});
  Object.assign(s,{x:80,y:70,yaw:0,axe:glove.level,pet:'Naiwa'});
  step(.05,{pet:true,lock:0});
  for(let i=1;i<20;i++)step(.05);
  assert.equal(s.trees[0].hits,40);
  step(.05,{snap:true});
  step(.05);step(.05);
  assert.ok(s.snapTime>glove.duration-glove.contact&&s.trees[0].cut);
  step(.05);step(.05);
  assert.equal(s.drops.length,1);
  assert.equal(s.petWork,null);
});

test("交货会给金币", () => {
  const sim = createSim(layout); sim.state.carrying={basePrice:10};
  sim.state.x=154; sim.state.y=72; sim.step(.01,{trade:true});
  assert.equal(sim.state.coins,10); assert.equal(sim.state.carrying,null);
  assert.deepEqual(sim.state.owned.L,[0]);assert.equal(sim.state.axe,0);
  assert.deepEqual(sim.state.lastOrder,{count:1,paid:10,value:10,record:true,achieved:false});
});
test("步行能直接下河、减速涉水再上岸，桥面保持干燥", () => {
  for(const y of [34,51,72,89,101]){
    const sim=createSim({...layout,loanTruck:true}),s=sim.state;
    s.x=121;s.y=y;s.yaw=0;
    if(y===72)for(let i=0;i<18;i++)sim.step(.1);
    let deep=0,shakes=0;
    for(let i=0;i<60;i++){
      const before=s.shakeTime;
      sim.step(.1,{forward:1});
      if(s.shakeTime>before)shakes++;
      if(s.wading)assert.equal(s.shakeTime,0);
      deep=Math.max(deep,s.wading);
    }
    assert.ok(s.x>139,`在 y=${y} 未能上岸`);
    assert.equal(s.wading,0);
    assert.equal(shakes,y===51||y===72?0:1);
    assert.equal(s.shakeTime,0);
    if(y===51||y===72){assert.equal(deep,0);assert.ok(Math.abs(s.x-151)<1e-8)}
    else{
      assert.ok(deep>.8);
      assert.ok(s.x<151);
    }
  }
});
test("只淌浅水或跳过水面不会甩水，泡过水则等上岸落地才甩，回家清除湿身",()=>{
  const {state:s,step}=createSim(layout);
  Object.assign(s,{x:137.6,y:89,yaw:0});
  step(.02);
  assert.ok(s.wading>0&&s.wading<.35);
  step(.1,{forward:1});
  assert.ok(!s.wading&&!s.shakeTime);
  Object.assign(s,{x:136,air:1.5,vertical:0});
  for(let i=0;i<10;i++)step(.1,{forward:1,run:true});
  assert.ok(!s.air&&!s.wading&&!s.shakeTime);
  s.x=136;step(.01);
  assert.ok(s.wading>.8);
  step(.05,{jump:true,forward:1});
  for(let i=0;i<11;i++)step(.05,{forward:1});
  assert.ok(s.air>0&&!s.wading&&!s.shakeTime);
  for(let i=0;i<8;i++)step(.05);
  assert.ok(!s.air&&s.shakeTime>1);
  s.x=136;step(.01);
  assert.equal(s.shakeTime,0);
  step(.01,{reset:true});step(.01);
  assert.ok(!s.shakeTime&&!s.soaked);
});
test("上岸甩水保留走跑和视角，攻击、闪避、跳跃立即接管",()=>{
  for(const action of [{attack:1},{dodge:true},{jump:true}]){
    const {state:s,step}=createSim(layout);
    Object.assign(s,{x:136,y:89,yaw:0});
    step(.01);
    for(let i=0;i<20&&!s.shakeTime;i++)step(.05,{forward:1});
    assert.equal(s.shakeTime,1.25);
    const x=s.x;
    step(.1,{forward:1,run:true});
    assert.ok(s.shakeTime>0&&s.thirdPerson&&Math.abs(s.x-x-.8)<1e-6);
    step(.02,action);
    assert.ok(s.repelTime||s.dodge||s.air);
    assert.equal(s.shakeTime,0);
  }
});
test("车辆能走北石桥和落稳的树干，不能从普通水面过河",()=>{
  for(const y of [34,51,72,89,101]){
    const sim=createSim({...layout,loanTruck:true}),s=sim.state;
    Object.assign(s.truck,{x:115,y});s.driving=true;
    if(y===72)for(let i=0;i<18;i++)sim.step(.1);
    for(let i=0;i<44;i++)sim.step(.1,{forward:1});
    assert.ok(y===51||y===72?s.x>139:s.x<124.3);
  }
});
test("高价树更早惊熊，追逐时不能交货，曾惊熊且运货时开车触发追逐", () => {
  const sim=createSim({...layout,loanTruck:true},undefined,()=>.99); sim.state.x=60; sim.state.y=50;sim.state.axe=5;
  for(let i=0;i<2;i++){sim.step(.12,{strike:true});sim.step(.12);sim.step(.12)}
  assert.ok(!sim.state.chase);
  sim.step(.12,{strike:true});sim.step(.12);
  assert.equal(sim.state.chase,true);
  sim.state.carrying={basePrice:10}; sim.state.x=154; sim.state.y=72; sim.step(.01,{trade:true});
  assert.equal(sim.state.carrying.basePrice,10);
  sim.state.chase=false; sim.state.bears[0].chasing=false; Object.assign(sim.state.bears[0],{x:92,y:83});
  sim.state.cargo.push(sim.state.carrying); sim.state.carrying=null; sim.state.driving=true;
  Object.assign(sim.state,{x:sim.state.truck.x,y:sim.state.truck.y}); for(let i=0;i<9;i++)sim.step(.1,{forward:1});
  assert.equal(sim.state.chase,true);
});
