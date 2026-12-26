import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {stumpHeight} from '../packages/gameplay/harvest.ts';
import {waterDepth} from '../packages/gameplay/travel.ts';
import {bridgePlan} from '../packages/world/town-collision.ts';

const layout={...await loadValleyLayout(),bears:[]};
const near=(a,b,tolerance=.002)=>assert.ok(Math.abs(a-b)<tolerance,a+' ≠ '+b);
const south=Math.PI/2;
// Teleport between fixtures with a fresh movement gesture and a centred view.
function place(s,x,y,yaw){
  Object.assign(s,{x,y,yaw,viewYaw:0,orbitTime:0,moveBasis:null});
}
function jump(sim,fps,moving=.5){
  for(let i=0;i<fps;i++)sim.step(1/fps,{jump:i===0,forward:i<fps*moving?1:0});
}
function checkStanding(sim,height){
  const {state:s}=sim;
  assert.ok(s.onRock&&!s.onBed&&sim.canWalk(s.x,s.y),[s.x,s.y,s.air].join(', '));
  assert.equal(s.vertical,0);
  near(s.air,height);
}
test('柴堆、栅栏、桥栏、货架和工具铺柜台能挡住步行，跳上后能再跳和走下',()=>{
  const stone=bridgePlan(layout,'U');
  for(const fps of [20,60,120]){
    const sim=createSim(layout),s=sim.state;
    for(const [x,y,yaw,h] of [[28,104.825,south,1.493],[20,81,south,1.085],
      [stone.x,stone.y+stone.rail,south,1.033],[266,76,0,1.025],[334,60,0,.8825]]){
      place(s,x-2.5*Math.cos(yaw),y-2.5*Math.sin(yaw),yaw);
      assert.ok(!sim.canWalk(x,y));
      jump(sim,fps);
      checkStanding(sim,h);
      if(x===stone.x){
        assert.equal(waterDepth(layout,s.x,s.y),0);
        assert.ok(sim.ground(s.x,s.y)>0);
      }
      sim.step(1/fps,{jump:true});
      assert.ok(s.air>h&&!s.onRock);
      for(let i=1;i<fps;i++)sim.step(1/fps);
      checkStanding(sim,h);
      for(let i=0;i<fps;i++)sim.step(1/fps,{forward:i<fps*.56?-1:0});
      assert.ok(!s.air&&!s.onRock&&sim.canWalk(s.x,s.y));
    }
  }
});

test('斜坡上的草捆沿弧顶起伏，大树桩的切面保持水平',()=>{
  for(const fps of [20,60,120]){
    const sim=createSim(layout),s=sim.state;
    for(const x of [67,69.35,71.7]){
      place(s,x,89.5,south);
      Object.assign(s,{air:0,onRock:false});
      jump(sim,fps);
      assert.ok(s.onRock&&s.y>91&&Math.abs(s.air-2)<.07);
      const top=sim.ground(s.x,s.y)+s.air;
      for(let i=0;i<fps*.12;i++)sim.step(1/fps,{right:-1});
      assert.ok(s.onRock&&sim.ground(s.x,s.y)+s.air<top-.12);
    }
    place(s,46,39.5,south);
    Object.assign(s,{air:0,onRock:false});
    jump(sim,fps);
    const cut=sim.ground(46,42)+1.87;
    checkStanding(sim,cut-sim.ground(s.x,s.y));
    for(let i=0;i<fps*.12;i++)sim.step(1/fps,{forward:1});
    checkStanding(sim,cut-sim.ground(s.x,s.y));
  }
});

test('斜跳落在圆草捆上时不会被弹回侧面',()=>{
  const sim=createSim(layout),s=sim.state,yaw=10*Math.PI/8;
  Object.assign(s,{x:71.7-3.3*Math.cos(yaw),y:92-3.3*Math.sin(yaw),yaw});
  for(let i=0;i<120;i++){
    const {x,y}=s;
    sim.step(1/120,{jump:i===0,forward:i<80?1:0});
    assert.ok(Math.hypot(s.x-x,s.y-y)<.06);
  }
  assert.ok(s.onRock&&s.air>1.9);
});

test('树干挡跳，砍倒后可站在树桩上，再跳下地',()=>{
  const sim=createSim({trees:[{kind:'birch',x:40,y:40,scale:1}]}),s=sim.state;
  Object.assign(s,{x:37.5,y:40,yaw:0});
  jump(sim,60);
  assert.ok(s.x<39.4&&!s.air);
  s.trees[0].cut=true;
  s.x=37.5;
  jump(sim,60);
  checkStanding(sim,stumpHeight(s.trees[0]));
  jump(sim,60);
  assert.ok(s.x>42&&!s.air&&!s.onRock);
});

test('滑板能落在柴堆上，落地音只触发一次',()=>{
  for(const fps of [20,60,120]){
    const sounds=[],sim=createSim(layout,cue=>sounds.push(cue)),s=sim.state;
    Object.assign(s,{x:28,y:101.625,yaw:south,skateYaw:south,skating:true,skateSpeed:6.5});
    jump(sim,fps,.39);
    checkStanding(sim,1.493);
    assert.ok(s.skating&&!s.trick);
    assert.equal(sounds.filter(c=>c==='land').length,1);
  }
});
