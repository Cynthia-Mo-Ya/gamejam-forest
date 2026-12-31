import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {staged,backgroundJob} from './runtime/loading-steps.ts';
import {preparePrograms} from './render/compile-programs.ts';
import {backgroundDisplays,compileCabin,compileView,shadowPrograms} from './render/world-loading.ts';
import {playOpening} from './ui/opening.ts';
import {terrainInput,requireValley} from './data/valley.ts';
import {gameLayout} from '../packages/world/game-layout.ts';
import {surface} from '../packages/gameplay/travel.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {field,sampleGrid,gridGeometry} from './render/landscape/terrain-sample.ts';

test('地形线程只接收可复制的树根参数，林场地表颜色与道路采样保持一致',async()=>{
  const map=gameLayout(await loadValleyLayout());
  assert.throws(()=>requireValley({}),/地形/);
  requireValley(map);
  map.treeBridge={phase:'standing',progress:0,age:0};
  map.trees[0].model=()=>{};
  const data=structuredClone(terrainInput(map));
  assert.deepEqual(Object.keys(data.trees[0]).sort(),['scale','x','y']);
  assert.ok(!('sceneData' in data)&&!('stones' in data));
  const make=layout=>field(layout,(x,y)=>surface(layout,x,y));
  const expected=make(map),actual=make(data);
  for(const {x,y} of map.trees)assert.deepEqual(actual(x,y),expected(x,y));
  for(let y=.7;y<map.height;y+=3.1)for(let x=.5;x<map.width;x+=3.7){
    assert.deepEqual(actual(x,y),expected(x,y));
  }
});

test('分批构建和同步构建使用相同的地形、道路和顶点色',async()=>{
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

test('WebGPU 木屋按主视图和镜面分别预热首转材质，失败也恢复裁剪与渲染目标',async t=>{
  const warn=t.mock.method(console,'warn',()=>{});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),fridge=new T.Group();
  fridge.name='CabinFridge';
  const meshes=[new T.Mesh(),new T.Mesh(),new T.Mesh(),new T.Mesh()];
  meshes[1].frustumCulled=false;
  meshes[2].name='CabinFridge';
  fridge.add(meshes[0],meshes[1]);
  const rail=new T.Mesh(),poster=new T.Mesh();
  rail.name='MountainRail_MetalCollars';
  poster.name='CabinRecruitPoster';
  const leaves=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),1);
  leaves.name='Woodland_birch_leaves_far';
  leaves.frustumCulled=false;
  leaves.count=0;
  const rocks=new T.Mesh();
  rocks.name='Canyon_HardFaces';
  scene.add(fridge,meshes[2],meshes[3],rail,poster,leaves,rocks);
  const prepare=scene.onBeforeRender=()=>{leaves.visible=rocks.visible=meshes[3].visible=false};
  const flags=()=>meshes.map(m=>m.frustumCulled);
  for(const native of [true,false])for(const fail of [false,true])for(const mirror of [null,{}]){
    let target=null;
    const seen=[];
    leaves.visible=rocks.visible=true;
    const renderer={
      isWebGPURenderer:true,backend:{isWebGPUBackend:native},
      getRenderTarget:()=>target,setRenderTarget:value=>{target=value},
      async compileAsync(world,eye){
        const attachment=target;
        world.onBeforeRender(this,world,eye,target);
        await Promise.resolve();
        seen.push({attachment,fridge:flags(),rail:rail.frustumCulled,poster:poster.frustumCulled,
          leaves:leaves.visible,rocks:rocks.visible,count:leaves.count,other:meshes[3].visible});
        if(fail)throw Error('device lost');
      }
    };
    await compileCabin(renderer,scene,camera,mirror);
    const main=native&&!mirror,reflection=native&&!!mirror;
    assert.deepEqual(seen,[{attachment:mirror,fridge:[!main,false,!main,true],rail:!native,poster:!reflection,
      leaves:main,rocks:reflection,count:0,other:false}]);
    assert.equal(target,null);
    assert.equal(scene.onBeforeRender,prepare);
    assert.ok(!leaves.visible&&!rocks.visible&&rail.frustumCulled&&poster.frustumCulled);
    assert.deepEqual(flags(),[true,false,true,true]);
    assert.equal(meshes[0].parent,fridge);
  }
  assert.equal(warn.mock.callCount(),4);
});

test('异步编译恢复时重新绑定镜面或景深目标，结束后仍切回原画布',async()=>{
  for(const previous of [null,{}]){
    const lens={};
    let target=previous;
    const renderer={
      isWebGPURenderer:true,
      getRenderTarget:()=>target,
      setRenderTarget:t=>{target=t},
      async compileAsync(){
        const attachment=target;
        await Promise.resolve();
        target=attachment;
      }
    };
    const pending=compileView(renderer,new T.Scene(),new T.PerspectiveCamera(),lens);
    assert.equal(target,previous);
    await pending;
    assert.equal(target,previous);
  }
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

test('手持屏和片场异步预编译分开跟踪自己的材质，未就绪变体不阻塞驱动',async()=>{
  const old={},preview={},calls=[],waiting=[];
  let target=old;
  const ready=i=>({getUniforms:()=>calls.push(i)});
  const programs=[ready('old')];
  const renderer={
    getRenderTarget:()=>target,setRenderTarget:value=>{target=value},
    info:{programs},
    compileAsync(view,camera,scene){
      assert.equal(target,view.target);
      assert.equal(scene,view);
      programs.push(ready(view.id),{...ready('busy'),isReady:()=>false});
      return new Promise(done=>waiting.push(done));
    }
  };
  const first={id:'bean',target:preview},second={id:'screen',target:old};
  const bean=preparePrograms(renderer,first,{},first,preview);
  assert.equal(target,old);
  const screen=preparePrograms(renderer,second,{});
  assert.deepEqual(calls,[]);
  waiting[1]();await screen;
  assert.deepEqual(calls,['screen']);
  waiting[0]();await bean;
  assert.deepEqual(calls,['screen','bean']);
});

test('WebGL 按程序等待首个未完成的链接，同一材质的多个变体各处理一次，忽略已释放的程序',async()=>{
  const records=[],programs=[],preview={},old={};
  let polls=0,target=old;
  const renderer={
    isWebGLRenderer:true,info:{programs},
    getRenderTarget:()=>target,setRenderTarget:value=>{target=value},
    compileAsync(){throw Error('Unexpected per-material poll')},
    compile(){
      assert.equal(target,preview);
      programs.push(
        {usedTimes:2,isReady:()=>{records.push('check');return ++polls>=2},getUniforms:()=>records.push('first')},
        {usedTimes:0,isReady:()=>{throw Error('Released program')}},
        {usedTimes:1,isReady:()=>true,getUniforms:()=>records.push('last')});
    }
  };
  const pending=preparePrograms(renderer,{},null,{},preview);
  assert.equal(target,old);
  assert.deepEqual(records,['check']);
  await pending;
  assert.deepEqual(records,['check','check','first','last']);
});

test('WebGL 同一批程序全部就绪才读取变量地址，等待中被释放的不再访问',async()=>{
  const order=[],programs=[];
  const first={usedTimes:1,isReady:()=>true,getUniforms:()=>order.push('released')};
  let pending=true;
  const renderer={
    isWebGLRenderer:true,info:{programs},compileAsync(){},
    compile(){
      programs.push(first,
        {isReady:()=>true,getUniforms:()=>order.push('locations')},
        {isReady(){
          if(pending){
            pending=false;
            queueMicrotask(()=>{first.usedTimes=0});
            return false;
          }
          order.push('ready');
          return true;
        }});
    }
  };
  await preparePrograms(renderer,{},null);
  assert.deepEqual(order,['ready','locations']);
});

test('预编译遇到丢失或已经恢复的 WebGL 上下文时停止访问旧程序',async()=>{
  for(const state of ['lost','null','restored']){
    let polls=0,locations=0;
    const renderer={
      isWebGLRenderer:true,info:{programs:[]},compileAsync(){},
      getContext:()=>({isContextLost:()=>state==='lost'}),
      compile(){
        renderer.info.programs.push({
          isReady(){
            polls++;
            if(state==='restored')queueMicrotask(()=>{renderer.info.programs=[]});
            return state==='null'?null:polls>1;
          },
          getUniforms(){locations++}
        });
      }
    };
    await preparePrograms(renderer,{},null);
    assert.equal(polls,1,state);
    assert.equal(locations,0,state);
  }
});

test('阴影预编译保留真实光源和实例属性，使用线性、无雾投影并独立释放临时材质',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),light=new T.DirectionalLight();
  scene.fog=new T.FogExp2(0);
  const map=new T.Texture(),material=new T.MeshStandardMaterial({map,alphaTest:.45});
  const tree=new T.InstancedMesh(new T.BoxGeometry(),material,3);
  tree.castShadow=true;
  tree.setColorAt(0,new T.Color(1,0,0));
  const flat=new T.Mesh(tree.geometry,material);
  const child=new T.Mesh(tree.geometry,material);
  tree.add(child);
  scene.add(light,tree);
  let target=null,seen;
  const renderer={
    isWebGLRenderer:true,info:{programs:[]},getRenderTarget:()=>target,setRenderTarget:value=>{target=value},
    compileAsync(){throw Error('Expected WebGL')},
    compile(view,eye,world){seen={target,view,eye,world}}
  };
  const pending=shadowPrograms(renderer,scene,camera,[tree,flat]);
  assert.equal(target,null);
  await pending.ready;
  assert.ok(seen.target.isWebGLRenderTarget);
  assert.equal(seen.eye,camera);
  assert.equal(seen.world.fog,null);
  assert.deepEqual(seen.world.children,[light]);
  assert.equal(light.parent,scene);
  assert.equal(seen.view.children.length,1);
  const [leaf]=seen.view.children;
  assert.equal(leaf.instanceColor,tree.instanceColor);
  assert.equal(leaf.geometry,tree.geometry);
  assert.deepEqual(leaf.children,[]);
  assert.equal(leaf.material.map,map);
  assert.equal(leaf.material.alphaTest,.45);
  assert.equal(leaf.material.side,T.BackSide);
  assert.ok(leaf.material.isMeshDepthMaterial);
  let disposed=0;
  for(const item of [leaf.material,map,material])item.addEventListener('dispose',()=>disposed++);
  pending.dispose();
  assert.equal(disposed,1);
  assert.deepEqual(tree.children,[child]);
  assert.equal(tree.material,material);
  assert.equal(tree.parent,scene);
});

test('木牌阴影只预编译实际绘制的材质组，正面贴图和侧面各一次',async()=>{
  const geometry=new T.PlaneGeometry();
  geometry.addGroup(0,1,1);
  geometry.addGroup(1,1,0);
  geometry.addGroup(2,1,1);
  geometry.addGroup(3,1,2);
  const map=new T.Texture(),front=new T.MeshStandardMaterial({map});
  const plank=new T.Mesh(geometry,[front,new T.MeshStandardMaterial(),
    new T.MeshStandardMaterial({visible:false}),new T.MeshStandardMaterial()]);
  plank.castShadow=true;
  const maps=[];
  const pending=shadowPrograms({
    isWebGLRenderer:true,info:{programs:[]},getRenderTarget:()=>({}),
    compileAsync(){},compile(group){maps.push(...group.children.map(mesh=>mesh.material.map))}
  },new T.Scene(),new T.PerspectiveCamera(),[plank]);
  await pending.ready;
  assert.deepEqual(maps,[null,map]);
  assert.equal(plank.material[0],front);
  pending.dispose();
});

test('支持异步链接时延后商店，保留游戏灯光与雾效，丢失上下文后停止',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const renderer={isWebGLRenderer:true,extensions:{has:()=>false}};
  assert.equal(backgroundDisplays(renderer,scene,camera),undefined);
  const sun=new T.DirectionalLight(),first=new T.Group(),second=new T.Group();
  first.name='Garage_Forecourt';
  second.name='Interior_pets';
  scene.add(sun,first,second);
  scene.fog=new T.FogExp2(0);
  const calls=[];
  Object.assign(renderer,{
    extensions:{has:name=>name==='KHR_parallel_shader_compile'},
    getContext:()=>({isContextLost:()=>calls.length>0}),
    compileAsync(o,c,world){calls.push({o,c,world})}
  });
  const warm=backgroundDisplays(renderer,scene,camera);
  scene.add(new T.DirectionalLight(),new T.PointLight());
  await warm();
  assert.equal(calls.length,1);
  assert.equal(calls[0].o,first);
  assert.equal(calls[0].c,camera);
  assert.equal(calls[0].world.fog,scene.fog);
  assert.deepEqual(calls[0].world.children,[sun]);
  assert.equal(sun.parent,scene);
  assert.equal(first.parent,scene);
});

test('开场交接按顺序等待异步预编译步骤完成后再调用 next',async t=>{
  const priorDoc=globalThis.document;
  t.after(()=>{if(priorDoc)globalThis.document=priorDoc;else delete globalThis.document});
  globalThis.document={querySelector:()=>null,hidden:true};
  const order=[];
  let releaseFirst;
  const pending=playOpening(()=>{order.push('next')},[
    ()=>{order.push('first-start');return new Promise(r=>{releaseFirst=()=>{order.push('first-end');r()}})},
    async()=>{order.push('second-start');await Promise.resolve();order.push('second-end')},
    ()=>{order.push('third')}
  ]);
  assert.deepEqual(order,['first-start']);
  releaseFirst();
  await pending;
  assert.deepEqual(order,['first-start','first-end','second-start','second-end','third','next']);
});

test('慢速移动 WebGL 即使支持并行链接也在遮罩下完成商店预热',()=>{
  const renderer={isWebGLRenderer:true,extensions:{has:()=>true}};
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  assert.equal(backgroundDisplays(renderer,scene,camera,true,600),undefined);
  assert.equal(typeof backgroundDisplays(renderer,scene,camera,true,599),'function');
  assert.equal(typeof backgroundDisplays(renderer,scene,camera,false,900),'function');
});
