import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {staged} from './loading-steps.js';
import {compileView} from './world-loading.js';
import {sampleGrid} from './terrain-sample.js';

test('分批构建和编辑器同步构建使用相同的地形、道路和顶点色',async()=>{
  const build=staged(sampleGrid);
  const layout={width:80,height:120,river_axis:[[30,0],[34,120]]};
  const sample=(x,y)=>({y:x-y,soil:new T.Color(x,y,0),center:x-10,edge:y-10});
  for(const mobile of [false,true]){
    const grid=build(layout,mobile,sample);
    assert.ok(grid.rows*grid.cols>4096);
    assert.deepEqual(await build.batched(layout,mobile,sample),grid);
    assert.equal(grid.positions.length,grid.rows*grid.cols*3);
    assert.deepEqual([...grid.positions.slice(-3)],[-16,-40,56]);
  }
});

test('预编译只选可见材质，在异步等待前恢复渲染目标和场景层级',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const group=new T.Group();
  scene.add(group);
  const item=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());
  item.position.z=-4;
  const hidden=item.clone(),behind=item.clone();
  behind.position.z=4;
  group.add(item,hidden,behind);
  scene.onBeforeRender=()=>{hidden.visible=false};
  const previous={},mirror={};
  let target=previous,seen,finish;
  const renderer={
    getRenderTarget:()=>target,
    setRenderTarget:t=>{target=t},
    compileAsync:(objects,eye,world)=>{
      seen=[target,objects.children,eye,world];
      return new Promise(resolve=>{finish=resolve});
    }
  };
  const pending=compileView(renderer,scene,camera,mirror);
  assert.equal(target,previous);
  assert.equal(item.parent,group);
  assert.deepEqual(seen,[mirror,[item],camera,scene]);
  finish();
  await pending;
});
