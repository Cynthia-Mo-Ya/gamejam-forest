import test from 'node:test';
import assert from 'node:assert/strict';
import {ScreenMarkers} from './runtime/screen-markers.ts';

test('横屏镜头各自保存屏幕标记，更新和隐藏不会改动冻结的模拟对象',()=>{
  const view=new ScreenMarkers(),second=new ScreenMarkers(),target=Object.freeze({id:'a'});
  view.project(target,{x:-1,y:.5,z:0});
  const point=view.get(target);
  assert.deepEqual(point,{x:0,y:.25});
  assert.equal(second.get(target),undefined);
  view.project(target,{x:.5,y:-.5,z:0});
  assert.equal(point,view.get(target));
  assert.deepEqual(point,{x:.75,y:.75});
  for(const clip of [{x:0,y:0,z:1},{x:0,y:0,z:-1},{x:0,y:NaN,z:0},{x:1.01,y:0,z:0}]){
    view.project(target,{x:0,y:0,z:0});
    view.project(target,clip);
    assert.equal(view.get(target),undefined);
  }
  view.project(target,{x:1.01,y:0,z:0},1.04,1.1);
  assert.ok(view.get(target).x>1);
  view.hide(target);
  assert.equal(view.get(target),undefined);
});
