import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from './sim.js';
import {collisionMap} from './collision.js';
import {cabinMirror} from './cabin-mirror.js';
import {furnishCabin} from './cabin.js';
import {surface} from './travel.js';

const layout=await loadValleyLayout(),mirror=cabinMirror(layout);
const north=-Math.PI/2,south=Math.PI/2,west=Math.PI;
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.002,actual+' ≠ '+expected);

// A new approach starts with the camera behind the player and no held key.
function place(s,x,y,yaw){
  Object.assign(s,{x,y,yaw,air:0,onRock:false,onBed:false,viewYaw:0,orbitTime:0,moveBasis:null});
}

test('小屋出生点、地毯和东门畅通，跑动和冲刺被家具及穿衣镜挡住',()=>{
  const {state:s,canWalk,step}=createSim(layout);
  assert.ok(canWalk(s.x,s.y));
  for(const x of [18,20,22])for(const y of [95,96,97])assert.ok(canWalk(x,y));
  for(let i=0;i<32;i++)step(.05,{forward:1,run:true});
  assert.ok(s.x>28,'出生后可以径直出门');
  const attempts=[
    [15.28,95,north,93.265],     // foot of the full-length bed
    [17.28,97,south,97.99],      // desk stool
    [18.1,97,south,99.135-.34],  // workbench beside stool
    [16,94,west,13.70+.34],      // tool rack
    [16,97.55,west,14.15+.34],   // tool box
    [24.88,93,north,90.975+.34], // blanket chest
    [mirror.x,92,north,mirror.y+mirror.depth/2+.34],
  ];
  for(const [x,y,yaw,stop] of attempts){
    place(s,x,y,yaw);
    s.dodgeReady=0;
    for(let i=0;i<20;i++)step(.05,{dodge:i===0,forward:1,run:true});
    near(yaw===west?s.x:s.y,stop);
    assert.ok(canWalk(s.x,s.y));
  }
  assert.ok(!canWalk(24.72,98.62),'阅读椅有实体碰撞');
  assert.ok(s.atMirror);
});

test('床、被子、桌面和箱子的落脚高度对应渲染模型，能跳上再走下',()=>{
  const scene=new T.Scene(),ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  furnishCabin(scene,layout,(x,y)=>surface(layout,x,y));
  scene.updateMatrixWorld(true);
  for(const fps of [20,60,120]){
    const {state:s,step,canWalk}=createSim(layout);
    for(const [x,y,yaw] of [[15.28,91.25,north],[15.18,92.39,north],[18.10,99.35,south],
      [13.97,97.55,west],[24.88,90.45,north]]){
      place(s,x-2.5*Math.cos(yaw),y-2.5*Math.sin(yaw),yaw);
      assert.ok(!canWalk(x,y));
      for(let i=0;i<fps;i++)step(1/fps,{jump:i===0,forward:i<fps/2?1:0});
      assert.ok(s.onRock&&!s.onBed&&canWalk(s.x,s.y));
      near(s.x,x);near(s.y,y);
      ray.ray.origin.set(x-96,5,y-64);
      const [hit]=ray.intersectObjects(scene.children,true);
      near(s.air,hit.point.y-surface(layout,x,y));
      for(let i=0;i<fps;i++)step(1/fps,{forward:i<fps/2?-1:0});
      assert.ok(!s.air&&!s.onRock&&canWalk(s.x,s.y),`下家具 ${fps}fps ${x},${y} => ${s.x},${s.y} h=${s.air}`);
    }
  }
});

test('跳跃不能穿过床头板、工具墙、壁架和镜框，侧移仍可离开',()=>{
  const {state:s}=createSim(layout);
  const field=collisionMap(layout,s.trees,s);
  for(const [x,y,yaw,stop] of [[15.28,91,north,90.03],[14.9,95,west,13.70+.34],
    [17.28,99,south,99.85-.34],[mirror.x,92,north,mirror.y+mirror.depth/2+.34]]){
    Object.assign(s,{x,y,yaw,air:2});
    field.walk(s,4,yaw);
    near(yaw===west?s.x:s.y,stop);
    field.walk(s,.6,yaw+Math.PI/2);
    near(yaw===west?s.y:s.x,(yaw===west?y:x)-.6*Math.sign(yaw));
    assert.ok(field.canStand(s.x,s.y));
  }
});

test('在床上起跳时头顶受屋梁限制，落回床面后能继续走动',()=>{
  const {state:s,step}=createSim(layout);
  Object.assign(s,{x:15.28,y:93.07,yaw:north});
  for(let i=0;i<60;i++)step(1/60,{jump:i===0,forward:i<30?1:0});
  assert.ok(s.onRock);
  const height=s.air;
  let peak=height;
  for(let i=0;i<60;i++){
    step(1/60,{jump:i===0});
    peak=Math.max(peak,s.air);
  }
  assert.ok(peak>height+.7&&peak<2.25);
  assert.ok(s.onRock);
  near(s.air,height);
  for(let i=0;i<60;i++)step(1/60,{forward:-1});
  assert.ok(s.y>94&&!s.air);
});

test('释放的原木能横放在小屋桌面和床垫上，底部不会穿过家具',()=>{
  const tree={kind:'birch',x:36.9,y:79.6,scale:1};
  const {state:s,step,physics,ground}=createSim({...layout,bears:[],trees:[tree]});
  Object.assign(s,{x:35.4,y:79.6,yaw:0});
  physics.fell(s.trees[0]);
  const [log]=s.drops;
  for(let i=0;i<180;i++)step(1/60);
  Object.assign(s,{x:18,y:97});
  for(const [x,y,height] of [[17.28,99.5,1.122],[15.28,91.1,.757]]){
    assert.ok(physics.pick(log));
    physics.moveGrip({x,y:ground(x,y)+1.8,z:y});
    physics.release();
    for(let i=0;i<120;i++)step(1/60);
    assert.ok(Math.abs(log.height-ground(x,y)-log.radius-height)<.015);
  }
});
