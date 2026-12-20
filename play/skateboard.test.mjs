import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {board,deckHeight} from './fleet.js';
import {shoulderSide} from './carry.js';
import {tricks,trickPicker} from './skate-tricks.js';

const layout=await loadValleyLayout();
const wood=()=>({basePrice:10,kind:'birch'});

test('一轮内每招只出一次，换轮、扛起和放下木头也不会连出同一招',()=>{
  for(const random of [()=>0,()=>.999999,Math.random]){
    const pick=trickPicker(random);
    let last;
    for(const carrying of [false,false,true,true,false]){
      const allowed=tricks.filter(trick=>!carrying||!trick.handsFree);
      const seen=new Set();
      for(let i=0;i<allowed.length;i++){
        const trick=pick(carrying);
        assert.notEqual(trick,last);
        last=trick;seen.add(trick);
      }
      assert.deepEqual(seen,new Set(allowed));
    }
  }
});

test('只在滑板真正起跳时抽招，半空连按、打开地图都不会换招或再起跳',()=>{
  const events=[],{state:s,step}=createSim({trees:[]},(cue,id)=>events.push([cue,id]));
  Object.assign(s,s.skateboard);
  step(.05,{jump:true});
  assert.ok(!s.trick);
  for(let i=0;i<20;i++)step(.05);
  step(.05,{board:true});
  for(const carrying of [false,true]){
    const count=carrying?6:7,seen=new Set();
    s.carrying=carrying?wood():null;
    for(let j=0;j<count;j++){
      events.length=0;
      step(.05,{jump:true});
      const trick=s.trick,phase=s.flip;
      assert.ok(trick&&phase>0);
      seen.add(trick.id);
      step(.05,{map:true});step(.05,{jump:true});step(.05,{map:true});
      assert.equal(s.flip,phase);
      for(let i=0;i<20&&s.air;i++){
        assert.equal(s.trick,trick);
        step(.05,{jump:true});
      }
      assert.deepEqual(events.filter(([key])=>key==='pop'||key==='land'),[['pop',trick.id],['land',trick.id]]);
      assert.ok(!s.trick&&!s.flip&&!s.air);
    }
    assert.equal(seen.size,count);
    assert.equal(seen.has('backflip'),!carrying);
  }
});

test('首趟从木屋空手砍白桦，扛一根木头踩滑板过倒树桥，直接交货',()=>{
  const {state:s,step,ground}=createSim(layout);
  const wait=n=>{while(n--)step(.05)};
  assert.equal(s.truck,null);
  function approach(x,y,reach=.35){
    for(let i=0;i<400;i++){
      const d=Math.hypot(x-s.x,y-s.y);
      if(d<reach)return;
      const turn=Math.atan2(y-s.y,x-s.x)-s.yaw;
      step(.05,{turn:Math.atan2(Math.sin(turn),Math.cos(turn)),forward:Math.min(1,d/.65),run:s.skating});
    }
    assert.fail('无法抵达 '+[x,y]+'，停在 '+[s.x,s.y]);
  }
  assert.equal(s.ride,board.id);
  assert.ok(!('capacity' in s));
  assert.ok(!s.skating&&s.thirdPerson&&!s.driving&&s.target.stage===1);
  const parked={...s.skateboard};
  for(const p of [[27,95],[35.3,87],[35.3,79],[32.11,78.2]])approach(...p);
  step(.05,{turn:Math.atan2(75.98-s.y,32.11-s.x)-s.yaw});
  for(let i=0;i<50;i++){
    if(i===25)wait(62);
    step(.05,{strike:true});wait(5);
  }
  wait(50);
  assert.equal(s.drops.length,1);
  const log=s.drops[0];
  assert.ok(!s.skating&&s.target.stage===2);
  approach(33.5,76);approach(log.x,log.y,1.75);
  step(.05,{wood:true,pitch:-1});wait(15);
  assert.equal(s.carrying,log);
  assert.ok(!s.skating&&!s.driving&&s.thirdPerson&&s.pitch===0);
  assert.equal(s.target.stage,3);
  assert.equal(s.cargo.length,0);
  step(.05,{locate:true});
  assert.deepEqual([s.beacon.x,s.beacon.y],[parked.x,parked.y]);
  assert.ok(s.beacon.board);
  approach(35.3,79);
  approach(parked.x,parked.y,1.4);
  assert.equal(s.boardAction,'上板');
  assert.deepEqual(s.skateboard,parked);
  for(const mounted of [true,false,true]){
    step(1/60,{board:true});
    assert.equal(s.skating,mounted);
    assert.equal(s.carrying,log);
    assert.ok(Math.abs(Math.hypot(log.x-s.x,log.y-s.y)-shoulderSide(log.radius))<.05);
    assert.ok(Math.abs(log.height-ground(s.x,s.y)-(mounted?deckHeight:0)-1.01-log.radius)<.05);
    wait(12);
  }
  assert.ok(s.skating&&s.thirdPerson&&!s.beacon);
  assert.equal(s.boardAction,'下板');
  assert.equal(s.carrying,log);
  assert.ok(Math.hypot(log.x-s.x,log.y-s.y)<.65);
  step(.05,{locate:true});
  assert.deepEqual([s.beacon.x,s.beacon.y],[layout.nodes.T.x,layout.nodes.T.y]);
  // Enter the relocated terminal inside the south post. The right shoulder
  // and the front of the log need more clearance than the board alone.
  const [stationX,stationY]=layout.cable.to;
  const bridge=layout.nodes.M;
  for(const p of [[43,81.1],[stationX-3,stationY+2],[85,72],[120,72],[bridge.x,bridge.y]])approach(...p);
  assert.equal(s.carrying,log);
  assert.equal(s.wading,0);
  assert.equal(s.treeBridge.phase,'open');
  assert.ok(s.skateSpeed>6);
  assert.ok(Math.abs(log.height-ground(s.x,s.y)-deckHeight-1.01-log.radius)<.05);
  assert.ok(Math.abs(Math.hypot(log.x-s.x,log.y-s.y)-shoulderSide(log.radius))<.07);
  for(let i=0;i<50;i++){
    step(1/60,{forward:1,run:true,jump:i===0});
    assert.equal(s.carrying,log);
    assert.ok(Math.hypot(log.x-s.x,log.y-s.y)<.7,'翻板时原木不能被甩开');
    if(i===22)assert.ok(s.flip>.45&&s.flip<.5&&log.height>ground(s.x,s.y)+2.9);
  }
  assert.ok(!s.flip&&!s.air);
  assert.equal(s.crossed,'M');
  for(const p of [[224,72],...layout.edges.FT.path])approach(...p);
  assert.equal(s.carrying,log);
  assert.equal(s.target.stage,4);
  assert.equal(s.tradeAction,'交货');
  step(.05,{trade:true});
  assert.deepEqual([s.coins,s.trips],[10,1]);
  assert.equal(s.axe,0);
  assert.ok(!s.beacon);
  assert.match(s.toast,/剪刀还差 20 金/);
  assert.equal(s.target.stage,1);
  assert.ok(!s.carrying&&s.skating&&s.thirdPerson&&!s.skateSpeed&&!s.drops.length);
  assert.equal(s.truck,null);
});

function ridePastTree(offset,mount=true){
  const events=[],trees=[32,40].map((x,i)=>({x,y:96+i*offset,kind:'birch',scale:1}));
  const {state:s,step,physics}=createSim({trees},name=>events.push(name));
  Object.assign(s,{x:30,y:96,yaw:0});
  physics.fell(s.trees[0]);
  for(let i=0;i<60;i++)step(.05);
  const log=s.drops[0];
  s.x=35;
  step(.05,{wood:true});
  if(mount)step(.05,{board:true});
  for(let i=0;i<14;i++)step(.05);
  assert.equal(s.carrying,log);
  return {s,step,events,log};
}

test('滑行时只有木头端部擦到树也会脱手，保留惯性，落地后能捡回同一根',()=>{
  for(const fps of [20,60,120]){
    const {s,step,events,log}=ridePastTree(.85);
    for(let i=0;i<fps&&s.carrying;i++)step(1/fps,{forward:1,run:true});
    assert.ok(s.skating&&s.skateSpeed>6&&s.x<40&&s.carrying===null);
    assert.match(s.toast,/蹭掉/);
    assert.deepEqual(s.drops,[log]);
    const height=log.height;
    for(let i=0;i<fps*2;i++)step(1/fps);
    assert.ok(log.height<height-.7);
    assert.equal(events.filter(name=>name==='drop').length,1);
    step(1/fps,{wood:true});
    assert.equal(s.carrying,log);
    assert.equal(s.drops.length,0);
  }
});

test('滑板左侧身体擦树、木头刚好避开和步行扛木擦树都不掉木',()=>{
  for(const [offset,mount] of [[-.48,true],[1.3,true],[.85,false]]){
    const {s,step,events,log}=ridePastTree(offset,mount);
    for(let i=0;i<30;i++)step(.05,{forward:1,run:true});
    assert.ok(s.x>41);
    assert.equal(s.carrying,log);
    assert.ok(!events.includes('drop'));
  }
});

test('下板后滑板留在原地，隔远不能召回，携木再上板，回家后重置停车位',()=>{
  const {state:s,step}=createSim(layout);
  const initial={...s.skateboard};
  const move=(n,controls)=>{while(n--)step(.05,controls)};
  step(.05,{board:true});move(4);
  assert.ok(!s.skating&&!s.boardAction&&!s.driving);
  Object.assign(s,{x:33,y:96,yaw:0});
  step(.05,{board:true});move(20,{forward:1});move(10);
  const parked={...s.skateboard};
  assert.ok(s.skating&&parked.x>initial.x+4);
  assert.deepEqual([parked.x,parked.y],[s.x,s.y]);
  const log=s.carrying=wood();
  step(.05,{board:true});
  assert.ok(!s.skating&&s.boardAction==='上板'&&s.carrying===log);
  const {x,y}=s;
  assert.ok(Math.hypot(parked.x-x,parked.y-y)>.5);
  move(22,{forward:-1});
  step(.05,{board:true});move(4);
  assert.ok(!s.skating&&!s.boardAction&&s.carrying===log);
  assert.deepEqual(s.skateboard,parked);
  Object.assign(s,{x,y});
  step(.05,{board:true});
  assert.ok(s.skating&&s.carrying===log);
  assert.deepEqual([s.x,s.y],[parked.x,parked.y]);
  step(.05,{jump:true});
  assert.ok(s.flip>0);
  step(.05,{reset:true});
  assert.deepEqual(s.skateboard,initial);
  assert.ok(!s.skating&&!s.carrying&&!s.air&&!s.flip&&!s.skateSpeed&&!s.boardAction);
});

test('步行时只有普通跳跃，空手上板后可以做花式，半空不能上下板',()=>{
  const {state:s,step}=createSim({trees:[]});
  Object.assign(s,{x:34,y:96});
  for(let i=0;i<22;i++)step(.05,{jump:i===0,board:i===5});
  assert.ok(!s.skating&&!s.flip&&s.boardAction==='上板');
  step(.05,{board:true});
  for(let i=0;i<20;i++){
    step(.05,{jump:i===0||i===6,board:i===5});
    if(i===8)assert.ok(s.flip>.5&&s.flip<.55&&s.air>1.9);
  }
  assert.ok(s.skating&&!s.flip&&!s.air);
  step(.05,{board:true});
  step(.05,{jump:true});
  assert.ok(!s.skating&&!s.flip&&s.air>0);
});

test('隔着树即使足够近也不能直接穿过去上板',()=>{
  const {state:s,step}=createSim({trees:[{x:34,y:96,kind:'birch',scale:1}]});
  Object.assign(s,{x:33,y:96,yaw:0});
  step(.05,{board:true});
  assert.ok(!s.skating&&!s.boardAction);
  assert.equal(s.x,33);
});

test('扛木时每次起跳只出一招，半空再按不会重启，落地前接板，放木后仍能滑行',()=>{
  for(const fps of [20,60,120]){
    const events=[],{state:s,step}=createSim({trees:[]},e=>events.push(e));
    const dt=1/fps,log=wood();
    Object.assign(s,{x:34,y:96,yaw:0,carrying:log});
    step(dt,{board:true});
    for(let i=0;i<fps;i++)step(dt,{forward:1,run:true});
    assert.ok(Math.abs(s.skateSpeed-board.speed)<.01);
    let peak=0,phase=0;
    for(let i=0;i<fps;i++){
      step(dt,{forward:1,run:true,jump:i===0||i===Math.floor(fps*.35)});
      if(s.air>peak)peak=s.air;
      if(s.air){
        assert.ok(s.flip>phase);
        phase=s.flip;
      }
      assert.equal(s.carrying,log);
    }
    assert.ok(peak>1.7&&peak<1.73&&phase>.90);
    assert.ok(!s.flip&&!s.air&&s.skating&&s.thirdPerson);
    step(dt,{camera:true});assert.ok(!s.thirdPerson&&s.skating);
    step(dt,{wood:true});assert.ok(s.skating&&s.drops.includes(log)&&!s.skateSpeed);
    assert.deepEqual(events.filter(e=>e==='pop'||e==='land'),['pop','land']);
  }
});

test('有借车时扛木不自动获得滑板，随身交货不会出售远处的车货',()=>{
  const {state:s,step}=createSim({...layout,loanTruck:true});
  const cargo=wood();
  Object.assign(s,{x:layout.nodes.T.x,y:layout.nodes.T.y,carrying:wood(),cargo:[cargo]});
  step(.05,{jump:true});
  assert.ok(s.air&&!s.skating&&!s.flip&&!s.skateboard);
  step(.05,{trade:true});
  assert.equal(s.coins,10);
  assert.ok(!s.skating&&!s.carrying&&s.cargo[0]===cargo&&!s.tradeAction);
});
