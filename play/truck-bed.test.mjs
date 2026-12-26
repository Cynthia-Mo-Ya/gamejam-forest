import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {gates,truckBase,truckPitch,truckDeck} from '../packages/gameplay/tailgate.ts';

const layout={...await loadValleyLayout(),loanTruck:true,trees:[],bears:[]};
const gate=gates[5];
function fixture({x=39,y=84,yaw=0,fps=60}={}){
  const sim=createSim(layout),s=sim.state;
  Object.assign(s.truck,{x,y,yaw});
  const c=Math.cos(yaw),v=Math.sin(yaw);
  const along=()=>(s.x-x)*c+(s.y-y)*v;
  const side=()=>(s.y-y)*c-(s.x-x)*v;
  const start=(a,b=0)=>Object.assign(s,{x:x+a*c-b*v,y:y+a*v+b*c,yaw});
  function move(seconds,controls={}){
    const {jump,...hold}=controls;
    for(let i=0;i<Math.round(seconds*fps);i++)sim.step(1/fps,i?hold:controls);
  }
  start(-4);
  return {s,sim,start,along,side,move};
}

test('从后栏起跳，落在斗底站稳，能再跳、走上后栏、退回地面',()=>{
  for(const options of [{fps:20},{fps:60},{fps:120},{x:45,y:50,yaw:.89}]){
    const {sim,s,along,side,move}=fixture(options);
    move(.7,{forward:1});
    assert.equal(s.truck.tailgate,1);
    assert.ok(along()<gate.x-gate.length,'平走不能穿进后栏');
    move(.63,{jump:true,forward:1});move(.6);
    assert.ok(s.onBed&&!s.driving&&sim.canWalk(s.x,s.y));
    assert.ok(along()>gate.x&&along()<truckDeck.front&&Math.abs(side())<.01);
    assert.equal(s.vertical,0);
    const pitch=truckPitch(layout,s.truck);
    const plane=(sim.ground(s.x,s.y)+s.air-truckBase(layout,s.truck))*Math.cos(pitch)-along()*Math.sin(pitch);
    assert.ok(Math.abs(plane-truckDeck.top)<1e-6,'斜坡上的脚底和车斗应在同一平面');
    const level=s.air;
    move(.3,{jump:true});
    assert.ok(!s.onBed&&s.air>level+1.5);
    move(1.2);
    assert.ok(s.onBed&&Math.abs(s.air-level)<1e-6);
    move((along()-gate.x+.53)/5,{forward:-1});move(.5);
    assert.ok(s.onBed&&along()<gate.x&&along()>gate.x-gate.length);
    move(1.4,{forward:-1});
    assert.ok(!s.onBed&&s.air===0&&s.vertical===0&&s.truck.tailgate===0);
  }
});

test('空手可以越过侧栏，落地后侧栏与驾驶室仍然挡人，F 从车斗进入驾驶',()=>{
  const {sim,s,start,along,side,move}=fixture();
  start(-.62,-2);
  move(.6,{right:1});
  assert.ok(side()<-gate.width&&!s.onBed);
  move(.51,{jump:true,right:1});move(.7);
  assert.ok(s.onBed&&Math.abs(side())<gate.width);
  move(.8,{right:1});move(.8,{forward:1});
  assert.ok(s.onBed&&side()<gate.width-.32&&along()<truckDeck.front-.32);
  move(.6,{forward:-1});move(.3,{forward:1});
  assert.ok(s.onBed);
  sim.step(.02,{board:true});move(.55);
  assert.ok(s.driving&&!s.onBed&&s.truck.tailgate===0&&s.air===0);
  sim.step(.02,{board:true});
  assert.ok(!s.driving&&!s.onBed&&s.air===0&&sim.canWalk(s.x,s.y));
});

test('从车斗回家清除站立高度，不影响地面跳跃',()=>{
  const {sim,s,move}=fixture();
  move(.61,{forward:1,jump:true});move(.45);
  assert.ok(s.onBed);
  sim.step(.016,{reset:true});
  assert.ok(!s.onBed&&s.air===0&&s.vertical===0);
  move(.22,{jump:true});assert.ok(s.air>1);
  move(.9);assert.equal(s.air,0);
});

test('在斗内抬头时原木仍在肩上，右键松手后从原位下落，落稳才算车货',()=>{
  for(const kind of ['birch','pine']){
    const {state:s,step}=createSim({...layout,trees:[{x:32,y:84,kind,scale:1}]});
    const wait=(frames,c={})=>{for(let i=0;i<frames;i++)step(1/60,c)};
    Object.assign(s,{x:30.5,y:84,yaw:0,axe:5});
    for(let n=0;n<4&&!s.trees[0].cut;n++){
      step(1/60,{strike:true});wait(30);
    }
    wait(160);
    const log=s.drops[0];
    s.x=32.75;
    step(1/60,{wood:true});wait(40);wait(68,{forward:1});
    step(1/60,{jump:true,forward:1});wait(46,{forward:1});wait(70);
    assert.ok(s.onBed&&s.carrying===log&&!s.cargo.length);
    const {x,y,height}=log;
    wait(50,{pitch:.03});wait(32);
    assert.ok(Math.abs(log.height-height)<.03&&Math.hypot(log.x-x,log.y-y)<.03,'观察车斗不应移动原木');
    const release=[log.x,log.height,log.y];
    step(0,{wood:true});
    assert.deepEqual([log.x,log.height,log.y],release);
    assert.ok(s.drops.includes(log)&&!s.carrying&&!s.cargo.length);
    wait(110);
    assert.ok(s.cargo.includes(log)&&s.onBed&&log.height<release[1]-.25);
  }
});
