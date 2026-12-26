// Exercise exactly the raw binary and glue that the static game ships.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as R from './vendor/rapier.min.js';
import {AABB,Body,Box,Vec3,Quaternion,RaycastResult,Cylinder} from '../packages/physics/bodies.ts';
import {World as CannonWorld} from '../tests/reference/cannon-es.min.js';
import {rapierWorld} from '../packages/physics/rapier-world.ts';
import {logPhysics} from '../packages/physics/log-physics.ts';
import {surface} from '../packages/gameplay/travel.ts';
import {truckBase} from '../packages/gameplay/tailgate.ts';
import {loadValleyLayout} from './test-layout.mjs';

await R.init(await readFile(new URL('./vendor/rapier.wasm',import.meta.url)));
const World=rapierWorld(R);
const layout=await loadValleyLayout();

test('交付的 Rapier 接手远端原木，换主后恢复重力、碰撞、休眠和拾取，重置时释放 WASM 世界',()=>{
  assert.equal(R.version(),'0.21.0');
  const s={trees:[],drops:[],cargo:[],bears:[],x:41,y:88,yaw:0,air:0};
  const physics=logPhysics(layout,s,()=>[],()=>{},World);
  const step=n=>{while(n-->0)physics.tick(1/60,{})};
  for(let pass=0;pass<3;pass++){
    const log=physics.spawnRemoteLog({netId:'test',x:40,y:85,height:4,radius:.24,kinematic:true});
    const body=physics.getLogBody(log),world=body.world;
    assert.ok(world instanceof World);
    const parts=world.owners.size;
    step(20);
    assert.equal(log.height,4);
    physics.setLogPose(log,{x:40,y:85,height:3},false);
    step(12);
    assert.equal(body.type,Body.DYNAMIC);
    assert.ok(log.height<2.9&&log.height>2);
    step(210);
    const expected=surface(layout,40,85)+log.radius;
    assert.ok(Math.abs(log.height-expected)<.025);
    assert.equal(body.sleepState,Body.SLEEPING);
    assert.ok(physics.pick(log));
    physics.moveGrip({x:40,y:2,z:85});
    physics.release();
    step(5);
    assert.ok(log.height>1&&body.sleepState===Body.AWAKE);
    physics.removeLog(log);
    assert.equal(world.owners.size,parts-1);
    assert.ok(!world.entries.has(body));
    physics.reset();
    assert.equal(world.raw,null);
    assert.equal(world.owners.size+world.moving.size+world.entries.size,0);
  }
});

test('北线石桥出口和山路接缝没有高度台阶，车轮不会把空中木桥缓存成地面',()=>{
  for(const y of [31,39,49,72,105,129]){
    for(const seam of [216,218,220]){
      for(const h of [x=>surface(layout,x,y),x=>truckBase(layout,{x,y})]){
        assert.ok(Math.abs(h(seam+.001)-h(seam-.001))<.002);
      }
    }
  }
  const xy=layout.nodes.M;
  const map={...layout,treeBridge:{phase:'standing'}};
  const closed=truckBase(map,xy);
  map.treeBridge.phase='open';
  assert.ok(truckBase(map,xy)>closed+1);
});

test('持续推力不会叠加，松手后只清一次力和扭矩，空闲步不再跨 WASM 重置',t=>{
  const s={trees:[],drops:[],cargo:[],bears:[],x:41,y:88,yaw:0,air:0};
  const physics=logPhysics(layout,s,()=>[],()=>{},World);
  t.after(()=>physics.reset());
  const log=physics.spawnRemoteLog({netId:'force',x:40,y:85,height:5,radius:.24});
  const body=physics.getLogBody(log),world=body.world;
  const {rb}=world.entries.get(body);
  const force=t.mock.method(rb,'resetForces'),torque=t.mock.method(rb,'resetTorques');
  function step(x,z){
    body.force.set(x,0,0);
    body.torque.set(0,0,z);
    world.step(1/60);
    assert.equal(rb.userForce().x,x);
    assert.equal(rb.userTorque().z,z);
    assert.ok(body.force.isZero()&&body.torque.isZero());
  }
  step(0,0);step(4,3);step(4,0);step(0,0);step(0,0);step(0,0);
  assert.equal(force.mock.callCount(),2);
  assert.equal(torque.mock.callCount(),1);
});

test('速度只在外部改变和换主时回写，保留初始冲量、自由落体与角速度',t=>{
  const world=new World({gravity:new Vec3(0,-9.81,0)});
  t.after(()=>world.dispose());
  // Zero drag so the kinematic interval must preserve velocity exactly.
  const body=new Body({mass:1,shape:new Box(new Vec3(.2,.2,.2)),allowSleep:false,
    linearDamping:0,angularDamping:0});
  body.wood={};
  body.velocity.x=3;
  body.angularVelocity.z=1;
  world.addBody(body);
  const {rb}=world.entries.get(body);
  const linear=t.mock.method(rb,'setLinvel'),angular=t.mock.method(rb,'setAngvel');
  const counts=()=>[linear.mock.callCount(),angular.mock.callCount()];
  const tick=()=>world.step(1/90);
  for(let i=0;i<30;i++)tick();
  assert.deepEqual(counts(),[1,1]);
  assert.ok(body.position.x>.98&&body.velocity.y<-3&&body.angularVelocity.z>.98);
  body.velocity.set(4,0,0);
  tick();
  assert.deepEqual(counts(),[2,1]);
  assert.ok(body.velocity.x>3.99&&body.velocity.y<0);
  body.angularVelocity.setZero();
  tick();
  assert.deepEqual(counts(),[2,2]);
  assert.ok(body.angularVelocity.isZero());
  const y=body.velocity.y;
  body.type=Body.KINEMATIC;
  tick();tick();
  assert.deepEqual(counts(),[3,3]);
  assert.equal(body.velocity.y,y);
  body.type=Body.DYNAMIC;
  tick();
  assert.deepEqual(counts(),[4,4]);
  assert.ok(body.velocity.y<y);
});

test('原木接触不重复计数，法线每步更新，分离后清空，静置再唤醒仍可施加速度',t=>{
  const world=new World({gravity:new Vec3()});
  t.after(()=>world.dispose());
  function wood(x){
    const body=new Body({mass:1,shape:new Box(new Vec3(.5,.5,.5)),position:new Vec3(x,0,0),
      sleepTimeLimit:.1,sleepSpeedLimit:.1});
    body.wood={};
    world.addBody(body);
    return body;
  }
  const a=wood(0),b=wood(.999);
  const tick=()=>world.step(1/90);
  tick();
  assert.equal(world.contacts.length,1);
  const [pair]=world.contacts,normal=pair.ni;
  assert.ok((pair.bj.position.x-pair.bi.position.x)*pair.ni.x>.95);
  a.position.set(0,0,0);
  b.position.set(0,.999,0);
  tick();
  assert.equal(world.contacts.length,1);
  assert.equal(world.contacts[0],pair);
  assert.equal(pair.ni,normal);
  assert.ok((pair.bj.position.y-pair.bi.position.y)*pair.ni.y>.95);
  world.removeBody(b);
  for(let i=0;i<20;i++)tick();
  assert.deepEqual(world.contacts,[]);
  const {rb}=world.entries.get(a);
  assert.ok(rb.isSleeping());
  a.wakeUp();
  a.velocity.z=2;
  tick();
  assert.ok(!rb.isSleeping()&&a.velocity.z>1.99&&a.position.z>.02);
});

test('Rapier 世界不创建备用求解器，抛掷预览复用未注册形状，换木或销毁只释放一次',t=>{
  const world=new World({gravity:new Vec3(0,-9.81,0)});
  t.after(()=>world.dispose());
  assert.ok(!(world instanceof CannonWorld));
  assert.equal(world.solver,undefined);
  const b=new Body({mass:1,shape:new Box(new Vec3(1,.2,.2))});
  const wall=new Body({shape:new Box(new Vec3(.5,1,1)),position:new Vec3(2,0,0)});
  world.addBody(b);world.addBody(wall);world.addBody(b);
  assert.equal(world.entries.size,2);
  const probe={position:new Vec3(0,0,0)};
  const release=[];
  for(let i=0;i<2;i++){
    if(i)world.addBody(b);
    const test=world.flightTest(b,probe);
    probe.position.x=0;
    assert.equal(test(wall),false);
    probe.position.x=.55;
    assert.equal(test(wall),true);
    const {preview}=world.entries.get(b);
    const {shape,position,turn}=preview;
    for(const value of [shape,position,turn])release.push(t.mock.method(value,'free'));
    assert.ok(world.flightTest(b,probe)(wall));
    assert.equal(preview.shape,shape);
    assert.equal(preview.position,position);
    assert.equal(world.raw.colliders.len(),2);
    assert.equal(world.time,0);
    assert.deepEqual(b.position,new Vec3());
    if(i)world.dispose();
    else world.removeBody(b);
    assert.equal(b.world,null);
    assert.ok(release.every(item=>item.mock.callCount()===1));
  }
  world.dispose();
  assert.ok(release.every(item=>item.mock.callCount()===1));
  assert.equal(wall.world,null);
});

test('投影和拍击射线使用本步刚更新的车辆和车门位姿，预览不改变真实刚体',t=>{
  const world=new World({gravity:new Vec3(0,-9.81,0)});
  t.after(()=>world.dispose());
  const held=new Body({mass:1,shape:new Box(new Vec3(.1,.1,.1)),position:new Vec3(0,4,0)});
  const truck=new Body({type:Body.KINEMATIC,position:new Vec3(3,1,0)});
  truck.addShape(new Box(new Vec3(1,.2,.2)),new Vec3(0,0,0));
  world.addBody(held);world.addBody(truck);
  const probe={position:new Vec3(3,1,0)},hit=new RaycastResult();
  const check=(x,z)=>{
    probe.position.set(x,1,z);
    assert.ok(world.flightTest(held,probe)(truck));
    const from=new Vec3(x,4,z);
    assert.ok(world.raycastClosest(from,probe.position,{collisionFilterMask:1},hit));
    assert.equal(hit.body,truck);
    assert.ok(Math.abs(hit.distance-2.8)<1e-4);
  };
  check(3,0);
  truck.position.z=8;
  truck.shapeOffsets[0].x=2;
  truck.shapeOrientations[0].setFromAxisAngle(new Vec3(0,1,0),Math.PI/2);
  truck.aabbNeedsUpdate=true;
  check(5,8.8);
  const {rb}=world.entries.get(truck);
  assert.equal(rb.translation().z,0);
  assert.equal(world.time,0);
});

test('Rapier 空间查询立即接纳和移除地块，复合形状只返回一次，移动件按当前姿态筛选',t=>{
  const world=new World({gravity:new Vec3()});
  t.after(()=>world.dispose());
  const box=()=>new Box(new Vec3(.4,.4,.4));
  const a=new Body({shape:box()}),b=new Body({shape:box(),position:new Vec3(35,0,0)});
  a.addShape(box(),new Vec3(.25,0,0));
  const gate=new Body({type:Body.KINEMATIC,shape:box(),position:new Vec3(24,0,0)});
  const near=()=>{
    const found=[];
    world.nearby(new AABB({lowerBound:new Vec3(-1,-1,-1),upperBound:new Vec3(1,1,1)}),found);
    return found;
  };
  world.addBody(a);world.addBody(b);world.addBody(gate);
  assert.deepEqual(near(),[a]);
  world.step(1/90);
  assert.deepEqual(near(),[a]);
  world.removeBody(a);
  assert.deepEqual(near(),[]);
  const c=new Body({shape:box()});
  world.addBody(c);
  assert.deepEqual(near(),[c]);
  world.removeBody(c);
  gate.position.setZero();gate.aabbNeedsUpdate=true;
  assert.deepEqual(near(),[gate]);
  world.step(1/90);
  gate.position.x=4;gate.aabbNeedsUpdate=true;
  assert.deepEqual(near(),[]);
});

test('静态墙、树和斜原木只保留固定碰撞体，边界、射线距离及移除行为与原刚体一致',()=>{
  const q=new Quaternion().setFromAxisAngle(new Vec3(0,1,0),.426)
    .mult(new Quaternion().setFromAxisAngle(new Vec3(1,0,0),-.784));
  const position=new Vec3(2.7,-.23,-1);
  const options=[{box:new Vec3(1.62,1.15,.06)},{radius:.278,height:6.3,sides:10},
    {radius:.42,height:3.06,sides:24}];
  function cast(body){
    const world=new World({gravity:new Vec3()});
    const result=[];
    try{
      world.addBody(body);
      assert.equal(world.raw.bodies.len(),body instanceof Body?1:0);
      assert.equal(world.raw.colliders.len(),1);
      for(const index of [0,1]){
        if(index)world.step(1/90);
        const from=position.vadd(new Vec3(3,1,4));
        const to=position.vsub(new Vec3(1,1/3,4/3));
        const ray=new RaycastResult();
        assert.ok(world.raycastClosest(from,to,{collisionFilterMask:1},ray));
        assert.equal(ray.body,body);
        result.push(ray.distance);
      }
      world.removeBody(body);
      assert.equal(world.raw.colliders.len(),0);
      const near=[];
      world.nearby(body.aabb,near);
      assert.deepEqual(near,[]);
      return result;
    }finally{world.dispose()}
  }
  for(const option of options){
    const spec={...option,position,quaternion:q};
    const shape=spec.box?new Box(spec.box):new Cylinder(spec.radius,spec.radius,spec.height,spec.sides);
    const old=new Body({shape,position,quaternion:q});
    const fixed=World.obstacle(spec);
    assert.ok(!(fixed instanceof Body));
    assert.deepEqual(cast(fixed),cast(old));
    assert.deepEqual(fixed.aabb,old.aabb);
  }
});

test('独立静态碰撞体能支撑原木并返回接触法线，移除后释放上方的木材',t=>{
  const world=new World({gravity:new Vec3(0,-9.81,0)});
  t.after(()=>world.dispose());
  const floor=World.obstacle({position:new Vec3(1,.25,2),box:new Vec3(2,.25,2)});
  const log=new Body({mass:1,position:new Vec3(1,1.1,2),shape:new Box(new Vec3(.75,.2,.2)),allowSleep:false});
  log.wood={};
  world.addBody(floor);
  world.addBody(log);
  for(let i=0;i<90;i++)world.step(1/90);
  assert.ok(Math.abs(log.position.y-.7)<.02);
  assert.ok(world.contacts.some(({bi,bj,ni})=>
    bi===floor&&bj===log&&ni.y>.99||bi===log&&bj===floor&&ni.y<-.99));
  world.removeBody(floor);
  for(let i=0;i<36;i++)world.step(1/90);
  assert.ok(log.position.y<.1);
  assert.equal(world.contacts.length,0);
});
