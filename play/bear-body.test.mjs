import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.ts';
import {createPursuit} from '../packages/simulation/pursuit.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {bearContact,leanRoom} from '../packages/gameplay/bear-body.ts';
import {viewLean} from './render/actors/arms.ts';
import {bearSize} from '../packages/gameplay/bear-gait.ts';

const map=await loadValleyLayout();
function field(kind='ranger',pose={},player={}){
  const bear=map.bears.find(b=>b.kind===kind);
  const sim=createSim({...map,trees:[],bears:[{...bear,x:77,y:70}]});
  const s=sim.state,b=s.bears[0];
  Object.assign(s,{x:80,y:70,yaw:Math.PI,...player});
  Object.assign(b,{yaw:0,...pose});
  return {s,b,...sim};
}

test('熊头、肩、后胯和尾巴随体型和朝向旋转，侧身留出绕行空间',()=>{
  for(const {kind} of map.bears){
    const {b,canWalk}=field(kind),k=bearSize(kind);
    for(const yaw of [0,.82,Math.PI/2,Math.PI,-1.29]){
      b.yaw=yaw;
      const c=Math.cos(yaw),v=Math.sin(yaw);
      const open=(f,w)=>canWalk(b.x+c*f-v*w,b.y+v*f+c*w);
      assert.ok(!open(1.5*k+.42,0)&&open(1.5*k+.46,0),kind);
      assert.ok(!open(-1.67*k-.42,0)&&open(-1.67*k-.46,0),kind);
      for(const side of [-1,1]){
        assert.ok(!open(.5*k,side*(.8*k+.42))&&open(.5*k,side*(.8*k+.46)),kind);
        assert.ok(!open(-.9*k,side*(.68*k+.42))&&open(-.9*k,side*(.68*k+.46)),kind);
      }
    }
    b.visible=false;
    assert.equal(canWalk(b.x,b.y),true);
  }
});

test('迎面步行、滑板、闪避及跳跃都不能穿过定身熊，贴身后可以直接离开',()=>{
  for(const hz of [20,60,120])for(const action of ['walk','skate','dodge','jump']){
    const {s,b,step,canWalk}=field('heavy',{stun:5});
    if(action==='skate')Object.assign(s,{skating:true,skateYaw:Math.PI,skateSpeed:9});
    for(let i=0;i<hz;i++){
      step(1/hz,{forward:1,run:true,jump:i===0&&action==='jump',dodge:i===0&&action==='dodge'});
      assert.ok(canWalk(s.x,s.y)&&s.x-b.x>2.13,action+' @ '+hz);
    }
    assert.ok(s.x-b.x<2.15);
    const x=s.x;
    s.skating=false;
    step(1/hz,{forward:-1});
    assert.ok(s.x>x&&s.hp===100);
  }
});

test('驱离冷却中的熊不能穿身或挤走玩家，冷却后也不攻击空手玩家',()=>{
  for(const hz of [20,60,120]){
    const {s,b,step,canWalk}=field('ranger',{patrolGoal:{x:85,y:70},hitFlee:1.05});
    for(let i=0;i<hz;i++){
      step(1/hz);
      assert.ok(canWalk(s.x,s.y));
      assert.deepEqual([s.x,s.y,s.hp],[80,70,100]);
      assert.ok(b.x<78.061);
    }
    assert.ok(b.x>78.059);
    for(let i=0;i<hz*.2;i++)step(1/hz);
    assert.ok(!b.chasing&&!s.chase&&s.hp===100);
  }
});

test('滑板在熊的另一侧时，两个落脚点都合法也不能直接穿过熊上板',()=>{
  const {s,b,step,canWalk}=field('river',{stun:2,x:80.8},{y:68.85});
  Object.assign(s.skateboard,{x:80,y:71.15});
  assert.ok(canWalk(s.x,s.y)&&canWalk(s.skateboard.x,s.skateboard.y));
  step(.05,{board:true});
  assert.ok(!s.skating&&!s.boardAction);
  assert.deepEqual([s.x,s.y],[80,68.85]);
  b.x+=4;
  step(.05,{board:true});
  assert.ok(s.skating);
});

test('贴住熊头时第一人称低头和闪避倾身留在熊身外，反方向不受影响',()=>{
  const {s,b}=field('ranger',{x:78.06});
  const reach=viewLean(-1.52,s);
  assert.ok(reach>.35&&reach<.4);
  assert.equal(bearContact(b,s.x-reach,s.y,.05),null);
  const tilt=leanRoom(s,s.yaw,.74,.36);
  assert.ok(tilt>0&&tilt<.12);
  assert.equal(bearContact(b,s.x-.74*tilt,s.y,.36),null);
  s.yaw=0;
  assert.equal(viewLean(-1.52,s),viewLean(-1.52));
  assert.equal(leanRoom(s,s.yaw,.74,.36),1);
});

test('追击急转身和两熊夹击先让熊退让，树挡在身后时保持原朝向',()=>{
  for(const wall of [false,true]){
    const s={x:80,y:70,yaw:0,hp:100,bears:[],trees:[],drops:[]};
    for(const x of [78.7,81.3])s.bears.push({kind:'ranger',x,y:70,yaw:Math.PI/2});
    const p=createPursuit(s,x=>wall&&Math.abs(x-80)>1.4,()=>{},()=>{},()=>false);
    for(const b of s.bears)Object.assign(b,{chasing:true,cooldown:1});
    p.tick(.05);
    for(const b of s.bears){
      assert.equal(bearContact(b,s.x,s.y),null);
      if(wall)assert.equal(b.yaw,Math.PI/2);
      else assert.ok(Math.abs(b.x-80)>=1.94);
    }
    assert.deepEqual([s.x,s.y,s.hp],[80,70,100]);
  }
});

test('前顶擦肩时实体挡住熊但不扣血，正撞、重扑和冲锋在接触处结算',()=>{
  for(const [attack,lateral,hp] of [['bow',.85,100],['bow',.4,77],['bow',0,74],['heavy',0,45],['charge',0,62]]){
    const {s,b,step,canWalk}=field('ranger',{chasing:true,attack,rush:.18},{y:70+lateral});
    for(let i=0;i<10;i++){
      step(.02);
      assert.ok(canWalk(s.x,s.y)&&s.x>b.x);
      assert.ok(!b.stun);
    }
    assert.equal(s.hp,hp);
    assert.ok(b.followThrough>0);
  }
});

test('体型最大的岩背贴到玩家后能停住，攻击冷却期间不会沿玩家身体打转',()=>{
  const {s,b,step}=field('heavy',{chasing:true});
  for(let i=0;i<75;i++)step(1/60);
  assert.equal(s.hp,74);
  assert.equal(b.y,s.y);
  assert.ok(!b.walking&&s.x-b.x>2.13);
});
