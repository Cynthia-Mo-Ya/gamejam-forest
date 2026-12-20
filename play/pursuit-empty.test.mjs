import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from './pursuit.js';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';

const layout=await loadValleyLayout();

test('空车和空手滑板从熊身边经过不引发目击、吼叫或追赶',()=>{
  for(const ride of [1,3,4,5,6]){
    const sim=createSim({...layout,trees:[],loanTruck:ride!==1,bears:[{...layout.bears[0],x:84,y:74}]});
    const s=sim.state,b=s.bears[0];
    b.pause=5;
    Object.assign(s,{x:80,y:70,yaw:0});
    Object.assign(s.truck??s.skateboard,{x:80,y:70,yaw:0,ride});
    sim.step(.05,{board:true});
    assert.ok(ride===1?s.skating:s.driving);
    for(let i=0;i<35;i++){
      sim.step(.05,{forward:1});
      assert.ok(!s.chase&&!b.chasing&&!s.deliveryChase&&!s.roars&&!s.alarm,'载具 '+ride);
    }
    assert.ok(s.x>b.x);
    assert.equal(s.hp,3);
  }
});

function encounter(){
  const b={kind:'ranger',name:'巡林熊',x:77,y:70};
  const s={x:80,y:70,yaw:0,hp:3,bears:[b],drops:[],cargo:[],trees:[],roars:0};
  const p=createPursuit(s,()=>false,()=>{},()=>{},()=>false);
  const tick=()=>{p.tick(.05);p.status()};
  return {s,b,p,tick};
}

test('下板步行仍会被近身目击，重新空手上板停止追击，停车处的木头不算随身载货',()=>{
  const {s,b,tick}=encounter();
  Object.assign(s,{skating:true,truck:{ride:5,x:25,y:80,yaw:0,speed:0},cargo:[{}]});
  tick();assert.ok(!s.chase);
  s.skating=false;
  tick();assert.ok(s.chase&&s.approachTime>0);
  s.skating=true;
  tick();assert.ok(!s.chase&&!b.howl&&!s.approachTime);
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
    assert.equal(s.hp,3);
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
