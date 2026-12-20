import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from './pursuit.js';
import {bearContact} from './bear-body.js';
import {collisionMap} from './collision.js';
import {freight} from './routes.js';
import {crossings,riverX} from './travel.js';
import {loadValleyLayout} from './test-layout.mjs';
import {gameLayout} from './game-layout.js';

const map=await loadValleyLayout(),bridges=crossings(map);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function patrol(x=18,y=97,phase='standing',scene=map){
  // Share the live bridge with collision and pursuit, as createSim does.
  const treeBridge={phase},layout={...scene,treeBridge};
  const s={x,y,yaw:0,treeBridge,trees:scene.trees,bears:scene.bears.map(b=>({...b})),drops:[],cargo:[],trips:0};
  const {bearBlocked}=collisionMap(layout,s.trees,s),{safe}=freight(layout);
  const p=createPursuit(s,bearBlocked,()=>{},()=>{},safe,undefined,layout);
  return {s,p,bearBlocked,safe};
}

test('发布地图上玩家站在草捆旁，松针和苔球从围栏外巡林，四熊都能绕过长栏杆返巢',()=>{
  const scene=gameLayout(map),{s,p,bearBlocked,safe}=patrol(20,77,'standing',scene);
  const [west,north,east,south]=scene.home_yard_minxy_maxxy;
  const inside=t=>t.x>=west&&t.x<=east&&t.y>=north&&t.y<=south;
  const unheard=new Set(s.trees.filter(t=>inside(t)&&!t.protected));
  assert.ok(unheard.size);
  const returned=new Set();
  for(let i=1;i<=850*60&&returned.size<s.bears.length;i++){
    p.tick(1/60);
    for(const t of unheard)if(p.nearby(t))unheard.delete(t);
    for(const b of s.bears){
      assert.ok(!bearBlocked(b.x,b.y)&&!safe(b));
      if(b.kind==='ranger'||b.kind==='brush'){
        assert.ok(Math.hypot(b.x-b.stepX,b.y-b.stepY)<=2.4/60+.00001);
        assert.ok(!inside(b),b.name+'不穿院子抄近路');
        if(b.patrolGoal)assert.ok(!inside(b.patrolGoal));
      }
      if(b.retreat&&distance(b,b.home)<.7)returned.add(b.kind);
    }
  }
  assert.equal(unheard.size,0);
  assert.equal(returned.size,4);
});

function inGrove(b,polygon){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [x,y]=polygon[i],[u,v]=polygon[j];
    if((y>b.y)!==(v>b.y)&&b.x<x+(b.y-y)*(u-x)/(v-y))inside=!inside;
  }
  return inside;
}

for(const [phase,name,hz] of [['standing','巨树未倒',60],['open','倒树桥已通',20]]){
  test(name+'时两熊经十字路口巡入两片山脚林，四熊覆盖全林并返巢（'+hz+' Hz）',()=>{
    const {s,p,bearBlocked,safe}=patrol(18,97,phase);
    const unheard=new Set(s.trees.filter(t=>!safe(t))),crossed={heavy:[],river:[]};
    const visited={heavy:new Set(),river:new Set()},returned=new Set();
    const [north,south]=map.forest.foothills;
    let northVisit,southVisit;
    for(let i=1;i<=550*hz;i++){
      p.tick(1/hz);
      for(const b of s.bears){
        assert.ok(b.visible&&!b.chasing&&!safe(b)&&!bearBlocked(b.x,b.y));
        assert.ok(Math.hypot(b.stepX-b.x,b.stepY-b.y)<=2.4/hz+.00001);
        if(b.retreat&&distance(b,b.home)<.7)returned.add(b.kind);
        if(Math.abs(b.x-riverX(map,b.y))<6.8){
          const span=Object.keys(bridges).find(id=>Math.abs(b.y-bridges[id].y)<=bridges[id].halfWidth);
          assert.ok(span&&crossed[b.kind]);
          if((b.stepX<bridges[span].x)!==(b.x<bridges[span].x)){
            assert.ok(visited[b.kind].has('0'),'过河前必须经过新十字路口');
            crossed[b.kind].push(span);
          }
        }
        if(!visited[b.kind])continue;
        for(const key of ['N','Q','J','0','X','F'])if(distance(b,map.nodes[key])<1)visited[b.kind].add(key);
        if(b.kind==='heavy'&&!northVisit&&inGrove(b,north))northVisit=i/hz;
        if(b.kind==='river'&&!southVisit&&inGrove(b,south))southVisit=i/hz;
      }
      if(i%(hz/2)===0)for(const t of unheard)if(p.nearby(t))unheard.delete(t);
      if(i===500*hz)assert.equal(unheard.size,0);
    }
    assert.ok(northVisit<120&&southVisit<120);
    assert.deepEqual(crossed.heavy.slice(0,2),phase==='open'?['U','M']:['U','U']);
    assert.deepEqual(crossed.river.slice(0,2),phase==='open'?['M','U']:['U','U']);
    assert.ok(visited.heavy.has('N')&&visited.heavy.has('F'));
    for(const id of ['Q','J','X','F'])assert.ok(visited.river.has(id),id);
    assert.equal(returned.size,4);
  });
}

test('浪头正在过北石桥时倒树落稳，走完北桥，岩背在山脚按新桥况返回',()=>{
  const {s,p,bearBlocked}=patrol(),span=bridges.U;
  const river=s.bears.find(b=>b.kind==='river'),heavy=s.bears.find(b=>b.kind==='heavy');
  let crossed=false,returned=false;
  for(let i=0;i<210*20;i++){
    if(s.treeBridge.phase==='standing'&&river.x>span.x-span.halfLength&&river.x<span.x){
      s.treeBridge.phase='falling';
    }
    if(s.treeBridge.phase==='falling'&&river.x>=span.x)s.treeBridge.phase='open';
    p.tick(.05);
    if(s.treeBridge.phase!=='standing'&&!crossed){
      assert.ok(!bearBlocked(river.x,river.y)&&river.x>=river.stepX);
      crossed=river.x>=span.x+span.halfLength;
    }
    if(heavy.stepX>=bridges.M.x&&heavy.x<bridges.M.x&&Math.abs(heavy.y-bridges.M.y)<bridges.M.halfWidth)returned=true;
  }
  assert.ok(crossed&&returned);
});

test('玩家挡住北桥桥心或巡逻点，岩背可绕行，东岸近处的砍树声会打断巡逻',()=>{
  const {x,y,halfLength}=bridges.U;
  for(const phase of ['standing','open'])for(const position of [x,x+halfLength+5]){
    const {s,p}=patrol(position,y,phase),b=s.bears.find(o=>o.kind==='heavy');
    // Let the patrol pass a player standing on the bridge without immunity.
    let tree;
    for(let i=0;i<120*20&&!tree;i++){
      p.tick(.05);
      assert.ok(!s.bears.some(bear=>bear.chasing));
      assert.ok(!bearContact(b,s.x,s.y));
      if(b.x>215&&b.y<42)tree=s.trees.find(t=>distance(t,b)<8);
    }
    assert.ok(tree);
    assert.deepEqual([s.x,s.y],[position,y]);
    Object.assign(s,{x:tree.x+1.5,y:tree.y});
    const before={x:b.x,y:b.y};
    assert.ok(p.nearby(tree)&&p.alarm(false,tree,{nearby:true}));
    assert.ok(b.chasing&&b.howl>0&&distance(b,before)===0);
    Object.assign(s,{x:map.nodes.T.x,y:map.nodes.T.y});
    p.tick(.05);
    assert.ok(!b.chasing&&b.retreat);
    for(let i=0;i<120*20&&b.retreat;i++)p.tick(.05);
    assert.ok(!b.retreat&&distance(b,b.home)<.7);
  }
});
