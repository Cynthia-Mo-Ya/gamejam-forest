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
