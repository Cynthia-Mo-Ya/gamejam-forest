import {bearNavigation} from '../packages/simulation/bear-navigation.ts';
import {startState} from '../packages/simulation/start-state.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from '../packages/simulation/pursuit.ts';
import {bearContact} from '../packages/gameplay/bear-body.ts';
import {collisionMap,vehicleGap} from '../packages/physics/collision.ts';
import {blocksBarrier} from '../packages/gameplay/bear-tactics.ts';
import {gameLayout} from '../packages/world/game-layout.ts';
import {freight} from '../packages/gameplay/routes.ts';
import {crossings,riverX} from '../packages/gameplay/travel.ts';
import {loadValleyLayout} from './test-layout.mjs';

const map=await loadValleyLayout(),bridges=crossings(map),published=gameLayout(map);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function patrol(x=18,y=97,phase='standing',terrain=map){
  // Share the live bridge with collision and pursuit, as createSim does.
  const treeBridge={phase},layout={...terrain,treeBridge};
  const s={x,y,yaw:0,treeBridge,trees:terrain.trees,bears:terrain.bears.map(b=>({...b})),drops:[],cargo:[],trips:0};
  const {bearBlocked}=collisionMap(layout,s.trees,s,terrain),{safe}=freight(layout);
  const p=createPursuit(s,bearBlocked,()=>{},()=>{},safe,undefined,layout);
  return {s,p,bearBlocked,safe};
}

test('发布地图上玩家站在草捆旁，松针和苔球从围栏外巡林，四熊都能绕过长栏杆返巢',()=>{
  const {s,p,bearBlocked,safe}=patrol(20,77,'standing',published);
  const [west,north,east,south]=published.home_yard_minxy_maxxy;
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

test('正式地图的松针和苔球能从木屋围栏与柴堆间绕到下一个巡逻点',()=>{
  const {s,p,bearBlocked}=patrol(18,97,'standing',published);
  const ranger=s.bears.find(b=>b.kind==='ranger'),brush=s.bears.find(b=>b.kind==='brush');
  Object.assign(ranger,{x:17.82,y:80.44,legs:38});
  Object.assign(brush,{x:10.56,y:106.37,legs:41});
  for(let i=0;i<75*60&&(ranger.legs===38||brush.legs===41);i++){
    p.tick(1/60);
    for(const b of [ranger,brush]){
      assert.ok(!bearBlocked(b.x,b.y)&&!bearContact(b,s.x,s.y));
      assert.ok(Math.hypot(b.stepX-b.x,b.stepY-b.y)<=2.4/60+.00001);
    }
  }
  assert.ok(ranger.legs>38&&brush.legs>41);
});

test('恢复巡逻时浪头一次绕过河岸护栏，苔球能从木屋边绕过玩家',()=>{
  // A clean pass takes about 42 seconds. Cutting the corner sends the
  // bear back along the same stretch of railing for another 35 seconds.
  for(const [kind,x,y,legs] of [['river',273.36,133.58,16],['brush',16.69,95.3,41]]){
    const terrain={...published,bears:published.bears.filter(b=>b.kind===kind)};
    const {s,p,bearBlocked}=patrol(18,97,'standing',terrain),[b]=s.bears;
    Object.assign(b,{x,y,legs});
    for(let i=0;i<55*60&&b.legs===legs;i++){
      p.tick(1/60);
      assert.ok(!bearBlocked(b.x,b.y)&&!bearContact(b,s.x,s.y));
      assert.ok(Math.hypot(b.stepX-b.x,b.stepY-b.y)<=2.4/60+.00001);
    }
    assert.equal(b.legs,legs+1,kind);
  }
});

test('正式地图的浪头能绕出长护栏，遇到玩家、车或临时路障仍能安全到达巡逻点',()=>{
  for(const obstacle of ['player','truck','barrier','parked','semi']){
    const treeBridge={phase:'standing'},layout={...published,treeBridge};
    const b={...layout.bears.find(b=>b.kind==='river')};
    const s={x:18,y:97,yaw:0,treeBridge,trees:layout.trees,bears:[b],drops:[],cargo:[],trips:0};
    const {bearBlocked,canDrive}=collisionMap(layout,s.trees,s,published),{safe}=freight(layout);
    let probes=0;
    const p=createPursuit(s,(...args)=>{probes++;return bearBlocked(...args)},()=>{},()=>{},safe,undefined,layout);
    // Start inside the guardrail bend. The exit is behind the bear.
    const goal={x:262.8152121667601,y:73.92261925374154},block={x:239.2,y:70.36};
    Object.assign(b,{x:246.2,y:80.36,legs:19,patrolGoal:goal});
    const parked=obstacle==='parked'||obstacle==='semi',hz=parked?20:60;
    if(parked){
      const truck=obstacle==='semi'?{x:goal.x-.45,y:goal.y-.45,ride:6,yaw:1.8653206380689396}:
        {...goal,ride:4,yaw:0};
      Object.assign(s,{...truck,driving:true,truck});
      assert.ok(canDrive(truck.x,truck.y,truck.yaw)&&vehicleGap(goal,truck)<0);
    }
    for(let i=0;i<60*hz&&b.patrolGoal===goal;i++){
      if(!parked&&i===4*hz){
        if(obstacle==='player')Object.assign(s,block);
        if(obstacle==='truck')Object.assign(s,{...block,driving:true,truck:{...block,yaw:0,ride:5}});
        if(obstacle==='barrier')s.bearBarriers.push({...block,length:0,radius:1.3,yaw:0});
      }
      if(!parked&&i===7*hz){
        Object.assign(s,{x:18,y:97,driving:false,truck:null});
        if(obstacle==='barrier')s.bearBarriers.pop();
      }
      p.tick(1/hz);
      if(i===5*hz-1)assert.ok(probes<100000,'不能每帧重新搜索整段护栏');
      assert.ok(!bearBlocked(b.x,b.y)&&!blocksBarrier(s,b.x,b.y)&&!safe(b));
      assert.ok(s.driving?vehicleGap(b,s.truck)>=0:!bearContact(b,s.x,s.y));
      assert.ok(Math.hypot(b.stepX-b.x,b.stepY-b.y)<=2.4/hz+.00001);
    }
    assert.equal(b.legs,20,obstacle);
    assert.ok(parked?vehicleGap(b,s.truck)<.65&&distance(b,goal)<4.5:distance(b,goal)<.65,obstacle);
  }
});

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

test('公共巡逻路径不会把木屋坐标当成隐形玩家，实际本机角色仍然阻挡移动',()=>{
  for(const worldOnly of [true,false]){
    const {state,layout}=startState({bears:[{x:15,y:97,name:'松针',kind:'ranger',id:'r1'}]});
    state.worldOnly=worldOnly;
    const {slide}=bearNavigation(state,()=>false,()=>false,layout);
    const bear=state.bears[0];
    assert.equal(slide(bear,0,4),worldOnly);
    if(worldOnly)assert.ok(Math.abs(bear.x-19)<1e-7);
    else assert.ok(bear.x<state.x);
  }
});
