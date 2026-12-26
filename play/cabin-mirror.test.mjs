import {frameMirror} from './render/mirror-camera.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {cabinMirror,facingMirror,mirrorEntrance} from '../packages/gameplay/cabin-mirror.ts';
import {aimReflection,dressingMirror} from './render/cabin/dressing-mirror.js';
import {objective} from '../packages/gameplay/guidance.ts';
import {createSim} from '../packages/simulation/sim.js';
import {loadValleyLayout} from './test-layout.mjs';

const layout=await loadValleyLayout(),mirror=cabinMirror(layout);
const front={x:mirror.x,y:mirror.y+1.8,yaw:-Math.PI/2};

test('穿衣镜复用阴影，把昼夜过渡的刷新留给主相机，绘制异常也恢复原状态',()=>{
  for(const isWebGPURenderer of [false,true]){
    const scene=new T.Scene(),sun=new T.DirectionalLight();
    sun.castShadow=true;
    scene.add(sun);
    const camera=new T.PerspectiveCamera(70,1.8,.04,620);
    camera.position.set(mirror.x-96,1.6,mirror.y-64+2);
    const shadowMap={autoUpdate:true,needsUpdate:false};
    const shadow=isWebGPURenderer?sun.shadow:shadowMap;
    let fail=false,draws=0;
    const renderer={
      isWebGPURenderer,shadowMap,
      getRenderTarget:()=>null,setRenderTarget(){},getClearColor(){},getClearAlpha:()=>1,setClearColor(){},
      render(){
        draws++;
        assert.equal(shadow.autoUpdate,false);
        assert.equal(shadow.needsUpdate,false);
        if(fail)throw Error('mirror');
      }
    };
    const reflect=dressingMirror(scene,layout,()=>0,renderer,true);
    for(const autoUpdate of [true,false]){
      shadow.autoUpdate=autoUpdate;
      shadow.needsUpdate=true;
      fail=!autoUpdate;
      if(fail)assert.throws(()=>reflect(camera),/mirror/);
      else reflect(camera);
      assert.equal(shadow.autoUpdate,autoUpdate);
      assert.equal(shadow.needsUpdate,true);
      assert.ok(scene.getObjectByName('Cabin_MirrorFrame').visible);
    }
    assert.equal(draws,2);
  }
});

test('远处穿衣镜复用同一视点，靠近、重入、拍照和捏脸立即更新',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1.8,.04,620);
  let renders=0;
  const renderer={
    shadowMap:{autoUpdate:true},
    getRenderTarget:()=>null,setRenderTarget(){},getClearColor(){},getClearAlpha:()=>1,setClearColor(){},
    render(room,eye){
      assert.ok(eye.userData.mirror&&!renderer.shadowMap.autoUpdate);
      assert.ok(!room.getObjectByName('Cabin_MirrorFrame').visible);
      renders++;
    }
  };
  const reflect=dressingMirror(scene,layout,()=>0,renderer,false);
  camera.position.set(mirror.x-96,1.6,mirror.y-64+8);
  assert.equal(reflect(camera,1,1),true);
  assert.equal(reflect(camera,1,1.01),undefined);
  assert.equal(renders,1);
  reflect(camera,1,1.035);
  camera.position.x+=.3;
  reflect(camera,1,1.04);
  assert.equal(renders,3);
  camera.rotation.y=Math.PI;
  reflect(camera,1,1.045);
  camera.rotation.y=0;
  reflect(camera,1,1.05);
  assert.equal(renders,4);
  reflect(camera);
  reflect(camera);
  assert.equal(renders,6);
  camera.position.z-=6;
  reflect(camera,1,1.06);
  reflect(camera,1,1.065);
  assert.equal(renders,8);
  assert.ok(renderer.shadowMap.autoUpdate&&scene.getObjectByName('Cabin_MirrorFrame').visible);
});

test('首次捏脸正对穿衣镜，保存后可走开，回家仍回到原位置',()=>{
  const {state:s,canWalk,step}=createSim(layout);
  const home=[s.x,s.y];
  Object.assign(s,mirrorEntrance(mirror));
  step(0);
  assert.ok(s.atMirror&&s.thirdPerson&&canWalk(s.x,s.y));
  assert.equal(s.tradeAction,'换装');
  assert.equal(s.openMirror,false);
  for(let i=0;i<35;i++)step(1/60,{forward:-1});
  assert.ok(!s.atMirror&&s.y>mirror.y+3);
  step(.016,{reset:true});
  assert.deepEqual([s.x,s.y],home);
});

test('全屏换装的背景与镜前游玩视角重合，切换横竖屏时镜子始终居中',()=>{
  const view=new T.PerspectiveCamera(),game=new T.PerspectiveCamera(70,16/9,.04,620);
  game.position.set(0,2.58,3.02);
  game.lookAt(0,1.08,0);
  game.updateMatrixWorld();
  const pose=game.matrixWorld.clone(),lens=game.projectionMatrix.clone();
  for(const [w,h] of [[1280,720],[844,390],[390,844],[1280,720]]){
    frameMirror(view,game,w,h);
    view.updateMatrixWorld();
    const face=new T.Vector3(0,1.33,-1.115).project(view);
    assert.ok(Math.abs(face.x)<1e-6&&Math.abs(face.y)<1);
    const restored=game.clone(false);
    restored.aspect=w/h;restored.updateProjectionMatrix();
    assert.ok(view.matrixWorld.equals(pose)&&view.projectionMatrix.equals(restored.projectionMatrix));
    assert.ok(game.matrixWorld.equals(pose)&&game.projectionMatrix.equals(lens));
  }
});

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
