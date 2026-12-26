import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import layout from '../design/layout.json' with {type:'json'};
import {gameLayout} from '../packages/world/game-layout.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {createLanNet} from './net.ts';
import {createAudio} from './audio/audio.js';
import {startLanServer} from '../server/lan-server.ts';
import {createRoomWorld} from '../server/room-world.ts';
import {teleport,nearestTree} from './dev-tools.ts';

async function until(check,label){
  for(let i=0;i<220;i++){
    if(check())return;
    await wait(20);
  }
  assert.fail(label);
}

async function setup(t,development=true){
  const srv=await startLanServer({port:0,host:'127.0.0.1',quiet:true,development});
  const clients=[];
  t.after(async()=>{for(const {net} of clients)net.disconnect();await srv.close()});
  const url='http://127.0.0.1:'+srv.port;
  const page=await (await fetch(url)).text();
  assert.equal(page.includes('data-dev-tools'),development);
  return async(audio,logBatch=true)=>{
    const sim=createSim(gameLayout({...layout,tutorial:false}),audio?.cue);
    const net=createLanNet(sim,undefined,audio?.peerTreeHit);
    const info=await net.connect({mode:clients.length?'join':'create',room:'Forest',name:'Player'+clients.length,logBatch,
      wsUrl:url.replace('http:','ws:')+'/ws'});
    assert.equal(info.serverWorld,true);
    const tree=sim.state.trees.find(t=>t.kind==='birch'&&t.grove==='A');
    const player={...sim,net,tree,info};
    clients.push(player);
    return player;
  };
}

function strike({state:s,step,tree,ground},side){
  Object.assign(s,{x:tree.x+side*1.0,y:tree.y,yaw:side===1?Math.PI:0,axe:1,stopCut:false});
  step(.02,{strike:true,hit:{index:tree.index,x:side*.2,y:1,z:0,point:{x:tree.x-96,y:ground(tree.x,tree.y)+1,z:tree.y-64}}});
}

test('团队只够买一辆电动车时，两人同时付款只有一人收到车，晚加入仍一致',async t=>{
  const join=await setup(t),a=await join(),b=await join();
  a.net.devChange('coins',120);
  await until(()=>a.state.coins===120&&b.state.coins===120,'团队余额同步');
  for(const {state:s,step} of [a,b]){
    const bike=s.offers.find(o=>o.key==='V3');
    Object.assign(s,{x:bike.x-1.6,y:bike.y,yaw:0});
    step(.02);
    assert.equal(s.offer,bike);
    step(.02,{trade:true});
    step(.02,{trade:true});
    assert.equal(s.truck,null);
  }
  await until(()=>[a,b].every(p=>p.state.coins===0)&&[a,b].some(p=>p.state.toast.includes('团队金币不足')),'付款确认');
  const [paid,denied]=a.state.truck?[a,b]:[b,a];
  assert.deepEqual(paid.state.owned.V,[3]);
  assert.equal(paid.state.truck.ride,3);
  assert.deepEqual(denied.state.owned.V,[]);
  assert.equal(denied.state.truck,null);
  paid.net.tick(.06);denied.net.tick(.06);
  await until(()=>denied.net.peers.get(paid.info.playerId)?.target.truck?.ride===3,'队友看到唯一一辆新车');
  const late=await join();
  assert.equal([...late.net.peers.values()].filter(p=>p.target.truck).length,1);
});

test('派工后主人离开，旁观和晚加入的队友看见同一只奶蛙，召回、换宠和离场立即同步',async t=>{
  const join=await setup(t),a=await join(),b=await join();
  const {state:s,tree,step,net}=a;
  const peer=p=>p.net.peers.get(a.info.playerId)?.target;
  Object.assign(s,{x:tree.x-1.5,y:tree.y,yaw:0,pet:'Naiwa'});
  step(1/60);
  net.tick(.01);
  await until(()=>peer(b)?.petPose,'装备宠物');
  const follow=peer(b).petPose;
  step(1/60,{pet:true,lock:tree.index});
  net.tick(.01);
  await until(()=>peer(b).petWork?.index===tree.index,'派工不等下一次定时发送');
  for(let i=0;i<23;i++)step(1/60);
  s.x-=4;
  for(let i=0;i<10;i++)step(1/60);
  net.tick(.05);
  await until(()=>b.tree.hits===40&&peer(b).petWork?.elapsed===.567,'奶蛙命中一次');
  const late=await join();
  assert.deepEqual(peer(late).petPose,peer(b).petPose);
  assert.deepEqual(peer(late).petWork,peer(b).petWork);
  assert.notDeepEqual(peer(b).petPose,follow);
  assert.ok(Math.hypot(peer(b).petPose.x-tree.x,peer(b).petPose.y-tree.y)<1);
  assert.ok(Math.abs(peer(b).petPose.x-peer(b).x)>4);
  assert.equal(late.tree.hits,40);
  step(1/60,{pet:true});
  net.tick(.005);
  await until(()=>[b,late].every(p=>peer(p).petWork===null&&peer(p).petPose),'召回只结束作业');
  for(const pet of ['Raccoon','Maodie','Woodpecker','']){
    s.pet=pet;
    step(1/60);
    net.tick(.005);
    await until(()=>[b,late].every(p=>peer(p).pet===pet&&!!peer(p).petPose===!!pet),'换宠或送回 '+pet);
  }
  assert.equal(b.tree.hits,40);
  net.disconnect();
  await until(()=>!peer(b)&&!peer(late),'宠物随主人离开');
});

test('两只奶蛙同时收尾，房间只生成一根原木，双方停止作业',async t=>{
  const join=await setup(t),a=await join(),b=await join();
  for(const [p,side] of [[a,-1],[b,1]]){
    Object.assign(p.state,{x:p.tree.x+side*1.5,y:p.tree.y,yaw:side===1?Math.PI:0,pet:'Naiwa'});
    p.step(1/60,{pet:true,lock:p.tree.index});
    assert.equal(p.state.petWork?.index,p.tree.index);
    for(let i=0;i<33;i++)p.step(1/60);
    p.net.tick(.05);
  }
  await until(()=>a.tree.cut&&b.tree.cut,'两次命中砍倒白桦');
  assert.deepEqual([a,b].map(p=>p.state.petHit?.damage).sort((x,y)=>x-y),[10,40]);
  for(const p of [a,b]){
    p.step(1/60);
    p.net.tick(.01);
    assert.equal(p.state.petWork,null);
    assert.equal(p.state.drops.length,1);
    assert.equal(p.tree.hits,p.tree.wood.hp);
    assert.equal(p.tree.marks.reduce((n,m)=>n+m.damage,0),p.tree.wood.hp);
  }
  assert.equal(a.state.drops[0].netId,b.state.drops[0].netId);
  await until(()=>a.net.peers.get(b.info.playerId)?.target.petWork===null&&
    b.net.peers.get(a.info.playerId)?.target.petWork===null,'远端作业结束');
});

test('小浣熊的命中经房间确认过半后，松手仍会接管并独立收尾',async t=>{
  const join=await setup(t),a=await join(),b=await join();
  const {state:s,tree,step}=a;
  Object.assign(s,{x:tree.x-1,y:tree.y,yaw:0,pet:'Raccoon',axe:1});
  step(.01,{strike:true,holding:true,lock:tree.index});
  for(let i=0;i<46;i++)step(.01,{holding:true,lock:tree.index});
  await until(()=>tree.hits>=25&&b.tree.hits===tree.hits,'确认已砍过半');
  step(.01,{released:true});
  assert.ok(s.petWork?.solo);
  for(let i=0;i<250;i++)step(.01);
  await until(()=>tree.cut&&b.tree.cut,'小浣熊独立收尾');
  assert.equal(s.petWork,null);
  assert.equal(b.state.drops.length,1);
});

test('四人共享耐久、砍痕和开发改动，房主停止更新后照常倒树、落地、拾取和交货',async t=>{
  const join=await setup(t);
  const a=await join(),b=await join(),c=await join();
  strike(a,-1);strike(b,1);
  await until(()=>[a,b,c].every(p=>p.tree.hits===6),'两次命中都应计入');
  for(const p of [a,b]){
    assert.match(p.state.toast,/44\/50/);
    assert.equal(p.tree.marks.reduce((n,m)=>n+m.damage,0),6);
  }
  const d=await join();
  await until(()=>d.tree.hits===6,'后加入看到未砍完的树');
  assert.equal(d.tree.marks.length,2);
  const players=[a,b,c,d];
  c.net.devChange('coins',230);
  d.net.devChange('tree',1,d.tree.index);
  await until(()=>players.every(p=>p.tree.hits===49&&p.state.coins===230),'队员修改同步');
  strike(c,-1);strike(d,1);
  await until(()=>players.every(p=>p.tree.cut&&p.state.drops.length===1),'同时补刀只产生一根原木');
  assert.equal(new Set(players.map(p=>p.state.drops[0].netId)).size,1);
  const log=b.state.drops[0];
  await until(()=>!log.falling,'所有客户端停帧，服务器仍计算落地');
  Object.assign(b.state,{x:log.x-1,y:log.y,yaw:0});
  b.step(.02,{wood:true});
  assert.equal(b.state.carrying?.netId,log.netId);
  await until(()=>c.state.drops[0]?.carrierId===b.info.playerId,'服务器确认拾取');
  a.net.disconnect();
  await until(()=>b.net.isHost,'房主转移');
  assert.equal(b.state.serverWorld,true);
  Object.assign(b.state,{x:layout.nodes.T.x,y:layout.nodes.T.y,chase:false});
  b.step(.02,{trade:true});
  await until(()=>[b,c,d].every(p=>p.state.coins===240&&!p.state.drops.length),'交货清除原木并共享金币');
});

test('批量更新经真实房间同步给旧端，晚加入能看见最新位置，车主离开后重新落地',async t=>{
  const sent=[],send=WebSocket.prototype.send;
  t.mock.method(WebSocket.prototype,'send',function(text){
    const msg=JSON.parse(text);
    if(msg.type==='log_batch')sent.push(msg);
    return send.call(this,text);
  });
  const join=await setup(t),a=await join(),b=await join(undefined,false);
  a.net.devChange('tree',1,a.tree.index);
  await until(()=>a.tree.hits===49,'调整耐久');
  strike(a,-1);
  await until(()=>a.state.drops.length&&!a.state.drops[0].falling,'倒树落地');
  const log=a.state.drops[0],s=a.state;
  Object.assign(s,{x:log.x-1,y:log.y,yaw:0});
  a.step(.02,{wood:true});
  await until(()=>b.state.drops[0]?.carrierId===a.info.playerId,'房间确认拾取');
  s.truck={ride:5,x:s.x+4,y:s.y,yaw:0,speed:0};
  a.step(.02,{wood:true});
  assert.equal(s.carrying,null);
  const pose={x:Math.round(s.truck.x-1),y:Math.round(s.truck.y),height:3,rotation:[0,0,0,1]};
  a.physics.setLogPose(log,pose,false);
  a.net.tick(.05);
  assert.equal(sent[0]?.logs[0].logId,log.netId);
  await until(()=>b.state.drops[0]?.x===pose.x,'旧端收到批量更新');
  const late=await join();
  await until(()=>late.state.drops[0]?.height===pose.height,'快照保留托管姿态');
  a.net.disconnect();
  await until(()=>late.state.drops[0]?.height<pose.height-.2,'断线解除托管');
});

test('普通服务拒绝开发消息，护林熊无需房主发帧也会移动',async t=>{
  const join=await setup(t,false);
  const a=await join(),b=await join();
  a.net.devChange('coins',9999);
  b.net.devChange('tree',1,b.tree.index);
  const bear=b.state.bears[0],start={x:bear.x,y:bear.y};
  await until(()=>{b.step(.05);return Math.hypot(bear.x-start.x,bear.y-start.y)>.02},'护林熊巡逻');
  assert.equal(b.state.coins,0);
  assert.equal(a.tree.hits,0);
});

test('开发传送寻找可行走位置，扛木时不传送，准星优先选树',()=>{
  const sim=createSim(layout),s=sim.state;
  for(const key of ['A','B','T','V','Y','C']){
    assert.equal(teleport(sim,layout.nodes[key]),true,key);
    assert.ok(sim.canWalk(s.x,s.y));
  }
  const tree=nearestTree(s);
  assert.ok(tree);
  s.lockedTree=tree.index;
  assert.equal(nearestTree(s),tree);
  s.carrying={};
  assert.equal(teleport(sim,layout.nodes.H),false);
});

test('联机砍树只有真实命中会在附近播放一次，自己回包、耐久修改和入房快照静音',async t=>{
  const join=await setup(t);
  const shots=[[],[],[]];
  const sounds=shots.map(list=>createAudio(layout,{play:(name,...args)=>list.push([name,...args])}));
  const a=await join(sounds[0]),b=await join(sounds[1]);
  Object.assign(b.state,{x:a.tree.x,y:a.tree.y-2,yaw:0});
  strike(a,-1);
  await until(()=>b.tree.hits===3&&a.tree.hits===3,'房主砍树');
  const chops=i=>shots[i].filter(([name])=>name.startsWith('chop'));
  assert.equal(chops(0).length,1);
  assert.equal(chops(1).length,1);
  assert.ok(chops(1)[0][3]>0);
  const c=await join(sounds[2]);
  await until(()=>c.tree.hits===3,'新成员收到树快照');
  a.net.devChange('tree',1,a.tree.index);
  await until(()=>c.tree.hits===49&&b.tree.hits===49,'修改器调整耐久');
  assert.deepEqual(shots.map((_,i)=>chops(i).length),[1,1,0]);
  strike(b,1);
  await until(()=>a.tree.cut&&b.tree.cut&&c.tree.cut,'队友最后一击');
  assert.deepEqual(shots.map((_,i)=>chops(i).length),[2,2,0]);
  assert.deepEqual(shots.map(list=>list.filter(([name])=>name==='fell').length),[1,1,0]);
});

test('服务器房间不依赖房主发帧，成员抛出的原木只命中一次',t=>{
  const messages=[],updates=[];
  const player=(id,x)=>({id,lastState:{x,y:70,hp:100,air:0,axe:1},lastUpdate:Date.now(),
    send:msg=>messages.push({id,...msg})});
  const host=player('host',89),guest=player('guest',80);
  const world=createRoomWorld(new Map([[host.id,host],[guest.id,guest]]),packet=>updates.push(packet));
  t.after(()=>world.dispose());
  let now=performance.now();
  const advance=n=>{
    for(let i=0;i<n;i++){
      host.lastUpdate=guest.lastUpdate=Date.now();
      world.advance(now+=50);
    }
  };
  const index=layout.trees.findIndex(t=>t.kind==='birch'&&t.grove==='A');
  const tree=layout.trees[index];
  Object.assign(guest.lastState,{x:tree.x-1,y:tree.y});
  world.setHealth(index,1);
  world.handle(guest,{type:'tree_hit',index});
  advance(55);
  const log=updates.flatMap(m=>m.logs??[]).at(-1);
  assert.ok(log&&!log.falling);
  Object.assign(guest.lastState,{x:log.x-1,y:log.y});
  world.handle(guest,{type:'log_pick',logId:log.netId});
  assert.equal(updates.at(-1).carrierId,guest.id);
  Object.assign(guest.lastState,{x:80,y:70});
  const drop={type:'log_drop',logId:log.netId,x:80,y:70,height:1.6,rotation:[0,0,0,1]};
  world.handle(guest,{...drop,throwSpec:{yaw:0,pitch:0,charge:5}});
  const rejected=messages.at(-1);
  assert.equal(rejected.type,'log_denied');
  assert.equal(rejected.log.carrierId,null);
  Object.assign(guest.lastState,{x:rejected.log.x-1,y:rejected.log.y});
  world.handle(guest,{type:'log_pick',logId:log.netId});
  Object.assign(guest.lastState,{x:80,y:70});
  world.handle(guest,{...drop,throwSpec:{yaw:0,pitch:-.07,charge:1}});
  advance(30);
  assert.ok(updates.some(m=>m.logs?.some(l=>l.inFlight)));
  assert.deepEqual(messages.filter(m=>m.type==='log_hit'),[{id:host.id,type:'log_hit',by:guest.id,yaw:0}]);
});

test('服务器房间只允许明确的押注结算消耗原木，错误抛出和本地丢体都会回落',t=>{
  const replies=[],updates=[];
  const guest={id:'guest',lastState:{x:0,y:0,hp:100,air:0,axe:1},lastUpdate:Date.now(),
    send:msg=>replies.push(msg)};
  const world=createRoomWorld(new Map([[guest.id,guest]]),packet=>updates.push(packet));
  t.after(()=>world.dispose());
  let now=performance.now();
  const advance=n=>{
    for(let i=0;i<n;i++){
      guest.lastUpdate=Date.now();
      world.advance(now+=50);
    }
  };
  const index=layout.trees.findIndex(t=>t.kind==='birch'&&t.grove==='A');
  const tree=layout.trees[index];
  Object.assign(guest.lastState,{x:tree.x-1,y:tree.y});
  world.setHealth(index,1);
  world.handle(guest,{type:'tree_hit',index});
  advance(55);
  const log=updates.flatMap(m=>m.logs??[]).at(-1);
  assert.ok(log&&!log.falling);
  Object.assign(guest.lastState,{x:log.x-1,y:log.y});
  world.handle(guest,{type:'log_pick',logId:log.netId});
  // Invalid pose must release by the player, rather than leave the server
  // copy hidden underground as a carried log.
  world.handle(guest,{type:'log_drop',logId:log.netId,x:NaN,y:0,height:0,rotation:[0,0,0,1]});
  const denied=replies.at(-1);
  assert.equal(denied.type,'log_denied');
  assert.equal(denied.log.carrierId,null);

  // A log resting in the truck is locally owned even when the rider is no
  // longer beside it. The server accepts that pose, then returns it to a
  // reachable ground position if the rider disconnects.
  Object.assign(guest.lastState,{x:denied.log.x-1,y:denied.log.y});
  world.handle(guest,{type:'log_pick',logId:log.netId});
  Object.assign(guest.lastState,{x:denied.log.x+24,y:denied.log.y,
    truck:{x:denied.log.x,y:denied.log.y}});
  world.handle(guest,{type:'log_drop',logId:log.netId,x:denied.log.x,y:denied.log.y,
    height:denied.log.height,rotation:denied.log.rotation,local:true});
  world.leave(guest);
  const droppedOnLeave=[];
  world.snapshot({send:packet=>droppedOnLeave.push(packet)});
  assert.equal(droppedOnLeave[0].logs.some(item=>item.netId===log.netId&&item.carrierId===null),true);
  const afterLeave=droppedOnLeave[0].logs.find(item=>item.netId===log.netId);
  Object.assign(guest.lastState,{x:afterLeave.x-1,y:afterLeave.y,truck:null});
  world.handle(guest,{type:'log_pick',logId:log.netId});
  world.handle(guest,{type:'log_drop',logId:log.netId,x:afterLeave.x,y:afterLeave.y,
    height:afterLeave.height,rotation:afterLeave.rotation,local:true});
  world.handle(guest,{type:'log_wager_lost',logId:log.netId});
  world.handle(guest,{type:'log_recover',logId:log.netId});
  const start=updates.length;
  advance(5);
  const recovered=updates.slice(start).flatMap(m=>m.logs??[]).find(l=>l.netId===log.netId);
  assert.ok(recovered&&!recovered.carrierId);
  const snapshot=[];
  world.snapshot({send:packet=>snapshot.push(packet)});
  assert.equal(snapshot[0].logs.some(item=>item.netId===log.netId),true);

  // A client may no longer declare a loss, even at the centre of the mat.
  Object.assign(guest.lastState,{x:recovered.x-1,y:recovered.y});
  world.handle(guest,{type:'log_pick',logId:log.netId});
  assert.equal(updates.at(-1).carrierId,guest.id);
  const rug={x:layout.nodes.Z.x+9.94,y:layout.nodes.Z.y+2};
  Object.assign(guest.lastState,rug);
  const replyCount=replies.length;
  world.handle(guest,{type:'log_drop',logId:log.netId,x:rug.x,y:rug.y,
    height:22,rotation:recovered.rotation,local:true});
  assert.equal(replies.length,replyCount);
  const staked=[];
  world.snapshot({send:packet=>staked.push(packet)});
  assert.equal(staked[0].logs.find(item=>item.netId===log.netId)?.x,rug.x);
  world.handle(guest,{type:'log_wager_lost',logId:log.netId});
  world.snapshot({send:packet=>snapshot.push(packet)});
  assert.equal(snapshot.at(-1).logs.some(item=>item.netId===log.netId),true);
  assert.ok(!updates.some(p=>p.type==='log_wager_lost'));
});

test('服务器房间的护林熊锁定伐木成员，房主不会收到追击提示',async t=>{
  const join=await setup(t);
  const host=await join(),guest=await join();
  const tree=guest.state.trees[0]; // 松针巡逻点旁的松树，西侧无遮挡
  strike({...guest,tree},-1);
  assert.equal(guest.state.contactId,1);
  await until(()=>{
    guest.step(.05);guest.net.tick(.05);
    return guest.state.bears.some(b=>b.chasing&&b.targetId===guest.info.playerId);
  },'护林熊追击砍树者');
  host.step(.05);
  assert.equal(host.state.chase,false);
  assert.equal(guest.state.chase,true);
});

test('倒树桥按各自的行进方向触发，东岸两人同向离开不会误落桥',t=>{
  const sim=createSim(gameLayout({...layout,tutorial:false}));
  const bridge=sim.state.treeBridge,bank=sim.layout.nodes.M;
  const player=(id,offset)=>({id,lastState:{x:bank.x+offset,y:bank.y,yaw:0,hp:100},lastUpdate:Date.now(),send(){}});
  const far=player('p1',60),near=player('p2',25);
  const room=createRoomWorld(new Map([[far.id,far],[near.id,near]]),()=>{},sim);
  t.after(()=>room.dispose());
  let now=performance.now();
  for(let i=0;i<5;i++){
    far.lastState.x+=.15;
    near.lastState.x+=.15;
    room.advance(now+=1000/60);
    assert.equal(bridge.phase,'standing');
  }
  near.lastState.x-=.2;
  room.advance(now+=1000/60);
  assert.equal(bridge.phase,'falling');
  assert.equal(bridge.age,1/60);
  for(let i=0;i<105;i++)room.advance(now+=1000/60);
  assert.equal(bridge.phase,'open');
});

test('公共世界不在木屋模拟隐形玩家，只有实际在场的玩家阻挡树桩再生',t=>{
  const sim=createSim({...layout,bears:[],trees:[{kind:'pine',scale:1,x:18,y:97}]});
  const player={id:'p1',lastState:{x:18,y:97,yaw:0,hp:100},lastUpdate:Date.now(),send(){}};
  const room=createRoomWorld(new Map([[player.id,player]]),()=>{},sim);
  t.after(()=>room.dispose());
  const tree=sim.state.trees[0];
  sim.physics.markTreeCut(tree);
  tree.regrowIn=.001;
  let now=performance.now();
  room.advance(now+=50);
  assert.equal(tree.cut,true);
  assert.equal(sim.state.passenger,null);
  player.lastState.x+=4;
  for(let i=0;i<23;i++)room.advance(now+=50);
  assert.equal(tree.cut,false);
});

test('房间登记已有原木时补全重复和缺失编号，重发快照保留同一个编号',t=>{
  const sim=createSim({...layout,bears:[],trees:[]});
  for(const [i,netId] of [undefined,'wood_1','wood_1'].entries())
    sim.physics.spawnRemoteLog({netId,x:40+3*i,y:84,height:.4});
  const room=createRoomWorld(new Map(),()=>{},sim);
  t.after(()=>room.dispose());
  const snapshots=[];
  const viewer={send:packet=>snapshots.push(packet)};
  room.snapshot(viewer);
  room.snapshot(viewer);
  const ids=snapshots[0].logs.map(log=>log.netId);
  assert.equal(ids.length,3);
  assert.equal(sim.state.drops[1].netId,'wood_1');
  assert.ok(ids.every(Boolean));
  assert.equal(new Set(ids).size,3);
  assert.deepEqual(snapshots[1].logs.map(log=>log.netId),ids);
  assert.deepEqual(new Set(sim.state.drops.map(log=>log.netId)),new Set(ids));
});
