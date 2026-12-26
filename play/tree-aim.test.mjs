import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {createSim} from '../packages/simulation/sim.ts';
import {createTreeAim} from './render/forest/tree-aim.ts';
import {plantForest} from './render/forest/forest.ts';
import {damageByTool,strokes} from '../packages/gameplay/harvest.ts';

function clearing(coords=[[84,70]],options){
  const events=[];
  const layout={width:192,height:128,trees:coords.map(([x,y])=>({x,y,kind:'birch',scale:1}))};
  const sim=createSim({...layout,...options},name=>events.push(name)),s=sim.state;
  Object.assign(s,{x:80,y:70,yaw:0,axe:2});
  const camera=new T.PerspectiveCamera(70,16/9,.04,620);
  const {trees}=plantForest(new T.Scene(),layout,{},()=>0);
  camera.position.set(-16,1.31,6);
  camera.lookAt(-10,1.31,6);camera.updateMatrixWorld(true);
  const aim=createTreeAim(camera,trees,s);
  const wait=n=>{for(let i=0;i<n;i++)sim.step(.02)};
  return {s,step:sim.step,events,aim,wait,camera};
}

test('准心优先选择对准的树干，近边缘可锁定，背后、远处与空地不锁定',()=>{
  const {s,aim}=clearing([[81,71],[84,70],[79,70],[86,70],[83,70.34]]);
  assert.equal(aim().index,1);
  assert.ok(aim({x:0,y:.19}).y>aim({x:0,y:-.2}).y+.7);
  s.trees[1].cut=true;assert.equal(aim().index,4);
  s.trees[4].cut=true;assert.equal(aim(),null);
  assert.equal(aim({x:-.8,y:0}),null);
});

test('第一人称只瞄准不移动，出手后走近并保留命中点，刃口接触时才扣一次耐久',()=>{
  for(const tool of [2,3,7,4,5,6]){
    const {s,aim,step,events,wait}=clearing([[84,70]],{loanTruck:true});
    s.axe=tool;
    const tree=s.trees[0],hit=aim({x:0,y:.15});
    step(.1,{lock:0});
    assert.equal(s.x,80);assert.equal(s.lockedTree,0);
    const hold={hit,strike:true,holding:true};
    const tick=()=>step(.02,strokes[tool].saw?hold:{});
    step(.02,hold);
    for(let n=0;n<9&&!s.approach;n++)tick();
    assert.ok(s.approach);
    let previous=s.x;
    for(let i=0;i<45&&!s.stroke;i++){
      tick();
      assert.ok(s.x>=previous&&s.x-previous<.101);
      assert.equal(tree.hits,0);
      previous=s.x;
    }
    assert.ok(s.stroke);
    const {duration,contact,reach}=strokes[tool];
    assert.ok(Math.abs(tree.x-s.x-reach-tree.wood.radius)<.05);
    assert.ok(s.pitch>0);
    for(let i=0;i<25&&!tree.hits;i++){
      assert.ok(duration-s.swing<duration*contact);
      tick();
    }
    assert.ok(duration-s.swing>=duration*contact-1e-6);
    assert.equal(tree.marks[0].y,hit.y);
    assert.equal(tree.marks[0].x,hit.x);
    assert.equal(tree.marks[0].z,hit.z);
    wait(45);
    assert.equal(tree.hits,Math.min(50,damageByTool[tool]));
    assert.deepEqual(events.filter(n=>n==='toolWindup'||n==='chop'),['toolWindup','chop']);
    assert.ok(!s.approach&&!s.swing&&!s.stroke);
  }
});

test('树或停放车辆挡路时不穿越，主动操作、切工具、树倒均清除待执行攻击',()=>{
  for(const action of ['truck','tree','change','cut','turn','move','cancel','reset']){
    const {s,step,aim,wait}=clearing(action==='tree'?[[84,70],[82,70]]:[[84,70]],{loanTruck:action==='truck'});
    if(action==='truck')Object.assign(s.truck,{x:82,y:70,yaw:Math.PI/2});
    const hit={...aim(),index:0};
    step(.02,{hit,strike:true});wait(4);
    if(action==='truck'||action==='tree')assert.equal(s.x,80);
    if(action==='change')s.axe=4;
    if(action==='cut')s.trees[0].cut=true;
    step(.02,({turn:{turn:.1},move:{right:1},cancel:{cancel:true},reset:{reset:true}})[action]);
    assert.equal(s.approach,null,action);
    const x=s.x;wait(60);
    assert.equal(s.x,x);
    assert.equal(s.trees[0].hits,0);
  }
});

test('近砍只忽略目标树本身，另一棵树、车身和起手后移入的车辆仍会挡住刃口',()=>{
  for(const blocker of ['tree','truck','late']){
    const {s,step,aim,wait}=clearing(blocker==='tree'?[[81.1,70],[80.71,70]]:[[81.1,70]],{loanTruck:blocker!=='tree'});
    const hit={...aim(),index:0,point:{x:81.1-96-.24,y:1.31,z:6}};
    const park=()=>Object.assign(s.truck,{x:80.55,y:70,yaw:Math.PI/2});
    if(blocker==='truck')park();
    step(.02,{strike:true,hit});
    if(blocker==='late'){assert.ok(s.stroke);park()}
    wait(30);
    assert.equal(s.trees[0].hits,0,blocker);
  }
});

test('驾驶、搬木时不自动向前，单独按住移动键也不会触发靠近',()=>{
  for(const state of [{driving:true},{carrying:{kind:'oak'}}]){
    const {s,step,aim}=clearing([[84,70]],{loanTruck:!!state.driving}),hit=aim();
    Object.assign(s,state);
    step(.02,{hit,strike:true});
    assert.equal(s.approach,null);
  }
  const {s,step,aim}=clearing();
  step(.02,{forward:-1,hit:aim(),strike:true});
  assert.ok(s.x<80&&!s.approach);
});

test('贴树时按原瞄准点出手，不退步，不拉镜头，身后有障碍也能挥砍',()=>{
  for(const tool of [0,1,2,3,7,4,5,6]){
    const {s,step,aim,camera}=clearing([[84,70],[82.45,70]]);
    const tree=s.trees[0];
    s.axe=tool;s.x=tree.x-.71;
    camera.position.x=s.x-96;camera.updateMatrixWorld();
    const hit=aim({x:0,y:.1});
    assert.equal(hit.index,0);
    const start=[s.x,s.y,s.yaw,s.pitch];
    for(let n=0;n<38&&!tree.hits;n++){
      step(.02,{forward:1,hit,lock:0,aimPoint:hit.point,strike:true,holding:true});
      assert.ok(!s.approach&&!s.autoMoving);
      assert.deepEqual([s.x,s.y,s.yaw,s.pitch],start);
    }
    assert.ok(tree.hits>0);
    assert.deepEqual(s.swingPoint,hit.point);
    assert.equal(tree.marks[0].y,hit.y);
  }
});

test('前进途中若已进入工作距离就原地出手，不会反向走回预设站位',()=>{
  const {s,step,aim}=clearing();
  step(.02,{strike:true,hit:aim()});
  assert.ok(s.approach);
  s.x=83.27;
  step(.02);
  assert.equal(s.x,83.27);
  assert.ok(s.swing&&!s.approach&&!s.autoMoving);
});

test('三种锯短按不启动，靠近或起锯时松开立即取消，持续按住只对锁定树连续结算',()=>{
  for(const tool of [3,7,4]){
    const {s,step,aim,wait,events}=clearing([[84,70],[85,70]]);
    const hit=aim(),tree=s.trees[0];
    s.axe=tool;
    const hold=n=>{for(let i=0;i<n;i++)step(.02,{strike:true,holding:true,hit})};
    hold(5);wait(15);
    assert.ok(!s.approach&&!s.stroke&&s.x===80);
    hold(12);assert.ok(s.approach&&s.x>80);
    const x=s.x;wait(20);assert.equal(s.x,x);assert.equal(tree.hits,0);
    for(let n=0;n<55&&!s.stroke;n++)hold(1);
    assert.ok(s.stroke&&!s.stroke.landed);
    wait(20);assert.equal(tree.hits,0);
    events.length=0;
    hold(20);assert.equal(tree.hits,damageByTool[tool]);
    hold(21);assert.equal(tree.hits,Math.min(50,2*damageByTool[tool]));
    assert.equal(events.filter(n=>n==='toolWindup').length,1);
    const damage=tree.hits;
    wait(35);assert.ok(!s.stroke&&!s.swing);assert.equal(tree.hits,damage);
    if(!tree.cut)hold(150);
    assert.ok(tree.cut&&!s.carrying);
    assert.equal(s.trees[1].hits,0);
  }
});

test('贴近后仰视树干，树的底部低于视线也能继续锁定',()=>{
  const {s,camera,aim}=clearing();
  s.x=83.28;
  camera.position.set(s.x-96,1.31,6);
  camera.lookAt(-11.72,2.16,6);camera.updateMatrixWorld();
  const hit=aim();
  assert.equal(hit.index,0);
  assert.ok(hit.point.y>1.5);
});
