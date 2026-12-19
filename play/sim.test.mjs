import test from "node:test";
import assert from "node:assert/strict";
import { createSim } from "./sim.js";

const layout = {
  width: 192, height: 128,
  nodes: { H:{x:27,y:95}, E:{x:42,y:82}, T:{x:154,y:72}, U:{x:134,y:51}, M:{x:128,y:72}, S:{x:125,y:101}, L:{x:177,y:56}, I:{x:171,y:72}, V:{x:163,y:87}, Y:{x:157,y:60}, Z:{x:180,y:87} },
  river_axis:[[131,-6],[131,34],[134,51],[128,72],[131,89],[125,101],[125,134]],
  buildings_minxy_maxxy: {}, trees: [{x:28,y:95,grove:"A"},{x:60,y:50,grove:"C"}, ...Array.from({length:245},(_,i)=>({x:10+i%100,y:10+Math.floor(i/100)*10}))],
  bears: [{id:"Ranger1",x:32,y:95,kind:"ranger"}],
};

test("砍三次树会扛起木头并只惊动一只熊", () => {
  const sim = createSim(layout);
  sim.state.x=27; sim.state.y=95;
  for(let i=0;i<3;i++){sim.step(.1,{strike:true});for(let j=0;j<7;j++)sim.step(.1)}
  assert.equal(sim.state.carrying.basePrice, 10);
  assert.equal(sim.state.bears.filter(b=>b.chasing).length, 1);
});
test("交货会给金币与一次免费抽奖", () => {
  const sim = createSim(layout); sim.state.carrying={integrity:100,basePrice:10};
  sim.state.x=154; sim.state.y=72; sim.step(.01,{trade:true});
  assert.equal(sim.state.coins,10); assert.equal(sim.state.tickets,1); assert.equal(sim.state.carrying,null);
});
test("步行能直接下河、减速涉水再上岸，桥面保持干燥", () => {
  for(const y of [34,51,72,89,101]){
    const sim=createSim(layout),s=sim.state;
    s.x=121;s.y=y;s.yaw=0;
    let deep=0;
    for(let i=0;i<60;i++){
      sim.step(.1,{forward:1});
      deep=Math.max(deep,s.wading);
    }
    assert.ok(s.x>139,`在 y=${y} 未能上岸`);
    assert.equal(s.wading,0);
    if(y===51||y===72){assert.equal(deep,0);assert.ok(Math.abs(s.x-151)<1e-8)}
    else{
      assert.ok(y===101?deep>0&&deep<.2:deep>.8);
      assert.ok(s.x<151);
    }
  }
});
test("车辆只能走北货桥或南浅滩，不能从中吊桥和普通水面过河",()=>{
  for(const y of [34,51,72,89,101]){
    const sim=createSim(layout),s=sim.state;
    Object.assign(s.truck,{x:120,y});s.driving=s.engineAlert=true;
    for(let i=0;i<37;i++)sim.step(.1,{forward:1});
    assert.ok(y===51||y===101?s.x>139:s.x<124.3);
  }
});
test("高价树更早惊熊，追逐时不能交货，曾惊熊且运货时开车触发追逐", () => {
  const sim=createSim(layout); sim.state.x=60; sim.state.y=50;
  for(let i=0;i<2;i++){sim.step(.1,{strike:true});for(let j=0;j<7;j++)sim.step(.1)}
  assert.equal(sim.state.chase,true);
  sim.state.carrying={integrity:100,basePrice:10}; sim.state.x=154; sim.state.y=72; sim.step(.01,{trade:true});
  assert.equal(sim.state.carrying.basePrice,10);
  sim.state.chase=false; sim.state.bears[0].chasing=false; sim.state.bears[0].visible=false;
  sim.state.cargo.push(sim.state.carrying); sim.state.carrying=null; sim.state.driving=true;
  Object.assign(sim.state,{x:sim.state.truck.x,y:sim.state.truck.y}); sim.state.engineAlert=false; sim.step(.1,{forward:1});
  assert.equal(sim.state.chase,true);
});
