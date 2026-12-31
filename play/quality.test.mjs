import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptiveQuality,qualityLevels} from './runtime/quality.ts';

test('自动画质从高清起步，忽略短时抖动，持续压力才逐档下降且恢复更慢',()=>{
  const auto=adaptiveQuality();
  const feed=(fps,n)=>{for(let i=0;i<n;i++)auto.sample(fps);return auto.current};
  assert.equal(feed(25,2),'high');
  assert.equal(feed(50,1),'high');
  assert.equal(feed(30,2),'high');
  auto.reset();
  assert.equal(feed(30,1),'high');
  assert.equal(feed(30,2),'medium');
  assert.equal(feed(40,3),'low');
  assert.equal(feed(60,11),'low');
  assert.equal(feed(60,1),'medium');
  assert.equal(feed(60,12),'high');
});

test('高清沿用桌面和移动端预算，降档不增加像素、阴影或草地开销',()=>{
  for(const mobile of [false,true]){
    const {high,medium,low}=qualityLevels(mobile);
    assert.equal(high.pixels,mobile?1180000:8400000);
    assert.equal(high.shadow,mobile?1024:4096);
    for(const key of ['pixels','shadow','grass']){
      assert.ok(low[key]<=medium[key]&&medium[key]<=high[key]);
    }
    assert.equal(high.mirrorFrames,1);
    assert.ok(low.mirrorFrames>medium.mirrorFrames);
  }
});

import {frameWindow} from './runtime/performance.ts';
test('性能面板按真实帧间隔计算 P95，清空时不带入暂停时间',()=>{
  const window=frameWindow();
  for(let i=1;i<=100;i++)window.add(i,i,3*i);
  assert.deepEqual(window.read(),{p95:95,cpu:151.5,sim:50.5});
  assert.equal(window.longest,100);
  window.reset();
  assert.equal(window.longest,0);
  assert.deepEqual(window.read(),{p95:0,cpu:0,sim:0});
  for(let i=0;i<600;i++)window.add(17,1,2.5);
  assert.deepEqual(window.read(),{p95:17,cpu:2.5,sim:1});
});
