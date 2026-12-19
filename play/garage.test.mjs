import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {fleet,showroom} from './fleet.js';
import {vehicleFiles} from './vehicle-assets.mjs';
import {vehicleModel,displayFleet} from './vehicle-models.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';


import {Scene,Box3} from './vendor/three.module.min.js';
import {elevation} from './mountain.js';

const layout=await loadValleyLayout();
const wood=()=>({integrity:100,basePrice:10,kind:'birch'});
function press(sim,key){
  sim.step(.1,{[key]:true});
  sim.step(.1);
}
async function loadModel(id){
  const file=readFileSync(new URL('../assets/vehicles/'+vehicleFiles[id]+'.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
  return scene;
}

test('盘山车行陈列五种模型，价格待定',async()=>{
  const ids=[1,3,4,5,6];
  assert.deepEqual(showroom(layout).map(d=>d.id),ids);
  assert.deepEqual(fleet.map(v=>v.id),ids);
  assert.deepEqual(Object.keys(vehicleFiles).map(Number),ids);
  for(const {id,name,price} of fleet){
    assert.equal(price,undefined,name);
    const model=await loadModel(id);
    let meshes=0;
    model.updateMatrixWorld(true);
    model.traverse(o=>{
      if(o.isMesh)meshes++;
      assert.ok(o.matrixWorld.elements.every(Number.isFinite),name);
    });
    assert.ok(meshes>0,name);
  }
});

test('五款展车随山路地面放置，滑板落在展台上，远离车行时隐藏',async()=>{
  const scene=new Scene(),stands=showroom(layout);
  const assets=Object.fromEntries(await Promise.all(stands.map(async({id})=>[id,await loadModel(id)])));
  const update=displayFleet(scene,assets,stands,null);
  const lot=scene.getObjectByName('Garage_Forecourt');
  assert.equal(lot.children.length,5);
  update(layout.nodes.H);assert.equal(lot.visible,false);
  update(layout.nodes.V);assert.equal(lot.visible,true);
  lot.updateMatrixWorld(true);
  stands.forEach(({x,y,lift=0,id,offset,length,yaw},i)=>{
    const base=lot.children[i],model=base.children.find(o=>o.name===assets[id].name);
    assert.equal(base.position.x,x-96);
    assert.equal(base.position.z,y-64);
    const floor=new Box3().setFromObject(model,true).min.y;
    assert.ok(Math.abs(floor-elevation(x,y)-lift)<.015,'车轮与展示面高度 '+id);
    const gate=model.getObjectByName('Tailgate');
    if(id<4)return assert.ok(!gate);
    const rear=offset-length/2-1.8;
    const visitor={x:x+rear*Math.cos(yaw),y:y+rear*Math.sin(yaw)};
    update(visitor,.18);
    assert.ok(gate.rotation.z>0&&gate.rotation.z<Math.PI/2);
    update(visitor,.25);
    assert.equal(gate.rotation.z,Math.PI/2);
    update(layout.nodes.H,.4);
    assert.equal(gate.rotation.z,0);
    assert.equal(assets[id].getObjectByName('Tailgate').rotation.z,0);
  });
});

test('车行门前 B 查看展车，V 不会上展车，已有金币、小卡车与货物保持不变',()=>{
  const sim=createSim(layout),s=sim.state;
  const truck={...s.truck};
  Object.assign(s,{x:layout.nodes.V.x-1,y:layout.nodes.V.y,yaw:0,coins:60,cargo:[wood()]});
  assert.ok(sim.canWalk(s.x,s.y));
  press(sim,'board');
  assert.ok(!s.driving&&!s.boardAction);
  assert.equal(s.tradeAction,'进店');
  assert.match(s.hint,/展车/);
  press(sim,'trade');
  assert.equal(s.shop,'V');
  assert.equal(s.coins,60);
  assert.equal(s.ride,5);
  assert.deepEqual(s.truck,truck);
  assert.deepEqual(s.cargo,[wood()]);
});

test('林场借用的小卡车可手动码放三根原木，按 V 驾驶并在停稳后下车',async()=>{
  const trees=[79.6,75.6,71.6].map(y=>({kind:'birch',x:36.9,y,scale:1}));
  const sim=createSim({...layout,trees,bears:[]}),s=sim.state;
  assert.equal(s.ride,5);
  assert.equal(s.capacity,3);
  const cart=vehicleModel({5:await loadModel(5)},5);
  assert.ok(cart.userData.seat.every(Number.isFinite));
  const wait=n=>{for(let i=0;i<n;i++)sim.step(.05)};
  for(const [i,t] of trees.entries()){
    Object.assign(s,{x:35.4,y:t.y,yaw:0,pitch:0,axe:5});
    press(sim,'strike');wait(32);
    const log=s.drops[0];
    Object.assign(s,{x:38.38,y:t.y-1.6,yaw:Math.PI/2,pitch:.5});
    press(sim,'wood');wait(15);
    assert.equal(s.carrying,log);
    const angle=Math.atan2(log.axis.z,log.axis.x);
    sim.step(.05,{twist:Math.max(-1,Math.min(1,-angle/(.05*1.65)))});
    const target=82.05+[.51,0,-.51][i];
    while(s.y<target-.01){
      const before=s.y;
      sim.step(.05,{forward:Math.min(1,(target-s.y)/.19)});
      assert.ok(s.y>before);
    }
    wait(15);
    press(sim,'board');
    assert.ok(!s.driving&&s.carrying&&s.woodAction==='松手');
    press(sim,'wood');
    assert.equal(s.cargo.length,i);
    assert.equal(s.carrying,null);
    wait(25);
    assert.equal(s.cargo.length,i+1);
    assert.ok(s.cargo.includes(log));
  }
  press(sim,'board');
  assert.ok(s.driving);
  const before=s.x;
  for(let i=0;i<10;i++)sim.step(.1,{forward:1});
  assert.ok(s.x>before+1);
  cart.userData.update(s.truck,.1);
  cart.updateMatrixWorld(true);
  cart.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
  for(let i=0;i<15;i++)sim.step(.1);
  press(sim,'board');
  assert.ok(!s.driving&&sim.canWalk(s.x,s.y));
  assert.equal(s.cargo.length,3);
});
