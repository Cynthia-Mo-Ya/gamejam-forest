import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {crossings,onBridge,surface,waterDepth} from './travel.js';
import {freight} from './routes.js';
import {createSim} from './sim.js';
import {collisionMap} from './collision.js';

const layout=await loadValleyLayout();

test('三桥共享宽度、干燥桥面与可驾驶河道开口',()=>{
  const spans=crossings(layout);
  assert.deepEqual(Object.fromEntries(Object.entries(spans).map(([id,s])=>[id,s.halfWidth*2])),{U:14,M:12,S:16});
  const sim=createSim({...layout,loanTruck:true}),field=collisionMap(layout,sim.state.trees,sim.state);
  for(const [id,span] of Object.entries(spans)){
    assert.ok(onBridge(span.x,span.y,layout),id);
    assert.equal(waterDepth(layout,span.x,span.y),0,id+' deck is dry');
    Object.assign(sim.state.truck,{x:span.x-9,y:span.y,yaw:0});
    assert.ok(field.drive(19,0),id+' admits a car');
    assert.ok(sim.state.truck.x>span.x+8,id+' exits east');
  }
});

test('中木桥捷径保留两侧平顺车辙，北石南钢近乎平整',()=>{
  const {U,M,S}=crossings(layout);
  const bend=(id,y)=>Math.abs(surface(layout,id.x+1.65,y)-2*surface(layout,id.x,y)+surface(layout,id.x-1.65,y));
  assert.ok(bend(M,M.y)>bend(M,M.y+2.4)*3,'timber centre is visibly rougher than its ruts');
  assert.ok(bend(U,U.y)<.001&&bend(S,S.y)<.001,'stone and steel protect a loaded truck');
  const roads=freight(layout);
  assert.equal(roads.crossing(M.y,true),true,'middle shortcut is vehicle route');
});

test('三桥允许小角度斜入与倒车退出，不会被旧吊桥边界卡死',()=>{
  for(const [id,span] of Object.entries(crossings(layout)))for(const side of [-1,1]){
    const sim=createSim({...layout,loanTruck:true}),field=collisionMap(layout,sim.state.trees,sim.state);
    Object.assign(sim.state.truck,{x:span.x-10,y:span.y+side*(span.halfWidth-2.3),yaw:-side*.16});
    assert.ok(field.drive(22,0),id+' angled entry');
    assert.ok(sim.state.truck.x>span.x+8,id+' angled exit');
    assert.ok(field.drive(-22,0),id+' reverse exit');
    assert.ok(sim.state.truck.x<span.x-8,id+' returns west');
  }
});
