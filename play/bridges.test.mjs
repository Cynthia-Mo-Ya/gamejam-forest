import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {crossings,onBridge,surface,waterDepth} from './travel.js';
import {freight} from './routes.js';
import {createSim} from './sim.js';
import {collisionMap} from './collision.js';
import {preload} from './test-cargo.mjs';

const layout=await loadValleyLayout();
const {U,M}=crossings(layout);
function trip(ride=5,x=147,y=72,yaw=0){
  const events=[],sim=createSim({...layout,loanTruck:true,bears:[]},e=>events.push(e));
  const s=sim.state;
  Object.assign(s,{driving:true,x,y,yaw});
  Object.assign(s.truck,{ride,x,y,yaw,speed:0});
  const field=collisionMap(sim.layout,s.trees,s);
  return {sim,s,events,field,map:sim.layout};
}

test('北石桥常开，南线并到倒树桥，旧南桥恢复水面且没有隐形车道',()=>{
  const {map,field}=trip();
  assert.deepEqual(Object.keys(crossings(map)),['U','M']);
  assert.equal(U.halfWidth*2,14);
  assert.equal(M.halfWidth*2,5.6);
  assert.equal(map.nodes.S,undefined);
  assert.ok(!map.edges.JS&&!map.edges.SF&&map.edges.JX&&map.edges.XM);
  assert.ok(onBridge(U.x,U.y,map)&&field.canDrive(U.x,U.y,0));
  assert.ok(!onBridge(185,101,map)&&waterDepth(map,185,101)>.8);
  assert.ok(!field.canDrive(185,101,0)&&field.bearBlocked(185,101));
});

for(const east of [false,true])test((east?'东':'西')+'岸首次靠近时巨木落稳才可通过，往返和紧急回家不重播',()=>{
  const {map,sim,s,field,events}=trip(5,east?226:150,72,east?Math.PI:0);
  const other=trip();
  const roads=freight(map);
  assert.equal(s.treeBridge.phase,'standing');
  assert.ok(!field.canStand(M.x-13.15,M.y));
  assert.ok(!roads.crossing(M.y,true));
  assert.ok(!field.canDrive(M.x,M.y,0)&&field.bearBlocked(M.x,M.y));
  assert.ok(!onBridge(M.x,M.y,map)&&surface(map,M.x,M.y)<-.7);
  sim.step(.05);
  for(let i=0;i<30;i++)sim.step(.05);
  assert.equal(s.treeBridge.phase,'falling');
  assert.ok(s.treeBridge.progress>.8&&waterDepth(map,M.x,M.y)>.8);
  assert.ok(!field.canDrive(M.x,M.y,0));
  for(let i=0;i<4;i++)sim.step(.05);
  assert.equal(s.treeBridge.phase,'open');
  assert.ok(roads.crossing(M.y,true)&&field.canDrive(M.x,M.y,0));
  assert.ok(!field.bearBlocked(M.x,M.y)&&field.canStand(M.x-13.15,M.y));
  assert.equal(waterDepth(map,M.x,M.y),0);
  assert.ok(Math.abs(surface(map,M.x,M.y)-.375)<1e-8);
  assert.ok(waterDepth(map,M.x,M.y+3.2)>.8);
  assert.ok(field.drive(58,0)&&field.drive(-58,0));
  sim.step(.05,{reset:true});
  Object.assign(s,{x:166,y:72});
  for(let i=0;i<55;i++)sim.step(.05);
  assert.equal(s.treeBridge.phase,'open');
  assert.deepEqual(events.filter(k=>k.startsWith('trunk')),['trunkSnap','trunkLand']);
  assert.equal(other.s.treeBridge.phase,'standing');
  assert.equal(other.field.canDrive(M.x,M.y,0),false);
});

for(const ride of [3,4,5,6])test('车型 '+ride+' 载木从中路起步，树倒后直接开上树干并回到对岸',()=>{
  const {sim,s,map,events}=trip(ride,136);
  const log=preload(sim,map,ride===3?{x:-.45,z:.56,radius:.24}:{x:ride===4?-1.5:-.7});
  assert.ok(s.cargo.includes(log));
  for(let i=0;i<300&&s.x<207;i++){
    // Counter the slight steering bias of a log on one scooter rack.
    const right=Math.max(-1,Math.min(1,(Math.atan2(M.y-s.y,6)-s.yaw)*4));
    sim.step(.05,{forward:.85,right});
  }
  assert.equal(s.treeBridge.phase,'open');
  assert.equal(s.crossed,'M');
  assert.ok(s.x>206,'车轮不能卡在树根或进水 '+s.x);
  assert.ok(s.cargo.includes(log),'平顺通过后原木仍在车上');
  assert.ok(!events.includes('impact'));
});

test('北石桥保留斜入和倒车，沿北线通过不触发倒树',()=>{
  for(const side of [-1,1]){
    const {field,s,sim}=trip(5,U.x-10,U.y+side*4.7,-side*.16);
    assert.ok(field.drive(22,0)&&s.truck.x>U.x+8);
    sim.step(.05);
    assert.ok(field.drive(-22,0)&&s.truck.x<U.x-8);
    assert.equal(s.treeBridge.phase,'standing');
  }
});
