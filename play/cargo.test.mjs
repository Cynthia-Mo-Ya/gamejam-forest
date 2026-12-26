import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {logPhysics} from '../packages/physics/log-physics.ts';
import {woodMass} from '../packages/physics/cargo.ts';
import {truckBase} from '../packages/gameplay/tailgate.ts';
import {crossings} from '../packages/gameplay/travel.ts';
import {preload,preloadLayer} from './test-cargo.mjs';
import {collisionMap} from '../packages/physics/collision.ts';
import {packSelfState,samplePose,actionKey} from '../packages/network/player-sync.ts';

const layout={width:378,height:176};
function fixture(ride=5){
  const truck={x:39,y:84,yaw:0,speed:0,ride,tailgate:0};
  const s={air:0,x:39,y:84,yaw:0,driving:true,truck,cargo:[],drops:[],bears:[]};
  const physics=logPhysics(layout,s,()=>[],()=>{});
  const sim={state:s,physics};
  const tick=seconds=>{for(let i=0;i<60*seconds;i++)physics.tick(1/60,{})};
  return {s,truck,physics,tick,add:o=>preload(sim,layout,o),layer:o=>preloadLayer(sim,layout,o)};
}

test('石桥与倒树两端轮胎高度连续，车轮沿树干平稳前进',()=>{
  const map=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
  for(const p of Object.values(crossings(map)))for(const sign of [-1,1]){
    const x=p.x+sign*p.halfLength,y=p.y;
    assert.ok(Math.abs(truckBase(map,{x:x-.01,y})-truckBase(map,{x:x+.01,y}))<.001);
  }
  const middle=crossings(map).M;
  assert.equal(truckBase(map,middle),truckBase(map,{x:middle.x+1.65,y:middle.y}));
});

test('电动车两侧实体托架，粗木加重，偏载随重新摆放而变',()=>{
  const {truck,physics:p,add}=fixture(3);
  assert.equal(woodMass(.25),21);
  assert.ok(Math.abs(woodMass(.30)/woodMass(.25)-1.44)<1e-6);
  const right=add({x:-.45,z:.56,radius:.275});
  assert.ok(!('integrity' in right));
  assert.equal(p.cargoLoad(),woodMass(.275));assert.ok(truck.bias>.3);
  const left=add({x:-.45,z:-.56,radius:.275});
  assert.equal(p.cargoLoad(),2*woodMass(.275));
  assert.ok(Math.abs(truck.bias)<.15);
  assert.ok(p.pick(right));p.cargoLoad();
  assert.ok(truck.bias<-.3);assert.deepEqual(p.saleCargo(),[left]);
});

test('电动车两侧各放一根粗木或细木，起步转过直角弯并停稳后仍可交货',()=>{
  for(const radius of [.19,.32]){
    const {truck,physics,layer,tick}=fixture(3);
    const logs=layer([-.56,.56].map(z=>({x:-.42,z,radius})));
    assert.equal(physics.saleCargo().length,2);
    const {x,y}=truck;
    // Eight-metre turning radius, accelerating and braking over four seconds.
    for(let i=1;i<=240;i++){
      const angle=Math.PI/4*(1-Math.cos(Math.PI*i/240));
      truck.yaw=angle;
      truck.x=x+8*Math.sin(angle);
      truck.y=y+8*(1-Math.cos(angle));
      physics.tick(1/60);
    }
    tick(1);
    assert.deepEqual(new Set(physics.saleCargo()),new Set(logs));
    assert.ok(logs[0].x>truck.x&&logs[1].x<truck.x);
  }
});

test('20、60、120 帧匀速行驶时原木不随物理步前后跳动，急停仍会惯性前滑',()=>{
  for(const fps of [20,60,120]){
    const {truck,physics,add}=fixture();
    const log=add({});
    let previous=log.x-truck.x;
    for(let i=1;i<=4*fps;i++){
      truck.x+=Math.min(8,4*i/fps)/fps;
      physics.tick(1/fps);
      const offset=log.x-truck.x;
      if(i>2.5*fps)assert.ok(Math.abs(offset-previous)<.002,`${fps} fps, ${offset-previous} m`);
      previous=offset;
    }
    assert.deepEqual(physics.saleCargo(),[log]);
    const x=log.x;
    physics.tick(.05);
    assert.ok(log.x>x+.01);
  }
});

test('三轮和小卡间接承托上层，半挂可以平放三排共十二根',()=>{
  for(const ride of [4,5,6]){
    const {s,physics:p,layer,truck}=fixture(ride);
    const poses=[];
    const xs=ride===6?[-.15,-3.21,-6.29]:[ride===4?-1.5:-.62];
    const zs=ride===6?[-.845,-.277,.277,.845]:ride===4?[-.29,.29]:[-.54,0,.54];
    for(const x of xs)for(const z of zs)poses.push({x,z,radius:.262});
    layer(poses.reverse());
    if(ride!==6)layer((ride===4?[0]:[-.27,.27]).map(z=>({x:xs[0],z,height:.61,radius:.262})));
    const count=({4:3,5:5,6:12})[ride];
    assert.equal(s.cargo.length,count);
    assert.equal(p.saleCargo().length,count);
    p.cargoLoad();
    if(ride!==6)assert.ok(truck.topHeavy>0);
  }
});

test('只有车身或木段链条承托且落稳后才可结算，飞过、落地和已收货物均排除',()=>{
  const {s,physics:p,add,tick}=fixture(5);
  const ground=add({z:1.76});
  assert.ok(s.drops.includes(ground));
  const falling=add({height:2,settle:.05});
  assert.equal(p.saleCargo().length,0);
  tick(2);
  assert.deepEqual(p.saleCargo(),[falling]);
  // Losing track of a load is not a sale. The same body settles back into
  // the cargo list until the delivery explicitly removes it.
  s.cargo=[];tick(.3);
  assert.deepEqual(p.saleCargo(),[falling]);
  p.removeLog(falling);tick(.15);
  assert.equal(p.saleCargo().length,0);assert.ok(!p.pick(falling));
  assert.ok(s.drops.includes(ground));
});

test('实际拍击要够到木头，够不到不耗护架，命中只施力，小浣熊的绑带靠弹力留货',()=>{
  for(const guard of ['none','pet','braced']){
    const {s,truck,physics:p,add,tick}=fixture(3);
    const log=add({x:-.45,z:.56,radius:.262});
    if(guard==='pet')s.pet='Raccoon';
    if(guard==='braced')s.braced=true;
    tick(.3);
    assert.ok(!p.strikeCargo({x:30,y:84},'cargo'));
    if(guard==='braced')assert.ok(s.braced);
    const x=log.x;
    assert.ok(p.strikeCargo({x:36.45,y:84.55},'cargo'));
    assert.equal(s.cargo[0],log);assert.equal(log.x,x);
    assert.equal(p.saleCargo().length,0);
    tick(2.5);
    if(guard==='none'){
      assert.ok(s.drops.includes(log)&&!s.cargo.length);
    }else{
      assert.deepEqual(p.saleCargo(),[log]);
      if(guard==='braced')assert.ok(!s.braced);
      else assert.ok(truck.strap.length>=3);
    }
  }
});

test('小浣熊绑带按车身坐标同步，弯道中平滑跟车，取走原木立即解开',()=>{
  const {s,truck,physics,add,tick}=fixture(6);
  Object.assign(s,{pet:'Raccoon',vertical:0,skateSpeed:0,skateYaw:0});
  const log=add({});
  tick(.3);
  const pack=()=>packSelfState(s,0,false);
  const first=pack();
  assert.equal(first.petPose,null);
  assert.equal(first.strap.length,27);
  const key=actionKey(s);
  const x=truck.strap[4].x;
  truck.strap[4].x+=.2;
  const second=pack();
  const at=(next,ms)=>samplePose([{at:0,state:first},{at:50,state:next}],ms).truck.strap;
  assert.ok(Math.abs(at(second,25)[4].x-x-.1)<.001);
  assert.ok(Math.abs(at({...second,strap:[1]},25)[4].x-x)<.001);
  assert.equal(first.truck.strap,undefined);
  assert.ok(physics.pick(log));
  assert.notEqual(actionKey(s),key);
  assert.equal(pack().strap,null);
  assert.equal(at(pack(),50),undefined);
});

test('熊拖出的路障拦车、留半幅绕行，人可以跳过',()=>{
  const {s,truck}=fixture(6);
  Object.assign(truck,{x:50,y:55});
  s.bearBarriers=[{x:58,y:54,length:4.5,radius:.29,yaw:Math.PI/2}];
  const field=collisionMap({},[],s);
  assert.equal(field.canDrive(56,55,0),false);
  assert.equal(field.canDrive(56,59,0),true);
  s.driving=false;
  assert.equal(field.canStand(58,55),false);
  s.air=.85;
  assert.equal(field.canStand(58,55),true);
});

test('换车复用原木刚体，重复交接或迟到的已售原木都不改变载重',()=>{
  const {physics,s,truck}=fixture(5);
  const pose={x:39,y:84,height:1.4,radius:.24,netId:'load-1',rotation:[0,0,0,1]};
  const log=physics.spawnRemoteLog(pose);
  const retired=physics.spawnRemoteLog({...pose,netId:'sold'});
  const original=physics.getLogBody(log);
  physics.removeLog(retired);
  const entry={log,pose};
  physics.changeTruck({...truck},[entry,entry,{log:retired,pose}]);
  assert.equal(s.cargo.length,1);
  assert.equal(s.cargo[0],log);
  assert.equal(physics.cargoLoad(),woodMass(pose.radius));
  assert.equal(s.drops.length,0);
  assert.equal(physics.getLogBody(log),original);
  assert.equal(physics.getLogBody(retired),null);
  physics.changeTruck({...truck},[entry]);
  assert.equal(physics.getLogBody(log),original);
  assert.equal(s.cargo.length,1);
  assert.equal(s.drops.length,0);
  physics.changeTruck(null,[]);
  assert.equal(s.cargo.length,0);
  assert.equal(s.drops.length,1);
  assert.equal(s.drops[0],log);
});
