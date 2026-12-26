import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from '../packages/simulation/sim.ts';
import {glove} from '../packages/gameplay/snap.ts';
import {regrowthDelay,occupied} from '../packages/gameplay/regrowth.ts';
import {logPhysics} from '../packages/physics/log-physics.ts';
import {timber} from '../packages/gameplay/harvest.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const bounds={birch:[20,30],oak:[30,40],pine:[40,50],maple:[50,70]};
function setup(trees=[{kind:'birch',x:32,y:84}]){
  const {state:s,step,resetTimber}=createSim({...layout,trees,bears:[]});
  Object.assign(s,{x:30.5,y:84,yaw:0,axe:5});
  const wait=n=>{for(let i=0;i<n;i++)step(.05)};
  return {s,step,wait,resetTimber};
}

test('每棵树在所属树种的分钟区间内独立再生，旧原木仍可捡起',()=>{
  for(const [kind,[lo,hi]] of Object.entries(bounds)){
    assert.equal(regrowthDelay(kind,()=>0),lo*60);
    assert.equal(regrowthDelay(kind,()=>1),hi*60);
    const {s,step,wait}=setup([{kind,x:32,y:84}]);
    const tree=s.trees[0];
    s.axe=glove.level;
    step(.12,{snap:true});step(.12);
    assert.ok(tree.cut&&tree.regrowIn>=lo*60-.12&&tree.regrowIn<=hi*60,kind);
    wait(95);
    const log=s.drops[0];
    assert.ok(!log.falling&&!tree.fall);
    tree.regrowIn=.12;
    wait(2);assert.ok(tree.cut);
    wait(1);
    assert.ok(!tree.cut&&!tree.hits&&!tree.marks.length&&!tree.regrowIn,kind);
    assert.equal(s.drops[0],log);
    Object.assign(s,{x:log.x-1,y:log.y});
    step(.05,{wood:true});
    assert.equal(s.carrying,log);
  }
});

test('普通砍伐、响指和未砍完的树互不影响，读地图与回家都不刷新林地',()=>{
  const {s,step,wait}=setup([{kind:'birch',x:32,y:84},{kind:'oak',x:37,y:84},{kind:'pine',x:60,y:84}]);
  const [first,other,partial]=s.trees;
  partial.hits=7;
  step(.05,{strike:true});wait(90);
  assert.ok(first.cut&&first.regrowIn>1100);
  s.axe=glove.level;step(.12,{snap:true});step(.12);wait(90);
  assert.ok(other.cut&&other.regrowIn>1700);
  const remaining=first.regrowIn;
  step(.05,{map:true});wait(100);step(.05,{map:true});
  step(.05,{reset:true});
  assert.equal(first.regrowIn,remaining);
  first.regrowIn=.07;
  wait(3);
  assert.equal(first.cut,false);
  assert.ok(other.cut&&other.regrowIn>1700);
  assert.equal(partial.hits,7);
  assert.equal(s.drops.length,2);
});

test('树位有人时延后，离开后可二次砍伐；彻底重置会清掉旧树桩的倒计时',()=>{
  const {s,step,wait,resetTimber}=setup();
  const t=s.trees[0];
  step(.05,{strike:true});wait(100);
  const first=s.drops[0];
  t.regrowIn=.06;
  Object.assign(s,{x:t.x,y:t.y,air:.64,vertical:1});
  wait(2);assert.ok(t.cut);
  Object.assign(s,{x:30.5,y:84,air:0,vertical:0});
  wait(24);assert.ok(!t.cut);
  step(.05,{strike:true});wait(95);
  assert.ok(t.cut&&t.regrowIn>1100&&s.drops.length===2&&s.drops[0]===first);
  resetTimber();wait(2);
  assert.ok(!t.cut&&!t.regrowIn&&!s.drops.length);
});

test('最后一根原木被消耗后，空场仍按实际时长再生，重新建立原有树干碰撞',()=>{
  const tree={x:32,y:84,kind:'birch',wood:timber.birch,marks:[],index:0};
  const s={trees:[tree],x:30.5,y:84,yaw:0,air:0,drops:[],cargo:[]};
  const item={tree,ax:tree.x,ay:tree.y,r:.35,dx:0,dy:0};
  const physics=logPhysics(layout,s,()=>[item],()=>{});
  physics.fell(tree);
  const total=tree.regrowIn;
  for(let i=0;i<18;i++)physics.tick(.1,{});
  physics.removeLog(s.drops[0]);
  physics.tick(.05,{});
  assert.ok(!tree.fall&&!s.drops.length);
  // Fast-forward small simulation steps with no dynamic logs left.
  const steps=Math.floor(tree.regrowIn/.1)-1;
  for(let i=0;i<steps;i++)physics.tick(.1,{});
  assert.ok(tree.cut&&tree.regrowIn>0&&tree.regrowIn<.21&&total>=1200);
  for(let i=0;i<3;i++)physics.tick(.1,{});
  assert.ok(!tree.cut&&!tree.hits);
  const second={...tree,x:29.65,index:1};
  s.x=28.15;physics.fell(second);
  for(let i=0;i<48;i++)physics.tick(.1,{});
  const log=s.drops[0];
  assert.ok(log.x<tree.x-1.2,'重新长出的树干挡住从旁边倒下的原木');
});

test('横跨树位的原木会挡住再生，切口靠近树桩时允许生长',()=>{
  const tree={x:0,y:0},s={x:4,y:4},log={x:0,y:.2,radius:.24,axis:{x:1,y:0,z:0}};
  assert.ok(occupied(tree,.35,s,[log]));
  log.x=1.7;
  assert.ok(!occupied(tree,.35,s,[log]));
});
