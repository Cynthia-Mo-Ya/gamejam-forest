import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {cabinMirror,facingMirror} from './cabin-mirror.js';
import {aimReflection} from './dressing-mirror.js';
import {objective} from './guidance.js';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';

const layout=await loadValleyLayout(),mirror=cabinMirror(layout);
const front={x:mirror.x,y:mirror.y+1.8,yaw:-Math.PI/2};

test('必须站在镜前朝向镜面，远处、背面、跳起和骑行时不触发换装',()=>{
  assert.ok(facingMirror(front,mirror));
  assert.ok(facingMirror({...front,x:front.x-1.3,yaw:-1.1},mirror));
  assert.ok(facingMirror({...front,yaw:0,thirdPerson:true,viewYaw:-Math.PI/2},mirror));
  assert.equal(facingMirror({...front,thirdPerson:true,viewYaw:Math.PI},mirror),false);
  assert.equal(facingMirror(front,cabinMirror({})),false);
  for(const change of [{yaw:Math.PI/2},{yaw:0},{y:mirror.y-.3},{y:mirror.y+2.8},{x:mirror.x-2.1},
    {air:.3},{dodge:.1},{driving:true},{skating:true},{mapOpen:true},{chase:true}]){
    assert.equal(facingMirror({...front,...change},mirror),false);
  }
});

test('镜前的换装指令只触发一帧，保留当前位置、视角、装备和进度',()=>{
  const {state:s,step}=createSim(layout);
  step(.02,{camera:true});
  const run={...front,hp:2,coins:346,jeans:2,axe:3,thirdPerson:s.thirdPerson};
  Object.assign(s,run);
  step(.02);
  assert.equal(s.tradeAction,'换装');
  assert.match(s.hint,/表情屋/);
  assert.equal(objective(s,false),undefined);
  for(let i=0;i<2;i++){
    step(.02,{trade:true,forward:1});
    assert.equal(s.openMirror,true);
    for(const key of Object.keys(run))assert.equal(s[key],run[key]);
    step(.02);
    assert.equal(s.openMirror,false);
  }
  s.yaw=Math.PI/2;
  step(.02,{trade:true});
  assert.ok(!s.openMirror&&!s.atMirror&&s.tradeAction!=='换装');
});

test('正看、斜看和贴近时，反射相机贴合镜面四边，裁掉墙后的物体',()=>{
  const center=new T.Vector3(-74,1.29,25.765),camera=new T.PerspectiveCamera();
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
  assert.equal(aimReflection(camera,center,center),false);
  for(const [x,y,d] of [[0,0,2.5],[1.1,.92,3],[-.6,-.3,.15]]){
    const eye=center.clone().add(new T.Vector3(x,y,d));
    assert.ok(aimReflection(camera,eye,center));
    camera.updateMatrixWorld(true);
    near(camera.position.z,center.z-d);
    for(const a of [-1,1])for(const b of [-1,1]){
      const uv=center.clone().add(new T.Vector3(a*1.06,b*1.175,0)).project(camera);
      near(uv.x,-a);near(uv.y,b);near(uv.z,-1);
    }
    const behind=center.clone();behind.z-=.05;
    assert.ok(behind.project(camera).z < -1);
    const subject=center.clone().add(new T.Vector3(-.15,.23,1.4));
    const crossing=eye.clone().lerp(subject,d/(d+1.4));
    const uv=subject.project(camera);
    near(-uv.x,(crossing.x-center.x)/1.06);
    near(uv.y,(crossing.y-center.y)/1.175);
  }
});
