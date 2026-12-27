import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.ts';
import {collisionMap} from '../packages/physics/collision.ts';
import {cabinMirror} from '../packages/gameplay/cabin-mirror.ts';
import {furnishCabin} from './render/cabin/cabin.ts';
import {surface} from '../packages/gameplay/travel.ts';
import {gameLayout} from '../packages/world/game-layout.ts';
import {motionHistory} from './render/motion.ts';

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
    [15.48,94.3,north,91.12+1.34+.34], // open side of bed
    [17.4,95.30,west,15.26+.28+.34],  // desk stool
    [16.2,96.27,west,14.37+.365+.34], // writing desk
    [16.39,95,south,97.61-.55-.34],    // dining table
    [17.90,94,north,91.30+.58+.34],   // blanket chest
    [24.78,93,north,89.97+.385+.34],  // boot bench
    [19.3,97,south,99.35-.34],        // kitchen counter
    [21.30,97,south,98.92-.34],       // refrigerator
    [mirror.x,92,north,mirror.y+mirror.depth/2+.34],
  ];
  for(const [x,y,yaw,stop] of attempts){
    place(s,x,y,yaw);
    s.dodgeReady=0;
    for(let i=0;i<20;i++)step(.05,{dodge:i===0,forward:1,run:true});
    near(yaw===west?s.x:s.y,stop);
    assert.ok(canWalk(s.x,s.y));
  }
  assert.ok(!canWalk(24.57,98.18),'阅读椅有实体碰撞');
  assert.ok(s.atMirror);
  // The stool and chair must not seal the kitchen or the space in front of the books.
  for(let x=16;x<=22.38;x+=.1)assert.ok(canWalk(x,98.54),'厨房通道 '+x);
  for(let z=92.25;z<=99.18;z+=.1)assert.ok(canWalk(22.38,z),'书架通道 '+z);
  for(let x=16.1;x<27.1;x+=.1)assert.ok(canWalk(x,95),'从书桌到门口 '+x);
});

test('小屋批处理后仍保留招聘海报和冰箱门轴，开门才看见鱼骨',()=>{
  const scene=new T.Scene();
  furnishCabin(scene,layout,(x,y)=>surface(layout,x,y));
  const fridge=scene.getObjectByName('CabinFridge');
  const fish=fridge.getObjectByName('CabinFishBones'),door=fridge.getObjectByName('CabinFridgeDoor');
  assert.ok(scene.getObjectByName('CabinRecruitPoster'));
  scene.updateMatrixWorld(true);
  const target=fish.getWorldPosition(new T.Vector3());
  const origin=target.clone().add(new T.Vector3(0,.42,-.66));
  const ray=new T.Raycaster(origin,target.sub(origin).normalize());
  assert.equal(ray.intersectObject(fridge,true)[0].object.parent,door);
  door.rotation.y=-1.95;
  scene.updateMatrixWorld(true);
  assert.equal(ray.intersectObject(fridge,true)[0].object.parent,fish);
});

test('床垫中部、床尾、桌面和箱子的落脚高度对应渲染模型，能跳上再走下',()=>{
  const scene=new T.Scene(),ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  furnishCabin(scene,layout,(x,y)=>surface(layout,x,y));
  scene.updateMatrixWorld(true);
  for(const fps of [20,60,120]){
    const {state:s,step,canWalk}=createSim(layout);
    for(const [x,y,yaw] of [[15.48,91.12,north],[16.56,91.12,north],[14.54,96.27,west],
      [16.39,97.61,south],[17.9,91.3,north],[18.93,99.58,south],
      [24.99,89.97,north],[24.57,98.18,south]]){
      place(s,x-2.5*Math.cos(yaw),y-2.5*Math.sin(yaw),yaw);
      assert.ok(!canWalk(x,y));
      for(let i=0;i<fps;i++)step(1/fps,{jump:i===0,forward:i<fps/2?1:0});
      assert.ok(s.onRock&&!s.onBed&&canWalk(s.x,s.y),`上家具 ${fps}fps ${x},${y} => ${s.x},${s.y} h=${s.air}`);
      near(s.x,x);near(s.y,y);
      ray.ray.origin.set(x-96,5,y-64);
      const [hit]=ray.intersectObjects(scene.children,true);
      near(s.air,hit.point.y-surface(layout,x,y));
      for(let i=0;i<fps;i++)step(1/fps,{forward:i<fps/2?-1:0});
      assert.ok(!s.air&&!s.onRock&&canWalk(s.x,s.y),`下家具 ${fps}fps ${x},${y} => ${s.x},${s.y} h=${s.air}`);
    }
  }
});

test('细化后的桌凳、扶手椅和盖毯保留落脚面，家具脚落在木地板上',()=>{
  const g=furnishCabin(new T.Scene(),layout,(x,y)=>surface(layout,x,y));
  g.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  for(const [x,z,height] of [[-4.74,.30,.46],[-5.60,1.73,1.31],[4.57,3.18,.775],
    [4.57+.51*Math.sin(.56),3.18+.51*Math.cos(.56),1.325],[-2.10,-3.70,1.165],
    [-3.61,2.61,.89],[-4.41,2.61,.46],[-2.81,2.61,.46],
    [4.78,-5.03,.69],[-1.07,4.58,1.04],[-4.18,4.86,1.672]]){
    ray.ray.origin.set(x,4,z).add(g.position);
    const [hit]=ray.intersectObject(g,true);
    near(hit.point.y-g.position.y,height);
  }
  const bounds=new T.Box3();
  for(const name of ['CabinBed','CabinDesk','CabinDining','CabinReadingNook','CabinBlanketChest','CabinKitchen','CabinEntry']){
    const low=bounds.setFromObject(g.getObjectByName(name)).min.y;
    assert.ok(Math.abs(low-.249)<.005,name+' does not meet the floorboards');
  }
  const rug=bounds.setFromObject(g.getObjectByName('CabinRug'));
  assert.ok(rug.min.y>=.249&&rug.max.y<surface(layout,20,95));
});

test('跳跃不能穿过床头板、木箱隔断、壁架和镜框，侧移仍可离开',()=>{
  const {state:s}=createSim(layout);
  const field=collisionMap(layout,s.trees,s);
  for(const [x,y,yaw,stop] of [[15.48,91.12,west,13.89+.08+.34],[24,98.92,west,23.10+.295+.34],
    [19.88,98,south,100.025-.34],[mirror.x,92,north,mirror.y+mirror.depth/2+.34]]){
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
  Object.assign(s,{x:15.48,y:93.62,yaw:north});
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
  assert.ok(s.y>93&&!s.air);
});

test('释放的原木能横放在小屋桌面和床垫上，底部不会穿过家具',()=>{
  const tree={kind:'birch',x:36.9,y:79.6,scale:1};
  const {state:s,step,physics,ground}=createSim({...layout,bears:[],trees:[tree]});
  Object.assign(s,{x:35.4,y:79.6,yaw:0});
  physics.fell(s.trees[0]);
  const [log]=s.drops;
  for(let i=0;i<180;i++)step(1/60);
  Object.assign(s,{x:18,y:97});
  for(const [x,y,height] of [[14.37,95.34,1.122],[15.48,91.12,.757]]){
    s.yaw=south; // Logs follow the long edges of both surfaces.
    assert.ok(physics.pick(log));
    physics.moveGrip({x,y:ground(x,y)+1.8,z:y});
    physics.release();
    for(let i=0;i<120;i++)step(1/60);
    assert.ok(Math.abs(log.height-ground(x,y)-log.radius-height)<.015,`木头落在 ${log.x},${log.y} 高度 ${log.height-ground(x,y)-log.radius} / ${height}`);
  }
});

test('发布地图从北侧草捆跳上屋檐，步行或滑板越过屋脊再离开南檐',()=>{
  const published=gameLayout({...layout,bears:[]});
  for(const fps of [20,60,120])for(const [skating,run] of [[false,false],[true,false],[true,true]]){
    const {state:s,step,ground,canWalk}=createSim(published);
    const motion=motionHistory(s,ground);
    const height=p=>ground(p.x,p.y)+p.air;
    place(s,22.49,87.41,south);
    Object.assign(s,{air:3,vertical:-1,skating,skateYaw:south});
    for(let i=0;i<fps*.5;i++)step(1/fps,{forward:1});
    assert.ok(s.onRock&&s.y>88&&s.y<88.11&&height(s)>2.8,'头不能穿入屋檐');
    let landed=false,peak=0;
    for(let i=0;i<fps*4&&s.y<101.8;i++){
      motion.capture();
      const h=height(s);
      step(1/fps,{jump:i===0,forward:1,run});
      near(height(motion.frame(.5)),(h+height(s))/2);
      if(s.y>89&&s.onRock)landed=true;
      if(landed&&s.y<101.5){
        assert.ok(s.onRock&&canWalk(s.x,s.y)&&height(s)>3.45,`屋面失去支撑 ${fps}fps y=${s.y}`);
        peak=Math.max(peak,height(s));
      }
    }
    assert.ok(landed&&peak>5.78&&s.y>101.7&&!s.onRock);
    for(let i=0;i<fps;i++)step(1/fps);
    assert.ok(!s.air&&!s.vertical&&!s.onRock&&canWalk(s.x,s.y));
  }
});

test('屋顶跳跃不受室内限高，烟囱挡住侧面但顶部可以落脚',()=>{
  const {state:s,step,ground}=createSim(layout);
  place(s,25.1,95,south);
  Object.assign(s,{air:6,vertical:-1});
  for(let i=0;i<60;i++)step(1/60);
  near(s.air+ground(s.x,s.y),5.919);
  step(1/60,{jump:true});
  assert.ok(!s.onRock&&s.air+ground(s.x,s.y)>6);
  for(let i=0;i<60;i++)step(1/60);
  assert.ok(s.onRock);
  for(let i=0;i<60;i++)step(1/60,{forward:1});
  assert.ok(s.y>96.7&&s.y<96.8&&s.onRock);
  Object.assign(s,{y:97.8,onRock:false,air:8,vertical:-2});
  for(let i=0;i<60;i++)step(1/60);
  near(s.air+ground(s.x,s.y),7.866);
  assert.ok(s.onRock);
});

test('门廊下可通行和顶头，落到门廊上不会被门或山墙拉进室内',()=>{
  const {state:s,step,ground}=createSim(layout);
  place(s,28.48,95,west);
  let peak=0;
  for(let i=0;i<60;i++){
    step(1/60,{jump:i===0});
    peak=Math.max(peak,s.air+ground(s.x,s.y));
  }
  assert.ok(peak>1.4&&peak<1.51&&!s.air);
  Object.assign(s,{air:4,vertical:-1});
  for(let i=0;i<60;i++)step(1/60);
  assert.ok(s.onRock&&s.air+ground(s.x,s.y)>3.2);
  for(let i=0;i<60;i++)step(1/60,{forward:1});
  assert.ok(s.onRock&&s.x>27.9&&s.x<28.1);
});
