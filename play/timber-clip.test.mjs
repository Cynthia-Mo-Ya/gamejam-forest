import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {stumpHeight} from '../packages/gameplay/harvest.ts';
import {stumpFrom,fallingCrown} from './render/forest/timber.ts';
import {prepareCut} from './render/forest/cut-geometry.ts';

// The first two triangles share an edge crossing y=1. The branch at
// vertex 4 touches the plane but must not enlarge the exposed trunk.
const positions=[[1,0,0],[0,4,1],[-1,0,0],[0,4,-1],[8,1,0]];
function stem(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions.flat(),3));
  for(const [name,size,offset] of [['normal',3,-8],['color',3,0],['uv',2,4]]){
    const data=Array.from({length:positions.length*size},(_,i)=>(i+offset)/16);
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  }
  g.setIndex([0,1,2, 2,1,3, 0,2,4, 1,3,4]);
  g.userData.stemIndexCount=6;
  const near=new T.Group();
  near.add(new T.Mesh(g),new T.Mesh());
  new T.Group().add(near);
  return near;
}

// A number denotes an original corner. A pair denotes the intersection
// one quarter of the way from its lower endpoint to its upper endpoint.
function checkBark(source,bark,corners,indices){
  assert.deepEqual([...bark.index.array],indices);
  for(const [key,{array,itemSize}] of Object.entries(source.attributes)){
    const expected=[];
    for(const corner of corners){
      const [a,b]=Array.isArray(corner)?corner:[corner,corner];
      for(let k=0;k<itemSize;k++)expected.push((3*array[a*itemSize+k]+array[b*itemSize+k])/4);
    }
    assert.equal(bark.attributes[key].itemSize,itemSize);
    assert.deepEqual(bark.attributes[key].array,new Float32Array(expected),key);
  }
}

test('蓄力裁切与直接命中产生相同的树桩、切面和树冠，使用命中时的树皮',()=>{
  const near=stem(),tree={kind:'birch',index:13},base=stumpHeight(tree);
  const prepared=prepareCut(tree,{geometry:near.children[0].geometry,scaleY:near.scale.y});
  const bark=near.children[0].material=new T.MeshLambertMaterial();
  const stump=stumpFrom(tree,near,prepared),direct=stumpFrom(tree,near);
  const crown=fallingCrown(near,base,prepared),other=fallingCrown(near,base);
  assert.equal(stump.children[0].geometry,prepared.root);
  assert.equal(stump.getObjectByName('EndGrain').geometry,prepared.top);
  assert.equal(stump.children[0].material,bark);
  assert.equal(crown.group.getObjectByName('UpperStem').geometry,prepared.crown);
  for(const name of ['RootBark','EndGrain','UpperStem']){
    const a=(stump.getObjectByName(name)??crown.group.getObjectByName(name)).geometry;
    const b=(direct.getObjectByName(name)??other.group.getObjectByName(name)).geometry;
    b.computeBoundingSphere();
    assert.deepEqual(a.boundingSphere,b.boundingSphere);
    assert.deepEqual(a.index.array,b.index.array);
    for(const key of Object.keys(b.attributes))assert.deepEqual(a.attributes[key].array,b.attributes[key].array);
  }
  crown.dispose();other.dispose();
});

test('倒树淡出后停止提交，剧情跳回时恢复树冠和透明度',()=>{
  const near=stem(),log={x:94,y:62,height:.24,axis:{x:1,y:0,z:0},rotation:[0,0,0,1]};
  near.children[1].material.alphaTest=.4;
  const crown=fallingCrown(near),leaves=crown.group.children[0].children[1];
  crown.update({log,fade:.75});
  // Smoothstep at .75 leaves 5/32 of the original opacity.
  assert.equal(leaves.material.alphaTest,.0625);
  crown.update({log,fade:1});
  assert.equal(crown.group.visible,false);
  assert.equal(leaves.material.alphaTest,.0625);
  crown.update({log,fade:.5});
  assert.equal(crown.group.visible,true);
  assert.equal(leaves.material.opacity,.5);
  assert.equal(leaves.material.alphaTest,.2);
  crown.dispose();
});

test('树桩裁切保留四边形绕序、切面上的顶点和树皮属性，年轮只取主干轮廓',()=>{
  const near=stem(),tree={kind:'oak',index:0};
  near.scale.y=stumpHeight(tree);
  const stump=stumpFrom(tree,near);
  checkBark(near.children[0].geometry,stump.getObjectByName('RootBark').geometry,
    [0,[0,1],[2,1],2, 2,[2,1],[2,3], 0,2,4, 4,4,4],
    [0,1,2,0,2,3, 4,5,6, 7,8,9, 10,11,12]);
  const cap=stump.getObjectByName('EndGrain').geometry;
  cap.computeBoundingBox();
  assert.ok(cap.boundingBox.max.x>.75&&cap.boundingBox.max.x<1);
});

test('树冠反向裁切时沿用原法线、颜色与 UV 插值，完全在切面以下的面被剔除',()=>{
  const near=stem(),source=near.children[0].geometry,base=stumpHeight({index:0});
  near.scale.y=base+2.36;
  const crown=fallingCrown(near,base);
  checkBark(source,crown.group.getObjectByName('UpperStem').geometry,
    [[0,1],1,[2,1], [2,1],1,3,[2,3], 4,4,4, 1,3,4],
    [0,1,2, 3,4,5,3,5,6, 7,8,9, 10,11,12]);
  crown.dispose();
  const empty=fallingCrown(near,10);
  checkBark(source,empty.group.getObjectByName('UpperStem').geometry,[],[]);
  empty.dispose();
});

test('倒树保留传统叶片着色钩子，节点材质不引入额外程序变体',async()=>{
  const {MeshLambertNodeMaterial}=await import('./vendor/three.webgpu.min.js');
  const near=stem(),leaves=near.children[1];
  leaves.material.onBeforeCompile=()=>{};
  const gl=fallingCrown(near);
  assert.equal(gl.group.children[0].children[1].material.onBeforeCompile,leaves.material.onBeforeCompile);
  gl.dispose();
  leaves.material=new MeshLambertNodeMaterial();
  const node=fallingCrown(near);
  assert.equal(Object.hasOwn(node.group.children[0].children[1].material,'onBeforeCompile'),false);
  node.dispose();
});
