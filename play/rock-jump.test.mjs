import {buildInBatches} from './runtime/loading-steps.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {cliffGroups} from '../packages/world/cliff-geometry.ts';
import {cliffs} from './render/landscape/cliffs.js';
import {riverbed} from './render/landscape/riverbed.js';
import {surface} from '../packages/gameplay/travel.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {collisionMap} from '../packages/physics/collision.ts';
import {prepareRockObstacles,rockObstacles} from '../packages/world/rock-collision.ts';
import {createSim} from '../packages/simulation/sim.js';

const layout=await loadValleyLayout();

test('模拟只生成山石坐标和三角形，客户端绘制同一批实例',()=>{
  const physics=cliffGroups(layout);
  const art=cliffGroups(layout,true);
  assert.ok(physics.length);
  assert.equal(physics.length,art.length);
  for(const [i,group] of physics.entries()){
    assert.ok(group.count>0);
    assert.equal(group.colors.length,0);
    assert.equal(group.tones.length,0);
    assert.equal(group.matrices.length,16*group.count);
    assert.equal(art[i].tones.length,3*group.count);
    assert.equal(art[i].colors.length,group.vertices.length);
    for(const key of ['name','vertices','index','matrices'])assert.deepEqual(group[key],art[i][key]);
  }
});

test('分批建立的岩壁轮廓和可落脚高度与同步构建完全一致，各房间保留自己的地面',async()=>{
  const loaded=await loadValleyLayout();
  await prepareRockObstacles(loaded,buildInBatches);
  const a=[],b=[];
  const read=(map,list,offset=0)=>rockObstacles(map,{polygon:hull=>list.push(hull)},(x,y)=>surface(map,x,y)+offset);
  const sync=read(layout,a),batched=read(loaded,b);
  assert.ok(a.length);
  assert.deepEqual(b,a);
  for(let y=.25;y<layout.height;y+=.5)for(let x=.25;x<layout.width;x+=.5){
    assert.equal(batched(x,y),sync(x,y));
  }
  const other=read(loaded,[],.1);
  const {x,y}=loaded.stones.find(({x,y})=>sync(x,y)>.2);
  assert.ok(Math.abs(other(x,y)+.1-sync(x,y))<1e-6);
  assert.equal(batched(x,y),sync(x,y));
});

for(const mobile of [false,true])test((mobile?'触屏':'桌面')+'岩面与实际模型一致，能跳上、站稳、再跳和走下',t=>{
  const previous=globalThis.matchMedia;
  globalThis.matchMedia=()=>({matches:mobile});
  t.after(()=>{if(previous)globalThis.matchMedia=previous;else delete globalThis.matchMedia});
  const scene=new T.Scene();
  cliffs(scene,null,mobile,layout);
  riverbed(scene,layout,null,mobile);
  scene.updateMatrixWorld(true);
  const down=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  function visibleHeight(x,y){
    down.ray.origin.set(x-96,100,y-64);
    const [hit]=down.intersectObjects(scene.children,false);
    assert.ok(hit);
    return hit.point.y-surface(layout,x,y);
  }
  for(const fps of [20,60,120]){
    const {state:s,step,canWalk}=createSim(layout);
    Object.assign(s,{x:60.55,y:92.6,yaw:-Math.PI/2});
    for(let i=0;i<fps*1.2;i++)step(1/fps,{jump:i===0,forward:i<Math.round(.58*fps)?1:0});
    assert.ok(s.onRock&&!s.onBed&&s.air>.5&&canWalk(s.x,s.y));
    const top=visibleHeight(s.x,s.y);
    assert.ok(Math.abs(s.air-top)<.001);
    assert.equal(s.vertical,0);
    step(1/fps,{jump:true});
    assert.ok(!s.onRock&&s.air>top);
    const vz=s.vertical;
    step(1/fps,{jump:true});
    assert.ok(s.vertical<vz,'半空按第二次不能连跳');
    for(let i=0;i<fps;i++)step(1/fps);
    assert.ok(s.onRock&&Math.abs(s.air-top)<.001);
    for(let i=0;i<fps*1.2;i++)step(1/fps,{forward:i<fps*.8?-1:0});
    assert.ok(!s.onRock&&!s.air&&!s.vertical&&s.y>92);
  }

  const {state:s,step}=createSim(layout);
  const field=collisionMap(layout,s.trees,s);
  for(const {x,y} of layout.stones){
    const top=visibleHeight(x,y);
    assert.ok(Math.abs(field.rockHeight(x,y)-top)<.001);
    Object.assign(s,{x,y,air:top+.05,vertical:-3,onRock:false});
    step(.05);
    assert.ok(s.onRock&&Math.abs(s.air-top)<.001&&!s.wading);
  }
  step(.05,{reset:true});
  assert.ok(!s.onRock&&!s.air);
});

test('平走不能穿进路边岩石，普通跳跃也不能穿过高岩壁',()=>{
  const {state:s,step}=createSim(layout);
  Object.assign(s,{x:60.55,y:92.6,yaw:-Math.PI/2});
  for(let i=0;i<75;i++)step(1/60,{forward:1});
  assert.ok(s.y>91&&!s.onRock&&!s.air);
  Object.assign(s,{x:119.4,y:36.2,yaw:Math.PI/2});
  for(let i=0;i<75;i++)step(1/60,{jump:i===0,forward:1});
  assert.ok(s.y<39.5&&!s.onRock&&!s.air);
});
