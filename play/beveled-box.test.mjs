import test from 'node:test';
import assert from 'node:assert/strict';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {beveledBox} from './render/beveled-box.ts';

test('木板保留原有三角形、法线、纹理接缝和极薄边角，减少重复顶点',()=>{
  for(const [w,h,d,r] of [[1.26,.106,1.11,.023],[.88,.045,.099,.007],[.01,.5,.04,.1],[1,1,1,.5]]){
    const reference=new RoundedBoxGeometry(w,h,d,1,r);
    const board=beveledBox(w,h,d,r);
    assert.equal(board.index.count,reference.attributes.position.count);
    assert.ok(board.attributes.position.count<board.index.count/3);
    const baked=board.toNonIndexed();
    for(const key of ['position','normal','uv']){
      const a=baked.attributes[key].array,b=reference.attributes[key].array;
      assert.equal(a.length,b.length);
      for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<1e-7,key+' '+i+' '+a[i]+' vs '+b[i]);
    }
  }
});

test('修改木板和贴图不能污染后续实例',()=>{
  const make=()=>beveledBox(.23,.14,.11,.02);
  const first=make(),other=make();
  first.rotateX(1);
  first.attributes.uv.array.fill(0);
  first.index.array.fill(0);
  const last=make();
  for(const key of ['position','normal','uv'])assert.deepEqual(last.attributes[key].array,other.attributes[key].array);
  assert.deepEqual(last.index.array,other.index.array);
});
