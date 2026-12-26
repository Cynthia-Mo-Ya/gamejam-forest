import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {meadow} from './render/landscape/valley.js';

const samplesPerPatch=17*17;
function meadowView(mobile=false){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,16/9,.04,620);
  const map={width:377,height:175};
  const field={cover:1,y:0,grass:new T.Color(0x83a847)};
  let samples=0;
  const sway=meadow(scene,(x,y)=>{
    assert.ok(x>=0&&x<=map.width&&y>=0&&y<=map.height);
    samples++;
    field.cover=x>=210?0:1;
    return field;
  },mobile,map);
  function frame(x,y,state={x,y},density=1){
    samples=0;
    camera.position.set(x-96,2,y-64);
    sway(camera,0,density,state);
    return samples;
  }
  function visible(){
    return scene.children.filter(m=>m.visible).map(m=>[m.name,m.count,m.geometry.index.count]).sort();
  }
  function prefetch(x,y,limit){
    samples=0;
    const ready=sway.prefetch(x,y,limit);
    assert.ok(samples<=limit*samplesPerPatch);
    return ready;
  }
  return {scene,frame,visible,prepare:sway.prepareView,prefetch,finish:sway.finishPrefetch};
}

test('沿途分帧预生成草地，横移、斜行和高速过格不集中重采样',()=>{
  for(const [dx,dy,patches,budget] of [[.2,0,13,1],[.2,.2,19,1],[.4,0,13,2]]){
    const {frame,scene,visible}=meadowView();
    assert.equal(frame(84,84),137*samplesPerPatch);
    let total=0;
    for(let i=1;i<Math.round(6/dx);i++){
      const n=frame(84+dx*i,84+dy*i);
      assert.ok(n<=budget*samplesPerPatch);
      total+=n;
    }
    assert.equal(total,patches*samplesPerPatch);
    const y=dy?90:84,arrival=meadowView();
    assert.equal(frame(90,y),0);
    arrival.frame(90,y);
    assert.deepEqual(visible(),arrival.visible());
    assert.equal(frame(84,84),0);
    assert.equal(scene.children.length,137+patches);
  }
});

test('站定环视可复用退出的草块，镜面和门窗裁剪只恢复当前视野',()=>{
  const {frame,visible,scene,prepare}=meadowView();
  const player={x:87,y:81};
  frame(84,81,player);
  const left=visible(),mesh=scene.getObjectByName('Meadow_48_78');
  const version=mesh.instanceMatrix.version;
  assert.ok(mesh.visible);
  assert.equal(frame(85,81,player),0);
  assert.equal(frame(90,81,player),13*samplesPerPatch);
  const right=visible();
  assert.ok(!mesh.visible);
  prepare(()=>false);
  assert.deepEqual(visible(),[]);
  prepare(()=>true);
  assert.deepEqual(visible(),right);
  prepare(null);
  assert.deepEqual(visible(),right);
  assert.equal(frame(84,81,player),0);
  assert.deepEqual(visible(),left);
  assert.equal(mesh.instanceMatrix.version,version);
});

test('手机横屏只预生成 109 块，跨格转身、倒车和镜面裁剪不漏掉可见草地',()=>{
  const {frame,visible,scene,prepare}=meadowView(true);
  assert.equal(frame(84,84),109*samplesPerPatch);
  let total=0;
  for(let i=1;i<15;i++){
    const n=frame(84+i*.4,84+i*.4);
    assert.ok(n<=2*samplesPerPatch);
    total+=n;
  }
  assert.equal(total,17*samplesPerPatch);
  assert.equal(frame(90,90),0);
  assert.equal(frame(84,84),0);
  // Force all neighbouring cells into the cache, including patches just
  // outside this smaller disk. Check the distance of every cached centre.
  const player={x:87,y:87};
  frame(84,84,player);
  for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
    if(!dx&&!dy)continue;
    for(let i=0;i<17;i++){
      player.x+=dx*.1;player.y+=dy*.1;
      frame(dx>0?89.9:84,dy>0?89.9:84,player);
    }
  }
  assert.equal(scene.children.length,157);
  for(const x of [84,86.95,89.999])for(const y of [84,87,89.999]){
    for(const density of [1,.7,.4]){
      assert.equal(frame(x,y,player,density),0);
      for(const m of scene.children){
        const c=m.boundingSphere.center;
        const d=(c.x+96-x)**2+(c.z+64-y)**2+Math.max(0,-c.y)**2;
        assert.equal(m.visible,d<27**2,m.name);
        if(!m.visible)continue;
        const fade=Math.max(0,(d-14**2)/(27**2-14**2));
        assert.equal(m.count,Math.ceil(Math.ceil(m.userData.blades*(1-.88*fade))*density));
      }
      const before=visible();
      prepare(()=>false);
      assert.deepEqual(visible(),[]);
      prepare(null);
      assert.deepEqual(visible(),before);
    }
  }
});

test('地图边缘、无草地块和瞬移后缓存有界，重建后的草色、矩阵和远近层级一致',()=>{
  for(const mobile of [false,true]){
    const {frame,visible,scene,prepare}=meadowView(mobile);
    frame(84,81,undefined,.7);
    const first=visible(),name='Meadow_96_78',mesh=scene.getObjectByName(name);
    const matrices=mesh.instanceMatrix.array.slice(),colors=mesh.instanceColor.array.slice();
    const sphere=mesh.boundingSphere.clone();
    for(const [x,y] of [[90,81],[96,87],[1,1],[-1,175],[376,174],[299,83],[450,230]]){
      frame(x,y);
      assert.ok(scene.children.length<=(mobile?157:193));
      if(x>=299){
        prepare(()=>true);
        assert.deepEqual(visible(),[]);
        prepare(null);
      }
    }
    frame(84,81,undefined,.7);
    assert.deepEqual(visible(),first);
    const rebuilt=scene.children.find(m=>m.visible&&m.name===name);
    assert.deepEqual(rebuilt.instanceMatrix.array,matrices);
    assert.deepEqual(rebuilt.instanceColor.array,colors);
    assert.ok(rebuilt.boundingSphere.equals(sphere));
    assert.ok(scene.children.length<=(mobile?157:193));
  }
});

test('跨镜头预取分摊采样量，不动当前画面，抵达后不重算，跳过后释放额外实例',()=>{
  for(const mobile of [false,true]){
    const {frame,visible,scene,prefetch,finish,prepare}=meadowView(mobile);
    const to=meadowView(mobile),maxPatches=mobile?157:193;
    frame(84,81);
    const original=visible();
    for(let i=0;i<60;i++){
      const ready=prefetch(186,120,3);
      assert.deepEqual(visible(),original);
      if(ready)break;
    }
    assert.ok(prefetch(186,120,3));
    prepare(()=>true);
    assert.deepEqual(visible(),original);
    assert.equal(frame(186,120),0);
    to.frame(186,120);
    assert.deepEqual(visible(),to.visible());
    for(const m of scene.children.filter(m=>m.visible)){
      const direct=to.scene.getObjectByName(m.name);
      assert.ok(m.boundingSphere.equals(direct.boundingSphere));
      assert.deepEqual(m.instanceMatrix.array.slice(0,16*m.count),direct.instanceMatrix.array.slice(0,16*m.count));
      assert.deepEqual(m.instanceColor.array.slice(0,3*m.count),direct.instanceColor.array.slice(0,3*m.count));
    }
    for(let i=0;i<20;i++){
      prefetch(i%2?24:260,70,5);
      frame(186+i*.42,120);
      assert.ok(scene.children.length<=2*maxPatches);
    }
    const disposals=[];
    for(const m of scene.children)m.addEventListener('dispose',()=>disposals.push(m));
    finish();
    frame(84,81);
    assert.deepEqual(visible(),original);
    assert.ok(scene.children.length<=maxPatches);
    assert.ok(disposals.length>0&&disposals.every(m=>!m.parent));
  }
});
