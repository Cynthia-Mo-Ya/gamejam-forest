import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {createSim} from './sim.js';
import {collisionMap} from './collision.js';
import {surface,riverX} from './travel.js';
import {buriedTrees} from './cliffs.js';
import {riverStones} from './riverbed.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const buf=readFileSync(new URL('../scene/valley.glb',import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'');
layout.stones=riverStones(scene.getObjectByName('River_Water'));
layout.buried=buriedTrees(layout,(x,y)=>surface(layout,x,y));

function setup(){
  const sim=createSim(layout),s=sim.state;
  const trees=s.trees.filter(t=>!layout.buried.has(t.index));
  return {s,sim,field:collisionMap(layout,trees,s)};
}

test('硬物挡路，树砍倒后树桩仍有碰撞，门洞保持开放',()=>{
  const {s,field}=setup();
  const objects=[[10,95],[46,42],[67,92],[28,104.5],[150,101],[146,79],
    [128,73.84],[134,54.54],[146.4,44.5],[39,84],[70,11.1]];
  for(const p of objects)assert.ok(!field.canStand(...p),String(p));
  const tree=s.trees.find(t=>t.grove);
  assert.ok(!field.canStand(tree.x,tree.y));
  tree.cut=true;
  assert.ok(!field.canStand(tree.x,tree.y));
  for(const id of ['H','L','V','Y','Z','I','D']){
    const {x,y}=layout.nodes[id];
    assert.ok(field.canStand(x,y),id);
  }
});

test('熊洞可以从南侧进入，后壁挡住玩家，原路能退出',()=>{
  const {s,field}=setup();
  Object.assign(s,{x:70,y:25});
  field.walk(s,20,-Math.PI/2);
  assert.ok(s.y>12.5&&s.y<13.2);
  assert.ok(field.canStand(s.x,s.y));
  field.walk(s,12,Math.PI/2);
  assert.ok(s.y>24);
});

test('斜向贴栏能滑动，长步长不会穿过栏杆和车身',()=>{
  const {s,field}=setup();
  Object.assign(s,{x:12,y:92});
  field.walk(s,8,3*Math.PI/4);
  assert.ok(s.x>10.4&&s.x<10.6&&s.y>97);
  Object.assign(s,{x:39,y:80});
  field.walk(s,12,Math.PI/2);
  assert.ok(s.y>82.6&&s.y<82.8);
  Object.assign(s.truck,{x:13,y:87,yaw:Math.PI});
  assert.ok(field.canDrive(13,87,Math.PI));
  assert.equal(field.drive(20,0),false);
  assert.ok(s.truck.x>12.3&&s.truck.x<13);
  assert.ok(field.drive(-2,0));
});

test('栅栏另一侧即便有站位，也不能隔着栅栏上下车',()=>{
  const {s,sim,field}=setup();
  Object.assign(s.truck,{x:16,y:82.4,yaw:Math.PI});
  Object.assign(s,{x:16,y:80.1});
  assert.ok(field.canStand(s.x,s.y));
  sim.step(.1,{act:true});
  assert.equal(s.driving,false);
  Object.assign(s,{driving:true,engineAlert:true});
  sim.step(.1);
  sim.step(.1,{act:true});
  assert.equal(s.driving,false);
  assert.ok(s.y>82.4&&field.canStand(s.x,s.y));
});

test('河中主石挡路，两桥、浅滩和天然水道可以往返',()=>{
  const {s,field}=setup();
  assert.equal(layout.stones.length,65);
  for(const b of layout.stones)assert.ok(!field.canStand(b.x,b.y));
  for(const y of [51,72,79,92,101]){
    const x=riverX(layout,y)-9;
    Object.assign(s,{x,y});
    field.walk(s,18,0);
    assert.ok(s.x>x+17.99);
    field.walk(s,18,Math.PI);
    assert.ok(Math.abs(s.x-x)<.01);
  }
  for(const [x,y] of [[121,51],[113,101]]){
    Object.assign(s.truck,{x,y,yaw:0});
    assert.ok(field.drive(25,0));
    assert.ok(field.drive(-25,0));
  }
});

test('隔墙不能抓人，持续受阻的熊会放弃追逐',()=>{
  const {s,sim}=setup(),bear=s.bears[0];
  Object.assign(s,{x:13.55,y:95});
  Object.assign(bear,{x:12.31,y:95,chasing:true});
  for(let i=0;i<22;i++)sim.step(.1);
  assert.equal(s.x,13.55);
  assert.equal(bear.chasing,false);
});
