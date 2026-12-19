import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {board,deckHeight} from './fleet.js';
import {shoulderSide} from './carry.js';

const layout=await loadValleyLayout();
const wood=()=>({integrity:100,basePrice:10,kind:'birch'});

test('首趟从木屋空手砍白桦，扛一根木头踩滑板过中吊桥，直接交货',()=>{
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
  assert.equal(s.capacity,1);
  assert.ok(s.skating&&s.thirdPerson&&!s.driving&&s.target.stage===1);
  for(const p of [[27,95],[35.3,87],[35.3,79],[32.11,78.2]])approach(...p);
  step(.05,{turn:Math.atan2(75.98-s.y,32.11-s.x)-s.yaw});
  for(let i=0;i<50;i++){
    if(i===25)wait(62);
    step(.05,{strike:true});wait(5);
  }
  wait(50);
  assert.equal(s.drops.length,1);
  const log=s.drops[0];
  assert.ok(s.skating&&s.target.stage===2);
  approach(33.5,76);approach(log.x,log.y,1.75);
  step(.05,{wood:true,pitch:-1});wait(15);
  assert.equal(s.carrying,log);
  assert.ok(s.skating&&!s.driving&&s.thirdPerson&&s.pitch===0);
  assert.equal(s.target.stage,3);
  assert.equal(s.cargo.length,0);
  step(.05,{locate:true});
  assert.deepEqual([s.beacon.x,s.beacon.y],[layout.nodes.T.x,layout.nodes.T.y]);
  for(const p of [[43,79.7],[76,80],[85,72],[120,72],[188,72]])approach(...p);
  assert.equal(s.wading,0);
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
  for(const p of [[224,72],...layout.edges.FT.path])approach(...p);
  assert.equal(s.carrying,log);
  assert.equal(s.target.stage,4);
  assert.equal(s.tradeAction,'交货');
  step(.05,{trade:true});
  assert.deepEqual([s.coins,s.tickets,s.trips],[10,1,1]);
  assert.ok(!s.carrying&&s.skating&&s.thirdPerson&&!s.skateSpeed&&!s.drops.length);
  assert.equal(s.truck,null);
});

// In loan-truck mode the board is stowed when the log is released.
test('一次跳跃只翻一次，半空再按不会重启，落地前接板，普通跳跃不翻板',()=>{
  for(const fps of [20,60,120]){
    const events=[],{state:s,step}=createSim({trees:[],loanTruck:true},e=>events.push(e));
    const dt=1/fps,log=wood();
    Object.assign(s,{x:60,y:60,yaw:0,carrying:log});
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
    assert.equal(s.flip,0);
    assert.equal(s.air,0);
    assert.ok(s.skating&&s.thirdPerson);
    step(dt,{camera:true});assert.ok(!s.thirdPerson&&s.skating);
    step(dt,{drop:true});assert.ok(!s.skating&&s.drops.includes(log)&&!s.skateSpeed);
    step(dt,{jump:true});assert.ok(s.air>0&&!s.flip);
    assert.deepEqual(events.filter(e=>e==='pop'||e==='land'),['pop','land']);
  }
});

test('半空放木或回家立即收板，随身交货不会出售停在林口的车货',()=>{
  for(const action of ['reset','drop','wood']){
    const {state:s,step}=createSim({...layout,loanTruck:true});
    Object.assign(s,{carrying:wood(),x:90,y:72});
    step(.05,{jump:true,forward:1});
    assert.ok(s.flip>0);
    step(.05,{[action]:true});
    assert.ok(!s.carrying&&!s.skating&&!s.flip&&!s.skateSpeed);
  }
  const {state:s,step}=createSim({...layout,loanTruck:true});
  const cargo=wood();
  Object.assign(s,{x:layout.nodes.T.x,y:layout.nodes.T.y,carrying:wood(),cargo:[cargo]});
  step(.05,{trade:true});
  assert.equal(s.coins,10);
  assert.ok(!s.skating&&!s.carrying&&s.cargo[0]===cargo&&!s.tradeAction);
});
