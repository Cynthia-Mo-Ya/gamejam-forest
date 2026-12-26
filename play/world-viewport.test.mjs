import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene} from './vendor/three.module.min.js';
import {worldViewport} from './render/world-viewport.ts';
import {qualityLevels} from './runtime/quality.ts';

test('开场借用横屏画幅，退出后恢复玩家设置，释放旧画布上的窗口和设备监听器',t=>{
  const env={window:new EventTarget(),innerWidth:844,innerHeight:390,devicePixelRatio:3};
  for(const [name,value] of Object.entries(env)){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
    t.after(()=>{if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]});
  }
  const canvas=new EventTarget(),camera=new PerspectiveCamera(70),sizes=[],calls=[];
  let paused=false,width=0,height=0,dpr=0;
  const renderer={
    isWebGLRenderer:true,domElement:canvas,
    getContext(){calls.push('timer');return {}},
    getSize(out){return out.set(width,height)},
    getPixelRatio(){return dpr},
    setDrawingBufferSize(w,h,r){width=w;height=h;dpr=r;sizes.push([w,h,r])},
    render(){calls.push('paint')}
  };
  const light={
    setQuality(level,compact=false){calls.push([level.shadow,level.grass,compact])},
    finishPrefetch(){calls.push('complete')}
  };
  const view=worldViewport(renderer,new Scene(),camera,true,()=>paused);
  assert.deepEqual(sizes,[[844,390,1.45]]);
  assert.equal(view.apply(light),false);
  view.filmSize(768,light,()=>assert.fail());
  assert.equal(camera.aspect,16/9);
  assert.deepEqual(sizes.at(-1),[768,432,1]);
  paused=true;
  window.dispatchEvent(new Event('resize'));
  assert.equal(sizes.length,2);
  view.setQuality('medium');
  assert.ok(view.apply(light));
  assert.deepEqual(calls,['timer',[512,.4,true]]);
  view.filmSize(0,light,()=>calls.push('chips'));
  assert.deepEqual(calls.slice(-4),[[1024,.7,false],'complete','chips','paint']);
  assert.equal(camera.aspect,844/390);
  assert.deepEqual(view.requested(),qualityLevels(true).medium);
  view.suspend();
  innerWidth=920;
  window.dispatchEvent(new Event('resize'));
  assert.equal(camera.aspect,844/390);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(calls.at(-1),'timer');
  view.resume(light);
  assert.equal(camera.aspect,920/390);
  const total=calls.length;
  view.dispose();view.dispose();
  view.resume(light);
  window.dispatchEvent(new Event('resize'));
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(calls.length,total);
});
