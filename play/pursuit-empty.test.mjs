import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from '../packages/simulation/pursuit.js';
import {createSim} from '../packages/simulation/sim.js';
import {loadValleyLayout} from './test-layout.mjs';

const layout=await loadValleyLayout();

test('空手步行、滑板和四种空车从熊身边经过都不引发目击、吼叫或追赶',()=>{
  for(const ride of [0,1,3,4,5,6]){
    const sim=createSim({...layout,trees:[],loanTruck:ride>1,bears:[{...layout.bears[0],x:84,y:74}]});
    const s=sim.state,b=s.bears[0];
    b.pause=5;
    Object.assign(s,{x:80,y:70,yaw:0});
    if(ride){
      Object.assign(s.truck??s.skateboard,{x:80,y:70,yaw:0,ride});
      sim.step(.05,{board:true});
      assert.ok(ride===1?s.skating:s.driving);
    }
    for(let i=0;i<35;i++){
      sim.step(.05,{forward:1});
      assert.ok(!s.chase&&!b.chasing&&!s.deliveryChase&&!s.roars&&!s.alarm,'载具 '+ride);
    }
    assert.ok(s.x>b.x);
    assert.equal(s.hp,100);
  }
});

function encounter(){
  const b={kind:'ranger',name:'巡林熊',x:77,y:70};
  const s={x:80,y:70,yaw:0,hp:100,bears:[b],drops:[],cargo:[],trees:[],roars:0};
  const p=createPursuit(s,()=>false,()=>{},()=>{},()=>false);
  const tick=()=>{p.tick(.05);p.status()};
  return {s,b,p,tick};
}

test('下板步行、空手贴近四只熊或拿着工具站在原地都安全，停车处的木头不算随身载货',()=>{
  for(const bear of layout.bears){
    const sim=createSim({...layout,trees:[],bears:[{...bear,x:77,y:70}]});
    const s=sim.state,b=s.bears[0];
    Object.assign(s,{x:80,y:70,yaw:Math.PI,axe:2});
    Object.assign(b,{pause:6,yaw:0});
    for(let i=0;i<100;i++){
      sim.step(.05);
      assert.ok(!s.chase&&!b.chasing&&!s.roars&&!s.alarm&&!s.windup&&!s.repelPrompt,b.kind);
    }
    assert.equal(s.hp,100);
  }
  const {s,b,tick}=encounter();
  Object.assign(s,{skating:true,truck:{ride:5,x:25,y:80,yaw:0,speed:0},cargo:[{}]});
  for(const skating of [true,false,true]){
    s.skating=skating;
    tick();assert.ok(!s.chase&&!b.howl&&!s.approachTime&&!s.roars);
  }
});

test('近身目击只追随身带木的玩家，步行放木或离开载货车立即收招',()=>{
  for(const mode of ['walk','skate','drive']){
    const {s,b,p,tick}=encounter();
    if(mode==='drive')Object.assign(s,{driving:true,truck:{ride:5,x:80,y:70,yaw:0,speed:0},cargo:[{}]});
    else Object.assign(s,{skating:mode==='skate',carrying:{}});
    tick();
    assert.ok(s.chase&&b.chasing&&s.approachTime>0,mode);
    for(let i=0;i<25&&!b.windup;i++)tick();
    assert.ok(b.windup,mode);
    s.driving=false;s.carrying=null;
    for(let i=0;i<50;i++)tick();
    assert.ok(!s.chase&&!b.chasing&&!b.windup&&!b.rush&&!s.approachTime,mode);
    assert.equal(s.hp,100);
    assert.equal(s.roars,1);
    assert.equal(p.alarm(true),false);
  }
});

test('运木被追时最后一根木头掉落，熊取消正在蓄力的撞车或前顶',()=>{
  for(const driving of [true,false]){
    const {s,b,p,tick}=encounter();
    if(driving)Object.assign(s,{driving,truck:{ride:5,x:80,y:70,yaw:0,speed:8},cargo:[{}]});
    else Object.assign(s,{skating:true,carrying:{}});
    assert.ok(p.alarm(true));
    for(let i=0;i<25&&!b.windup;i++)tick();
    assert.ok(s.chase&&b.windup);
    if(driving)s.cargo.pop();
    else s.carrying=null;
    tick();
    assert.ok(!s.chase&&!b.windup&&!b.rush&&!b.pouncing&&!s.ramShake);
    assert.ok(!p.alarm(true));
    assert.equal(s.hp,100);
  }
});

test('最后一根原木颠起时追逐不中断，离开车身后熊撤离',()=>{
  const {s,p,tick}=encounter();
  const log={x:79,y:70};
  Object.assign(s,{driving:true,truck:{ride:5,x:80,y:70,yaw:0,speed:8},cargo:[log]});
  assert.ok(p.alarm(true));
  tick();
  s.drops.push(s.cargo.pop());
  tick();assert.ok(s.chase);
  s.x=s.truck.x=84;
  tick();assert.ok(!s.chase);
});

test('空手上板不能消除砍树、响指和主动打熊引发的追击',()=>{
  for(const action of ['cut','snap','hit']){
    const {s,b,p,tick}=encounter();
    tick();
    if(action==='hit')assert.ok(p.hitWithTool(b));
    else p.alarm(false,s,action==='snap'?{snap:true,total:4}:{nearby:true});
    s.skating=true;
    tick();
    assert.ok(s.chase&&b.chasing,action);
  }
});
