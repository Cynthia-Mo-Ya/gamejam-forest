import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {oval,box} from './render/cabin/cabin-kit.ts';
import {furnitureZone} from './render/cabin/furniture-batch.ts';

test('家具共用两种球面细节，批处理保留各自的变换且不会改写模板',()=>{
  const scene=new T.Scene();
  let fine,small;
  const zone=furnitureZone(scene,'props',group=>{
    small=oval(group,0x684933,0,1,0,.03).geometry;
    fine=oval(group,0x684933,1,1,0,.2).geometry;
    assert.equal(oval(group,0x684933,2,1,0,.02,.03,.06).geometry,small);
    assert.equal(oval(group,0x684933,3,1,0,.02,.03,.06,true).geometry,fine);
  });
  assert.notEqual(small,fine);
  assert.equal(zone.children.length,1);
  const baked=zone.children[0].geometry;
  const snapshot=baked.attributes.position.array.slice();
  baked.computeBoundingBox();
  assert.ok(baked.boundingBox.max.x>3&&baked.boundingBox.min.x<0);
  const another=furnitureZone(scene,'more',group=>oval(group,0xffffff,-7,1,0,.45));
  assert.notEqual(another.children[0].geometry,baked);
  assert.deepEqual(baked.attributes.position.array,snapshot);
  for(const shape of [small,fine]){
    shape.computeBoundingBox();
    assert.equal(shape.boundingBox.max.y,1);
    assert.equal(shape.boundingBox.min.y,-1);
  }
});

test('家具合批保留发光强度和深度写入差异，同材质透明件按顶点保存透明度',()=>{
  const zone=furnitureZone(new T.Scene(),'lighting',group=>{
    for(const options of [
      {emissiveIntensity:.8},{emissiveIntensity:1.2},
      {transparent:true,opacity:.6},{transparent:true,opacity:.4},
      {transparent:true,opacity:.3,depthWrite:false}
    ]){
      const material=new T.MeshStandardMaterial({emissive:0x101010,...options});
      box(group,material,0,1,0,.1,.1,.1);
    }
  });
  assert.equal(zone.children.length,4);
  const [dim,bright,depth,plain]=zone.children;
  assert.equal(dim.material.emissiveIntensity,.8);
  assert.equal(bright.material.emissiveIntensity,1.2);
  assert.ok(depth.material.transparent&&depth.material.depthWrite);
  assert.ok(plain.material.transparent&&!plain.material.depthWrite);
  const tint=depth.geometry.attributes.color;
  assert.equal(tint.itemSize,4);
  assert.equal(tint.getW(0),Math.fround(.6));
  assert.equal(tint.getW(tint.count-1),Math.fround(.4));
});
