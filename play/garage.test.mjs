import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {fleet,rides,showroom} from './fleet.js';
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

test('滑板保留给玩家，盘山车行和菜单仅陈列其余四种模型',async()=>{
  const ids=[3,4,5,6];
  assert.deepEqual(showroom(layout).map(d=>d.id),ids);
  assert.deepEqual(fleet.map(v=>v.id),ids);
  assert.deepEqual(Object.keys(vehicleFiles).map(Number),[1,...ids]);
  assert.equal(rides[1].name,'滑板');
  for(const {id,name,price} of Object.values(rides)){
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

test('四款展车随山路地面放置，远离车行时隐藏',async()=>{
  const scene=new Scene(),stands=showroom(layout);
  const assets=Object.fromEntries(await Promise.all(stands.map(async({id})=>[id,await loadModel(id)])));
  const update=displayFleet(scene,assets,stands,null);
  const lot=scene.getObjectByName('Garage_Forecourt');
  assert.equal(lot.children.length,4);
  update(layout.nodes.H);assert.equal(lot.visible,false);
  update(layout.nodes.V);assert.equal(lot.visible,true);
  lot.updateMatrixWorld(true);
  stands.forEach(({x,y,id,offset,length,yaw},i)=>{
    const base=lot.children[i],model=base.children.find(o=>o.name===assets[id].name);
    assert.equal(base.position.x,x-96);
    assert.equal(base.position.z,y-64);
    const floor=new Box3().setFromObject(model,true).min.y;
    assert.ok(Math.abs(floor-elevation(x,y))<.015,'车轮与地面高度 '+id);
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
  const sim=createSim({...layout,loanTruck:true}),s=sim.state;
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
  assert.equal(s.ride,1);
  assert.equal(s.truck.ride,5);
  assert.deepEqual(s.truck,truck);
  assert.deepEqual(s.cargo,[wood()]);
});

test('林场借用的小卡车可手动码放三根原木，按 V 驾驶并在停稳后下车',async()=>{
  const trees=[79.6,75.6,71.6].map(y=>({kind:'birch',x:36.9,y,scale:1}));
  const sim=createSim({...layout,loanTruck:true,trees,bears:[]}),s=sim.state;
  assert.equal(s.ride,1);
  assert.equal(s.truck.ride,5);
  assert.equal(s.capacity,1);
  const cart=vehicleModel({5:await loadModel(5)},5);
  assert.ok(cart.userData.seat.every(Number.isFinite));
  const wait=(n,input={})=>{for(let i=0;i<n;i++)sim.step(.05,input)};
  // Along the west side of all three stumps there's a path to the tailgate.
  function move(x,y,jump=false){
    for(let i=0;i<100;i++){
      const dx=x-s.x,dy=y-s.y,distance=Math.hypot(dx,dy);
      if(distance<.01)return;
      const stride=Math.max(distance,(s.carrying?3.8:5)*.05);
      sim.step(.05,{forward:dx/stride,right:dy/stride,jump:jump&&i===0});
    }
    assert.fail(`走不到 ${x}, ${y}`);
  }
  Object.assign(s,{x:35.4,y:trees[0].y,yaw:0,axe:5});
  for(const [i,t] of trees.entries()){
    if(i){
      sim.step(.05,{turn:-s.yaw});
      move(35.4,84);move(35.4,t.y);
    }
    press(sim,'strike');wait(36);
    const log=s.drops[0];
    move(35.4,t.y+1.4);move(38.38,t.y+1.4);
    press(sim,'wood');wait(12);
    assert.equal(s.carrying,log);
    move(35.4,t.y+1.4);move(35.4,84);
    wait(10);
    assert.equal(s.truck.tailgate,1);
    move(38.36,84,true);wait(14);
    assert.ok(s.onBed&&s.carrying===log);
    // Drop to the right, turn around for the left, then stack the third.
    if(i===1){wait(20,{turn:Math.PI/20});wait(20)}
    press(sim,'board');
    assert.ok(!s.driving&&s.carrying&&s.woodAction==='放下');
    press(sim,'wood');
    assert.equal(s.cargo.length,i);
    assert.equal(s.carrying,null);
    wait(25);
    assert.equal(s.cargo.length,i+1);
    assert.ok(s.cargo.includes(log));
  }
  const [right,left,top]=s.cargo;
  assert.ok(right.y>s.truck.y&&left.y<s.truck.y);
  assert.ok(top.height>right.height+right.radius,'第三根应叠在第一根上方');
  press(sim,'board');
  assert.ok(s.driving);
  assert.equal(s.ride,5);
  assert.equal(s.capacity,3);
  const before=s.x;
  for(let i=0;i<10;i++)sim.step(.1,{forward:1});
  assert.ok(s.x>before+1);
  cart.userData.update(s.truck,.1);
  cart.updateMatrixWorld(true);
  cart.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
  for(let i=0;i<15;i++)sim.step(.1);
  press(sim,'board');
  assert.ok(!s.driving&&sim.canWalk(s.x,s.y));
  assert.equal(s.ride,1);
  assert.equal(s.cargo.length,3);
});
