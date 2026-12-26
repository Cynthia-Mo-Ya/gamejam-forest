import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {batchRigid} from './render/batch.ts';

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

test('合批在局部坐标内变换顶点与法线，混用索引和非索引几何时不修改源数据',()=>{
  const root=new T.Group(),reference=[],source=new T.BoxGeometry();
  const saved=source.attributes.position.array.slice();
  for(const geometry of [source,source.toNonIndexed(),source]){
    const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color:0x573510+reference.length}));
    mesh.position.set(2,-1,reference.length);
    mesh.rotation.set(.24,.63,.91);
    mesh.scale.set(.3,2,4);
    mesh.updateMatrix();
    root.add(mesh);
    reference.push({g:geometry.clone().applyMatrix4(mesh.matrix),color:mesh.material.color});
  }
  batchRigid(root);
  assert.equal(root.children.length,1);
  const {attributes,index}=root.children[0].geometry;
  assert.equal(attributes.uv,undefined);
  let offset=0,cursor=0;
  for(const {g,color} of reference){
    const n=g.attributes.position.count;
    for(const name of ['position','normal']){
      assert.deepEqual(attributes[name].array.subarray(offset*3,(offset+n)*3),g.attributes[name].array);
    }
    for(let i=0;i<n;i++)assert.deepEqual(attributes.color.array.subarray((offset+i)*3,(offset+i+1)*3),
      new Float32Array(color.toArray()));
    for(let i=0;i<(g.index?.count??n);i++)assert.equal(index.getX(cursor++),offset+(g.index?.getX(i)??i));
    offset+=n;
  }
  assert.equal(cursor,index.count);
  assert.deepEqual(source.attributes.position.array,saved);
});

test('大批次超过 16 位索引容量时不截断最后一个顶点',()=>{
  const root=new T.Group(),plane=new T.PlaneGeometry(1,1,255,254);
  root.add(new T.Mesh(plane),new T.Mesh(plane));
  batchRigid(root);
  const {index,attributes}=root.children[0].geometry;
  assert.ok(index.array instanceof Uint32Array);
  assert.ok(index.array.subarray(-6).includes(attributes.position.count-1));
});

test('再合批保留已有顶点色，蒙皮、实例、透明与高亮材质留给各自的绘制路径',()=>{
  const root=new T.Group();
  const box=new T.BoxGeometry(),ink=new T.MeshLambertMaterial({color:0x2e9f64});
  const dark=new T.MeshLambertMaterial({color:0x3b2571});
  root.add(new T.Mesh(box,ink),new T.Mesh(box,dark));
  batchRigid(root);
  const [pair]=root.children;
  const original=pair.geometry.attributes.color.array.slice();
  const glass=new T.Mesh(box,new T.MeshLambertMaterial({transparent:true,opacity:.36}));
  const glow=new T.Mesh(box,new T.MeshLambertMaterial({emissive:0xffff00}));
  const pile=new T.InstancedMesh(box,ink,3),skin=new T.SkinnedMesh(box,ink);
  root.add(new T.Mesh(box,ink),glass,glow,pile,skin);
  batchRigid(root);
  assert.equal(root.children.length,5);
  for(const kept of [glass,glow,pile,skin])assert.equal(kept.parent,root);
  const group=root.children.find(o=>o.material.vertexColors);
  assert.deepEqual(group.geometry.attributes.color.array.slice(0,original.length),original);
  assert.equal(group.geometry.attributes.position.count,box.attributes.position.count*3);
  assert.equal(box.attributes.color,undefined);
});

test('透明度和背面绘制规则不同的板材不会串用第一个材质',()=>{
  const root=new T.Group(),box=new T.BoxGeometry();
  for(const settings of [{},{side:T.DoubleSide},{depthWrite:false},{opacity:.3,transparent:true},{opacity:.6,transparent:true}]){
    root.add(new T.Mesh(box,new T.MeshLambertMaterial(settings)));
  }
  const parts=root.children.slice();
  batchRigid(root);
  assert.deepEqual(root.children,parts);
});
