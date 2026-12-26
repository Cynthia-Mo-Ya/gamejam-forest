import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {sunlitView} from './render/sun-shadow.ts';

test('仅短暂复用同一投影的阴影，换光源、跳帧、转向、变焦和拍照都及时重绘',()=>{
  const scene=new T.Scene(),sun=new T.DirectionalLight(),camera=new T.PerspectiveCamera();
  const seen=[];
  const render=sunlitView({render(){seen.push(sun.shadow.autoUpdate)}},scene,sun);
  let time=1;
  function frame(refresh,step=.002){
    render(camera,time+=step);
    assert.equal(seen.pop(),refresh);
    assert.ok(sun.shadow.autoUpdate);
  }
  frame(true);
  sun.shadow.map={};
  frame(false);
  frame(true,.017);
  frame(false);
  sun.target.position.x+=.5;
  frame(true);
  sun.position.z+=3;
  frame(true);
  camera.rotation.y+=.1;
  frame(true);
  camera.position.z+=.4;
  frame(true);
  camera.fov=54;
  camera.updateProjectionMatrix();
  frame(true);
  frame(false);
  sun.shadow.needsUpdate=true;
  frame(true);
  sun.shadow.needsUpdate=false;
  frame(true,-1);
  render(camera);
  assert.equal(seen.pop(),true);
  frame(true);
  sun.shadow.autoUpdate=false;
  render(camera,time);
  assert.ok(!seen.pop()&&!sun.shadow.autoUpdate);
});

test('复用阴影时即便绘制异常也恢复光源更新',()=>{
  const sun=new T.DirectionalLight(),camera=new T.PerspectiveCamera();
  sun.shadow.map={};
  const render=sunlitView({render(){if(!sun.shadow.autoUpdate)throw Error('draw')}},new T.Scene(),sun);
  render(camera,1);
  assert.throws(()=>render(camera,1.002),/draw/);
  assert.ok(sun.shadow.autoUpdate);
});

test('刚刚绘制过镜子才复用世界矩阵，主视角仍然更新阴影，绘制失败也能还原',()=>{
  const sun=new T.DirectionalLight(),camera=new T.PerspectiveCamera(),scene=new T.Scene();
  sun.shadow.map={};
  const seen=[];
  const render=sunlitView({render(){
    seen.push([scene.matrixWorldAutoUpdate,sun.shadow.autoUpdate]);
    if(seen.length===2)throw Error('draw');
  }},scene,sun);
  render(camera,1,true);
  assert.equal(scene.matrixWorldAutoUpdate,true);
  assert.throws(()=>render(camera,1.005,true),/draw/);
  render(camera,1.02);
  assert.deepEqual(seen,[[false,true],[false,false],[true,true]]);
  scene.matrixWorldAutoUpdate=false;
  render(camera,2,true);
  assert.equal(scene.matrixWorldAutoUpdate,false);
});
