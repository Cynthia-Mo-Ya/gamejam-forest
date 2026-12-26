import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {samplePose} from '../packages/network/player-sync.js';

const layout=await loadValleyLayout();
function clash(attack,trees=[]){
  const sim=createSim({...layout,trees,bears:[layout.bears[0]]});
  const s=sim.state,b=s.bears[0];
  Object.assign(s,{x:80,y:70,yaw:Math.PI});
  Object.assign(b,{x:77.8,y:70,yaw:0,chasing:true,attack,windup:.01,windupTotal:.3});
  return {s,b,step:sim.step};
}

for(const [attack,remaining,distance] of [['bow',74,1.55],['swipe',68,1.85],['charge',62,2.35],['heavy',45,2.85]]){
  test(attack+' 命中后击退豆豆，20、60、120 帧下距离相同，回稳时可再次移动',()=>{
    for(const hz of [20,60,120]){
      const {s,b,step}=clash(attack);
      const dt=1/hz;
      for(let i=0;i<hz&&s.hp===100;i++)step(dt);
      assert.equal(s.hp,remaining);
      const hit=s.bearRecoil;
      assert.ok(hit&&s.x>80&&s.x<80+distance);
      const contact=b.x;
      for(let i=0;i<hz&&hit.duration-hit.left<hit.travel;i++){
        step(dt,{forward:1,run:true});
        if(b.followThrough>0)assert.equal(b.x,contact,'收招时熊要站稳，留出击退距离');
      }
      assert.ok(Math.abs(s.x-80-distance)<1e-5&&s.y===70,attack+' @ '+hz+' '+s.x);
      const end=s.x;
      step(dt,{forward:1});
      assert.ok(s.x<end&&s.bearRecoil);
      for(let i=0;i<hz*.5;i++)step(dt);
      assert.equal(s.bearRecoil,null);
      assert.equal(s.hp,remaining);
    }
  });
}

test('侧面挨掌沿远离熊的方向退开，背后有树挡住重扑，复位后不再滑动',()=>{
  const side=clash('swipe');
  Object.assign(side.b,{x:80,y:67.8,yaw:Math.PI/2});
  for(let i=0;i<6;i++)side.step(.05);
  assert.ok(Math.abs(side.s.y-71.85)<1e-5&&side.s.x===80);
  const {s,step}=clash('heavy',[{x:81.4,y:70,kind:'birch',grove:'A'}]);
  for(let i=0;i<5;i++)step(.1);
  assert.ok(s.hp===45&&s.x>80&&s.x<81&&s.bearRecoil);
  step(.05,{reset:true});
  assert.equal(s.bearRecoil,null);
  const {x,y}=s;
  step(.05);
  assert.deepEqual([s.x,s.y],[x,y]);
});

test('挥空、闪避、保护期和致命一击都不叠加击退动作',()=>{
  for(const mode of ['miss','dodge','invulnerable','defeat']){
    const {s,b,step}=clash('swipe');
    if(mode==='miss')b.yaw=Math.PI;
    else if(mode==='defeat')s.hp=1;
    else s[mode]=.3;
    step(.05);
    assert.equal(s.bearRecoil,null);
    assert.equal(s.hp,mode==='defeat'?0:100);
    assert.equal(!!s.defeat,mode==='defeat');
  }
});

test('队友只插值一次位移，丢包后动作自然结束，原始状态不变',()=>{
  const hit={yaw:0,left:.4,duration:.4,distance:1.55,travel:.18};
  const frames=[{at:0,state:{x:80,bearRecoil:hit}},
    {at:100,state:{x:81.2,bearRecoil:{...hit,left:.3}}}];
  const pose=samplePose(frames,50);
  assert.equal(pose.x,80.6);
  assert.equal(pose.bearRecoil.left,.35);
  assert.equal(samplePose(frames,500).bearRecoil,null);
  assert.equal(hit.left,.4);
});
