import test from 'node:test';
import assert from 'node:assert/strict';
import {frameStats} from '../tools/frame-probe.mjs';

test('1% low 用最慢百分之一帧的平均间隔换算，保留帧顺序、尖峰和超时次数',()=>{
  const trace=[60,...Array(198).fill(4),20].map((gap,i)=>({gap,skips:i<2?3:0}));
  assert.deepEqual(frameStats(trace),{
    low1:25,slowFrames:2,p50:4,p95:4,p99:4,maxGap:60,over16:2,over16Skipped:1,over33:1,over50:1
  });
  assert.equal(trace[0].gap,60);
  assert.equal(trace.at(-1).gap,20);
});

test('短样本也保留最慢一帧，非整百帧向上取整',()=>{
  assert.equal(frameStats([2,25,3].map(gap=>({gap}))).low1,40);
  const stats=frameStats([...Array(100).fill(4),16].map(gap=>({gap})));
  assert.equal(stats.slowFrames,2);
  assert.equal(stats.low1,100);
  assert.equal(stats.p99,4);
});
