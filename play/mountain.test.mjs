import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountainRoad,elevation,roadRoughness} from '../packages/gameplay/mountain.js';
import layout from '../design/layout.json' with {type:'json'};

function fullDistance(x,y){
  let best=Infinity;
  for(let i=1;i<mountainRoad.length;i++){
    const [ax,ay]=mountainRoad[i-1],[bx,by]=mountainRoad[i];
    const dx=bx-ax,dy=by-ay;
    const u=((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy);
    const t=Math.max(0,Math.min(1,u));
    best=Math.min(best,Math.hypot(x-(ax+dx*t),y-(ay+dy*t)));
  }
  return best;
}

test('桥头、发卡弯、网格边缘及地图外的最近路段距离与全扫描完全一致',()=>{
  function check(x,y){
    assert.equal(roadRoughness(x,y).distance,fullDistance(x,y),[x,y].join(','));
  }
  for(const [x,y] of mountainRoad){
    for(const offset of [-1.25,0,1.25])check(x+offset,y-offset);
  }
  for(let x=208;x<=392;x+=8)for(let y=-8;y<=192;y+=8){
    for(const d of [-1e-9,0,1e-9])check(x+d,y-d);
  }
  let seed=5123;
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
  for(let i=0;i<5000;i++)check(218+random()*(layout.width-218),random()*layout.height);
});

test('山路仍从平地接入，收木场和山顶缆车站保留平台高度',()=>{
  const {T,O}=layout.nodes;
  assert.equal(elevation(218,72),0);
  assert.equal(elevation(T.x,T.y),9.3);
  assert.deepEqual(mountainRoad.at(-1),[O.x,O.y,21.6]);
  assert.equal(elevation(O.x,O.y),21.6);
});
