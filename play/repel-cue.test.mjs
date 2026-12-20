import test from 'node:test';
import assert from 'node:assert/strict';
import {repelCueState} from './repel-cue.js';

test('顶开提示只在可命中且角色头顶可投影时出现',()=>{
  assert.deepEqual(repelCueState({repelPrompt:true,headScreen:{x:.5,y:.4}},true),
    {visible:true,x:.5,y:.4,urgent:false});
  assert.equal(repelCueState({repelPrompt:false,headScreen:{x:.5,y:.4}},true).visible,false);
  assert.equal(repelCueState({repelPrompt:true,headScreen:null},true).visible,false);
  assert.equal(repelCueState({repelPrompt:true,headScreen:{x:1.1,y:.4}},true).visible,false);
});

test('第一人称没有角色投影时，顶开提示贴在准星旁',()=>{
  assert.deepEqual(repelCueState({repelPrompt:true,thirdPerson:false,headScreen:null},true),
    {visible:true,x:.5,y:.5,urgent:false});
});

test('顶开提示在驾驶、抱木、地图和暂停阅读时收起',()=>{
  const base={repelPrompt:true,headScreen:{x:.2,y:.6}};
  for(const state of [{...base,driving:true},{...base,carrying:{}},{...base,mapOpen:true},{...base,shop:'denim'}])
    assert.equal(repelCueState(state,true).visible,false);
  assert.equal(repelCueState(base,true,true).visible,false);
  assert.equal(repelCueState({...base,windup:.4},true).urgent,true);
});
