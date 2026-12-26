import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.js';
import {preload} from './test-cargo.mjs';
import {freight} from '../packages/gameplay/routes.ts';
import {deliveryRun} from '../packages/gameplay/delivery.js';

const layout=await loadValleyLayout();
const step=(sim,count,controls)=>{for(let i=0;i<count;i++)sim.step(.05,controls)};

function vehicle(ride,{loaded=false}={}){
  const sim=createSim({...layout,loanTruck:true}),s=sim.state,start=layout.nodes.N;
  Object.assign(s.truck,{ride,x:start.x,y:start.y,yaw:0,speed:0});
  Object.assign(s,{x:start.x,y:start.y,yaw:0});
  const log=loaded?preload(sim,layout):null;
  Object.assign(s,{x:start.x,y:start.y,yaw:0});
  sim.step(.05,{board:true});
  assert.ok(s.driving,'F 上车');
  return {sim,s,log};
}

for(const ride of [3,4,5,6]){
  test('载具 '+ride+' 空载、静止或背向行驶均不招熊，载木前进才进入追击',()=>{
    const empty=vehicle(ride);
    step(empty.sim,50,{forward:1});
    assert.ok(!empty.s.deliveryChase&&!empty.s.chase,'空载前进');

    const idle=vehicle(ride,{loaded:true});
    step(idle.sim,50,{});
    assert.ok(!idle.s.deliveryChase&&!idle.s.chase,'载木静止');

    const reverse=vehicle(ride,{loaded:true});
    step(reverse.sim,50,{forward:-1});
    assert.ok(!reverse.s.deliveryChase&&!reverse.s.chase,'载木背向');

    const outbound=vehicle(ride,{loaded:true});
    step(outbound.sim,50,{forward:1});
    assert.ok(outbound.s.deliveryChase&&outbound.s.chase,'载木向镇前进');
  });
}

test('送货掉头退回超过六米会结束持续召熊，回头弯朝南仍属于进镇',()=>{
  const roads=freight(layout),calls=[];
  const s={x:126,y:51,driving:true,cargo:[{}],truck:{speed:7},bears:[]};
  const run=deliveryRun(s,roads,{alarm:()=>{calls.push({x:s.x,y:s.y});return true}},()=>{});
  // North route advances eastward. Two samples establish a delivery chase.
  s.x=129;run.tick(.5,126,51);
  s.x=132;run.tick(.5,129,51);
  assert.ok(s.deliveryChase&&calls.length===1);
  // Reversing 6.5 m clears this delivery and further backward movement does
  // not keep asking pursuit to summon a new ranger.
  s.x=125.5;run.tick(.5,132,51);
  assert.ok(!s.deliveryChase);
  const before=calls.length;
  s.x=122;run.tick(.5,125.5,51);
  assert.equal(calls.length,before);

  // The mountain hairpin heads south between x=240, y=84 and y=114. Its
  // signed lane direction must still count as forward progress to the mill.
  const hill={x:240,y:96,driving:true,cargo:[{}],truck:{speed:7},bears:[]};
  const climb=deliveryRun(hill,roads,{alarm:()=>true},()=>{});
  hill.y=97;climb.tick(.5,240,96);
  hill.y=98;climb.tick(.5,240,97);
  assert.ok(hill.deliveryChase,'盘山朝南的回头弯仍在进镇');
});

test('多人进安全区把敲钟交给房间，单机仍当场敲钟一次',()=>{
  const roads={safe:()=>true,towardTown:()=>0};
  const room={x:1,y:1,deliveryChase:true,bears:[],serverWorld:true};
  let sent=0,cued=0;
  const roomRun=deliveryRun(room,roads,{alarm:()=>{}},()=>cued++,()=>sent++);
  room.deliveryChase=true;
  roomRun.tick(.1,1,1);
  assert.equal(sent,1);
  assert.equal(cued,0);
  assert.equal(room.bellTime,0);
  assert.equal(room.deliveryChase,false);
  const solo={x:1,y:1,deliveryChase:true,bears:[]};
  const soloRun=deliveryRun(solo,roads,{alarm:()=>{}},()=>cued++);
  solo.deliveryChase=true;
  soloRun.tick(.1,1,1);
  assert.equal(cued,1);
  assert.equal(solo.bellTime,2.8);
});
