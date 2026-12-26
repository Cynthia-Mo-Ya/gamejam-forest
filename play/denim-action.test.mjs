import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.js';
import {denimPose,turn,cloudRadius,gasCloud,gasLife,touchesGas,crosses,spinStart,spinEnd} from '../packages/gameplay/denim-action.ts';

const layout=await loadValleyLayout();
function encounter(jeans){
  const sim=createSim({...layout,trees:[]}),s=sim.state,b=s.bears[0];
  Object.assign(s,{x:144,y:72,yaw:0,jeans,chase:true,alerted:true});
  Object.assign(b,{x:146.5,y:72,yaw:Math.PI,chasing:true,cooldown:.9,rest:4,last:{x:144,y:72}});
  return {sim,s,b,step:sim.step};
}

test('数字键只调用已解锁的招式，锁定的按键不占冷却',()=>{
  const {state:s,step}=createSim(layout);
  step(.05,{camera:true});
  for(const attack of [2,3,4,5]){
    step(.05,{attack});
    assert.equal(s.repelSkill,0);
    assert.equal(s.denimReady,0);
    assert.equal(s.thirdPerson,false);
  }
  s.owned.I.push(3);
  step(.05,{attack:3});
  assert.equal(s.repelSkill,3);
  assert.equal(s.jeans,0);
  step(.05,{attack:1});
  assert.equal(s.repelSkill,3);
  for(let i=0;i<16;i++)step(.1);
  assert.equal(s.repelSkill,0);
  assert.equal(s.jeans,0);
  step(.05,{attack:1});
  assert.equal(s.repelSkill,1);
});

test('招式随最高裤装等级累计解锁，换回旧款或原皮后仍可逐招施放',()=>{
  for(const [owned,jeans,level] of [[[],4,4],[[4],4,4],[[4],2,4],[[4],0,4],[[3],0,3],[[2],2,2]]){
    const {state:s,step}=createSim(layout);
    s.owned.I=owned;
    s.jeans=jeans;
    for(const attack of [1,2,3,4]){
      step(.02,{attack});
      assert.equal(s.repelSkill,attack<=level?attack:0);
      assert.equal(s.denimReady>0,attack<=level);
      assert.equal(s.jeans,jeans);
      for(let i=0;i<40&&s.denimReady;i++)step(.1);
    }
  }
});

test('扛木时四招都能击中熊，冷却期间不重放，收招后仍能放下同一根原木',()=>{
  for(const attack of [1,2,3,4]){
    const {sim,s,b,step}=encounter(0);
    const log=sim.physics.spawnRemoteLog({x:s.x,y:s.y,height:sim.ground(s.x,s.y)+.25});
    assert.ok(sim.physics.pick(log));
    sim.physics.moveGrip();
    step(.02,{attack:4});
    assert.equal(s.denimReady,0,'扛木不解锁招式');
    s.owned.I=[2,3,4];
    step(.05,{attack});
    assert.equal(s.repelSkill,attack);
    const cooldown=s.denimReady;
    step(.05,{attack:1});
    assert.ok(s.denimReady<cooldown&&s.repelSkill===attack);
    for(let i=0;i<26;i++){
      step(.05);
      assert.equal(s.carrying,log);
      assert.ok(!s.drops.length&&!s.cargo.length);
    }
    assert.equal(b.bumps,1);
    if(attack===4)assert.ok(b.gasFlee>0);
    step(.05,{wood:true});
    assert.equal(s.drops[0],log);
  }
});

test('四招出手就切第三人称，收招当帧恢复第一人称，冷却和残留白烟不占用镜头',()=>{
  for(const attack of [1,2,3,4]){
    const {s,step}=encounter(0);
    s.owned.I=[2,3,4];
    step(.05,{camera:true});
    assert.equal(s.thirdPerson,false);
    step(.05,{attack});
    assert.ok(s.repelTime>0);
    for(let i=0;i<30&&s.repelTime>0;i++){
      assert.equal(s.thirdPerson,true);
      step(.05);
    }
    assert.equal(s.repelTime,0);
    assert.equal(s.thirdPerson,false);
    assert.ok(s.denimReady>0);
    if(attack===4)assert.ok(s.gasLeft>0);
    step(.05,{attack});
    assert.equal(s.thirdPerson,false);
  }
});

test('触屏出招时可以环视，收招后沿当前视线恢复第一人称',()=>{
  const {s,step}=encounter(2);
  step(.05,{camera:true});
  step(.05,{touch:true,attack:true});
  step(.05,{touch:true,look:.6,orbiting:true});
  assert.ok(s.thirdPerson&&Math.abs(s.viewYaw-.6)<1e-6);
  for(let i=0;i<12;i++)step(.1);
  assert.ok(!s.thirdPerson&&s.viewYaw===0&&Math.abs(s.yaw-.6)<1e-6);
});

test('穿搭不决定数字键的命中方式，白烟在动作结束后仍能驱熊',()=>{
  for(const [attack,jeans] of [[1,4],[2,3],[3,0],[4,2]]){
    const {s,b,step}=encounter(jeans);
    s.owned.I=[2,3,4];
    step(.05,{attack});
    assert.equal(s.repelSkill,attack);
    assert.equal(s.jeans,jeans);
    for(let i=0;i<8;i++)step(.05);
    assert.equal(b.bumps,1);
    if(attack===1)assert.ok(b.stun&&b.launchHeight>0);
    if(attack===2)assert.equal(b.denimHit,'clamp');
    if(attack===3)assert.equal(b.denimHit,'spin');
    if(attack===4){
      for(let i=0;i<6;i++)step(.1);
      assert.ok(!s.repelTime&&s.gasLeft>0&&b.gasFlee);
      assert.equal(s.repelSkill,4);
    }
    for(let i=0;i<35;i++)step(.1);
    assert.equal(s.repelSkill,0);
    assert.equal(s.jeans,jeans);
  }
});

test('铁钳先转身伸开，合拢时才夹中。镜头朝向不变，松手后恢复',()=>{
  const {step,s,b}=encounter(2);
  step(.1,{attack:true});step(.1);step(.1);step(.08);
  const open=denimPose(s);
  assert.ok(Math.abs(turn(open.yaw))<.001&&open.reach>.99&&open.pinch<.1);
  assert.equal(b.bumps,0);
  step(.12);
  assert.equal(denimPose(s).pinch,1);
  assert.equal(b.denimHit,'clamp');
  assert.equal(s.yaw,0);
  assert.ok(b.stun>1&&b.denimTime>1);
  for(let i=0;i<17;i++)step(.1);
  assert.equal(b.bumps,1);
  assert.equal(b.denimTime,0);
  assert.equal(s.repelTime,0);
});

test('目标离开时不隔空夹中，施放中途读图不推进技能时钟',()=>{
  const {step,s,b}=encounter(2);
  step(.1,{attack:true});
  const left=s.repelTime;
  step(.1,{map:true});step(.1);step(.1,{map:true});
  assert.equal(s.repelTime,left);
  b.x+=4;
  for(let i=0;i<5;i++)step(.1);
  assert.equal(b.bumps,0);
});

test('旋转一周跨越正负半圈边界，低帧率不漏判，扫过后不重复抛飞',()=>{
  for(let i=0;i<72;i++){
    const yaw=i*Math.PI/36-Math.PI;
    let touched=false;
    for(let t=0;t<1.2;t+=.12)touched||=crosses(t,t+.12,yaw,4.5);
    assert.ok(touched);
  }
  assert.ok(!crosses(0,spinStart-.01,0,2)&&!crosses(spinEnd+.01,1.3,0,2));
  const {step,b}=encounter(3);
  step(.12,{attack:true});step(.12);
  assert.equal(b.bumps,0);
  step(.12);
  assert.ok(b.flight&&b.launchHeight>0&&b.y>72);
  for(let i=0;i<8;i++)step(.12);
  assert.equal(b.bumps,1);
  assert.equal(b.launchHeight,0);
});

test('白烟先喷向目标，扩散前不会碰到侧面或背后的熊，房主同步检查方向',()=>{
  const {sim,s,step,b}=encounter(4);
  step(.1,{attack:4});
  for(let i=0;i<4;i++)step(.1);
  const puff=gasCloud(s);
  assert.ok(b.gasFlee&&puff.radius<.8&&puff.x>s.x+2);
  assert.equal(touchesGas(puff,{x:s.x,y:s.y+2}),false);
  assert.equal(touchesGas(puff,{x:s.x-2,y:s.y}),false);
  const other=s.bears[1];
  Object.assign(other,{visible:true,x:s.x-2,y:s.y,gasFlee:0,resist:0});
  assert.equal(sim.applyRemoteBearRepel(1,4,s),false);
  assert.equal(sim.applyRemoteBearRepel(1,4,{...s,repelYaw:Math.PI}),true);
});

test('白烟跟着豆豆移动，后来进入的熊也会跑开，散尽时不再生效',()=>{
  const {step,s,b}=encounter(4);
  step(.1,{attack:true});
  assert.equal(cloudRadius(s.gasLeft),0);
  assert.equal(denimPose(s).reach,0);
  for(let i=0;i<7;i++)step(.1);
  assert.ok(b.gasFlee&&!b.chasing&&!b.stun&&b.x>148&&b.walking);
  const initial=cloudRadius(s.gasLeft);
  assert.ok(initial>.7&&initial<1.2);
  assert.equal(cloudRadius(gasLife-2.4),6);
  for(let i=0;i<7;i++)step(.1,{forward:1});
  assert.ok(cloudRadius(s.gasLeft)>initial&&cloudRadius(s.gasLeft)<4);
  const other=s.bears[1];
  Object.assign(other,{x:s.x+4,y:72,visible:true,chasing:false,pause:2,retreat:false});
  assert.ok(other.x-144>6);
  const start=other.x;
  step(.05);
  assert.ok(other.x>start&&other.gasFlee&&!other.chasing&&!other.stun);
  for(let i=0;i<20;i++)step(.1);
  assert.equal(s.gasLeft,0);
  assert.equal(cloudRadius(0),0);
  assert.equal(b.bumps,1);
  assert.equal(other.bumps,1);
});

test('客机每只熊只报一次接触，房主按出招玩家的位置处理甩飞',()=>{
  const {sim,step,b}=encounter(3);
  const hits=[];
  sim.setNet({isClient:true,onBearRepel:(i,mode)=>hits.push([i,mode])});
  step(.05,{attack:true});
  for(let i=0;i<30;i++)step(.05);
  assert.deepEqual(hits,[[0,3]]);
  assert.equal(b.bumps,0);
  assert.equal(sim.applyRemoteBearRepel(0,3,{x:160,y:72}),false);
  assert.equal(sim.applyRemoteBearRepel(0,3,{x:149,y:72}),true);
  assert.ok(Math.cos(b.flight.yaw)<0);
});
