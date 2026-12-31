import test from 'node:test';
import assert from 'node:assert/strict';
import {engineOptions} from './runtime/engines.ts';

test('首次启动优先 WebGPU 和 Rapier，保留每次启动的单独覆盖和兼容偏好',()=>{
  const get=(query='',saved)=>engineOptions(new URLSearchParams(query),saved);
  const defaults={renderer:'webgpu',physics:'rapier'},safe={renderer:'webgl',physics:'rapier'};
  assert.deepEqual(get('',null),defaults);
  assert.deepEqual(get('',{renderer:'webgl',physics:'unsupported'}),safe);
  assert.deepEqual(get('renderer=webgl2',safe),{renderer:'webgl2',physics:'rapier'});
  assert.deepEqual(get('physics=rapier',safe),{renderer:'webgl',physics:'rapier'});
  assert.deepEqual(get('renderer=webgl&physics=unsupported',defaults),safe);
  assert.deepEqual(get('renderer=bad&physics=bad',safe),safe);
  assert.deepEqual(get('',{renderer:'bad',physics:'bad'}),defaults);
  assert.deepEqual(get('',{physics:'unsupported'}),{renderer:'webgpu',physics:'rapier'});
  assert.deepEqual(get(''),defaults);
});
