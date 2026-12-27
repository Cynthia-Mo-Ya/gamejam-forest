import test from 'node:test';
import assert from 'node:assert/strict';
import {studioPreview} from './studio/face-room.ts';

function fixture(pending){
  const calls=[];
  const canvas=new EventTarget();
  const layer=name=>({
    prepare(){calls.push('compile '+name);return pending},
    render(){calls.push('render '+name)}
  });
  const preview=studioPreview(()=>{
    calls.push('create');
    return {
      renderer:{domElement:canvas,getContext:()=>({isContextLost:()=>false})},
      layers:{paint(){calls.push('paint')}},bean:layer('bean'),screen:layer('screen'),
      destroy(){calls.push('destroy')}
    };
  },()=>({}));
  return {calls,preview,canvas};
}

test('编译完成后多次预加载只绘制一次，丢失上下文后才重新编译',async()=>{
  const {calls,preview,canvas}=fixture();
  await preview.compile();
  await Promise.all([preview.preload(),preview.preload()]);
  const once=['compile bean','compile screen','paint','render bean','render screen'];
  assert.deepEqual(calls,['create',...once]);
  canvas.dispatchEvent(new Event('webglcontextlost'));
  await preview.preload();
  assert.deepEqual(calls,['create',...once,...once]);
  assert.equal(preview.take().primed,true);
});

test('中止编译后旧任务不能重建或绘制视图，也不能触碰下一代视图',async()=>{
  const {promise,resolve}=Promise.withResolvers();
  const {calls,preview}=fixture(promise);
  const stale=preview.preload();
  preview.discard();
  const fresh=preview.compile();
  resolve();
  await Promise.all([stale,fresh]);
  const compile=['create','compile bean','compile screen'];
  assert.deepEqual(calls,[...compile,'destroy',...compile]);
  assert.equal(preview.take().primed,false);
});

test('预热与预加载等待同一次编译，链接失败后仍尝试真实绘制',async t=>{
  t.mock.method(console,'warn',()=>{});
  const {promise,reject}=Promise.withResolvers();
  const {calls,preview}=fixture(promise);
  const link=preview.compile();
  const paint=preview.preload();
  reject(Error('link'));
  await assert.rejects(link,/link/);
  await paint;
  assert.deepEqual(calls,['create','compile bean','compile screen','paint','render bean','render screen']);
  assert.equal(preview.take().primed,true);
});
