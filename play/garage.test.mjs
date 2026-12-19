import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {fleet,showroom} from './fleet.js';
import {vehicleFiles} from './vehicle-assets.mjs';
import {vehicleModel,placeCargo,displayFleet} from './vehicle-models.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {cutLog} from './timber.js';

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
  stands.forEach(({x,y,lift=0,id},i)=>{
    const base=lot.children[i],model=base.children.find(o=>o.name===assets[id].name);
    assert.equal(base.position.x,x-96);
    assert.equal(base.position.z,y-64);
    const floor=new Box3().setFromObject(model,true).min.y;
    assert.ok(Math.abs(floor-elevation(x,y)-lift)<.015,'车轮与展示面高度 '+id);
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

test('林场借用的小卡车可用 E 装三根木材，按 V 驾驶并在停稳后下车',async()=>{
  const sim=createSim(layout),s=sim.state;
  assert.equal(s.ride,5);
  assert.equal(s.capacity,3);
  const cart=vehicleModel({5:await loadModel(5)},5);
  assert.ok(cart.userData.seat.every(Number.isFinite));
  Object.assign(s,{x:s.truck.x,y:s.truck.y-1.65,carrying:wood()});
  assert.ok(sim.canWalk(s.x,s.y));
  press(sim,'board');
  assert.ok(!s.driving&&s.carrying&&s.woodAction==='装车');
  for(let i=0;i<s.capacity;i++){
    s.carrying=wood();
    press(sim,'wood');
    assert.equal(s.cargo.length,i+1);
    assert.equal(s.carrying,null);
    const o=cutLog('birch');
    cart.add(o);
    placeCargo(o,cart,5,i);
  }
  press(sim,'board');
  assert.ok(s.driving);
  const before=s.x;
  for(let i=0;i<10;i++)sim.step(.1,{forward:1});
  assert.ok(s.x>before+1);
  cart.userData.update(s.truck,.1,s.cargo.length);
  cart.updateMatrixWorld(true);
  cart.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
  for(let i=0;i<15;i++)sim.step(.1);
  press(sim,'board');
  assert.ok(!s.driving&&sim.canWalk(s.x,s.y));
  assert.equal(s.cargo.length,3);
});
