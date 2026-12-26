import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {skateTrails} from './render/actors/skate-trails.ts';

test('滑板翻板拖尾按骑手单独生成，结束与离场释放资源',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),deck=new T.Group();
  scene.add(deck);
  const trail=skateTrails(scene,camera,{matches:false});
  const state={thirdPerson:true,trick:{id:'kick'},flip:.3,air:1,onRock:false};
  trail(state,deck,1/60);
  deck.position.x=.1;
  trail(state,deck,1/60);
  const line=scene.getObjectByName('Skate_Trail');
  const sparks=scene.getObjectByName('Skate_Sparks');
  const resources=[line,line.geometry,line.material,sparks,sparks.geometry,sparks.material,
    sparks.instanceMatrix,sparks.instanceColor];
  const releases=resources.map(()=>0);
  resources.forEach((resource,i)=>resource.addEventListener('dispose',()=>releases[i]++));
  assert.ok(line.visible);
  state.flip=0;
  trail(state,deck,1/60);
  assert.equal(line.visible,false);
  trail.dispose();
  assert.ok(releases.every(n=>n===1));
  assert.equal(scene.getObjectByName('Skate_Trail'),undefined);
  assert.equal(scene.getObjectByName('Skate_Sparks'),undefined);
});

test('拖尾只提交两侧仍在寿命内的连续轨迹，转身和落地可独立裁剪',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,16/9,.04,620),deck=new T.Group();
  const update=skateTrails(scene,camera,{matches:false});
  const line=scene.getObjectByName('Skate_Trail'),sparks=scene.getObjectByName('Skate_Sparks');
  const {attributes:{position,color},index,drawRange}=line.geometry;
  const state={thirdPerson:true,trick:{id:'kick'},flip:.3,air:1};
  const point=new T.Vector3(),frustum=new T.Frustum(),projection=new T.Matrix4();
  function visible(mesh,z){
    camera.lookAt(0,0,z);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    return !mesh.frustumCulled||mesh.intersectsFrustum(frustum);
  }
  const times=[];
  let time=0;
  for(const dt of [1/60,1/60,...Array(32).fill(1/144),...Array(32).fill(1/240),.08,.09,1/60]){
    time+=dt;
    times.unshift(time);
    while(times.length>24||time-times.at(-1)>.15)times.pop();
    deck.position.set(time*4,1,26);
    deck.rotation.set(time*3,time*5,time*2);
    update(state,deck,dt);
    if(times.length<2){assert.ok(!line.visible);continue}
    assert.ok(line.visible);
    const n=times.length;
    assert.equal(drawRange.count,(n-1)*24);
    const start=position.count/2-3*n;
    for(const attr of [position,color]){
      assert.deepEqual(attr.updateRanges,[{start:start*attr.itemSize,count:n*6*attr.itemSize}]);
    }
    for(let i=drawRange.start;i<drawRange.start+drawRange.count;i++){
      const j=index.getX(i);
      assert.ok(j>=start&&j<start+n*6);
      assert.ok(line.geometry.boundingSphere.containsPoint(point.fromBufferAttribute(position,j)));
    }
    for(const side of [-1,1]){
      const tip=new T.Vector3(side*.5,.2,side*.073).applyQuaternion(deck.quaternion).add(deck.position);
      const slot=side<0?start+1:position.count/2+1;
      assert.ok(point.fromBufferAttribute(position,slot).distanceTo(tip)<1e-5);
    }
  }
  assert.equal(visible(line,-1),false);
  assert.equal(visible(line,1),true);
  Object.assign(state,{trick:null,air:0,flip:0});
  update(state,deck,1/60);
  assert.ok(!line.visible&&sparks.visible);
  assert.equal(visible(sparks,-1),false);
  assert.equal(visible(sparks,1),true);
  update.dispose();
});
