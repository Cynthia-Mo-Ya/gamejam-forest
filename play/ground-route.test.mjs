import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.ts';
import {crossings,passable,riverX} from '../packages/gameplay/travel.ts';
import {groundRoute} from './render/guides/ground-route.ts';

const layout=await loadValleyLayout();
function setup(){
  const sim=createSim({...layout,bears:[]});
  return {sim,s:sim.state,route:groundRoute(sim.layout,sim.canWalk)};
}
function segmentsAreWalkable(path,canWalk,map){
  assert.ok(path.length>=2,'应当找到路线');
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.42);
    for(let j=0;j<=n;j++){
      const x=a.x+(b.x-a.x)*j/n,y=a.y+(b.y-a.y)*j/n;
      assert.ok(canWalk(x,y),'路线穿过碰撞体 '+x.toFixed(2)+','+y.toFixed(2));
      if(Math.abs(x-riverX(map,y))<6.8){
        assert.ok(Object.entries(crossings(map)).some(([id,span])=>passable(map,id)&&
          Math.abs(y-span.y)<=span.halfWidth-.18&&Math.abs(x-span.x)<=span.halfLength+.6),
        '路线不能直穿河水');
      }
    }
  }
}
function usesBridge(path,span){
  return path.slice(1).some((b,i)=>{
    const a=path[i],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.25);
    for(let j=0;j<=n;j++){
      const x=a.x+(b.x-a.x)*j/n,y=a.y+(b.y-a.y)*j/n;
      if(Math.abs(y-span.y)<span.halfWidth+.18&&Math.abs(x-span.x)<span.halfLength+.6)return true;
    }
    return false;
  });
}

test('木屋出门可绕过围栏抵达首棵树，并可去滑板',()=>{
  const {sim,s,route}=setup();
  assert.equal(s.target.stage,1);
  const treePath=route(s);
  segmentsAreWalkable(treePath,sim.canWalk,sim.layout);
  assert.ok(treePath.length>2,'树干是障碍时应绕到可交互的一侧');
  assert.ok(Math.hypot(treePath.at(-1).x-s.target.x,treePath.at(-1).y-s.target.y)<2,
    '终点应落在树旁而非穿进树干');
  s.target=s.skateboard;
  const boardPath=route(s);
  segmentsAreWalkable(boardPath,sim.canWalk,sim.layout);
  assert.ok(Math.hypot(boardPath.at(-1).x-s.skateboard.x,boardPath.at(-1).y-s.skateboard.y)<.01);
});

test('远路过河会使用已开放的桥，倒树落稳后动态改走倒树桥',()=>{
  const {sim,s,route}=setup();
  Object.assign(s,{x:120,y:72,target:sim.layout.nodes.T});
  const before=route(s),{U,M}=crossings(sim.layout);
  segmentsAreWalkable(before,sim.canWalk,sim.layout);
  assert.ok(usesBridge(before,U),'倒树未落稳时应绕北石桥');
  assert.ok(!usesBridge(before,M));
  Object.assign(s.treeBridge,{phase:'open',progress:1});
  const after=route(s);
  segmentsAreWalkable(after,sim.canWalk,sim.layout);
  assert.ok(usesBridge(after,M),
    '倒树落稳后应重新计算并能走树干');
});

test('山路可走到店铺与缆车站，重复查询复用同一条有效路径',()=>{
  const {sim,s,route}=setup();
  s.target=sim.layout.nodes.L;
  const shop=route(s);
  segmentsAreWalkable(shop,sim.canWalk,sim.layout);
  assert.ok(Math.hypot(shop.at(-1).x-s.target.x,shop.at(-1).y-s.target.y)<.01);
  assert.equal(route(s),shop,'未跨格或改变地形时不应反复搜图');
  s.target=sim.layout.nodes.O;
  const lift=route(s);
  segmentsAreWalkable(lift,sim.canWalk,sim.layout);
  assert.ok(Math.hypot(lift.at(-1).x-s.target.x,lift.at(-1).y-s.target.y)<.01);
});

test('滑板运木先到岸边，倒树落稳才过河，收木场前沿回头弯上山',()=>{
  const {sim,s,route}=setup();
  const {T,M}=sim.layout.nodes;
  Object.assign(s,{x:43,y:98,target:T,skating:true,carrying:{}});
  const approach=route(s);
  segmentsAreWalkable(approach,sim.canWalk,sim.layout);
  assert.ok(approach.at(-1).x<M.x&&approach.at(-1).x>M.x-32);
  Object.assign(s.treeBridge,{phase:'open',progress:1});
  const across=route(s);
  segmentsAreWalkable(across,sim.canWalk,sim.layout);
  assert.ok(usesBridge(across,crossings(sim.layout).M));
  Object.assign(s,{x:240,y:82});
  const uphill=route(s);
  segmentsAreWalkable(uphill,sim.canWalk,sim.layout);
  assert.ok(uphill.some(p=>p.y>125));
  assert.ok(Math.hypot(uphill.at(-1).x-T.x,uphill.at(-1).y-T.y)<.01);
});
