import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {groundGuide} from './render/guides/ground-guide.ts';

test('地面虚线随地形起伏，静止时只移动纹理，减少动态效果时停住',()=>{
  const scene=new T.Scene(),motion={matches:false},height=(x,y)=>x*.18+y*.02;
  const draw=groundGuide(scene,{},()=>true,height,motion);
  const s={x:5,y:5,tutorial:true,target:{x:21,y:5,stage:1}};
  draw(s,.1);
  const mesh=scene.getObjectByName('GroundGuide');
  const {position}=mesh.geometry.attributes,offset=mesh.material.uniforms.offset;
  assert.ok(mesh.visible&&mesh.geometry.drawRange.count>0);
  for(let i=0;i<=mesh.geometry.drawRange.count/3+1;i++){
    const h=height(position.getX(i)+96,position.getZ(i)+64);
    assert.ok(Math.abs(position.getY(i)-h-.062)<.001);
  }
  const phase=offset.value,version=position.version;
  draw(s,.1);
  assert.equal(position.version,version);
  assert.ok(offset.value>phase);
  motion.matches=true;
  const still=offset.value;
  s.y+=2;
  draw(s,.1);
  assert.ok(position.version>version);
  assert.equal(offset.value,still);
});

test('看图、拍照或已经可以交互时收起虚线，恢复后仍指向原目标',()=>{
  const scene=new T.Scene(),draw=groundGuide(scene,{},()=>true,()=>0,{matches:false});
  const s={x:5,y:5,tutorial:true,target:{x:21,y:5,stage:1}};
  const mesh=scene.getObjectByName('GroundGuide');
  for(const patch of [{mapOpen:true},{passenger:true},{tradeAction:'交货'},{canCut:true},
    {shop:'L'},{defeat:{}},{target:null},{target:{x:21,y:5,stage:2},woodAction:'抬起'}]){
    draw({...s,...patch},.1);
    assert.ok(!mesh.visible);
  }
  draw(s,.1,true);
  assert.ok(!mesh.visible);
  draw(s,.1);
  assert.ok(mesh.visible);
  assert.deepEqual(s.target,{x:21,y:5,stage:1});
});

test('跳过引导或完成首趟后即使有目标也不显示虚线',()=>{
  const scene=new T.Scene(),draw=groundGuide(scene,{},()=>true,()=>0,{matches:false});
  const mesh=scene.getObjectByName('GroundGuide');
  const s={x:5,y:5,tutorial:true,target:{x:21,y:5,stage:1}};
  for(const patch of [{tutorial:false},{trips:1}]){
    draw(s,.1);
    assert.ok(mesh.visible);
    draw({...s,...patch},.1);
    assert.ok(!mesh.visible);
  }
});
