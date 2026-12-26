import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {decks,displayBeds,gates} from '../packages/gameplay/tailgate.ts';
import {logHalf,shoulderSide} from '../packages/gameplay/carry.ts';

const layout={...await loadValleyLayout(),bears:[],trees:[]};
function fixture(id,wood=false,fps=60){
  const {x,y,yaw,c,v}=displayBeds(layout)[id],deck=decks[id],gate=gates[id];
  const end=gate?gate.x-gate.length:deck.rear;
  const point=(a,b=0)=>({x:x+a*c-b*v,y:y+a*v+b*c});
  const trees=wood?[{kind:'birch',scale:1,...point(end-5.4)}]:[];
  const {state:s,step,ground,canWalk}=createSim({...layout,trees});
  const stand=s.displayBeds[id],dt=1/fps;
  const along=o=>(o.x-x)*c+(o.y-y)*v;
  const side=o=>(o.y-y)*c-(o.x-x)*v;
  function move(seconds,input={}){
    for(let i=0;i<Math.round(seconds*fps);i++)step(dt,input);
  }
  if(wood){
    Object.assign(s,point(end-6.9),{yaw,axe:5});
    step(.05,{strike:true});move(3);
    Object.assign(s,point(end-3.7),{yaw,pitch:-.15,axe:0});
    step(dt,{wood:true});move(.7);
    assert.ok(s.carrying?.axis&&!s.skating);
  }else Object.assign(s,point(end-1.5),{yaw});
  const log=s.carrying;
  move(1.15,{forward:1});move(.55);
  assert.ok(along(s)<end&&!s.onBed&&Math.abs(side(s))<.01,'车尾应有空地，平走不能穿入车斗');
  assert.equal(stand.tailgate,gate?1:0);
  assert.match(s.hint,/空格跳上去/);
  function jump(target){
    for(let i=0;i<fps*1.5&&along(s)<target;i++){
      step(dt,{jump:i===0,forward:1});
      if(log&&id===6&&s.air>1.5)assert.ok(Math.abs(along(log)-along(s))<.25,'半挂后栏不能夹住肩上的木头');
    }
    move(.85);
    assert.ok(s.onBed&&!s.driving&&!s.skating&&canWalk(s.x,s.y));
    assert.equal(s.displayId,id);
    assert.equal(s.vertical,0);
    assert.ok(along(s)>=target-.01);
    assert.equal(s.carrying,log);
    if(log)assert.ok(Math.abs(side(log)-side(s)-shoulderSide(log.radius))<.05);
  }
  function leave(){
    move(2.1,{forward:-1});move(.85);
    assert.ok(!s.onBed&&!s.air&&!s.driving&&!s.displayId);
    assert.equal(stand.tailgate,0);
    assert.equal(s.cargo.length,0,'展车不能给林场车计货');
  }
  const height=()=>ground(s.x,s.y)+s.air-stand.base;
  return {s,stand,gate,deck,along,side,move,jump,leave,height,log};
}

for(const [id,name] of [[3,'电动车'],[4,'三轮车'],[5,'小卡车'],[6,'半挂']]){
  test(name+'展车能从尾部跳上去，站稳、再起跳并走下，不能试驾',()=>{
    const {s,gate,deck,along,side,move,jump,leave,height}=fixture(id);
    jump(gate?gate.x+.65:-.66);
    assert.ok(Math.abs(height()-deck.top)<.001);
    move(.05,{board:true});move(.4);
    assert.ok(!s.driving&&s.onBed);
    move(1/60,{jump:true});move(.25);
    assert.ok(!s.onBed&&height()>deck.top+1);
    move(1);
    assert.ok(s.onBed);
    if(gate){
      move(.5,{right:1});move(.6,{forward:1});
      assert.ok(s.onBed&&side(s)<gate.width-.3&&along(s)<deck.front-.3,'侧栏和前挡都要挡住人');
    }else{
      move(.24,{forward:1});
      assert.ok(s.onBed&&Math.abs(height()-deck.seatTop)<.001,'前座与后座高度不同，车把挡住前进');
    }
    leave();
  });
  test('扛木跳上'+name+'保留同一根木头，松手后按实际落点处理',()=>{
    const {s,gate,deck,along,move,jump,leave,log,stand}=fixture(id,true);
    jump(gate?gate.x+.5:-.66);
    assert.equal(s.target.x,stand.x);
    assert.ok(!s.drops.length&&!s.cargo.length);
    const before=along(log);
    move(1/60,{wood:true});move(1.3);
    assert.ok(!s.carrying&&s.drops.includes(log));
    if(id>=5){
      assert.equal(s.woodAction,'抬起');
      move(1/60,{wood:true});move(.6);
      assert.equal(s.carrying,log,'能在展车里面重新取木调整');
      move(1/60,{wood:true});move(1);
    }
    if(id===3)assert.ok(log.height<stand.base+deck.top,'后座旁边松手，不能自动捆到车上');
    if(gate)assert.ok(Math.abs(along(log)-before)<.25,'开栏时不应自动推木');
    leave();
  });
}

test('半挂和小卡车按各自铰链方向把半截伸出的木头顶回车斗',()=>{
  // At a 55 ms step the toe reaches the semi's gate just before the centre
  // of the feet. Exercise that landing as well as the 20 and 60 FPS cases.
  for(const id of [5,6])for(const fps of [1000/55,20,60]){
    const {s,gate,deck,along,move,jump,leave,log,stand}=fixture(id,true,fps);
    jump(gate.x-.04);
    move(1/fps,{wood:true});move(1.5);
    assert.ok(Math.abs(along(log)-gate.x)<.25);
    assert.equal(stand.tailgate,1);
    leave();
    assert.ok(s.drops.includes(log));
    assert.ok(along(log)-logHalf>=gate.x&&along(log)+logHalf<deck.front);
    assert.ok(Math.abs(log.height-stand.base-deck.top-log.radius)<.05);
  }
});
