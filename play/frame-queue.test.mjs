import test from 'node:test';
import assert from 'node:assert/strict';
import {frameQueue} from './runtime/frame-queue.ts';

function controlledQueue(){
  const tasks=[];
  const queue={onSubmittedWorkDone(){
    const task=Promise.withResolvers();
    tasks.push(task);
    return task.promise;
  }};
  return {tasks,frames:frameQueue({backend:{isWebGPUBackend:true,device:{queue}}})};
}

test('WebGPU 不限帧，只在多批积压时跳过一次绘制，设备恢复后继续',async()=>{
  const {tasks,frames}=controlledQueue();
  for(let t=0;t<32;t+=2){
    assert.ok(!frames.busy(t));
    frames.submitted(t);
  }
  assert.equal(tasks.length,2);
  assert.ok(frames.busy(32));
  assert.ok(!frames.busy(35));
  frames.submitted(35);
  tasks[0].resolve();
  await Promise.resolve();
  assert.ok(!frames.busy(46));
  assert.ok(frames.busy(50));
  assert.ok(frames.busy(100));
  tasks[1].resolve();
  tasks[2].reject(new Error('device lost'));
  await Promise.resolve();
  assert.ok(!frames.busy(101));
});

test('单次慢帧不触发跳帧，WebGL 和兼容后端不增加 GPU 等待',()=>{
  const {frames}=controlledQueue();
  frames.submitted(0);
  assert.ok(!frames.busy(200));
  assert.equal(frameQueue({}),null);
  assert.equal(frameQueue({backend:{isWebGPUBackend:false}}),null);
});
