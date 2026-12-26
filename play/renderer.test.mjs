import test from 'node:test';
import assert from 'node:assert/strict';
import {WebGPURenderer} from './vendor/three.webgpu.min.js';
import {watchRenderer} from './runtime/renderer.js';

test('WebGPU 和 TSL 的 WebGL 后端先通知 Three.js，随后只发出一次重试提示',t=>{
  // No device initialization. Use the bundled renderer's loss handler so
  // the test also catches losing its receiver or bypassing its render guard.
  t.mock.method(console,'error',()=>{});
  for(const forceWebGL of [false,true]){
    const canvas=Object.assign(new EventTarget(),{width:640,height:360,style:{}});
    const renderer=new WebGPURenderer({canvas,forceWebGL});
    const info={api:forceWebGL?'WebGL':'WebGPU',message:'simulated'};
    if(forceWebGL){
      // The TSL fallback forwards this event during backend initialization.
      canvas.addEventListener('webglcontextlost',()=>renderer.onDeviceLost(info));
    }
    const calls=[];
    const graphics=watchRenderer(renderer,{
      failed(){calls.push(renderer._isDeviceLost?'retry':'still rendering')},
      interrupted(){calls.push('wait')},
      restored(){calls.push('resume')}
    });
    if(forceWebGL)canvas.dispatchEvent(new Event('webglcontextlost'));
    else renderer.onDeviceLost(info);
    renderer.onDeviceLost(info);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    assert.equal(graphics.failed,true);
    assert.equal(graphics.restoring,null);
    assert.deepEqual(calls,['retry']);
  }
});

test('传统 WebGL 等待上下文恢复再继续预热，每次恢复仅重绘一次',async()=>{
  const canvas=new EventTarget(),calls=[];
  const graphics=watchRenderer({domElement:canvas,isWebGLRenderer:true},{
    failed(){calls.push('retry')},
    interrupted(){calls.push('wait')},
    restored(){calls.push('redraw')}
  });
  const restore=()=>canvas.dispatchEvent(new Event('webglcontextrestored'));
  const lose=()=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
  restore();
  for(let i=0;i<2;i++){
    assert.equal(lose(),false);
    const waiting=graphics.restoring;
    const warm=waiting.then(()=>calls.push('warm'));
    assert.equal(lose(),false);
    assert.equal(graphics.restoring,waiting);
    assert.deepEqual(calls,['wait']);
    restore();
    restore();
    assert.equal(graphics.restoring,waiting);
    if(i===1){
      // Loss can return before the other restore listeners have finished.
      lose();
      await new Promise(resolve=>setTimeout(resolve,0));
      assert.equal(graphics.restoring,waiting);
      restore();
    }
    await warm;
    assert.deepEqual(calls.splice(0),['wait','redraw','warm']);
    assert.equal(graphics.restoring,null);
    assert.equal(graphics.failed,false);
  }
});
