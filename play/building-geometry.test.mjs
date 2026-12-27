import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from './vendor/three.module.min.js';
import {BuildingGeometry} from './render/town/building-geometry.ts';
import {batch} from './render/town/building-batch.ts';

test('建筑缓冲区能扩容到 32 位索引，下一座房子从零开始且不会覆盖旧数据',()=>{
  const buffer=new BuildingGeometry(),tint=new T.Color(0x99aacc);
  for(let i=0;i<65538;i++)buffer.vertex(i%3,Math.floor(i/3),i%2,tint,.125,.375);
  for(let i=0;i<65538;i+=3)buffer.triangle(i,i+1,i+2);
  const first=buffer.finish();
  assert.ok(first.index.array instanceof Uint32Array);
  assert.equal(first.index.array.at(-1),65537);
  assert.equal(first.attributes.position.count,65538);
  assert.equal(first.attributes.position.getY(65537),21845);
  assert.equal(first.attributes.color.getZ(65537),Math.fround(tint.b));
  assert.equal(first.attributes.uv.getX(65537),.125);
  assert.equal(buffer.vertices,0);
  assert.equal(buffer.count,0);

  for(let i=0;i<3;i++)buffer.vertex(i+2,7,i%2,tint,.5,.25);
  buffer.triangle(2,1,0);
  const second=buffer.finish();
  assert.deepEqual(second.index.array,new Uint16Array([2,1,0]));
  assert.equal(second.attributes.position.count,3);
  assert.equal(second.attributes.uv.getX(0),.5);
  assert.equal(first.attributes.uv.getX(0),.125);
  assert.equal(first.attributes.position.getY(0),0);
  assert.equal(first.index.array[0],0);
});

test('建筑按距离在完整、简化与隐藏间切换，复用的写入区不影响已完成的批次',()=>{
  const scene=new T.Scene(),mat=new T.MeshLambertMaterial(),buffer=new BuildingGeometry();
  const b=batch(scene,mat,'Test',33,false,buffer);
  const side=b.facade(96,64);
  side.panel(0,0,0,4,4,0xff0000);
  const far=b.count();
  side.box(0,0,.1,1,1,.1,0x00ff00);
  const update=b.finish(far,10);
  const mesh=scene.children[0],g=mesh.geometry;
  const next=batch(scene,mat,'Other',34,false,buffer);
  next.facade(46,64).box(0,2,0,8,8,8,0x112233);
  next.finish(0);
  const camera=new T.PerspectiveCamera();
  for(const [z,visible,count] of [[0,true,42],[100,true,6],[250,false,6],[0,true,42]]){
    camera.position.set(0,10,z);
    update(camera);
    assert.equal(mesh.visible,visible);
    assert.equal(g.drawRange.count,count);
  }
  assert.equal(mesh.position.y,10);
  assert.equal(g.attributes.color.getX(0),1);
});
