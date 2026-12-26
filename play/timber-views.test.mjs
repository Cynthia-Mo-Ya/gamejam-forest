import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {cutLog,firewood} from './render/forest/timber.ts';
import {motionHistory} from './render/motion.ts';
import {snapTrees} from '../packages/gameplay/snap.ts';
import {gameLayout} from '../packages/world/game-layout.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {timberViews} from './render/forest/timber-views.ts';
import {chop} from '../tools/cg/chop.js';

function setup(){
  const scene=new T.Scene(),templates=new Map();
  const s={drops:[],cargo:[],carrying:null,x:91,y:53,yaw:0,air:0,bears:[]};
  const motion=motionHistory(s);
  function model(kind='pine'){
    if(!templates.has(kind)){
      const log=cutLog(kind);
      log.traverse(o=>{if(o.isMesh)o.material.map??=new T.Texture()});
      templates.set(kind,log);
    }
    return templates.get(kind);
  }
  const update=timberViews(scene,model,motion.placeLog);
  const draw=(alpha=1)=>update(motion.frame(alpha));
  const batches=()=>scene.children.filter(o=>o.isInstancedMesh);
  const singles=()=>scene.children.filter(o=>!o.isInstancedMesh);
  function summary(){
    const result={objects:0,bark:0,ends:0,triangles:0};
    scene.traverse(o=>{
      if(!o.isMesh)return;
      const count=o.isInstancedMesh?o.count:1;
      result.objects++;
      result.bark+=o.name==='LogBark'?count:0;
      result.ends+=o.name==='EndGrain'?count*(o.isInstancedMesh?2:1):0;
      result.triangles+=count*o.geometry.index.count/3;
    });
    return result;
  }
  return {scene,s,motion,model,draw,batches,singles,summary,singleLog:update.single};
}
const log=(x,kind='pine',y=53)=>({x,y,kind,height:1.2,radius:.24,rotation:[0,0,0,1]});
const loadLogs=(n,kind='birch')=>Array.from({length:n},(_,i)=>log(81+(i%7)*.52,kind,81+(Math.floor(i/7)-1)*.65));
const expected=(n,objects=2)=>({objects,bark:n,ends:n*2,triangles:n*460});
function watch(items){
  const count=new Map();
  for(const item of new Set(items)){
    count.set(item,0);
    item.addEventListener('dispose',()=>count.set(item,count.get(item)+1));
  }
  return n=>{for(const [item,value] of count)assert.equal(value,n,item.name||item.type||'instanceMatrix')};
}

test('正式地图响指的 12 根松木在倒下、落地和静止时只用两个网格',async()=>{
  const {s,scene,draw,batches,summary}=setup();
  const trees=snapTrees(gameLayout(await loadValleyLayout()).trees,{x:105,y:51.5},()=>.5);
  assert.equal(trees.length,12);
  s.drops=trees.map(({kind,x,y})=>({...log(x,kind,y),falling:true,rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2]}));
  draw();
  assert.deepEqual(summary(),expected(12));
  const pair=batches();
  for(const d of s.drops)Object.assign(d,{height:.29,falling:false,rotation:[0,0,0,1]});
  draw();
  const versions=pair.map(p=>p.instanceMatrix.version);
  draw();
  assert.deepEqual(scene.children,pair);
  assert.deepEqual(pair.map(p=>p.instanceMatrix.version),versions);
  assert.ok(pair.every(p=>p.castShadow&&p.receiveShadow&&p.frustumCulled&&p.boundingSphere.radius<34));
  assert.deepEqual(summary(),expected(12));
});

test('21 根满载原木、跨帧插值和整车移动均匹配原克隆坐标，睡眠时不重复上传',()=>{
  const {s,model,motion,draw,batches,summary}=setup();
  s.cargo=loadLogs(21);
  motion.capture();
  for(const [i,d] of s.cargo.entries()){
    d.x+=.74;d.y-=.4;d.height+=.43;d.radius=.19+i*.006;
    d.rotation=new T.Quaternion().setFromEuler(new T.Euler(.04*i,.1*i,.031*i)).toArray();
  }
  const raw=structuredClone(s);
  for(const alpha of [.35,.7,1]){
    draw(alpha);assert.deepEqual(summary(),expected(21));
    const pose=model('birch').clone(),matrix=new T.Matrix4(),tip=new T.Vector3();
    for(const [i,d] of s.cargo.entries()){
      motion.placeLog(d,pose);
      pose.scale.set(1,d.radius/.205,d.radius/.205);
      pose.updateMatrixWorld(true);
      const expected=pose.getObjectByName('LogBark').matrixWorld.elements.map(Math.fround);
      for(const mesh of batches()){
        mesh.getMatrixAt(i,matrix);
        assert.deepEqual(matrix.elements,expected);
        assert.ok(matrix.determinant()>0);
        const p=mesh.geometry.attributes.position;
        for(let j=0;j<p.count;j++){
          tip.fromBufferAttribute(p,j).applyMatrix4(matrix);
          assert.ok(mesh.boundingSphere.containsPoint(tip));
        }
      }
    }
  }
  assert.deepEqual(s,raw);
  const pair=batches();
  for(const d of s.cargo)d.x+=84;
  draw();
  assert.deepEqual(batches(),pair);
  for(const mesh of pair)assert.ok(mesh.boundingSphere.center.x>60);
  const versions=pair.map(o=>o.instanceMatrix.version);
  draw();assert.deepEqual(pair.map(o=>o.instanceMatrix.version),versions);
});

test('尺寸、法线、纹理、顶点颜色和翻面顺序符合四种原型，变更只在动态视图生效',()=>{
  const {s,draw,model,batches}=setup();
  for(const kind of ['pine','birch','oak','maple']){
    s.drops=loadLogs(3,kind);draw();
    const [bark,end]=batches(),prototype=model(kind);
    const front=prototype.getObjectByName('EndGrain');
    assert.equal(bark.geometry,prototype.getObjectByName('LogBark').geometry);
    assert.equal(end.material,front.material);
    assert.notEqual(end.geometry,front.geometry);
    assert.equal(prototype.getObjectsByProperty('name','EndGrain').length,2);
    const n=front.geometry.attributes.position.count,ii=front.geometry.index;
    const {attributes,index}=end.geometry;
    assert.equal(index.count,ii.count*2);
    for(const [key,a] of Object.entries(front.geometry.attributes)){
      const b=attributes[key];assert.equal(b.count,a.count*2);
      for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++){
        const sign=k===1&&(key==='position'||key==='normal')?-1:1;
        assert.equal(b.getComponent(i,k),a.getComponent(i,k));
        assert.equal(b.getComponent(i+n,k),sign*a.getComponent(i,k));
      }
    }
    for(let i=0;i<ii.count;i+=3){
      for(const [k,j] of [0,2,1].entries()){
        assert.equal(index.getX(i+k),ii.getX(i+k));
        assert.equal(index.getX(i+ii.count+k),ii.getX(i+j)+n);
      }
    }
    const cabin=new T.Scene();
    firewood(cabin,null,prototype.clone());
    assert.deepEqual(cabin.children.map(o=>o.count),[9,9,9]);
  }
});

test('单根及双根保留过场模型，第三根到达、扛起、放下和远端持有均无重复显示',()=>{
  const {s,scene,draw,batches,singles,summary,model}=setup();
  const [a,b,c,d]=loadLogs(4);
  s.drops=[a];draw();
  const solo=scene.getObjectByName('Timber_birch');
  assert.ok(solo.getObjectByName('LogBark'));
  assert.equal(solo.getObjectsByProperty('name','EndGrain').length,2);
  const nodes=[];solo.traverse(n=>nodes.push(n));
  const retired=watch(nodes);
  s.drops.push(b);draw();assert.equal(singles()[0],solo);
  s.drops.push(c);s.cargo.push(c);draw();
  retired(1);assert.deepEqual(summary(),expected(3));
  const pair=batches(),disposed=watch(pair.flatMap(o=>[o,o.instanceMatrix]));
  const shared=watch(pair.flatMap(o=>[o.geometry,o.material,o.material.map]));
  s.carrying=c;s.cargo=[];s.drops.pop();
  const carried=draw();
  assert.ok(carried&&carried.name==='Timber_birch'&&carried!==model('birch'));
  assert.deepEqual(summary(),expected(3,5));disposed(0);shared(0);
  carried.position.set(999,999,999);
  s.drops.push(d);assert.equal(draw(),carried);
  assert.ok(carried.position.x<999);
  assert.deepEqual(summary(),expected(4,5));
  s.carrying=null;s.drops.push(c);
  draw();assert.deepEqual(summary(),expected(4));assert.equal(carried.parent,null);
  Object.assign(c,{carrierId:'p2',height:-50});
  draw();assert.deepEqual(summary(),expected(4,5));
  assert.equal(singles()[0].position.y,-50);
  Object.assign(c,{carrierId:null,height:.3});
  draw();assert.deepEqual(summary(),expected(4));
  s.drops=[];draw();draw();assert.equal(scene.children.length,0);
  disposed(1);shared(0);
});

test('临界距离有余量，两地木堆与不同树种互不拖累剔除',()=>{
  const {s,draw,batches,summary}=setup();
  const edge=log(131.5);
  s.drops=[log(100),log(101),edge,log(215),log(216),log(217),log(100,'oak'),log(101,'oak')];
  draw();
  assert.deepEqual(summary(),expected(8,10));
  const parts=batches();
  for(const x of [132.1,131.9,134,135.9]){
    edge.x=x;draw();assert.deepEqual(batches(),parts);
    assert.ok(parts.every(p=>p.boundingSphere.radius<23));
  }
  edge.x=136.5;draw();assert.deepEqual(summary(),expected(8,13));
  edge.x=133;draw();assert.deepEqual(summary(),expected(8,13));
  edge.x=131;draw();assert.deepEqual(summary(),expected(8,10));
});

test('扩容、部分交货及多次清空时销毁实例与矩阵，模板及合并年轮保持共享',()=>{
  const {s,scene,draw,batches,motion,summary}=setup();
  let ends;
  for(let cycle=0;cycle<3;cycle++){
    s.drops=loadLogs(3);draw();
    const pair=batches(),disposeSmall=watch(pair.flatMap(o=>[o,o.instanceMatrix]));
    ends??=pair[1].geometry;
    assert.equal(ends,pair[1].geometry);
    const retained=watch(pair.flatMap(o=>[o.geometry,o.material,o.material.map]));
    s.drops=loadLogs(21);draw();
    disposeSmall(1);retained(0);
    const full=batches(),disposeLarge=watch(full.flatMap(o=>[o,o.instanceMatrix]));
    assert.equal(full[1].geometry,ends);
    assert.deepEqual(summary(),expected(21));
    s.drops.length=5;draw();assert.deepEqual(summary(),expected(5));disposeLarge(0);
    s.drops=[];motion.reset();draw();draw();
    assert.equal(scene.children.length,0);disposeLarge(1);retained(0);
  }
});

test('反复拿起和放下第三根原木时沿用同一批次，剩一根恢复独立模型',()=>{
  const {s,draw,batches,summary}=setup();
  s.drops=loadLogs(3);
  draw();
  const pair=batches();
  for(let i=0;i<8;i++){
    s.carrying=s.drops.pop();
    const held=draw();
    assert.equal(held.name,'Timber_birch');
    assert.deepEqual(summary(),expected(3,5));
    assert.equal(pair[0].count,2);
    s.drops.push(s.carrying);s.carrying=null;
    draw();
    assert.equal(held.parent,null);
    assert.deepEqual(summary(),expected(3));
    assert.equal(batches()[0],pair[0]);
    assert.equal(batches()[1],pair[1]);
  }
  s.drops.pop();draw();
  assert.deepEqual(summary(),expected(2));
  s.drops.pop();draw();
  assert.deepEqual(summary(),expected(1,3));
  assert.equal(batches().length,0);
});

test('开场倒木刀痕只落在本次掉落，回放和跳过不影响同名路障或共享树皮',()=>{
  const {scene,s,model,draw,singleLog}=setup();
  const oak=model('oak'),barrier=oak.clone();
  scene.add(barrier);
  const bark=o=>o.getObjectByName('LogBark').material;
  const shared=watch([bark(oak),bark(oak).map]);
  s.trees=[];
  s.trees[23]={kind:'oak',x:54,y:75,hits:0,marks:[],cut:false,wood:{hp:100}};
  const shot=chop({s,face(){}});
  let scar,disposed;
  for(let i=0;i<2;i++){
    shot.block(19);
    draw();
    const drop=s.drops[0],moving=scene.children.at(-1);
    shot.shoot(19,()=>{},{scene,trees:s.trees,g:()=>0,singleLog});
    assert.equal(bark(barrier),bark(oak));
    assert.notEqual(bark(moving),bark(oak));
    scar??=bark(moving);
    disposed??=watch([scar]);
    assert.equal(bark(moving),scar);
    shot.restore();
    assert.equal(bark(moving),bark(oak));
    s.drops=[];draw();
    assert.equal(moving.parent,null);
    assert.equal(singleLog(drop),undefined);
  }
  disposed(0);
  shot.dispose();
  disposed(1);shared(0);
});
