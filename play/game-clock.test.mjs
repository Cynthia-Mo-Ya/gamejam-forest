import test from 'node:test';
import assert from 'node:assert/strict';
import {gameClock,tickSeconds} from '../packages/core/game-clock.ts';
import {motionHistory} from './render/motion.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {preloadLayer} from './test-cargo.mjs';
import {loadValleyLayout} from './test-layout.mjs';
import {Object3D} from './vendor/three.module.min.js';

test('高刷帧保留输入，追帧只消费一次按键，暂停和换装后清空余时',()=>{
  let pending=true,steps=0,pressed=0;
  const clock=gameClock(dt=>{
    assert.equal(dt,tickSeconds);
    if(pending){pressed++;pending=false}
    steps++;
  });
  assert.equal(clock.advance(1/120),0);
  assert.equal(pending,true);
  assert.equal(clock.advance(1/20),3);
  assert.equal(pressed,1);
  assert.equal(clock.alpha,.5);
  clock.reset();
  assert.equal(clock.alpha,0);
  assert.equal(clock.advance(8),6);
  assert.equal(clock.advance(NaN),0);
  assert.equal(steps,9);
  const stop=gameClock(()=>false);
  assert.equal(stop.advance(.06),1);
  assert.equal(stop.alpha,0);
});

test('同一车货在 20 到 144 Hz 以及抖动帧序列中重放，驾驶与原木轨迹逐步一致',async()=>{
  const layout={...await loadValleyLayout(),loanTruck:true,bears:[]};
  function replay(rates){
    const sim=createSim(layout,()=>{},()=>.5),s=sim.state;
    const {x,y}=layout.nodes.J;
    Object.assign(s,{x,y,driving:true,yaw:0});
    Object.assign(s.truck,{x,y,ride:3,yaw:0});
    preloadLayer(sim,layout,[-1,1].map(k=>({x:-.42,z:k*.56,radius:.275})));
    const result=[],motion=motionHistory(s);
    const clock=gameClock(dt=>{
      motion.capture();
      const i=result.length;
      sim.step(dt,{forward:i<260?.67:0,right:i>=110&&i<158?.08:0});
      result.push([s.x,s.y,s.truck.yaw,s.cargo.length,sim.physics.saleCargo().length,
        ...s.cargo.flatMap(l=>[l.x,l.y,l.height,...l.rotation])]);
      if(result.length===330)return false;
    });
    for(let i=0;result.length<330;i++){
      clock.advance(1/rates[i%rates.length]);
      motion.frame(clock.alpha);
    }
    return result;
  }
  const baseline=replay([60]);
  assert.equal(baseline[0][3],2);
  assert.ok(baseline.at(-1)[0]>baseline[0][0]+15);
  for(const rates of [[20],[30],[120],[144],[20,60,12,120,30]])assert.deepEqual(replay(rates),baseline);
});

test('插值只作用于画面，跳过瞬移、换车和换装，原木旋转跨过最短弧',()=>{
  const truck={x:12,y:3,yaw:3.1,ride:4};
  const log={x:12,y:3,height:1,rotation:[0,0,0,1]};
  const s={x:12,y:3,yaw:3.1,viewYaw:0,air:0,truck,driving:true,cargo:[log],drops:[],bears:[]};
  const history=motionHistory(s),mesh=new Object3D();
  history.capture();
  truck.x=s.x=12.2;s.yaw=truck.yaw=-3.1;
  log.x=12.2;log.rotation=[0,1,0,0];
  const v=history.frame(.5);
  assert.equal(v.x,12.1);assert.equal(v.truck.x,v.x);
  assert.ok(Math.abs(Math.abs(v.yaw)-Math.PI)<1e-7);
  history.placeLog(log,mesh);
  assert.equal(mesh.position.x,12.1-96);
  assert.ok(Math.abs(mesh.quaternion.y-Math.SQRT1_2)<1e-6);
  assert.equal(s.x,12.2);assert.equal(log.x,12.2);assert.equal(truck.yaw,-3.1);
  s.x=300;
  assert.equal(history.frame(.3),s);
  s.x=12.2;s.driving=false;
  assert.equal(history.frame(.5),s);
  history.reset();
  assert.equal(history.frame(.5),s);
});
