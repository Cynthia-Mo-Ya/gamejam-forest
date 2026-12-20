import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import layout from '../design/layout.json' with {type:'json'};
import {startLanServer} from '../server/lan-server.mjs';
import {createSim} from './sim.js';
import {createLanNet} from './net.js';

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
  const options = {wsUrl:`ws://127.0.0.1:${server.port}/ws`, room:'林场', serverWorld:true};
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
  async function raw(poseDelta) {
    const socket = new WebSocket(options.wsUrl);
    const messages = [];
    const send = msg => socket.send(JSON.stringify(msg));
    const {mode, name} = join();
    socket.onopen = () => send({type:'join', room:options.room, mode, name, serverWorld:true, poseDelta});
    socket.onmessage = e => messages.push(JSON.parse(e.data));
    clients.push(() => socket.close());
    await until(() => messages[0]?.type === 'welcome');
    const poses = id => messages.filter(m => m.id === id && m.type.startsWith('player_state'));
    return {id:messages[0].playerId, send, poses, messages};
  }
  return {game, raw, join};
}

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
        data:JSON.stringify({type:'welcome', playerId:'p1', isHost:true, deltaSync:true}),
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
