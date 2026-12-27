import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {roadFlag} from './render/landscape/road-flag.ts';
import {roadFlags} from '../packages/world/roadside-collision.ts';

function pennant(){
  const scene=new T.Scene(),pole=new T.Box3(),camera=new T.PerspectiveCamera();
  const [x,z]=roadFlags[0];
  const batch={face(points){
    for(const p of points)pole.expandByPoint(new T.Vector3(...p));
  }};
  const update=roadFlag(scene,batch,x,z,-.055),flag=scene.getObjectByName('Roadside_Pennant');
  camera.position.copy(flag.position).z+=4;
  return {x,z,pole,camera,flag,update};
}

test('木屋路旗保持原位置和杆高，扣环固定，风吹时沿布纹弯曲且布段不伸长',()=>{
  const {x,z,pole,camera,flag,update}=pennant();
  assert.ok(Math.abs(pole.max.y-3.48)<1e-6);
  assert.equal(flag.position.x,x-96);
  assert.equal(flag.position.z,z-64);
  const {position:p,uv}=flag.geometry.attributes;
  const rest=p.clone(),a=new T.Vector3(),b=new T.Vector3();
  const segment=(attribute,i)=>a.fromBufferAttribute(attribute,i).distanceTo(b.fromBufferAttribute(attribute,i-1));
  let low=Infinity,high=-Infinity;
  for(let j=1;j<=55;j++){
    update(camera,j*.15);
    for(let i=0;i<p.count;i++){
      assert.ok(flag.geometry.boundingSphere.containsPoint(a.fromBufferAttribute(p,i)));
      if(uv.getX(i)<.09)assert.ok(a.equals(b.fromBufferAttribute(rest,i)),'布条离开固定扣');
      if(i&&uv.getX(i)>uv.getX(i-1))assert.ok(Math.abs(segment(p,i)-segment(rest,i))<1e-6);
    }
    low=Math.min(low,p.getZ(p.count-1));high=Math.max(high,p.getZ(p.count-1));
    assert.ok(flag.geometry.attributes.normal.array.every(Number.isFinite));
  }
  assert.ok(high-low>.35,'燕尾没有迎风展开');
});

test('远处暂停旗面更新，中距降低频率，零时刻恢复固定姿态',()=>{
  const {camera,flag,update}=pennant();
  const p=flag.geometry.attributes.position,initial=p.array.slice();
  // The Three common renderer uploads DynamicDrawUsage even without a new version.
  assert.notEqual(p.usage,T.DynamicDrawUsage);
  camera.position.z=flag.position.z+80;
  const version=p.version;
  update(camera,1);
  assert.equal(p.version,version);
  camera.position.z=flag.position.z+35;
  update(camera,2);update(camera,2.016);
  assert.equal(p.version,version+1);
  assert.notDeepEqual(p.array,initial);
  camera.position.z=flag.position.z+4;
  update(camera,2.032);update(camera,2.048);
  assert.equal(p.version,version+3);
  update(camera,0);update(camera);
  assert.deepEqual(p.array,initial);
  assert.equal(p.version,version+4);
});
