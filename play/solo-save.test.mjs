import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from './sim.js';
import {gameLayout} from './game-layout.js';
import {soloSave} from './solo-save.js';
import {inTutorial} from './guidance.js';
import {preload} from './test-cargo.mjs';
import {loadValleyLayout} from './test-layout.mjs';

const layout=await loadValleyLayout();
function browser(){
  const scope=new EventTarget();
  scope.document=new EventTarget();
  scope.localStorage={
    getItem:key=>scope.key===key?scope.text:null,
    setItem(key,text){scope.key=key;scope.text=text}
  };
  scope.setInterval=(save,ms)=>{scope.tick=save;scope.delay=ms};
  return scope;
}

test('正式发布的编辑器地图可存档，私人试玩不读写该存档',()=>{
  const scope=browser(),published=gameLayout(layout);
  const sim=createSim(published);
  sim.state.coins=123;
  assert.ok(soloSave(sim,scope).start());
  const preview=soloSave(createSim(gameLayout(layout,published.sceneDraft)),scope);
  assert.equal(preview.available,false);
  assert.equal(preview.start(),false);
  const resumed=createSim(gameLayout(layout));
  assert.ok(soloSave(resumed,scope).restore());
  assert.equal(resumed.state.coins,123);
});

test('正式地图可在北侧山洞内保存和续玩，其他区域仍拒绝越界位置',()=>{
  const scope=browser(),sim=createSim(gameLayout(layout));
  Object.assign(sim.state,{x:69,y:-4,skating:true});
  Object.assign(sim.state.skateboard,{x:69,y:-4});
  const save=soloSave(sim,scope);
  assert.ok(save.start());
  const resumed=createSim(gameLayout(layout));
  assert.ok(soloSave(resumed,scope).restore());
  assert.equal(resumed.state.y,-4);
  assert.equal(resumed.state.skateboard.y,-4);
  assert.ok(resumed.state.skating);
  sim.state.x=30;
  assert.equal(save.flush(),false);
});

test('第六版存档保留移位松树的进度，新增树木可独立续存',()=>{
  const scope=browser(),map=gameLayout(layout),sim=createSim(map);
  sim.state.trees[292].hits=1;
  sim.state.trees[552].hits=1;
  assert.ok(soloSave(sim,scope).start());
  const old=JSON.parse(scope.text);
  old.map=`valley:${layout.width}:${layout.height}:552`;
  Object.assign(old.trees[0],{x:202.32,y:86.95});
  const resumed=createSim(map),save=soloSave(resumed,scope);
  scope.text=JSON.stringify(old);
  assert.equal(save.available,false);
  old.trees.pop();
  scope.text=JSON.stringify(old);
  assert.ok(save.restore());
  assert.equal(resumed.state.trees[292].hits,1);
  assert.equal(resumed.state.trees[552].hits,0);
  resumed.state.trees[552].hits=1;
  assert.ok(save.start());
  const next=createSim(map);
  assert.ok(soloSave(next,scope).restore());
  assert.equal(next.state.trees[552].hits,1);
});

test('可续玩扩林版存档，只忽略已移除的树，仍校验原有树木',()=>{
  const scope=browser(),map=gameLayout(layout),sim=createSim(map);
  sim.state.coins=123;
  sim.state.trees[551].hits=1;
  assert.ok(soloSave(sim,scope).start());
  const expanded=JSON.parse(scope.text);
  expanded.map=`valley:${layout.width}:${layout.height}:651`;
  expanded.trees.push({index:552,x:318.60281721719093,y:149.39347871446608,kind:'oak',hits:1,regrowIn:null});
  const resumed=createSim(map),save=soloSave(resumed,scope);
  scope.text=JSON.stringify({...expanded,trees:[{...expanded.trees[0],x:0}]});
  assert.equal(save.available,false);
  scope.text=JSON.stringify(expanded);
  assert.ok(save.restore());
  assert.equal(resumed.state.coins,123);
  assert.equal(resumed.state.trees[551].hits,1);
  assert.equal(resumed.state.trees[552].hits,0);
  assert.equal(scope.text,JSON.stringify(expanded));
  assert.ok(save.start());
  const current=JSON.parse(scope.text);
  assert.equal(current.map,`valley:${layout.width}:${layout.height}:573`);
  assert.deepEqual(current.trees,[expanded.trees[0]]);
});

test('第四版存档中移动过的四棵树保留砍伐进度，续存时使用新位置',()=>{
  const scope=browser(),sim=createSim(gameLayout(layout));
  const old=[[95,99.27,67.28],[98,105.6,62.8],[255,99.37,48.09],[519,148.65082423046238,75.26801629082004]];
  for(const [i,x,y] of old)Object.assign(sim.state.trees[i],{x,y,hits:1});
  assert.ok(soloSave(sim,scope).start());
  const resumed=createSim(gameLayout(layout)),save=soloSave(resumed,scope);
  assert.ok(save.restore());
  for(const [i] of old)assert.equal(resumed.state.trees[i].hits,1);
  assert.ok(save.start());
  const data=JSON.parse(scope.text);
  for(const {index,x,y} of data.trees){
    const tree=resumed.state.trees[index];
    assert.deepEqual([x,y],[tree.x,tree.y]);
  }
  data.trees[0].x+=1;
  scope.text=JSON.stringify(data);
  assert.equal(soloSave(createSim(gameLayout(layout)),scope).available,false);
});

test('续玩不重开首趟教学，旧存档不凭交货次数推断乘车',()=>{
  const scope=browser(),sim=createSim(layout);
  const save=soloSave(sim,scope);
  assert.ok(save.start());
  const fresh=createSim(layout);
  assert.ok(soloSave(fresh,scope).restore());
  assert.equal(fresh.state.hasRiddenLift,false);
  assert.ok(!inTutorial(fresh.state));
  Object.assign(sim.state,layout.nodes.O);
  sim.step(.05,{cable:true});
  assert.ok(sim.state.rideHome);
  for(let i=0;i<100;i++)sim.step(.1);
  assert.ok(save.flush());
  const next=createSim(layout);
  assert.ok(soloSave(next,scope).restore());
  assert.equal(next.state.hasRiddenLift,true);
  const old=JSON.parse(scope.text);
  delete old.hasRiddenLift;
  old.trips=2;
  scope.text=JSON.stringify(old);
  const legacy=createSim(layout);
  assert.ok(soloSave(legacy,scope).restore());
  assert.equal(legacy.state.trips,2);
  assert.equal(legacy.state.hasRiddenLift,false);
  assert.ok(!inTutorial(legacy.state));
});

test('继续单人时原位恢复装备、行程、视角、桥和树桩，沿用最新捏脸',()=>{
  const scope=browser(),sim=createSim(layout),s=sim.state;
  const save=soloSave(sim,scope);
  assert.equal(save.available,false);
  assert.equal(save.restore(),false);
  Object.assign(s,{coins:157,trips:3,bestOrder:280,hp:78,x:39,y:84,yaw:.28,pitch:.12,
    viewYaw:.19,axe:1,pet:'Woodpecker',jeans:0,snapCooldown:13,
    owned:{L:[0,1],Y:['Woodpecker'],V:[],I:[2]},characterFace:{skin:3}});
  s.trees[0].hits=21;
  sim.physics.markTreeCut(s.trees[1]);
  s.trees[1].regrowIn=2;
  Object.assign(s.treeBridge,{phase:'open',progress:1,age:4});
  assert.equal(save.start(),true);
  const next=createSim(layout),n=next.state,trees=n.trees,bridge=n.treeBridge;
  n.characterFace={skin:8};
  const resume=soloSave(next,scope);
  assert.equal(resume.available,true);
  assert.equal(resume.restore(),true);
  assert.equal(resume.restore(),false);
  assert.equal(n.trees,trees);
  assert.equal(n.treeBridge,bridge);
  assert.equal(next.layout.treeBridge.phase,'open');
  assert.equal(n.characterFace.skin,8);
  assert.equal(n.tutorial,false);
  for(const k of ['x','y','yaw','pitch','viewYaw','hp','coins','trips','bestOrder','owned','axe','jeans','pet','snapCooldown'])
    assert.deepEqual(n[k],s[k],k);
  assert.equal(n.trees[0].hits,21);
  assert.ok(n.trees[1].cut);
  assert.equal(n.trees[1].regrowIn,2);
  next.physics.tick(.1);
  assert.equal(n.trees[1].regrowIn,1.9);
  assert.equal(n.drops.length,0);
});

test('装车和地面原木恢复为可交货、可捡起的动态物体，驾驶时停车读档',()=>{
  const scope=browser(),sim=createSim(layout),s=sim.state;
  s.owned.V.push(5);
  s.truck={ride:5,x:39,y:84,yaw:0,tailgate:0,speed:0};
  Object.assign(s,{driving:true,x:39,y:84,yaw:0,braced:true,crossed:'U'});
  const load=preload(sim,layout);
  load.multiplier=2;
  assert.equal(s.cargo.length,1);
  sim.physics.spawnRemoteLog({x:45,y:90,height:2,kind:'oak',radius:.23});
  s.truck.speed=6;
  assert.equal(soloSave(sim,scope).start(),true);
  const next=createSim(layout),n=next.state;
  assert.equal(soloSave(next,scope).restore(),true);
  assert.ok(n.driving&&n.braced);
  assert.equal(n.truck.speed,0);
  assert.equal(n.truck.x,s.truck.x);
  assert.equal(n.cargo.length,1);
  assert.equal(n.cargo[0].multiplier,2);
  assert.equal(n.drops.length,1);
  for(let i=0;i<90;i++)next.physics.tick(1/60);
  assert.deepEqual(next.physics.saleCargo(),n.cargo);
  assert.equal(n.cargo.length,1);
  assert.ok(next.physics.pick(n.drops[0]));
  assert.equal(n.carrying.kind,'oak');
});

test('扛木滑行时保存，继续时保持肩上的木头和滑板，放下后只有一根',()=>{
  const scope=browser(),sim=createSim(layout);
  Object.assign(sim.state,{x:39,y:84,skating:true,yaw:.2});
  const log=sim.physics.spawnRemoteLog({x:39,y:84,height:1.5,kind:'pine',radius:.26});
  sim.physics.pick(log);
  sim.step(.1);
  assert.equal(soloSave(sim,scope).start(),true);
  const next=createSim(layout),s=next.state;
  assert.equal(soloSave(next,scope).restore(),true);
  assert.ok(s.skating);
  assert.equal(s.skateboard.x,39);
  assert.equal(s.carrying.kind,'pine');
  assert.equal(s.drops.length,0);
  next.physics.release();
  assert.equal(s.drops.length,1);
});

test('位置与树干重叠时挪到附近空地，倒地时回木屋',()=>{
  const scope=browser(),sim=createSim(layout),tree=sim.state.trees[1];
  Object.assign(sim.state,{x:tree.x,y:tree.y,coins:88});
  assert.equal(soloSave(sim,scope).start(),true);
  const next=createSim(layout);
  assert.equal(soloSave(next,scope).restore(),true);
  const {x,y}=next.state;
  assert.ok(Math.hypot(x-tree.x,y-tree.y)>0&&Math.hypot(x-tree.x,y-tree.y)<=6);
  assert.ok(next.canWalk(x,y));
  sim.state.hp=0;
  scope.tick();
  const home=createSim(layout);
  assert.equal(soloSave(home,scope).restore(),true);
  assert.deepEqual([home.state.x,home.state.y,home.state.hp,home.state.coins],[18,97,100,88]);
});

test('只在进入后建档，定时、隐藏和离开页面保存，更早的标签页无法覆盖新游戏',()=>{
  const scope=browser(),sim=createSim(layout),save=soloSave(sim,scope);
  assert.equal(save.flush(),false);
  assert.equal(scope.text,undefined);
  assert.equal(save.start(),true);
  assert.equal(scope.delay,5000);
  const coins=()=>JSON.parse(scope.text).coins;
  assert.equal(coins(),0);
  sim.state.coins=5;
  assert.equal(save.flush(),true);
  assert.equal(coins(),5);
  sim.state.coins=10;
  scope.tick();
  assert.equal(coins(),10);
  sim.state.coins=20;
  scope.document.hidden=true;
  scope.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(coins(),20);
  sim.state.coins=30;
  scope.dispatchEvent(new Event('pagehide'));
  assert.equal(coins(),30);
  const newGame=soloSave(createSim(layout),scope);
  assert.equal(coins(),30);
  assert.equal(newGame.start(),true);
  sim.state.coins=40;
  assert.equal(save.flush(),false);
  scope.dispatchEvent(new Event('pagehide'));
  assert.equal(coins(),0);
});

test('继续伐木播放开场时，另一个页面的新进度不会被旧读档覆盖',()=>{
  const scope=browser(),first=createSim(layout);
  assert.ok(soloSave(first,scope).start());
  const resumed=soloSave(createSim(layout),scope);
  assert.ok(resumed.restore());
  first.state.coins=24;
  scope.tick();
  assert.equal(resumed.start(),false);
  scope.tick();
  assert.equal(JSON.parse(scope.text).coins,24);
});

test('续玩后即使两个标签页的初始状态相同，旧标签页和写入失败都不会损坏存档',()=>{
  const a=browser(),b=browser();
  a.performance={timeOrigin:1};
  b.performance={timeOrigin:2};
  b.localStorage=a.localStorage;
  const first=createSim(layout),second=createSim(layout);
  first.state.coins=80;
  assert.ok(soloSave(first,a).start());
  const next=soloSave(second,b);
  assert.ok(next.restore()&&next.start());
  first.state.coins=90;
  a.tick();
  assert.equal(JSON.parse(a.text).coins,80);
  second.state.coins=100;
  const write=a.localStorage.setItem;
  a.localStorage.setItem=()=>{throw Error('Quota exceeded')};
  assert.equal(b.tick(),false);
  assert.equal(JSON.parse(a.text).coins,80);
  a.localStorage.setItem=write;
  assert.equal(b.tick(),true);
  assert.equal(JSON.parse(a.text).coins,100);
});

test('抽奖进行中存档按已选定的结果结算，保存本身不改动现场',()=>{
  for(const bet of ['red','green']){
    const scope=browser(),sim=createSim(layout);
    const log=sim.physics.spawnRemoteLog({x:39,y:84,height:1,kind:'oak',radius:.23,multiplier:2});
    sim.state.roulette.round={bet,rolling:true,index:0,logs:[log]};
    assert.equal(soloSave(sim,scope).start(),true);
    assert.equal(sim.state.drops[0].multiplier,2);
    assert.equal(sim.state.roulette.round.rolling,true);
    const next=createSim(layout);
    assert.equal(soloSave(next,scope).restore(),true);
    assert.deepEqual(next.state.drops.map(l=>l.multiplier),bet==='green'?[70]:[]);
    assert.equal(next.state.roulette.round,null);
  }
});

test('坏档、地图不符、禁用存储、局域网、试玩和全解锁不改动普通游戏',()=>{
  const scope=browser(),source=createSim(layout);
  source.state.coins=45;
  source.physics.markTreeCut(source.state.trees[1]);
  assert.ok(soloSave(source,scope).start());
  const good=scope.text,data=JSON.parse(good);
  for(const text of ['bad',JSON.stringify({...data,player:{...data.player,x:null}}),
      JSON.stringify({...data,hasRiddenLift:'false'}),
      JSON.stringify({...data,drops:[{kind:'oak'}]}),JSON.stringify({...data,axe:777}),
      JSON.stringify({...data,trees:[...data.trees,null]}),JSON.stringify({...data,map:'other'})]){
    scope.text=text;
    const sim=createSim(layout);
    const save=soloSave(sim,scope);
    assert.equal(save.available,false);
    assert.equal(save.restore(),false);
    assert.equal(sim.state.coins,0);
    assert.equal(sim.state.trees[1].cut,false);
    assert.equal(scope.text,text);
  }
  scope.text=good;
  const lan=createSim(layout);
  lan.setNet({playerId:1,peers:new Map()});
  const draft=createSim({...layout,sceneDraft:{deleted:[],copies:[],edits:{},paint:{}}});
  for(const sim of [lan,draft,createSim({...layout,fullProgress:true})]){
    const save=soloSave(sim,scope);
    assert.equal(save.restore(),false);
    assert.equal(save.start(),false);
    assert.equal(scope.text,good);
  }
  Object.defineProperty(scope,'localStorage',{get(){throw Error('Storage denied')}});
  const blocked=soloSave(createSim(layout),scope);
  assert.equal(blocked.restore(),false);
  assert.equal(blocked.start(),false);
});
