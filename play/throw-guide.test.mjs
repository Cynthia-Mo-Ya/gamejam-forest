import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {throwGuide} from './render/guides/throw-guide.ts';
import {useEffects} from './gpu/effects.ts';

function inspect(points,quad){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,16/9,.1,410);
  const show=throwGuide(scene);
  const dots=scene.getObjectByName('ThrowGuide'),geo=dots.geometry;
  assert.equal(dots.visible,false);
  show({points,count:points.length,target:true},camera,2,540);
  assert.equal(dots.visible,true);
  const attr=geo.attributes[quad?'guideCenter':'position'];
  const count=quad?geo.instanceCount:geo.drawRange.count;
  assert.ok(count>1&&count<=attr.count);
  const output=Array.from({length:count},(_,i)=>[attr.getX(i),attr.getY(i),attr.getZ(i)]);
  if(quad){
    assert.equal(geo.index.count,6);
    assert.equal(geo.attributes.uv.count,4);
    for(let i=0;i<count;i++)assert.equal(attr.getW(i),Number(i===count-1));
  }else{
    assert.equal(dots.material.uniforms.last.value,count-1);
    assert.equal(dots.material.uniforms.tint.value.getHex(),0xff7941);
  }
  show(null,camera,2,540);
  assert.equal(dots.visible,false);
  return output;
}

test('投掷预览在两种材质上共用采样与落点，密集轨迹和满缓冲都保留最后一个标记',async t=>{
  const {throwDots}=await import('./gpu/details.ts');
  t.after(()=>useEffects(null));
  for(const spread of [.01,1]){
    const points=Array.from({length:310},(_,i)=>({x:96+(i%20)*spread,y:i*.002,z:54}));
    useEffects(null);
    const classic=inspect(points,false);
    useEffects({throwDots});
    const nodes=inspect(points,true);
    assert.deepEqual(nodes,classic);
    const end=points.at(-1);
    assert.deepEqual(nodes.at(-1),[end.x-96,end.y,end.z-64].map(Math.fround));
    if(spread===1)assert.equal(nodes.length,128);
  }
});
