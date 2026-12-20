import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from './pursuit.js';
import {bearContact} from './bear-body.js';
import {collisionMap} from './collision.js';
import {freight} from './routes.js';
import {crossings,riverX} from './travel.js';
import {loadValleyLayout} from './test-layout.mjs';

const map=await loadValleyLayout(),bridges=crossings(map);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function patrol(x=18,y=97){
  const s={x,y,yaw:0,trees:map.trees,bears:map.bears.map(b=>({...b})),drops:[],cargo:[],trips:0};
  const {bearBlocked}=collisionMap(map,s.trees,s),{safe}=freight(map);
  const p=createPursuit(s,bearBlocked,()=>{},()=>{},safe,undefined,map);
  return {s,p,bearBlocked,safe};
}

test('常驻巡逻不靠警报，从北桥和倒树桥探入两片山脚林，绕行返回，覆盖每棵树',()=>{
  const {s,p,bearBlocked,safe}=patrol();
  const unheard=new Set(s.trees.filter(t=>!safe(t))),crossed={heavy:[],river:[]},firstVisit={};
  for(let i=1;i<=500*20;i++){
    p.tick(.05);
    for(const b of s.bears){
      assert.ok(b.visible&&!b.chasing&&!safe(b)&&!bearBlocked(b.x,b.y));
      assert.ok(Math.hypot(b.stepX-b.x,b.stepY-b.y)<=2.4*.05+.00001);
      if(Math.abs(b.x-riverX(map,b.y))<6.8){
        const span=Object.keys(bridges).find(id=>Math.abs(b.y-bridges[id].y)<=bridges[id].halfWidth);
        assert.ok(span&&crossed[b.kind]);
        if(crossed[b.kind].at(-1)!==span)crossed[b.kind].push(span);
      }
      if(b.x>215&&b.y<42)firstVisit.north??=i/20;
      if(b.x>207&&b.y>116)firstVisit.south??=i/20;
    }
    if(i%10===0)for(const t of unheard)if(p.nearby(t))unheard.delete(t);
  }
  assert.ok(firstVisit.north<120&&firstVisit.south<120);
  assert.deepEqual(crossed.heavy.slice(0,2),['U','M']);
  assert.deepEqual(crossed.river.slice(0,2),['M','U']);
  assert.equal(unheard.size,0);
});

test('玩家挡住北桥桥心或巡逻点，岩背可绕行，东岸近处的砍树声会打断巡逻',()=>{
  const {x,y,halfLength}=bridges.U;
  for(const position of [x,x+halfLength+5]){
    const {s,p}=patrol(position,y),b=s.bears.find(o=>o.kind==='heavy');
    // Isolate pathfinding from proximity aggro during the bridge crossing.
    // Resume the normal alert rules at the grove below.
    b.hitFlee=120;
    let tree;
    for(let i=0;i<120*20&&!tree;i++){
      p.tick(.05);
      assert.ok(!bearContact(b,s.x,s.y));
      if(b.x>215&&b.y<42)tree=s.trees.find(t=>distance(t,b)<8);
    }
    assert.ok(tree);
    assert.deepEqual([s.x,s.y],[position,y]);
    Object.assign(s,{x:tree.x+1.5,y:tree.y});
    const before={x:b.x,y:b.y};
    b.hitFlee=0;
    assert.ok(p.nearby(tree)&&p.alarm(false,tree,{nearby:true}));
    assert.ok(b.chasing&&b.howl>0&&distance(b,before)===0);
    Object.assign(s,{x:map.nodes.T.x,y:map.nodes.T.y});
    p.tick(.05);
    assert.ok(!b.chasing&&b.retreat);
    for(let i=0;i<120*20&&b.retreat;i++)p.tick(.05);
    assert.ok(!b.retreat&&distance(b,b.home)<.7);
  }
});
