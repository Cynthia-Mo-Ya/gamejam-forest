import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {skateTrails} from './skate-trails.js';

test('滑板翻板拖尾按骑手单独生成，结束与离场释放资源',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),deck=new T.Group();
  scene.add(deck);
  const trail=skateTrails(scene,camera,{matches:false});
  const state={thirdPerson:true,trick:{id:'kick'},flip:.3,air:1,onRock:false};
  trail(state,deck,1/60);
  deck.position.x=.1;
  trail(state,deck,1/60);
  const line=scene.getObjectByName('Skate_Trail');
  assert.ok(line.visible);
  state.flip=0;
  trail(state,deck,1/60);
  assert.equal(line.visible,false);
  trail.dispose();
  assert.equal(scene.getObjectByName('Skate_Trail'),undefined);
  assert.equal(scene.getObjectByName('Skate_Sparks'),undefined);
});
