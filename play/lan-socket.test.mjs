import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomSocket} from './lan/lan-socket.ts';
import {inputVersion} from '../packages/protocol/input.ts';
import {correction} from '../packages/protocol/correction.ts';

const room={mode:'create',room:'雪松林',name:'农夫',wsUrl:'ws://127.0.0.1/ws'};
const welcome={type:'welcome',inputVersion,playerId:'p1',serverWorld:true,snapshotFollows:true};
const snapshot={type:'world_snapshot',trees:[],logs:[]};

function setup(t){
  const connections=[],messages=[],departures=[];
  const original=globalThis.WebSocket;
  globalThis.WebSocket=class extends EventTarget {
    static OPEN=1;
    readyState=1;
    sent=[];
    constructor(){
      super();
      connections.push(this);
      queueMicrotask(()=>this.dispatchEvent(new Event('open')));
    }
    send(text){this.sent.push(JSON.parse(text));}
    receive(value){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(value)}));}
    // Don't complete the close handshake automatically. Mobile browsers
    // can keep the socket around while another dialog has already opened.
    close(){this.readyState=3;}
    closeEvent(){this.dispatchEvent(new Event('close'));}
  };
  const state={x:2,y:4,yaw:0,pitch:0,viewYaw:0,air:0,vertical:0,skateSpeed:0,skateYaw:0,hp:100,
    thirdPerson:true,onRock:false,onBed:false,skating:false,driving:false,truck:null,axe:0,jeans:0,pet:'',
    owned:{L:[0],I:[],Y:[],V:[]},coins:0};
  const channel=createRoomSocket((...packet)=>messages.push(packet),unexpected=>departures.push(unexpected),
    ()=>({playerId:'p1'}),{state});
  t.after(()=>{channel.disconnect();globalThis.WebSocket=original;});
  return {channel,state,connections,messages,departures};
}

test('进房缺失世界快照时限时退出，再加入后忽略旧连接迟到的消息和关闭事件',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {channel,connections,messages,departures}=setup(t);
  const pending=channel.connect(room);
  await Promise.resolve();
  const first=connections[0];
  first.receive(welcome);
  first.receive({type:'player_join'});
  assert.deepEqual(messages,[]);
  const rejected=assert.rejects(pending,/进房超时/);
  t.mock.timers.tick(12001);
  await rejected;
  assert.equal(first.readyState,3);
  const retry=channel.connect(room);
  await Promise.resolve();
  first.receive(snapshot);
  first.closeEvent();
  const next=connections[1];
  next.receive(welcome);
  next.receive(snapshot);
  assert.deepEqual(await retry,{playerId:'p1'});
  next.receive(welcome);
  assert.deepEqual(messages,[[welcome,snapshot]]);
  t.mock.timers.tick(30000);
  assert.equal(next.readyState,1);
  assert.ok(!departures.includes(true));
  next.closeEvent();
  assert.equal(departures.filter(Boolean).length,1);
});

test('取消半开的房间不需要等待关闭事件，拒绝不匹配的输入协议',async t=>{
  const {channel,connections,messages}=setup(t);
  const pending=channel.connect(room);
  await Promise.resolve();
  connections[0].receive(welcome);
  channel.disconnect();
  await assert.rejects(pending,/取消/);
  const next=channel.connect(room);
  await Promise.resolve();
  connections[1].receive({...welcome,inputVersion:inputVersion+1});
  await assert.rejects(next,/版本/);
  assert.equal(connections[1].readyState,3);
  assert.deepEqual(messages,[]);
});

test('请求在欢迎前被拒绝时不接纳迟到的快照，下次握手仍可确认有效的输入',async t=>{
  const {channel,connections,messages,state}=setup(t);
  const initial=channel.connect(room);
  await Promise.resolve();
  connections[0].receive({type:'room_error',message:'已满'});
  await assert.rejects(initial,/已满/);
  connections[0].receive(welcome);
  connections[0].receive(snapshot);
  assert.deepEqual(messages,[]);
  const latest=channel.connect(room);
  await Promise.resolve();
  const socket=connections[1];
  socket.receive(welcome);
  socket.receive(snapshot);
  await latest;
  channel.input({forward:1});
  channel.flush();
  const reply=correction({...state,x:4,coins:60},1,true);
  socket.receive({...reply,pose:[4]});
  socket.receive({...reply,inventory:{coins:200}});
  assert.equal(channel.confirmedInput,0);
  assert.equal(state.x,2);
  socket.receive({...reply,inventory:{...reply.inventory,override:true}});
  assert.equal(channel.confirmedInput,1);
  assert.equal(state.x,4);
  assert.equal(state.coins,60);
  assert.ok(!Object.hasOwn(state,'override'));
  assert.deepEqual(socket.sent.map(m=>m.type),['join','inputs']);
  assert.equal(messages.at(-1)[0].type,'input_confirmed');
});

test('欢迎和初始世界必须完整有效，损坏的原木、树或重复标识不能提交半个房间',async t=>{
  const {channel,connections,messages}=setup(t);
  const tree={index:5,hits:30,cut:false,marks:[{x:2,y:3,z:4,damage:30}]};
  const log={netId:'oak',kind:'oak',basePrice:12,multiplier:1,radius:.3,x:1,y:2,height:1,
    rotation:[0,0,0,1],falling:false,inFlight:false,carrierId:null};
  const full={...snapshot,trees:[tree],logs:[log],bears:[]};
  for(const bad of [
    {...full,logs:[log,null]},
    {...full,logs:[log,{...log,x:8}]},
    {...full,logs:[{...log,rotation:[0,1]}]},
    {...full,trees:[tree,{...tree,index:-1}]},
    {...full,trees:[{...tree,marks:[null]}]},
    {...full,bears:[{x:5,y:8,yaw:'x'}]},
    {...full,wheel:{stakes:[null]}},
  ]){
    const pending=channel.connect(room);
    await Promise.resolve();
    const next=connections.at(-1);
    next.receive(welcome);
    next.receive(bad);
    await assert.rejects(pending,/世界数据/);
    assert.equal(next.readyState,3);
    assert.deepEqual(messages,[]);
  }
  const pending=channel.connect(room);
  await Promise.resolve();
  const live=connections.at(-1);
  live.receive(welcome);
  live.receive(full);
  await pending;
  live.receive({...full,type:'world_tick',logs:[null]});
  live.receive({...full,type:'world_tick',logs:undefined});
  live.receive({type:'player_state',id:'p2',state:{x:'a',y:8}});
  assert.deepEqual(messages,[[welcome,full]]);
});

test('HTTPS 玩家和外部服务器必须协商输入版本，旧服不会悄悄退回姿态上报',async t=>{
  const {channel,connections,messages}=setup(t);
  for(const wsUrl of ['wss://127.0.0.1/ws','wss://valley.example/ws','ws://valley.example/ws']){
    const pending=channel.connect({...room,wsUrl});
    await Promise.resolve();
    const socket=connections.at(-1);
    const done=assert.rejects(pending,/版本/);
    socket.receive({...welcome,inputVersion:undefined});
    socket.receive(snapshot);
    await done;
    assert.equal(socket.sent[0].inputVersion,inputVersion);
    assert.equal(socket.readyState,3);
    assert.deepEqual(messages,[]);
  }
});

import {networkMonitor} from './lan/network-monitor.ts';

test('网络表只计到期探测，迟到回复只计一次，抖动按回复次序计算，窗口有界',()=>{
  const net=networkMonitor();
  net.probe(0);
  assert.match(net.report(800,0),/RTT — .*抖动 — ms\n≥1秒 0\/0/);
  assert.match(net.report(1000,0),/RTT 超时 .*≥1秒 1\/1/s);
  net.reply(0,1200);
  net.reply(0,1800);
  net.probe(1000);
  net.reply(1000,1300);
  net.probe(2000);
  net.reply(2000,2400);
  assert.match(net.report(2500,1200),/RTT 400 · P95 1200 · 抖动 500 ms\n≥1秒 1\/3 .*排队 1.2 KB/s);
  for(let i=3;i<=22;i++){net.probe(i*1000);net.reply(i*1000,i*1000+50)}
  assert.match(net.report(23000,0),/RTT 50 · P95 50 · 抖动 0 ms\n≥1秒 0\/20/);
  net.input(1,3,0);
  net.input(257,3,500);
  net.confirm(3,700,4);
  assert.match(net.report(710,0),/确认 P95 — ms\n待确认 256 · 跳过 4 步/);
  net.reset();
  assert.match(net.report(24000,0),/RTT — .*待确认 0 · 跳过 0 步/s);
});

test('联机监控按实际发送与确认计时，关闭、重连后不复用旧样本',async t=>{
  let time=30;
  t.mock.method(performance,'now',()=>time);
  const {channel,connections,state}=setup(t);
  const pending=channel.connect(room);
  await Promise.resolve();
  const socket=connections[0];
  socket.receive(welcome);
  socket.receive(snapshot);
  await pending;
  const meter=channel.traffic;
  assert.equal(meter.report(),'');
  meter.enabled=true;
  channel.send({type:'clock',sent:time});
  channel.input({forward:1});channel.flush();
  time+=80;
  socket.receive({type:'clock',sent:30,serverTime:55});
  assert.match(meter.report(),/RTT 80 .*待确认 1/s);
  time+=40;
  socket.receive({...correction(state,1,false),dropped:-1});
  assert.equal(channel.confirmedInput,0);
  socket.receive({...correction(state,1,false),dropped:2});
  assert.match(meter.report(),/确认 P95 120 ms\n待确认 0 · 跳过 2 步/);
  assert.match(meter.report(),/确认 P95 — ms/);
  channel.disconnect();
  assert.match(meter.report(),/RTT —/);
  meter.enabled=false;
  assert.equal(meter.report(),'');
});

test('房间确认和初始世界数据单独计时，超时能指出具体阶段',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {channel,connections}=setup(t);
  const pending=channel.connect(room);
  await Promise.resolve();
  t.mock.timers.tick(11000);
  connections[0].receive(welcome);
  t.mock.timers.tick(11000);
  assert.equal(connections[0].readyState,1);
  const rejected=assert.rejects(pending,/接收初始世界数据/);
  t.mock.timers.tick(1001);
  await rejected;
  const next=channel.connect(room);
  await Promise.resolve();
  const failed=assert.rejects(next,/等待房间确认/);
  t.mock.timers.tick(12001);
  await failed;
});

test('公网浏览器同时配置两种 STUN 地址，配置失败时保留域名',async t=>{
  const {discoverStun}=await import('./lan/direct-peer.ts');
  const {stun}=await import('../packages/protocol/direct.ts');
  const signal=new AbortController().signal;
  let data={ipv4:'192.0.2.1',ipv6:'2001:db8::1'};
  t.mock.method(globalThis,'fetch',async()=>Response.json(data));
  assert.deepEqual(await discoverStun(signal),['stun:192.0.2.1:3478','stun:[2001:db8::1]:3478']);
  data={ipv6:'2001:db8::1'};
  assert.deepEqual(await discoverStun(signal),[stun,'stun:[2001:db8::1]:3478']);
  data={};
  assert.deepEqual(await discoverStun(signal),[stun]);
  fetch.mock.mockImplementation(()=>Promise.reject(Error('offline')));
  assert.deepEqual(await discoverStun(signal),[stun]);
});

test('双栈首次进房收到 STUN 映射才缩短等待，重试保留完整窗口',async t=>{
  const {gatherCandidates}=await import('./lan/direct-peer.ts');
  t.mock.timers.enable({apis:['setTimeout']});
  const pc={iceGatheringState:'gathering'},signal=new AbortController().signal;
  const ready=gatherCandidates(pc,signal,true,true);
  pc.onicecandidate({candidate:{type:'host'}});
  t.mock.timers.tick(1500);
  pc.onicecandidate({candidate:{type:'srflx'}});
  t.mock.timers.tick(1099);
  assert.ok(pc.onicecandidate);
  t.mock.timers.tick(1);
  await ready;
  assert.equal(pc.onicecandidate,null);
  pc.localDescription={sdp:'a=candidate:1 1 udp 1 192.0.2.1 1000 typ srflx'};
  const retry=gatherCandidates(pc,signal,true,false);
  t.mock.timers.tick(4999);
  assert.ok(pc.onicegatheringstatechange);
  t.mock.timers.tick(1);
  await retry;
});

test('公网收集可等待迟到的 ICE 候选，收齐立即继续，取消释放监听器',async t=>{
  const {gatherCandidates}=await import('./lan/direct-peer.ts');
  t.mock.timers.enable({apis:['setTimeout']});
  const pc={iceGatheringState:'gathering'},controller=new AbortController();
  let resolved=false;
  const ready=gatherCandidates(pc,controller.signal,true).then(()=>resolved=true);
  t.mock.timers.tick(3000);
  await Promise.resolve();
  assert.equal(resolved,false);
  pc.iceGatheringState='complete';
  pc.onicegatheringstatechange();
  await ready;
  assert.equal(pc.onicegatheringstatechange,null);
  pc.iceGatheringState='gathering';
  const late=gatherCandidates(pc,controller.signal,true);
  t.mock.timers.tick(5000);
  await late;
  const pending=gatherCandidates(pc,controller.signal,false);
  controller.abort();
  await pending;
  assert.equal(pc.onicegatheringstatechange,null);
});
