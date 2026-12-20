import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {noiseReadout} from './hud.js';

test('有限手套一拳打满噪音时从零升到峰值，帧率不影响进度',()=>{
  const halfway=[];
  for(const fps of [20,60,120]){
    const read=noiseReadout(),dt=1/fps;
    assert.equal(read(1,dt),0);
    let previous=0;
    for(let i=1;i<=fps/2;i++){
      const value=read(1,dt);
      assert.ok(value>=previous&&value<=1);
      if(i===fps/4)halfway.push(value);
      previous=value;
    }
    assert.equal(previous,1);
  }
  assert.ok(halfway.every(v=>v>0&&v<1&&Math.abs(v-halfway[0])<1e-6));
});

test('连续命中从当前读数上升，降噪同步回落，归零后重新起步',()=>{
  const read=noiseReadout();
  read(.6,.01);
  const mid=read(.6,.2);
  assert.ok(mid>0&&mid<.6);
  assert.equal(read(.9,.01),mid);
  assert.ok(read(.9,.1)>mid);
  assert.equal(read(.9,.4),.9);
  assert.equal(read(.86,.1),.86);
  assert.equal(read(0,.1),0);
  assert.equal(read(.2,.01),0);
  assert.equal(read(.2,.3),.2);
});

test('移除右上角大单和林区警戒，不恢复工具、载具与时速常驻面板',()=>{
  for(const path of ['../index.html','./hud.js','./hud.css']){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    const oldPanel=source.match(/\brg-(?:gear|carry|alert|favors)\b|\brefs\.gear\b|\bkm\s*\/\s*h\b|时速|大单目标|林区警戒/i);
    if(oldPanel)assert.fail(`${path} 中发现旧面板标记「${oldPanel[0]}」。请移除常驻状态条，保留按需操作提示。`);
  }
});
