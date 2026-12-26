import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {plantForest} from './render/forest/forest.ts';
import {paint} from './render/scene/palette.js';
import {placeProps} from './render/scene/scenery.js';
import {gameLayout} from '../packages/world/game-layout.ts';
import {surface} from '../packages/gameplay/travel.ts';
import {stumpFrom,fallingCrown} from './render/forest/timber.ts';
import {prepareCut} from './render/forest/cut-geometry.ts';
import {notch} from './render/forest/chop-effects.ts';
import {fellingPreview,stumpHeight} from '../packages/gameplay/harvest.ts';
import {meshResources,releaseClone,releaseModel} from './render/release-view.ts';
import layout from '../design/layout.json' with {type:'json'};

const coat=(tint,mix=100)=>({tint,mix});
const close=(actual,expected,tolerance=2e-5)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' ≠ '+expected);

test('发布地图的染色树和复制树按树种批量提交，保留树号、树根和非等比缩放',()=>{
  const map=gameLayout(layout),scene=new T.Scene();
  const {trees,cutSource}=plantForest(scene,map,{},(x,y)=>surface(map,x,y));
  const draws=scene.children.filter(o=>o.isInstancedMesh&&o.visible);
  assert.equal(draws.reduce((sum,o)=>sum+o.count,0),map.trees.length*2);
  assert.ok(draws.length<=new Set(map.trees.map(t=>t.kind)).size*4);
  const slots=new Map(),matrix=new T.Matrix4(),scale=new T.Vector3();
  for(const [i,tree] of map.trees.entries()){
    assert.equal(trees[i].userData.treeIndex,i);
    assert.equal(trees[i].parent,null);
    const name='Woodland_'+tree.kind+'_wood';
    const painted=tree.paint?.bark?.mix>0||tree.paint?.all?.mix>0;
    const batch=scene.getObjectByName(name+(painted?'_painted':''));
    const slot=slots.get(batch)??0;
    slots.set(batch,slot+1);
    batch.getMatrixAt(slot,matrix);
    close(matrix.elements[12],tree.x-96);
    close(matrix.elements[13],surface(map,tree.x,tree.y)+(tree.rootOffset??0));
    close(matrix.elements[14],tree.y-64);
    scale.setFromMatrixScale(matrix);
    close(scale.x,tree.scale);
    close(scale.z,tree.depthScale);
    if(tree.heightScale!==tree.scale||tree.depthScale!==tree.scale){
      close(scale.y,cutSource(i).scaleY);
      assert.equal(trees[i].parent,null);
    }
    if(painted){
      const source=scene.getObjectByName(name).geometry;
      assert.equal(batch.geometry.attributes.position,source.attributes.position);
      assert.equal(batch.geometry.index,source.index);
      assert.ok(!source.attributes.treeTint&&batch.geometry.attributes.treeTint.isInstancedBufferAttribute);
    }
  }
});

test('大批不同颜色的树按树种合批，批量砍伐后矩阵、颜色与树号仍逐棵匹配',()=>{
  // Synthetic grid independent of the published map and map instance IDs.
  const width=31,kinds=['pine','birch','maple','oak'];
  const data=Array.from({length:width*21},(_,i)=>({
    x:80+i%width,y:30+Math.floor(i/width),kind:kinds[i%kinds.length],scale:1,
    paint:i%7?{all:coat('#'+(0x305300+i).toString(16),60+i%41)}:null,
  }));
  const scene=new T.Scene(),color=new T.Color();
  const {trees,update,prepareForest}=plantForest(scene,{trees:data},{},()=>0);
  function check(){
    const seen=new Uint8Array(data.length);
    const draws=scene.children.filter(o=>o.isInstancedMesh&&o.visible);
    assert.equal(draws.length,kinds.length*4);
    for(const batch of draws){
      const {treeDye}=batch.geometry.attributes,m=batch.instanceMatrix.array;
      for(let slot=0;slot<batch.count;slot++){
        const column=Math.round(m[slot*16+12]+96)-80,row=m[slot*16+14]+64-30;
        const index=row*width+column,tree=data[index];
        assert.ok(batch.name.startsWith('Woodland_'+tree.kind+'_'));
        assert.equal(!!treeDye,!!tree.paint);
        if(treeDye){
          assert.equal('#'+color.fromBufferAttribute(treeDye,slot).getHexString(),tree.paint.all.tint);
          close(treeDye.getW(slot),tree.paint.all.mix/100);
        }
        seen[index]++;
      }
    }
    for(const [i,tree] of data.entries()){
      assert.equal(seen[i],tree.cut||tree.hits?0:2);
      assert.equal(!!trees[i].parent,!!tree.hits&&!tree.cut);
    }
  }
  check();
  for(const [i,tree] of data.entries()){
    tree.cut=i%11===0;
    tree.hits=i%17===0?1:0;
  }
  update({trees:data},null,1);prepareForest();check();
  for(const tree of data){tree.cut=false;tree.hits=0}
  update({trees:data},null,2);prepareForest();check();
});

// Compare against the independent, per-vertex CPU paint path.
for(const mobile of [false,true])test((mobile?'触屏':'桌面')+'树冠随机色差、整体染色和分区覆盖与参考算法逐顶点一致',t=>{
  const previous=globalThis.matchMedia;
  globalThis.matchMedia=()=>({matches:mobile});
  t.after(()=>{if(previous)globalThis.matchMedia=previous;else delete globalThis.matchMedia});
  const paints=[
    {all:coat('#63823a'),bark:coat('#825d3a')},
    {leaves:coat('#717bfe',35)},
    {all:coat('#c03414',80),leaves:coat('#ee2a21',0)},
    {bark:coat('#4c2545',42),leaves:coat('#db6e4a',67)},
  ];
  const data=['pine','birch','maple','oak'].map((kind,i)=>({
    x:86+i,y:63,kind,scale:1,grove:i===2,paint:paints[i],
  }));
  const scene=new T.Scene(),ground=()=>1;
  const {trees,cutSource}=plantForest(scene,{trees:data},{},ground);
  const original=plantForest(new T.Scene(),{trees:data.map(tree=>({...tree,paint:null}))},{},ground);
  const tint=new T.Color(),pigment=new T.Color(),rgb=new T.Color(),shade=new T.Color();
  for(const [i,tree] of data.entries()){
    const object=original.trees[i];
    paint({id:'tree-'+i,object,category:'树木'},tree.paint);
    const preview=cutSource(i);
    assert.equal(trees[i].parent,null);
    const near=trees[i].userData.near;
    assert.equal(trees[i].parent,null);
    assert.equal(preview.geometry,near.children[0].geometry);
    assert.equal(preview.scaleY,near.scale.y);
    for(const [k,part] of ['wood','leaves'].entries()){
      const reference=object.userData.near.children[k].geometry.attributes.color;
      const individual=near.children[k].geometry.attributes.color;
      assert.deepEqual(individual.array,reference.array);
      const batch=scene.getObjectByName('Woodland_'+tree.kind+'_'+part+'_painted');
      if(!batch)continue;
      const {treeTint,treeDye,color}=batch.geometry.attributes;
      tint.fromBufferAttribute(treeTint,0);
      pigment.fromBufferAttribute(treeDye,0);
      for(let j=0;j<color.count;j++){
        rgb.fromBufferAttribute(color,j).multiply(tint);
        const tone=(.2126*rgb.r+.7152*rgb.g+.0722*rgb.b)/treeTint.getW(0);
        rgb.lerp(shade.copy(pigment).multiplyScalar(T.MathUtils.clamp(.14+.86*tone,.08,1.75)),treeDye.getW(0));
        close(rgb.r,reference.getX(j),1e-6);
        close(rgb.g,reference.getY(j),1e-6);
        close(rgb.b,reference.getZ(j),1e-6);
      }
    }
  }
});

test('染色批次仅在换树时上传颜色，远近、镜面、伐倒和再生均不会串色',()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(70,16/9,.04,620);
  const data=[10,-10].map((z,index)=>({index,x:96,y:64+z,kind:'pine',scale:1,
    paint:{all:coat(index?'#0000ff':'#ff0000')}}));
  const {update,prepareForest,trees,cutSource}=plantForest(scene,{trees:data},{},()=>0);
  const wood=scene.getObjectByName('Woodland_pine_wood_painted');
  const far=scene.getObjectByName('Woodland_pine_wood_far_painted');
  const colors=batch=>{
    const attr=batch.geometry.attributes.treeDye;
    return Array.from({length:batch.count},(_,i)=>new T.Color().fromBufferAttribute(attr,i).getHex());
  };
  function frame(z,reflection=false){
    cam.position.set(0,3,z);
    update({trees:data},cam,z);
    prepareForest(cam,reflection);
  }
  frame(35);
  const {treeTint,treeDye}=wood.geometry.attributes;
  const versions=[treeTint.version,treeDye.version];
  frame(36);
  assert.deepEqual(colors(wood),[0xff0000,0x0000ff]);
  assert.deepEqual([treeTint.version,treeDye.version],versions);
  frame(120);
  assert.deepEqual(colors(far),[0xff0000,0x0000ff]);
  frame(0,true);
  assert.deepEqual(colors(wood),[0x0000ff]);
  assert.deepEqual(treeDye.updateRanges,[{start:0,count:4}]);
  frame(120);
  assert.deepEqual(colors(far),[0xff0000,0x0000ff]);
  const tree=data[1],cut=prepareCut(tree,cutSource(1));
  assert.equal(trees[1].parent,null);
  tree.hits=1;
  frame(0);
  assert.ok(!wood.visible&&!far.visible);
  const near=trees[1].userData.near;
  assert.ok(near.visible);
  assert.equal(trees[1].parent,scene);
  tree.cut=true;
  frame(0);
  assert.ok(!trees[1].visible&&!trees[1].parent);
  const stump=stumpFrom(tree,near,cut),crown=fallingCrown(near,stumpHeight(tree),cut);
  for(const part of [stump.getObjectByName('RootBark'),crown.group.getObjectByName('UpperStem')]){
    const color=part.geometry.attributes.color;
    assert.ok(color.getZ(0)>0);
    close(color.getX(0),0);
  }
  crown.dispose();
  tree.hits=0;tree.cut=false;
  frame(35);
  assert.ok(!near.visible&&!trees[1].parent);
  assert.deepEqual(colors(wood),[0xff0000,0x0000ff]);
});

test('取消染色树预览后重试会重新烘色，命中直接复用暂存的树皮和树冠',t=>{
  const tree={index:0,x:96,y:64,kind:'pine',scale:1,paint:{all:coat('#63823a')}};
  const scene=new T.Scene();
  const {trees,cutSource,clearCutPreview}=plantForest(scene,{trees:[tree]},{},()=>0);
  const colors=scene.getObjectByName('Woodland_pine_leaves').geometry.attributes.color;
  const clone=t.mock.method(colors,'clone');
  let source,cut;
  const advance=fellingPreview(target=>{
    source=cutSource(target.index,true);
    cut=prepareCut(target,source);
  },()=>{source=cut=null;clearCutPreview()});
  advance({pendingSnap:[tree]});
  const cancelled=source.geometry;
  assert.equal(clone.mock.callCount(),1);
  advance(null);
  advance({pendingSnap:[tree]});
  assert.equal(trees[0].children.length,0);
  assert.equal(trees[0].parent,null);
  assert.notEqual(source.geometry,cancelled);
  assert.equal(clone.mock.callCount(),2);
  const near=trees[0].userData.near,crown=fallingCrown(near,stumpHeight(tree),cut);
  assert.equal(near.children[0].geometry,source.geometry);
  assert.equal(crown.group.getObjectByName('UpperStem').geometry,cut.crown);
  advance(null);
  assert.equal(clone.mock.callCount(),2);
  assert.equal(crown.group.children[0].children[1].geometry.attributes.color,clone.mock.calls[1].result);
  crown.dispose();
});

test('相同树皮复用切面来源，树冠随机色差独立，砍痕和淡出仅释放私有材质',()=>{
  const data=[0,1].map(index=>({index,x:80+index,y:55,kind:'oak',scale:1,
    paint:{all:coat('#8e9d53'),bark:coat('#7f4d48')}}));
  const {trees,cutSource}=plantForest(new T.Scene(),{trees:data},{},()=>0);
  const near=trees[0].userData.near,other=trees[1].userData.near;
  assert.equal(cutSource(0).geometry,cutSource(1).geometry);
  assert.notEqual(near.children[1].geometry,other.children[1].geometry);
  const shared=near.children.map(mesh=>mesh.material);
  let releases=0;
  for(const mat of shared)mat.addEventListener('dispose',()=>assert.fail('释放了共享材质'));
  const scars=notch(near);
  near.children[0].material.addEventListener('dispose',()=>releases++);
  scars.remove();
  assert.equal(near.children[0].material,shared[0]);
  const crown=fallingCrown(near,stumpHeight(data[0]));
  for(const mesh of crown.group.children[0].children)mesh.material.addEventListener('dispose',()=>releases++);
  crown.dispose();
  assert.equal(releases,3);
});

test('同色道具独立裁剪、显隐和移动，释放一个副本不影响共用网格和材质',()=>{
  const source=new T.BoxGeometry();
  source.setAttribute('color',new T.BufferAttribute(new Float32Array(source.attributes.position.count*3).fill(1),3));
  const material=new T.MeshLambertMaterial({vertexColors:true});
  const pile=new T.InstancedMesh(source,material,2),straw=new T.Mesh(source,material);
  const scene=new T.Scene();
  scene.add(pile,straw);
  const sceneData={edits:{},deleted:[],paint:{},copies:[]};
  for(let i=1;i<=3;i++){
    const id='copy-'+i;
    sceneData.copies.push({source:'hay',id,p:[i*8,1,0],r:[0,0,0],s:[1,1,1]});
    sceneData.paint[id]={all:coat(i===3?'#b0b0b0':'#989490')};
  }
  const [plain,a,b,c]=placeProps(scene,{sceneData},'hay',[pile,straw]);
  for(const i of [0,1]){
    assert.equal(plain.children[i].geometry,source);
    assert.equal(a.children[i].geometry,b.children[i].geometry);
    assert.equal(a.children[i].material,b.children[i].material);
    assert.notEqual(a.children[i].geometry,c.children[i].geometry);
    assert.notDeepEqual(a.children[i].geometry.attributes.color.array,c.children[i].geometry.attributes.color.array);
  }
  assert.ok(source.attributes.color.array.every(value=>value===1));
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
  camera.position.copy(a.position);
  camera.position.z+=5;
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  const eye=new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const i of [0,1]){
    assert.ok(eye.intersectsObject(a.children[i]));
    assert.ok(!eye.intersectsObject(b.children[i]));
  }
  a.children[1].visible=false;
  assert.ok(b.children[1].visible);
  a.children[0].setMatrixAt(0,new T.Matrix4().makeTranslation(7,0,0));
  a.children[0].computeBoundingSphere();
  assert.notEqual(a.children[0].boundingSphere.center.x,b.children[0].boundingSphere.center.x);
  assert.equal(b.children[0].instanceMatrix.array[12],0);
  const shared=meshResources(a);
  const released=new Map();
  for(const asset of [...shared,a.children[0].instanceMatrix,b.children[0].instanceMatrix]){
    asset.addEventListener('dispose',()=>released.set(asset,(released.get(asset)??0)+1));
  }
  releaseClone(a);
  assert.deepEqual([...released.keys()],[a.children[0].instanceMatrix]);
  assert.equal(b.parent,scene);
  releaseModel(scene);
  assert.equal(released.size,shared.size+2);
  for(const count of released.values())assert.equal(count,1);
});

test('宠物店展示动物保留原贴图和材质色，室内配色根据纹理明暗混合',()=>{
  const object=new T.Group();
  const material=new T.MeshStandardMaterial({map:new T.Texture()});
  material.onBeforeCompile=shader=>{shader.uniforms.basePass={value:1}};
  const animal=new T.SkinnedMesh(new T.BufferGeometry(),material);
  object.add(animal);
  const swatch='#bb9c7c';
  paint({id:'pets',object,category:'建筑'},{all:coat('#96a0a2'),inside:coat(swatch,70)});
  assert.notEqual(animal.material,material);
  assert.equal(animal.material.map,material.map);
  assert.equal(material.color.getHex(),0xffffff);
  assert.equal(animal.material.color.getHex(),0xffffff);
  const shader={uniforms:{},fragmentShader:'#include <color_fragment>'};
  animal.material.onBeforeCompile(shader,{});
  assert.equal(shader.uniforms.basePass.value,1);
  assert.deepEqual(shader.uniforms.coatTint.value.toArray(),[...new T.Color(swatch).toArray(),.7]);
  assert.match(shader.fragmentShader,/valueY = dot\(diffuseColor.rgb/);
  assert.match(animal.material.customProgramCacheKey(),/coat-tint$/);
});
