import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import layout from '../design/layout.json' with {type:'json'};
import {startLanServer} from '../server/lan-server.mjs';
import {createSim} from '../packages/simulation/sim.js';
import {createLanNet} from './net.js';
import {worldVersion,decodeWorld} from '../packages/protocol/world-wire.ts';
import {poseVersion,decodePose,encodePose} from '../packages/protocol/pose-wire.ts';

async function until(check) {
  const start = performance.now();
  while (!check()) {
    assert.ok(performance.now() - start < 2500, '等待超时 ' + check);
    await wait(4);
  }
}

async function room(t) {
  const server = await startLanServer({host:'127.0.0.1', port:0, quiet:true});
  const clients = [];
  t.after(async () => {
    for (const close of clients) close();
    await server.close();
  });
  const options = {wsUrl:`ws://127.0.0.1:${server.port}/ws`, room:'林场'};
  function join() {
    return {...options, mode:clients.length ? 'join' : 'create', name:'玩家' + clients.length};
  }
  async function game() {
    const sim = createSim({...layout, tutorial:false});
    const net = createLanNet(sim);
    const {playerId:id} = await net.connect(join());
    clients.push(() => net.disconnect());
    return {net, id, state:sim.state};
  }
  async function raw(poseDelta,version,world) {
    const socket = new WebSocket(options.wsUrl);
    const messages = [];
    const send = msg => socket.send(JSON.stringify(msg));
    const {mode, name} = join();
    socket.onopen = () => send({type:'join', room:options.room, mode, name, poseDelta, poseVersion:version, worldVersion:world});
    socket.onmessage = e => messages.push(JSON.parse(e.data));
    clients.push(() => socket.close());
    await until(() => messages[0]?.type === 'welcome');
    const poses = id => messages.filter(m => m.id === id && m.type.startsWith('player_state'));
    return {id:messages[0].playerId, send, poses, messages};
  }
  return {game, raw, join};
}

test('同房间逐端协商公共世界包，初始快照仍用原格式，未知版本按原字段收取',async t=>{
  const {raw}=await room(t);
  const current=await raw(false,undefined,worldVersion);
  const legacy=await raw(true,poseVersion,worldVersion+1);
  const data=p=>p.messages.find(m=>m.type==='world_delta'||m.type==='world_tick');
  await until(()=>data(current)&&data(legacy));
  assert.equal(current.messages[0].worldVersion,worldVersion);
  assert.equal(legacy.messages[0].worldVersion,undefined);
  assert.equal(data(legacy).wire,undefined);
  assert.equal(typeof data(legacy).bears[0].windupTotal,'number');
  assert.equal(decodeWorld(data(current)).bears[0].windupTotal,data(legacy).bears[0].windupTotal);
  for(const p of [current,legacy]){
    const snapshot=p.messages.find(m=>m.type==='world_snapshot');
    assert.equal(snapshot.wire,undefined);
    assert.equal(typeof snapshot.bears[0].windupTotal,'number');
  }
});

test('紧凑姿态逐端协商，换主后保留采样顺序，旧端或错误方向不能发送数组',async t=>{
  const {game,raw}=await room(t);
  const host=await game(),compact=await raw(true,poseVersion);
  const unknown=await raw(true,poseVersion+1),legacy=await raw(false,poseVersion);
  assert.equal(compact.messages[0].poseVersion,poseVersion);
  for(const peer of [unknown,legacy])assert.equal(peer.messages[0].poseVersion,undefined);
  host.state.x=46.375;
  host.net.tick(.05);
  await until(()=>legacy.poses(host.id).length===1&&unknown.poses(host.id).length===1&&compact.messages.some(Array.isArray));
  const packed=compact.messages.find(Array.isArray);
  assert.deepEqual(decodePose(packed,true),unknown.poses(host.id)[0]);
  assert.equal(legacy.poses(host.id)[0].state.x,46.375);
  host.net.disconnect();
  await until(()=>compact.messages.some(m=>m.type==='host_change'&&m.hostId===compact.id));
  const at=performance.now();
  const patch=x=>encodePose({type:'state_delta',at,state:{x}});
  compact.send(patch(41)); // no baseline
  compact.send({type:'state',at,state:{x:42,y:78,hp:90}});
  compact.send([...patch(43),0,43]); // duplicate key
  compact.send(encodePose({type:'player_state_delta',id:legacy.id,at,state:{x:44}}));
  compact.send(patch(45));
  unknown.send({type:'state',at,state:{x:50,y:80,hp:90}});
  unknown.send(patch(51));
  unknown.send({type:'state_delta',at,state:{x:52}});
  await until(()=>legacy.poses(compact.id).at(-1)?.state.x===45&&legacy.poses(unknown.id).at(-1)?.state.x===52);
  assert.deepEqual(legacy.poses(compact.id).map(m=>m.state.x),[42,45]);
  assert.deepEqual(legacy.poses(unknown.id).map(m=>m.state.x),[50,52]);
  assert.ok(!legacy.messages.some(Array.isArray)&&!unknown.messages.some(Array.isArray));
});

test('姿态增量保留旧采样，跟踪原地修改和显式清空，晚加入和重连获得完整基线', async t => {
  const {game, join} = await room(t);
  const a = await game(), b = await game();
  const peer = b.net.peers.get(a.id);
  Object.assign(a.state, {characterFace:{eyes:2, upper:[0, 0, 1]}, jumpVelocity:8,
    reaction:{kind:'push', left:.4}, swingPoint:{x:1, y:2, z:3}, bearRecoil:{left:.15}, shakeTime:1.25});
  a.net.tick(.05);
  await until(() => peer.target.reaction?.left === .4);
  const before = peer.target;
  a.state.characterFace.upper[1] = 3;
  a.state.reaction.left = .3;
  a.state.swingPoint.y = 4;
  a.state.bearRecoil.left = .05;
  a.net.tick(.05);
  await until(() => peer.target.reaction?.left === .3);
  assert.equal(before.reaction.left, .4);
  assert.equal(before.face.upper[1], 0);
  assert.equal(peer.target.face.upper[1], 3);
  assert.equal(peer.target.swingPoint.y, 4);
  assert.equal(peer.target.bearRecoil.left, .05);
  assert.equal(peer.target.shakeTime, 1.25);
  const late = await game();
  assert.deepEqual(late.net.peers.get(a.id).target, peer.target);
  Object.assign(a.state, {reaction:null, swingPoint:null, jumpVelocity:undefined,
    characterFace:null, bearRecoil:null, shakeTime:0});
  a.net.tick(.05);
  await until(() => peer.target.reaction === null);
  for (const key of ['swingPoint', 'jumpVelocity', 'face', 'bearRecoil']) assert.equal(peer.target[key], null);
  assert.equal(peer.target.shakeTime, 0);
  a.net.disconnect();
  await until(() => !b.net.peers.has(a.id));
  const next = await a.net.connect(join());
  await until(() => b.net.peers.get(next.playerId)?.lastSeen != null);
  // A reconnect can reuse the parking spot, but never the old free deck's id.
  assert.equal(peer.target.skateboard.starter,a.id);
  assert.notEqual(next.playerId,a.id);
  assert.deepEqual(b.net.peers.get(next.playerId).target, {
    ...peer.target, skateboard:{...peer.target.skateboard,starter:next.playerId}
  });
});

test('新旧接收端同房，空采样保留时间戳，动作立即发送并定期补发全姿态', async t => {
  const {game, raw} = await room(t);
  const a = await game(), current = await raw(true), old = await raw();
  a.net.tick(.05);
  a.state.hp = 80;
  a.net.tick(.005);
  await until(() => current.poses(a.id).length === 2 && old.poses(a.id).length === 2);
  const [idle, hit] = current.poses(a.id);
  assert.equal(idle.type, 'player_state_delta');
  assert.deepEqual(idle.state, {});
  assert.ok(Number.isFinite(idle.at) && hit.at >= idle.at);
  assert.deepEqual(hit.state, {hp:80});
  assert.equal(old.poses(a.id)[1].state.hp, 80);
  a.state.characterFace = {eyes:4};
  for (let i = 0; i < 38; i++) a.net.tick(.05);
  await until(() => current.poses(a.id).length === 40 && old.poses(a.id).length === 40);
  assert.ok(old.poses(a.id).every(m => m.type === 'player_state' && m.state.x === a.state.x));
  assert.deepEqual(old.poses(a.id)[2].state.face, {eyes:4});
  assert.ok(!('face' in old.poses(a.id)[3].state));
  assert.equal(current.poses(a.id).at(-1).type, 'player_state');
  assert.deepEqual(current.poses(a.id).at(-1), old.poses(a.id).at(-1));
  old.send({type:'state', state:{x:10, y:5, hp:90}});
  old.send({type:'state_delta', state:{x:12}});
  old.send({type:'state', state:{x:11, y:5, hp:90}});
  await until(() => current.poses(old.id).at(-1)?.state.x === 11);
  assert.deepEqual(current.poses(old.id).map(m => m.state.x), [10, 11]);
});

test('服务端先合并完整姿态再判定搭车，拒绝无基线增量及乘客伪造的座位', async t => {
  const {raw} = await room(t);
  const driver = await raw(true), rider = await raw(true), observer = await raw(true);
  const truck = {ride:5, x:40, y:80, speed:0, yaw:0};
  driver.send({type:'state_delta', state:{x:10}});
  driver.send({type:'state', state:{x:40, y:80, hp:100, driving:true, truck}});
  driver.send({type:'state_delta', state:{x:40.1}});
  await until(() => rider.poses(driver.id).at(-1)?.state.x === 40.1);
  assert.equal(rider.poses(driver.id).length, 2);
  rider.send({type:'state', state:{x:41, y:81, hp:100, reaction:null}});
  rider.send({type:'passenger_request', driverId:driver.id});
  rider.send({type:'state_delta', state:{passenger:null}});
  await until(() => observer.poses(rider.id).length === 2);
  assert.equal(observer.poses(rider.id).at(-1).state.passenger, driver.id);
  rider.send({type:'state_delta', state:{passenger:driver.id, reaction:{kind:'push'}}});
  await until(() => observer.poses(rider.id).length === 3);
  assert.equal(observer.poses(rider.id).at(-1).state.passenger, null);
  assert.deepEqual(observer.messages.filter(m => m.type === 'passenger_change').map(m => m.driverId),
    [driver.id, null]);
});

test('旧服务只支持原木增量时，玩家始终发送完整姿态', async t => {
  const original = globalThis.WebSocket, messages = [];
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    send(text) {
      const msg = JSON.parse(text);
      messages.push(msg);
      if (msg.type === 'join') this.dispatchEvent(new MessageEvent('message', {
        data:JSON.stringify({type:'welcome', playerId:'p1', isHost:true, serverWorld:true}),
      }));
    }
    close() {}
  };
  const net = createLanNet(createSim(layout));
  t.after(() => {globalThis.WebSocket = original; net.disconnect()});
  await net.connect({name:'玩家', room:'旧服', wsUrl:'ws://127.0.0.1/ws'});
  net.tick(.05);
  net.tick(.05);
  const poses = messages.filter(m => m.type.startsWith('state'));
  assert.equal(poses.length, 3);
  assert.ok(poses.every(m => m.type === 'state' && m.state.hp === 100 && m.state.x !== undefined));
});

test('欢迎消息先到时等待首份世界快照，晚加入看见树木进度后才对外通知连接',async t=>{
  const original=globalThis.WebSocket,poses=[];
  let receive;
  globalThis.WebSocket=class extends EventTarget{
    static OPEN=1;
    readyState=1;
    constructor(){
      super();
      receive=msg=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(msg)}));
      queueMicrotask(()=>this.dispatchEvent(new Event('open')));
    }
    send(text){
      const msg=JSON.parse(text);
      if(msg.type==='join'){
        receive({type:'welcome',playerId:'p2',isHost:false,serverWorld:true,snapshotFollows:true});
      }else poses.push(msg);
    }
    close(){}
  };
  const sim=createSim(layout),tree=sim.state.trees.find(v=>!v.protected),net=createLanNet(sim);
  t.after(()=>{net.disconnect();globalThis.WebSocket=original});
  const join=net.connect({name:'房客',room:'延迟',wsUrl:'ws://127.0.0.1/ws'});
  await wait(0);
  assert.equal(net.connected,false);
  assert.equal(poses.length,0);
  receive({type:'world_snapshot',trees:[{index:tree.index,hits:40}],logs:[]});
  const info=await join;
  assert.ok(net.connected);
  assert.equal(info.playerId,'p2');
  assert.equal(tree.hits,40);
  assert.equal(poses.length,1);
  receive({type:'player_join',player:{id:'p3',name:'队友',boardSlot:2,awaitingPose:true}});
  assert.ok(net.getInfo().players.some(p=>p.id==='p3'));
  assert.ok(!net.peers.has('p3'));
  receive({type:'player_state_delta',id:'p3',state:{x:40}});
  assert.ok(!net.peers.has('p3'));
  const skateboard={x:35,y:97.65,yaw:.35,starter:'p3'};
  receive({type:'player_state',id:'p3',state:{x:40,y:80,skateboard}});
  assert.deepEqual(net.peers.get('p3').target.skateboard,skateboard);
  assert.equal(net.getInfo().players.filter(p=>p.id==='p3').length,1);
  receive({type:'player_join',player:{id:'p4',name:'旧服玩家',boardSlot:3}});
  assert.ok(net.peers.has('p4'));
  receive({type:'player_join',player:{id:'p5',name:'离开',awaitingPose:true}});
  receive({type:'player_leave',playerId:'p5'});
  receive({type:'player_state',id:'p5',state:{x:40,y:80,skateboard}});
  assert.ok(!net.peers.has('p5'));
  assert.ok(!net.getInfo().players.some(p=>p.id==='p5'));
});
