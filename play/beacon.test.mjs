import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {destinationLight} from './beacon.js';

const snapshot=root=>root.children.map(o=>({
  name:o.name,position:o.position.toArray(),scale:o.scale.toArray(),rotation:o.rotation.toArray(),
  geometry:o.geometry.uuid
}));

test('冲天光柱固定位置和几何，12 秒倒计时只由模拟持有',()=>{
  const scene=new T.Scene(),update=destinationLight(scene,()=>11.25);
  const beacon={x:142,y:58,stage:2,board:false,time:12};
  const state={x:21,y:99,beacon};
  const before=structuredClone(beacon);
  update(state);
  const root=scene.getObjectByName('DestinationBeacon');
  const shape=snapshot(root),position=root.position.toArray();
  assert.deepEqual(position,[46,11.28,-6]);
  assert.deepEqual(beacon,before,'渲染器不能消费或修改 beacon 倒计时');
  state.x=139;state.y=57;beacon.time=1;
  update(state);
  assert.deepEqual(root.position.toArray(),position,'距离和时间不能挪动光柱');
  assert.deepEqual(snapshot(root),shape,'不得旋转、流动或改变半径和高度');
  assert.ok(root.getObjectByName('BeaconBody').material.opacity<.16,'近距离降低遮挡');
  assert.equal(root.getObjectByName('BeaconLandingRing').geometry.parameters.innerRadius,4.22);
});
