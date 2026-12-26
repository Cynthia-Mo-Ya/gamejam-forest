import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from '../packages/simulation/sim.js';
import {collisionMap} from '../packages/physics/collision.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {fleet,rides,showroom} from '../packages/gameplay/fleet.ts';
import {vehicleFiles} from './data/vehicle-assets.mjs';
import {vehicleModel,displayFleet} from './render/vehicle-models.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Scene,Box3} from './vendor/three.module.min.js';
import {surface} from '../packages/gameplay/travel.ts';
import {displayBeds,gates} from '../packages/gameplay/tailgate.ts';

const layout=await loadValleyLayout();
function press(sim,key){
  sim.step(.1,{[key]:true});
  sim.step(.1);
}
async function loadModel(id){
  const file=readFileSync(new URL('../assets/vehicles/'+vehicleFiles[id]+'.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
  return scene;
}

test('滑板为开局坐骑，车行陈列其余四款可购买展品',async()=>{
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

test('四款展车与展厅地坪齐平，后栏放下仍在棚内，远离时隐藏',async()=>{
  const scene=new Scene(),stands=showroom(layout),beds=displayBeds(layout);
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy.garage;
  const assets=Object.fromEntries(await Promise.all(stands.map(async({id})=>[id,await loadModel(id)])));
  const update=displayFleet(scene,assets,stands,null);
  const lot=scene.getObjectByName('Garage_Forecourt');
  assert.equal(lot.children.length,4);
  update(layout.nodes.H);assert.equal(lot.visible,false);
  update(layout.nodes.V);assert.equal(lot.visible,true);
  lot.updateMatrixWorld(true);
  stands.forEach(({x,y,yaw,offset,length,id},i)=>{
    const base=lot.children[i],model=base.children.find(o=>o.name===assets[id].name);
    assert.equal(base.position.x,x-96);
    assert.equal(base.position.z,y-64);
    const bounds=new Box3().setFromObject(model,true);
    assert.ok(Math.abs(bounds.min.y-surface(layout,x,y))<.005,'车轮与地坪高度 '+id);
    assert.equal(base.position.y,beds[id].base,'渲染与跳跃碰撞高度一致 '+id);
    const inside=()=>bounds.min.x+96>x0&&bounds.max.x+96<x1&&bounds.min.z+64>y0&&bounds.max.z+64<y1;
    assert.ok(inside(),'展车在展厅内 '+id);
    const gate=model.getObjectByName('Tailgate');
    if(id<4)return assert.ok(!gate);
    const rear=offset-length/2-1.8;
    const visitor={x:x+rear*Math.cos(yaw),y:y+rear*Math.sin(yaw)};
    update(visitor,.18);
    assert.ok(gate.rotation.z>0&&gate.rotation.z<Math.PI/2);
    update(visitor,.25);
    assert.equal(gate.rotation.z,Math.PI/2);
    bounds.setFromObject(model,true);
    assert.ok(inside(),'后栏放平仍在展厅内 '+id);
    update(layout.nodes.H,.4);
    assert.equal(gate.rotation.z,0);
    assert.equal(assets[id].getObjectByName('Tailgate').rotation.z,0);
  });
});

test('室内四个展位各有可站近的看车位置，所有载具给出可驾驭参数',()=>{
  const sim=createSim(layout),field=collisionMap(layout,sim.state.trees,sim.state);
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy.garage;
  for(const stand of showroom(layout)){
    assert.ok(Number.isFinite(stand.tagX)&&Number.isFinite(stand.tagY),stand.id+' tag');
    assert.ok(field.canStand(stand.tagX,stand.tagY),stand.id+' tag has standing room');
    assert.ok(Math.hypot(stand.tagX-stand.x,stand.tagY-stand.y)<=1.8,stand.id+' tag reachable');
    assert.ok(stand.x>x0&&stand.x<x1&&stand.y>y0&&stand.y<y1,stand.id+' indoors');
  }
  assert.deepEqual(Object.values(rides).map(v=>v.speed),[9,12,10,13,11]);
  for(const ride of fleet){
    assert.ok(ride.speed>0&&ride.launch>0&&ride.turn>0,ride.name+' driving stats');
  }
});

test('四种实车都能扛木跳入、按原姿松手并载货上路',()=>{
  for(const {id,name} of fleet){
    const x=50,y=84,gate=gates[id],rear=gate?gate.x-gate.length:-1.73;
    const trees=[{kind:'birch',scale:1,x:x+rear-5.4,y}];
    const {state:s,step,physics}=createSim({...layout,bears:[],trees,loanTruck:true});
    Object.assign(s.truck,{ride:id,x,y,yaw:0});
    Object.assign(s,{x:x+rear-6.9,y,yaw:0,axe:5});
    const dt=1/60;
    const move=(frames,input={})=>{for(let i=0;i<frames;i++)step(dt,input)};
    step(.05,{strike:true});move(180);
    Object.assign(s,{x:x+rear-3.7,y,pitch:-.15,axe:0});
    step(dt,{wood:true});move(42);
    const log=s.carrying;
    assert.ok(log,name);
    move(69,{forward:1});move(33);
    const target={3:-.44,4:-1.5,5:-.62,6:-6.53}[id];
    for(let i=0;i<90&&s.x-x<target;i++)step(dt,{jump:i===0,forward:1});
    move(51);
    assert.ok(s.onBed&&s.carrying===log,name);
    const pose=[log.x,log.y,log.height,...log.rotation];
    step(0,{wood:true});
    assert.deepEqual([log.x,log.y,log.height,...log.rotation],pose,name);
    assert.ok(!s.cargo.length&&s.drops.includes(log),name);
    move(120);
    assert.deepEqual(physics.saleCargo(),[log],name);
    step(dt,{board:true});move(60);move(35,{forward:.45});
    assert.ok(s.driving&&s.truck.x>x&&s.cargo[0]===log,name);
  }
});

test('林场借用的小卡车可手动码放三根原木，按 F 驾驶并在停稳后下车',async()=>{
  const trees=[79.6,75.6,71.6].map(y=>({kind:'birch',x:36.9,y,scale:1}));
  const sim=createSim({...layout,loanTruck:true,trees,bears:[]}),s=sim.state;
  assert.equal(s.ride,1);
  assert.equal(s.truck.ride,5);
  assert.ok(!("capacity" in s));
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
  assert.ok(!("capacity" in rides[s.ride]));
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
