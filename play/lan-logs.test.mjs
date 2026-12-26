import test from 'node:test';
import assert from 'node:assert/strict';
import layout from '../design/layout.json' with {type:'json'};
import {createSim} from '../packages/simulation/sim.ts';
import {createLanNet} from './net.ts';
import {maxLogBatch} from '../packages/protocol/world-sync.ts';
import {rugDepth,rugU} from '../packages/gameplay/casino.ts';
import {createRoomWorld} from '../server/room-world.ts';

// Drive the production serializer without waiting for wall-clock refreshes.
async function client(t,logBatch,poseDelta=false){
  const original=globalThis.WebSocket,messages=[],poses=[];
  // An integer origin keeps 40 steps of 50 ms exactly on the release boundary.
  let hooks,receive,now=1000,socket;
  t.mock.method(performance,'now',()=>now);
  globalThis.WebSocket=class extends EventTarget{
    static OPEN=1;
    readyState=1;
    constructor(){
      super();
      socket=this;
      receive=msg=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(msg)}));
      queueMicrotask(()=>this.dispatchEvent(new Event('open')));
    }
    send(raw){
      const msg=JSON.parse(raw);
      if(msg.type==='join'){
        assert.equal(msg.logBatch,true);
        receive({type:'welcome',playerId:'p1',isHost:true,serverWorld:true,logBatch,poseDelta});
      }else if(msg.type==='state'||msg.type==='state_delta')poses.push(msg);
      else if(msg.type.startsWith('log_')||msg.type==='coins_add')messages.push(msg);
    }
    close(){}
  };
  const sim=createSim({...layout,tutorial:false}),s=sim.state;
  const net=createLanNet({...sim,setNet(value){hooks=value;sim.setNet(value)}});
  t.after(()=>{globalThis.WebSocket=original;net.disconnect();sim.physics.reset()});
  await net.connect({name:'车主',room:'林场',wsUrl:'ws://127.0.0.1/ws'});
  s.truck={ride:6,x:80,y:70,yaw:0};
  let serial=0;
  function add(x=79,y=70,cargo=true){
    const spec={netId:"wood_"+(++serial),x,y,height:1.8,kind:'birch',basePrice:10,radius:.275,rotation:[0,0,0,1],multiplier:1};
    const log=cargo?spec:sim.physics.spawnRemoteLog(spec);
    if(cargo)s.cargo.push(log);
    hooks.onLogDrop(log);
    return log;
  }
  function tick(n=1,elapsed=50){
    for(let i=0;i<n;i++){now+=elapsed;net.tick(.05)}
    return messages.splice(0);
  }
  function frame(dt,elapsed){
    now+=elapsed;
    net.tick(dt,false,elapsed/1000);
  }
  return {add,s,hooks,messages,tick,frame,receive,socket,poses};
}

test('上行积压时合并满载位移，队列排空即发最新坐标，动作、散落、交接和补发不推迟',async t=>{
  const {s,socket,add,tick,messages,poses,hooks}=await client(t,true,true);
  const logs=Array.from({length:21},()=>add());
  messages.length=0;
  assert.equal(tick()[0].logs.length,21);
  const first=poses.length;
  socket.bufferedAmount=32768;
  for(let i=1;i<=12;i++){
    s.x=39+i;
    for(const log of logs)log.x+=1;
    const batch=tick();
    if(i%4)assert.deepEqual(batch,[]);
    else{
      assert.equal(batch[0].logs.length,21);
      assert.ok(batch[0].logs.every(l=>l.x===79+i));
      assert.equal(poses.at(-1).state.x,39+i);
    }
  }
  assert.equal(poses.length-first,3);
  s.x=54;
  logs[0].x=93;
  assert.deepEqual(tick(),[]);
  socket.bufferedAmount=0;
  assert.equal(tick()[0].logs[0].x,93);
  assert.equal(poses.at(-1).state.x,54);
  socket.bufferedAmount=32768;
  s.swingId=7;
  logs[1].loose=true;
  const [batch]=tick();
  assert.equal(batch.logs.length,1);
  assert.equal(batch.logs[0].loose,true);
  assert.equal(poses.at(-1).state.swingId,7);
  s.mapPaused=true;
  tick();
  assert.equal(poses.at(-1).state.paused,true);
  hooks.onLogPick(logs[0]);
  assert.equal(messages.pop().type,'log_pick');
  const full=tick(24).find(m=>m.type==='log_batch'&&m.logs.length===20);
  assert.ok(full);
  assert.ok(!full.logs.some(l=>l.logId===logs[0].netId));
  assert.ok(poses.slice(first).some(m=>m.type==='state'));
});

test('中等积压保留每秒十个移动采样，轻微积压不改变 20 Hz 节奏',async t=>{
  const {s,socket,poses,tick}=await client(t,true,true);
  tick();
  for(const [bytes,every] of [[8192,2],[128,1]]){
    const first=poses.length;
    socket.bufferedAmount=bytes;
    for(let i=1;i<=16;i++){s.x=i;tick()}
    assert.deepEqual(poses.slice(first).map(m=>m.state.x),Array.from({length:16/every},(_,i)=>(i+1)*every));
  }
});

test('渲染帧早晚交替时，限流仍按模拟采样节奏发送，排空立刻恢复',async t=>{
  const {s,socket,poses,tick}=await client(t,true,true);
  tick();
  for(const [bytes,every] of [[8192,2],[32768,4],[0,1]]){
    socket.bufferedAmount=bytes;
    const first=poses.length;
    for(let i=1;i<=16;i++){
      s.x=40+i/4;
      tick(1,i===1?49:i===every+1?51:50);
    }
    assert.deepEqual(poses.slice(first).map(m=>m.state.x),
      Array.from({length:16/every},(_,i)=>40+(i+1)*every/4));
  }
});

test('120 Hz 显示帧之间持续插值队友，模拟仍为 60 Hz，上传仍为 20 Hz',async t=>{
  const {s,frame,receive,poses}=await client(t,true,true);
  receive({type:'player_join',player:{id:'p2',name:'队友'}});
  const first=poses.length;
  let previous;
  for(let i=0;i<120;i++){
    if(i%6===0)receive({type:'player_state',id:'p2',at:1000+i*1000/120,state:{x:40+i/30,y:80}});
    if(i%2)s.x+=.05;
    frame(i%2?1/60:0,1000/120);
    const x=s.remotePeers.get('p2').current.x;
    if(i>=12)assert.ok(Math.abs(x-previous-1/30)<1e-6);
    previous=x;
  }
  assert.equal(poses.length-first,20);
  assert.ok(Math.abs(poses[first].state.speed-.6)<1e-6);
});

test('满载只发变化，微小位移累积，翻滚、外露和两秒补发均为绝对值',async t=>{
  const {add,tick,messages}=await client(t,true);
  const logs=Array.from({length:21},()=>add());
  assert.ok(messages.splice(0).every(m=>m.type==='log_drop'&&m.local));
  assert.equal(tick()[0].logs.length,21);
  logs[0].x+=.0003;
  assert.deepEqual(tick(),[]);
  logs[0].x+=.0003;
  logs[7].rotation[0]=.0002;
  logs[20].loose=true;
  const changed=tick();
  assert.equal(changed.length,1);
  assert.equal(changed[0].type,'log_batch');
  const items=changed[0].logs;
  assert.deepEqual(items.map(l=>l.logId),[0,7,20].map(i=>logs[i].netId));
  assert.equal(items[0].x,79.001);
  assert.equal(items[1].rotation[0],.0002);
  assert.equal(items[2].loose,true);
  assert.deepEqual(tick(37),[]);
  assert.equal(tick()[0].logs.length,21);
  for(const log of logs)log.x+=.1;
  assert.equal(tick()[0].logs.length,21);
});

test('地毯交给房间模拟，倍率与押错只由房间确认，卸车、拾回、交货结束托管',async t=>{
  const {s,add,tick,hooks,receive,messages}=await client(t,true);
  const log=add(),rug=add(layout.nodes.Z.x+rugDepth,layout.nodes.Z.y+rugU,false);
  assert.equal(messages.at(-1).local,false);
  messages.length=0;
  assert.deepEqual(tick()[0].logs.map(l=>l.load),['cargo']);
  s.drops.push(s.cargo.pop());
  assert.equal(tick()[0].logs[0].load,'near');
  receive({type:'world_delta',logs:[{netId:rug.netId,multiplier:35}]});
  assert.equal(rug.multiplier,35);
  const [release]=tick(38);
  assert.equal(release.type,'log_drop');
  assert.equal(release.local,false);
  assert.equal(release.logId,log.netId);
  receive({type:'log_wager_lost',logIds:[rug.netId]});
  assert.ok(!s.drops.includes(rug));
  const picked=add(),sold=add();
  hooks.onLogPick(picked);
  hooks.onSell([sold]);
  assert.deepEqual(messages.splice(0).map(m=>m.type),['log_drop','log_drop','log_pick','coins_add']);
  assert.deepEqual(tick(80),[]);
});

test('批量同步中丢失的本地原木请求找回，收到同一编号后只恢复一次',async t=>{
  const {s,add,tick,messages,receive}=await client(t,true);
  const log=add(),other=add();
  messages.length=0;
  tick();
  s.cargo.splice(s.cargo.indexOf(log),1);
  other.x+=.1;
  const [recovery,batch]=tick();
  assert.deepEqual(recovery,{type:'log_recover',logId:log.netId});
  assert.deepEqual(batch.logs.map(l=>l.logId),[other.netId]);
  const update={type:'world_delta',logs:[{...log,carrierId:null}]};
  receive(update);
  receive(update);
  assert.deepEqual(s.drops.map(l=>l.netId),[log.netId]);
  assert.deepEqual(tick(),[]);
});

test('大批货物按上限拆分，不漏发尾项',async t=>{
  const {add,tick,messages}=await client(t,true);
  const logs=Array.from({length:maxLogBatch+1},()=>add());
  messages.length=0;
  const batches=tick();
  assert.deepEqual(batches.map(m=>m.logs.length),[maxLogBatch,1]);
  assert.deepEqual(batches.flatMap(m=>m.logs.map(l=>l.logId)),logs.map(l=>l.netId));
});

test('刚中奖就拾回时旧帧不会回滚倍率，新帧仍能补齐更高倍率',async t=>{
  const {s,add,hooks,receive}=await client(t,true);
  const rug=add(layout.nodes.Z.x+rugDepth,layout.nodes.Z.y+rugU,false);
  receive({type:'world_delta',logs:[{netId:rug.netId,multiplier:2}]});
  s.carrying=s.drops.pop();
  hooks.onLogPick(rug);
  const update=multiplier=>receive({type:'world_delta',logs:[{netId:rug.netId,multiplier}]});
  update(1);
  assert.equal(s.carrying.multiplier,2);
  update(4);
  assert.equal(s.carrying.multiplier,4);
});

test('旧服没有确认批量能力时仍然逐根发送',async t=>{
  const {add,tick,messages}=await client(t);
  add();add();
  messages.length=0;
  const sent=tick(3);
  assert.equal(sent.length,6);
  assert.ok(sent.every(m=>m.type==='log_drop'&&m.local&&m.kind==='birch'));
});

function room(t,count=1){
  const events=[],players=Array.from({length:count},(_,i)=>({
    id:'p'+i,logBatch:true,lastState:{hp:100,axe:1},send:m=>events.push(m),
  }));
  const world=createRoomWorld(new Map(players.map(p=>[p.id,p])),packet=>events.push(packet));
  t.after(()=>world.dispose());
  let now=performance.now();
  function advance(n){
    for(let i=0;i<n;i++){
      for(const p of players)p.lastUpdate=Date.now();
      world.advance(now+=50);
    }
  }
  function snapshot(){world.snapshot(players[0]);return events.at(-1)}
  const trees=layout.trees.map((tree,index)=>({...tree,index})).filter(t=>t.grove==='A'&&t.kind==='birch');
  players.forEach((p,i)=>{
    const {x,y,index}=trees[i];
    Object.assign(p.lastState,{x:x-1,y});
    world.setHealth(index,1);
    world.handle(p,{type:'tree_hit',index});
  });
  advance(55);
  const {logs,bears}=snapshot();
  assert.equal(logs.length,count);
  players.forEach((p,i)=>{
    const log=logs[i];
    Object.assign(p.lastState,{x:log.x-1,y:log.y});
    world.handle(p,{type:'log_pick',logId:log.netId});
    assert.equal(events.at(-1).carrierId,p.id);
  });
  const poses=logs.map((l,i)=>({logId:l.netId,x:80+i*10,y:70,height:1.7,rotation:[0,0,0,1],
    multiplier:1,load:'cargo',loose:false}));
  const drop=(p,item)=>world.handle(p,{type:'log_drop',local:true,...item});
  const batch=(p,...logs)=>world.handle(p,{type:'log_batch',logs});
  return {players,world,events,poses,bears,snapshot,advance,drop,batch};
}

test('同房两车独立，批量包不能取得归属，晚加入、卸货、断线与旧客户端兼容',t=>{
  const {players:[a,b],world,poses:[u,v],snapshot,drop,batch}=room(t,2);
  Object.assign(a.lastState,{x:u.x-1,y:u.y});
  Object.assign(b.lastState,{x:v.x-1,y:v.y});
  batch(a,u);
  assert.equal(snapshot().logs[0].carrierId,a.id);
  drop(a,u);
  b.logBatch=false;
  drop(b,v);
  batch(b,{...v,x:777});
  batch(a,null,{...v,x:777},{...u,x:79,multiplier:2},{...u,rotation:[0,0,0,0]},
    {...u,x:78,throwSpec:{}},{...u,height:23},{...u,x:54});
  batch(a,...Array(maxLogBatch+1).fill(u));
  // Vehicle transforms can no longer award roulette winnings.
  assert.deepEqual(snapshot().logs.map(l=>[l.x,l.multiplier]),[[79,1],[90,1]]);
  batch(a,u);
  assert.equal(snapshot().logs[0].multiplier,1);
  world.handle(a,{...u,type:'log_drop',local:false});
  world.leave(b);
  batch(a,{...u,x:777});
  assert.deepEqual(snapshot().logs.map(l=>[l.x,l.carrierId]),[[80,null],[90,null]]);
  assert.equal(world.sell(a,[u.logId,v.logId]).delta,0);
});

test('旧页面在地毯上放木时房间收回模拟权，忽略客户端发来的倍率和押错通知',t=>{
  const {players:[a],world,snapshot,events,drop,poses:[u]}=room(t);
  a.roomWheel=false;
  Object.assign(u,{x:layout.nodes.Z.x+rugDepth,y:layout.nodes.Z.y+rugU,height:22,load:'rug'});
  Object.assign(a.lastState,{x:u.x-1,y:u.y});
  drop(a,{...u,multiplier:35});
  assert.equal(events.at(-1).type,'log_denied');
  world.handle(a,{type:'log_wager_lost',logId:u.logId});
  const after=snapshot();
  assert.equal(after.logs[0].multiplier,1);
  assert.equal(after.logs[0].netId,u.logId);
  assert.equal(after.logs[0].carrierId,null);
  assert.deepEqual(after.wheel.stakes,[]);
});

test('丢失后请求恢复原木，非法装载不能把刚拾起的原木留在地下',t=>{
  const {players:[a,b],world,poses:[u,v],events,snapshot,drop,batch}=room(t,2);
  a.logBatch=false;
  Object.assign(a.lastState,{x:u.x,y:u.y});
  Object.assign(b.lastState,{x:v.x,y:v.y});
  drop(a,u);
  world.handle(a,{type:'log_recover',logId:u.logId});
  drop(b,{...v,load:'invalid'});
  assert.equal(events.at(-1).type,'log_denied');
  batch(b,{...v,x:v.x+1});
  const {logs}=snapshot();
  assert.deepEqual(logs.map(l=>[l.netId,l.x,l.carrierId]),[[u.logId,u.x,null],[v.logId,v.x,null]]);
  assert.ok(logs.every(l=>l.height>0));
  assert.equal(world.sell(a,[u.logId]).delta,0);
});

test('两车同时上报载货时，只追有真实车货的司机，跳过地毯、车旁和远处的原木',t=>{
  const {players:[a,b],poses:[u,v],advance,drop,batch,snapshot}=room(t,2);
  for(const [driver,x] of [[a,91],[b,95]]){
    Object.assign(driver.lastState,{driving:true,deliveryChase:true,loaded:true,x,y:23,yaw:0,
      truck:{x,y:23,yaw:0,speed:8,ride:5}});
  }
  const targets=()=>snapshot().bears.filter(b=>b.chasing).map(b=>b.targetId);
  Object.assign(u,{x:90,y:23});
  Object.assign(v,{x:94,y:23});
  drop(a,{...u,load:'rug'});
  drop(b,{...v,load:'near'});
  advance(2);
  assert.deepEqual(targets(),[]);
  // Within the accepted update range of the truck, but outside its bed.
  batch(a,{...u,x:99});
  assert.equal(snapshot().logs[0].x,99);
  batch(b,v);
  advance(2);
  assert.deepEqual(targets(),[b.id]);
  batch(a,u);
  advance(2);
  assert.deepEqual(targets(),[b.id]);
});

test('半挂车货原地变为外露后，岩背在服务器上只掏一次木',t=>{
  const {players:[a],events,poses:[log],bears,advance,drop,batch,snapshot}=room(t);
  const index=layout.bears.findIndex(b=>b.kind==='heavy'),bear=bears[index];
  const truck={x:bear.x+12.1,y:bear.y,yaw:.25,bend:.25,speed:8,ride:6};
  const p=a.lastState;
  Object.assign(p,{driving:true,deliveryChase:true,loaded:true,x:truck.x,y:truck.y,yaw:truck.yaw,truck});
  Object.assign(log,{x:truck.x-6,y:truck.y});
  drop(a,log);
  // The very first chase is a tutorial. Bears learn on the next one.
  advance(3);p.driving=p.deliveryChase=false;advance(8);p.driving=p.deliveryChase=true;
  advance(4);
  assert.equal(snapshot().bears[index].tool,'');
  batch(a,{...log,loose:true});
  advance(46);
  assert.equal(snapshot().bears[index].tool,'hook');
  assert.deepEqual(events.filter(m=>m.type==='bear_vehicle'),[{type:'bear_vehicle',index,kind:'cargo'}]);
});
