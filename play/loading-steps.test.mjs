import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {staged,backgroundJob} from './loading-steps.js';
import {compileView} from './world-loading.js';
import {sampleGrid,gridGeometry} from './terrain-sample.js';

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

test('转移地形缓冲后复用顶点、索引和法线，和原始平面几何逐项一致',()=>{
  const sample=(x,y)=>({y:Math.sin(x)*Math.cos(y),soil:new T.Color(.5,y/170,0),center:x-10,edge:y-10});
  for(const [width,height,mobile] of [[55,103,true],[128,127.5,false]]){
    const layout={width,height,river_axis:[[23,0],[24,height]]};
    const grid=staged(sampleGrid)(layout,mobile,sample);
    const arrays=['positions','colors','path','normals','indices'];
    const data=structuredClone(grid,{transfer:arrays.map(key=>grid[key].buffer)});
    assert.ok(arrays.every(key=>!grid[key].byteLength));
    const reference=new T.PlaneGeometry(width,height,data.cols-1,data.rows-1);
    reference.attributes.position.array.set(data.positions);
    reference.computeVertexNormals();
    const geo=gridGeometry(layout,data);
    assert.deepEqual(geo.parameters,reference.parameters);
    assert.deepEqual(geo.index.array,reference.index.array);
    assert.deepEqual(geo.attributes.normal.array,reference.attributes.normal.array);
    assert.equal(geo.index.array,data.indices);
    for(const [attr,key] of Object.entries({position:'positions',normal:'normals',color:'colors',trail:'path'})){
      assert.equal(geo.attributes[attr].array,data[key]);
    }
  }
});

test('后台任务成功、加载失败或一直没有回复均释放线程和计时器',async t=>{
  const prior=globalThis.Worker;
  t.after(()=>{if(prior)globalThis.Worker=prior;else delete globalThis.Worker});
  const warn=t.mock.method(console,'warn',()=>{});
  let timeout,clears=0,terminated=0;
  t.mock.method(globalThis,'setTimeout',fn=>{timeout=fn;return 42});
  t.mock.method(globalThis,'clearTimeout',id=>{if(id===42)clears++});
  globalThis.Worker=class{
    postMessage(mode){
      if(mode==='ok')this.onmessage({data:123});
      else if(mode==='error')this.onerror({message:'error',preventDefault(){}});
    }
    terminate(){terminated++}
  };
  assert.equal(await backgroundJob('ok'),123);
  assert.equal(await backgroundJob('error'),undefined);
  const waiting=backgroundJob('no-reply');
  timeout();
  assert.equal(await waiting,undefined);
  assert.equal(terminated,3);
  assert.equal(clears,3);
  assert.equal(warn.mock.callCount(),2);
});

test('离线工作线程无法构造或发送地形时也回收脚本地址',async t=>{
  const prior=globalThis.Worker;
  t.after(()=>{
    if(prior)globalThis.Worker=prior;else delete globalThis.Worker;
    delete globalThis.__STARTUP_WORKER__;
  });
  globalThis.__STARTUP_WORKER__='self.onmessage=()=>{};';
  t.mock.method(console,'warn',()=>{});
  const revoke=t.mock.method(URL,'revokeObjectURL');
  const urls=[];
  let terminated=0;
  globalThis.Worker=class{
    constructor(url){
      urls.push(url);
      if(urls.length===1)throw new Error('blocked worker');
    }
    postMessage(){throw new Error('cannot clone')}
    terminate(){terminated++}
  };
  for(let i=0;i<2;i++)assert.equal(await backgroundJob({}),undefined);
  assert.equal(terminated,1);
  assert.equal(new Set(urls).size,2);
  assert.deepEqual(revoke.mock.calls.map(call=>call.arguments[0]),urls);
});
