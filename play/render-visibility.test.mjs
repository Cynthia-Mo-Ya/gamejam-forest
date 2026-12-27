import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {aimReflection} from './render/cabin/dressing-mirror.ts';
import {groundVisibility} from './render/landscape/terrain-visibility.ts';
import {rockVisibility} from './render/landscape/rock-visibility.ts';
import {plantForest} from './render/forest/forest.ts';
import {cabinVisibility} from './render/cabin/cabin-visibility.ts';
import {bearTraces} from './render/actors/bear-traces.ts';

test('空脚印和远处脚印跳过绘制与上传，近处只保留最近 96 枚并支持再次出现',()=>{
  const scene=new T.Scene();
  const s={x:10,y:8,bearBarriers:[],bearTracks:[]};
  const {update}=bearTraces(scene,s,()=>2);
  const marks=scene.getObjectByName('BearTracks');
  const empty=()=>{
    const version=marks.instanceMatrix.version;
    update();
    assert.equal(marks.visible,false);
    assert.equal(marks.count,0);
    assert.equal(marks.instanceMatrix.version,version);
  };
  empty();
  const track={x:60,y:8,yaw:0,life:1,kind:'heavy'};
  s.bearTracks=[track];
  update();
  assert.equal(marks.visible,true);
  assert.equal(marks.count,1);
  assert.equal(marks.material.forceSinglePass,true);
  s.bearTracks.push(...Array(96).fill({...track,x:60.001}));
  empty();
  s.x=12;
  update();
  assert.equal(marks.count,96);
  assert.equal(marks.visible,true);
  s.bearTracks.length=0;
  empty();
});

test('熊脚印只上传变化的姿态，淡出、地面变化和远近交替时保持正确',()=>{
  const scene=new T.Scene(),matrix=new T.Matrix4();
  const first={x:0,y:3,yaw:0,life:16,kind:'heavy'};
  const second={...first,x:70};
  const s={x:30,y:3,bearBarriers:[],bearTracks:[first,second]};
  let ground=2;
  const {update}=bearTraces(scene,s,()=>ground);
  const marks=scene.getObjectByName('BearTracks');
  let version=marks.instanceMatrix.version;
  function check(changed,x,scale){
    update();
    if(changed)version++;
    assert.equal(marks.instanceMatrix.version,version);
    marks.getMatrixAt(0,matrix);
    assert.equal(matrix.elements[12],x-96);
    assert.ok(Math.abs(matrix.elements[13]-ground-.044)<1e-6);
    assert.ok(Math.abs(matrix.getMaxScaleOnAxis()-scale)<1e-6);
  }
  first.life=1;
  check(false,0,1.42);
  second.yaw=.4;
  check(true,0,1.42);
  first.life=.5;
  check(true,0,.71);
  ground=3;
  check(true,0,.71);
  s.x=67;
  check(true,70,1.42);
  assert.equal(marks.count,1);
  s.x=30;
  check(true,0,.71);
  assert.equal(marks.count,2);
  first.kind='brush';
  check(true,0,.58);
  check(false,0,.58);
});

test('木屋内视野保留前门和所有窗洞的远景，走进门槛解除剔除',()=>{
  const clip=cabinVisibility([13,89,27,101]);
  const point=(x,y,z)=>new T.Vector3(x-96,y,z-64);
  const box=new T.Box3(),size=new T.Vector3(.05,.05,.05);
  for(const cs of [T.WebGLCoordinateSystem,T.WebGPUCoordinateSystem]){
    const camera=new T.PerspectiveCamera(75,1.8,.04,620);
    camera.coordinateSystem=cs;
    camera.updateProjectionMatrix();
    camera.position.copy(point(20,1.6,95));
    function through(x,y,z){
      const p=point(x,y,z);
      camera.lookAt(p);camera.updateMatrixWorld();
      const visible=clip(camera);
      assert.ok(visible(box.setFromCenterAndSize(camera.position,size)));
      return visible(box.setFromCenterAndSize(p.lerp(camera.position,-2),size));
    }
    for(const slot of [[27,1,95],[27,1.7,91.75],[27,1.7,98.25],[15.8,2.1,89],
      [19.2,2.1,89],[17.98,1.92,101],[24.99,1.77,101]])assert.ok(through(...slot));
    for(const wall of [[13,2,95],[27,1.7,97],[27,3.2,95],[19.2,.8,89],[23,2,89],[20,2,101]]){
      assert.equal(through(...wall),false);
    }
    camera.position.copy(point(26.9,1.6,95));
    assert.equal(clip(camera),null);
    camera.position.copy(point(28,1.6,95));
    assert.equal(clip(camera),null);
  }
});

test('地形在横移、掉头和瞬移后仍覆盖全部可见方格，静止时不重复上传',()=>{
  const w=151,h=101;
  const geo=new T.PlaneGeometry(w,h,w,h);
  const mesh=new T.Mesh(geo),index=geo.index;
  const original=index.array.slice(),gpu=index.array.slice();
  const prepare=groundVisibility(mesh,w+1,h+1);
  const camera=new T.OrthographicCamera(-31,31,27,-27,.1,20);
  // Apply only the marked GPU writes, including after an empty view. The
  // terrain has partial tiles on both edges and a partial corner.
  function frame(x,y){
    camera.position.set(x,y,10);
    prepare(camera);
    let uploaded=0;
    for(const {start,count} of index.updateRanges){
      gpu.set(index.array.subarray(start,start+count),start);
      uploaded+=count;
    }
    index.clearUpdateRanges();
    const {start,count}=geo.drawRange;
    const cells=new Set();
    for(let i=start;i<start+count;i+=6){
      const a=gpu[i],col=a%(w+1),row=Math.floor(a/(w+1)),cell=row*w+col;
      assert.ok(!cells.has(cell)&&col<w&&row<h);
      cells.add(cell);
      for(let j=0;j<6;j++)assert.equal(gpu[i+j],original[cell*6+j]);
    }
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      if(Math.abs(i+.5-w/2-x)<31&&Math.abs(h/2-j-.5-y)<27)assert.ok(cells.has(j*w+i));
    }
    return {uploaded,count};
  }
  assert.notEqual(index.usage,T.DynamicDrawUsage);
  // Prepare twice before the renderer consumes the initial pending writes.
  camera.position.set(0,0,10);
  prepare(camera);
  const firstVersion=index.version;
  const first=frame(0,0);
  assert.equal(index.version,firstVersion);
  assert.ok(first.count>0&&first.count<index.count);
  assert.equal(frame(0,0).uploaded,0);
  const moved=frame(15,0);
  assert.ok(moved.uploaded>0&&moved.uploaded<moved.count);
  for(const pos of [[53,33],[-65,-36],[64,-48],[4,0],[-43,23]])frame(...pos);
  assert.equal(frame(300,300).count,0);
  assert.equal(frame(0,0).count,first.count);
});

test('山岩批次保留视野外的投影，切回主相机后恢复颜色与位置，河床单独裁剪',()=>{
  const wall=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),3);
  wall.castShadow=true;
  for(let i=0;i<3;i++){
    wall.setMatrixAt(i,new T.Matrix4().makeTranslation(i*10,0,-5));
    wall.setColorAt(i,new T.Color().setScalar(i+1));
  }
  wall.computeBoundingSphere();
  const river=new T.Mesh(new T.BoxGeometry(1,1,100));
  river.position.set(10,0,0);
  const prepare=rockVisibility([wall],river);
  function view(x){
    const c=new T.OrthographicCamera(-2,2,2,-2,.1,10);
    c.position.x=x;c.updateMatrixWorld();
    return c;
  }
  function frame(eye,sun){
    const light=view(sun);
    prepare(view(eye),new T.Frustum().setFromProjectionMatrix(
      light.projectionMatrix.multiply(light.matrixWorldInverse)));
    return Array.from({length:wall.count},(_,i)=>[wall.instanceMatrix.array[i*16+12],wall.instanceColor.getX(i)]);
  }
  assert.deepEqual(frame(20,10),[[10,2],[20,3]]);
  assert.ok(wall.castShadow&&river.castShadow);
  assert.notEqual(wall.instanceMatrix.usage,T.DynamicDrawUsage);
  assert.notEqual(wall.instanceColor.usage,T.DynamicDrawUsage);
  const version=wall.instanceMatrix.version;
  frame(20,10);
  assert.equal(wall.instanceMatrix.version,version);
  assert.deepEqual(frame(0,40),[[0,1]]);
  assert.ok(!wall.castShadow&&!river.visible);
  assert.deepEqual(frame(10,40),[[10,2]]);
  assert.ok(river.visible&&!river.castShadow);
  assert.deepEqual(frame(40,40),[]);
  assert.ok(!wall.visible);
  assert.deepEqual(frame(20,10),[[10,2],[20,3]]);
});

test('树林批次只上传可见实例，单棵砍伐和再生不会造成重复或消失',()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(75,1,.1,60);
  const data=[-10,10,15].map(z=>({x:96,y:64+z,kind:'pine',scale:1}));
  const {trees,update,prepareForest}=plantForest(scene,{trees:data},{},()=>0);
  const visible=()=>scene.children.filter(o=>o.isInstancedMesh&&o.visible);
  function draw(){
    update({trees:data},cam,1);
    prepareForest(cam);
    return visible().map(o=>o.count);
  }
  assert.deepEqual(draw(),[1,1]);
  for(const o of visible())assert.deepEqual(o.instanceMatrix.updateRanges,[{start:0,count:16}]);
  assert.ok(trees.every(o=>!o.parent));
  data[0].hits=1;
  assert.deepEqual(draw(),[]);
  assert.equal(trees[0].parent,scene);
  assert.ok(trees[0].userData.near.visible);
  data[0].hits=0;
  assert.deepEqual(draw(),[1,1]);
  assert.ok(!trees[0].userData.near.visible);
  cam.rotation.y=Math.PI;
  assert.deepEqual(draw(),[2,2]);
});

for(const mobile of [false,true])test((mobile?'手机':'桌面')+'同色树合批，砍击、倒树与再生只切换对应单棵',t=>{
  const previous=globalThis.matchMedia;
  globalThis.matchMedia=()=>({matches:mobile});
  t.after(()=>{if(previous)globalThis.matchMedia=previous;else delete globalThis.matchMedia});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(75,1,.1,150);
  const data=[96,98].map(x=>({x,y:24,kind:'pine',scale:1,paint:{
    all:{tint:'#63823a',mix:100},bark:{tint:'#825d3a',mix:100}
  }}));
  const {trees,update,prepareForest}=plantForest(scene,{trees:data},{},()=>0);
  function check(count,film=false){
    update({trees:data},camera,1);
    prepareForest(camera,false,null,film);
    const visible=scene.children.filter(o=>o.isInstancedMesh&&o.visible);
    assert.deepEqual(visible.map(o=>o.count),[count,count]);
    for(const o of visible){
      assert.equal(o.name.endsWith('_far_painted'),film);
      const color=o.geometry.getAttribute('treeDye');
      assert.equal(color.getW(0),1);
      assert.equal(color.getY(0)>color.getX(0),o.name.includes('leaves'));
    }
    return visible;
  }
  if(mobile)check(2,true);
  const [wood,leaves]=check(2);
  assert.ok(trees.every(o=>!o.parent));
  const near=trees[0].userData.near;
  assert.ok(!near.visible);
  for(const [i,batch] of [wood,leaves].entries()){
    const {position,color}=near.children[i].geometry.attributes;
    assert.equal(position,batch.geometry.attributes.position);
    assert.equal(color.getY(0)>color.getX(0),i===1);
  }
  data[0].hits=1;
  check(1);
  assert.ok(near.visible&&!trees[1].parent);
  data[0].cut=true;
  check(1);
  Object.assign(data[0],{cut:false,hits:0});
  check(2);
  assert.ok(!near.visible);
});

test('同树种不同配色共享批次，单独染色的树不影响其余树',()=>{
  const scene=new T.Scene();
  const data=['#ff0000','#00ff00','#ff0000','#00ff00','#0000ff'].map((tint,i)=>({
    x:96+i,y:24,kind:'oak',scale:1,paint:{all:{tint,mix:100}}
  }));
  const {trees,update,prepareForest}=plantForest(scene,{trees:data},{},()=>0);
  update({trees:data},null,0);
  prepareForest();
  const leaves=scene.children.filter(o=>o.isInstancedMesh&&o.visible&&o.name.includes('leaves'));
  assert.deepEqual(leaves.map(o=>o.count),[5]);
  const {treeDye}=leaves[0].geometry.attributes;
  for(const [i,tree] of data.entries()){
    assert.deepEqual(new T.Color().fromBufferAttribute(treeDye,i),new T.Color(tree.paint.all.tint));
    assert.equal(treeDye.getW(i),1);
  }
  assert.ok(trees.every(tree=>!tree.parent));
  const version=treeDye.version;
  prepareForest();
  assert.equal(treeDye.version,version);
  data[0].hits=1;
  update({trees:data},null,1);
  prepareForest();
  assert.equal(leaves[0].count,4);
  assert.equal(treeDye.getY(0),1);
  assert.equal(treeDye.getZ(3),1);
});

test('小屋镜面共享顶点，只提交玻璃前方的方格，不改变主视野索引或阴影批次',()=>{
  for(const cs of [T.WebGLCoordinateSystem,T.WebGPUCoordinateSystem]){
    const scene=new T.Scene(),geo=new T.PlaneGeometry(144,144,144,144).rotateX(-Math.PI/2);
    const mesh=new T.Mesh(geo);scene.add(mesh);
    const prepare=groundVisibility(mesh,145,145);
    const eye=new T.PerspectiveCamera(65,1.5,.1,180);
    eye.coordinateSystem=cs;eye.updateProjectionMatrix();
    eye.position.set(0,25,68);eye.lookAt(0,0,0);
    prepare(eye);
    const buffer=geo.index.array.slice(),range={...geo.drawRange};
    geo.index.clearUpdateRanges();
    const camera=new T.PerspectiveCamera();
    camera.coordinateSystem=cs;
    assert.ok(aimReflection(camera,new T.Vector3(0,2,4),new T.Vector3(0,1.32,0)));
    prepare(camera,true);
    const mirror=scene.children.find(o=>o!==mesh);
    assert.ok(!mesh.visible&&mirror.visible);
    const g=mirror.geometry;
    assert.equal(g.attributes.position,geo.attributes.position);
    assert.ok(g.index!==geo.index&&g.drawRange.count>0&&g.drawRange.count<range.count);
    for(let i=0;i<g.drawRange.count;i++){
      const z=g.attributes.position.getZ(g.index.array[i]);
      assert.ok(z>=-24&&z<=32+24);
    }
    assert.notEqual(g.index.usage,T.DynamicDrawUsage);
    const version=g.index.version;
    prepare(camera,true);
    assert.equal(g.index.version,version);
    prepare(eye);
    assert.ok(mesh.visible&&!mirror.visible);
    assert.equal(scene.children.length,2);
    assert.deepEqual(geo.drawRange,range);
    assert.deepEqual(geo.index.array,buffer);
    assert.deepEqual(geo.index.updateRanges,[]);
  }
});

test('远树保留树干、树冠、姿态和颜色，镜面不影响主视图的切换区间',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1.8,.04,620);
  const data=['pine','maple','birch','oak'].map((kind,i)=>({x:96+i*2,y:64,kind,scale:1}));
  const {prepareForest,update}=plantForest(scene,{trees:data},{},()=>0);
  update({trees:data},camera,1);
  function frame(z,reflection=false){
    camera.position.z=z;
    prepareForest(camera,reflection);
    return scene.children.filter(o=>o.isInstancedMesh&&o.visible);
  }
  const near=frame(85);
  const far=frame(105);
  assert.equal(near.length,8);
  assert.equal(far.length,8);
  for(const mesh of near){
    const simple=far.find(o=>o.name===mesh.name+'_far');
    assert.ok(simple.geometry.index.count<mesh.geometry.index.count/2);
    assert.deepEqual(simple.instanceMatrix.array,mesh.instanceMatrix.array);
    assert.deepEqual(simple.instanceColor?.array,mesh.instanceColor?.array);
  }
  assert.deepEqual(frame(4,true),near);
  assert.deepEqual(frame(90),far);
  assert.deepEqual(frame(86),near);
  assert.deepEqual(frame(90),near);
  camera.zoom=2;camera.updateProjectionMatrix();
  assert.deepEqual(frame(120),near);
  camera.zoom=1;camera.updateProjectionMatrix();
  data[0].hits=1;
  update({trees:data},camera,2);
  assert.equal(frame(105).length,6);
  data[0].hits=0;
  update({trees:data},camera,2);
  assert.equal(frame(105).length,8);
});

test('小阴影贴图使用简化的投影，主视图、镜面与切回高清的树形不变',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1.8,.04,620);
  const sun=new T.DirectionalLight();
  sun.castShadow=true;
  scene.add(sun,sun.target);
  sun.position.set(0,25,10);
  camera.position.set(0,2,12);
  const {prepareForest}=plantForest(scene,{trees:[{x:96,y:64,kind:'pine',scale:1}]},{},()=>0);
  const leaves=scene.getObjectByName('Woodland_pine_leaves');
  const shadow=scene.getObjectByName(leaves.name+'_shadow');
  const full=leaves.geometry;
  for(const size of [4096,2048,1024,4096]){
    sun.shadow.mapSize.set(size,size);
    prepareForest(camera);
    assert.ok(shadow.visible&&shadow.castShadow);
    assert.equal(shadow.count,0);
    shadow.onBeforeShadow();
    assert.equal(shadow.count,1);
    shadow.onAfterShadow();
    assert.equal(shadow.count,0);
    assert.equal(leaves.geometry,full);
    assert.equal(shadow.geometry,size===4096?full:scene.getObjectByName(leaves.name+'_far').geometry);
    prepareForest(camera,true);
    assert.ok(!shadow.visible&&leaves.visible);
    sun.shadow.autoUpdate=false;
    prepareForest(camera);
    assert.ok(!shadow.visible&&leaves.visible);
    sun.shadow.autoUpdate=true;
  }
});
