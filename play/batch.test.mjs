import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {batchRigid} from './batch.js';

test('木材图集只在指定时合批，保留各板的 UV、独立招牌和转轴',()=>{
  const root=new T.Group(),pivot=new T.Group(),map=new T.Texture(),source=[];
  root.add(pivot);
  const plank=new T.MeshLambertMaterial({map,color:0xb8876b});
  for(let i=0;i<2;i++){
    const part=new T.Mesh(new T.BoxGeometry(),plank),uv=part.geometry.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setY(j,(uv.getY(j)+i)/8);
    source.push(...uv.array);
    part.position.x=i;part.rotation.z=i*.4;
    pivot.add(part);
  }
  const label=new T.Mesh(new T.PlaneGeometry(),new T.MeshLambertMaterial({map:new T.Texture()}));
  pivot.add(label);
  batchRigid(root);
  assert.equal(pivot.children.length,3);
  batchRigid(root,new Set(),map);
  assert.equal(pivot.parent,root);
  assert.equal(label.parent,pivot);
  assert.equal(pivot.children.length,2);
  const timber=pivot.children.find(o=>o!==label);
  assert.equal(timber.material.map,map);
  assert.deepEqual([...timber.geometry.attributes.uv.array],source);
});
