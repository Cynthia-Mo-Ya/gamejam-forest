import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { startLanServer } from '../server/lan-server.mjs';
import { createSim } from '../packages/simulation/sim.js';
import { createLanNet } from './net.js';

const walking = { x: 1, y: 1, hp: 3 };
const driving = { x: 0, y: 0, hp: 3, driving: true, truck: { ride: 5, x: 0, y: 0, yaw: 0, speed: 0 } };
const moving = { ...driving, truck: { ...driving.truck, speed: -3 } };

// Use raw room clients so even stale or contradictory state frames reach
// the server without going through the local boarding prompt.
async function fixture(t) {
  const server = await startLanServer({ port: 0, host: '127.0.0.1', quiet: true });
  const sockets = [];
  const rooms = new Set();
  t.after(async () => {
    for (const socket of sockets) socket.close();
    await server.close();
  });
  return async function join(room = 'FOREST') {
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    sockets.push(socket);
    const queue = [];
    socket.onmessage = e => queue.push(JSON.parse(e.data));
    const send = msg => socket.send(JSON.stringify(msg));
    async function read(type, id) {
      const start = performance.now();
      while (performance.now() - start < 2000) {
        const index = queue.findIndex(m => m.type === type && (!id || m.id === id));
        if (index >= 0) return queue.splice(index, 1)[0];
        await delay(4);
      }
      assert.fail(`Missing ${type} for ${id || room}, received ${queue.map(m => m.type)}`);
    }
    await once(socket, 'open');
    send({ type: 'join', mode: rooms.has(room) ? 'join' : 'create', room, name: '玩家' + sockets.length });
    rooms.add(room);
    const { playerId: id, players } = await read('welcome');
    return {
      id, players, read, close: () => socket.close(),
      request: (driverId, reset) => send({ type: 'passenger_request', driverId, reset }),
      async update(state, observer) {
        send({ type: 'state', state });
        return (await observer.read('player_state', id)).state;
      },
    };
  };
}

async function board(driver, rider) {
  await driver.update(driving, rider);
  await rider.update(walking, driver);
  rider.request(driver.id);
  assert.equal((await driver.read('passenger_change', rider.id)).driverId, driver.id);
  assert.equal((await rider.read('passenger_change', rider.id)).driverId, driver.id);
}

test('同抢副座只接纳一人，房间和新成员都收到服务端认定的座位', async t => {
  const join = await fixture(t);
  const driver = await join(), a = await join(), b = await join();
  await driver.update(driving, a);
  for (const peer of [a, b]) {
    const relayed = await peer.update({ ...walking, passenger: driver.id }, driver);
    assert.equal(relayed.passenger, null);
  }
  a.request(driver.id);
  b.request(driver.id);
  const change = await driver.read('passenger_change');
  const [winner, other] = change.id === a.id ? [a, b] : [b, a];
  assert.deepEqual(change, { type: 'passenger_change', id: winner.id, driverId: driver.id });
  for (const peer of [a, b]) assert.deepEqual(await peer.read('passenger_change'), change);
  await other.read('passenger_denied');
  const late = await join();
  assert.equal(late.players.find(p => p.id === winner.id).state.passenger, driver.id);
  await late.update(driving, driver);
  winner.request(late.id);
  await winner.read('passenger_denied');
  const relayed = await winner.update({ ...walking, passenger: null, mapOpen: true }, late);
  assert.equal(relayed.passenger, driver.id);
  winner.request(null);
  assert.equal((await late.read('passenger_change', winner.id)).driverId, null);
  assert.equal((await winner.update({ ...walking, passenger: driver.id }, late)).passenger, null);
  await board(driver, other);
});

test('不同房、未停车、无座位、距离过远和已占用双手时无法上车', async t => {
  const join = await fixture(t);
  const driver = await join(), rider = await join(), outsider = await join('OTHER');
  await rider.update(walking, driver);
  for (const id of [driver.id, rider.id, outsider.id, null]) {
    rider.request(id);
    await rider.read('passenger_denied');
  }
  for (const state of [walking, moving, ...[1,4].map(ride=>({ ...driving, truck: { ...driving.truck, ride } }))]) {
    await driver.update(state, rider);
    rider.request(driver.id);
    await rider.read('passenger_denied');
  }
  await driver.update(driving, rider);
  for (const extra of [{ x: 20 }, { carryingKind: 'birch' }, { hp: 0 }, { skating: true }]) {
    await rider.update({ ...walking, ...extra }, driver);
    rider.request(driver.id);
    await rider.read('passenger_denied');
  }
});

test('行驶中仅紧急回家能离座，驾驶员失去更新后可脱离但不能再上车', async t => {
  const join = await fixture(t);
  const driver = await join(), rider = await join();
  await board(driver, rider);
  await driver.update(moving, rider);
  rider.request(null);
  await rider.read('passenger_denied');
  rider.request(null, true);
  assert.equal((await rider.read('passenger_change')).driverId, null);
  assert.equal((await driver.read('passenger_change')).driverId, null);
  await board(driver, rider);
  await driver.update(moving, rider);
  const parked = await join();
  await parked.update(driving, rider);
  await delay(1050);
  rider.request(null);
  assert.equal((await rider.read('passenger_change')).driverId, null);
  await rider.update(walking, driver);
  rider.request(parked.id);
  await rider.read('passenger_denied');
});

test('司机离开停车位后副座仍被占用，司机重新上车也不能让别人抢座', async t => {
  const join = await fixture(t);
  const driver = await join(), rider = await join();
  await board(driver, rider);
  const parked = { ...walking, driving: false, truck: driving.truck };
  await driver.update(parked, rider);
  await driver.update({ ...parked, x: 25 }, rider);
  const late = await join();
  assert.equal(late.players.find(p => p.id === rider.id).state.passenger, driver.id);
  await driver.update(driving, late);
  await late.update(walking, driver);
  late.request(driver.id);
  await late.read('passenger_denied');
  await driver.update(parked, rider);
  rider.request(null);
  assert.equal((await late.read('passenger_change', rider.id)).driverId, null);
  await board(driver, late);
});

test('车辆消失、换车或乘客进入冲突状态会释放座位，两端断开也会通知全房间', async t => {
  const join = await fixture(t);
  const driver = await join(), rider = await join();
  for (const state of [walking, { ...driving, truck: { ...driving.truck, ride: 6 } },
    { ...driving, hp: 0 }, { ...driving, rideHome: true }]) {
    await board(driver, rider);
    await driver.update(state, rider);
    assert.equal((await rider.read('passenger_change')).driverId, null);
    assert.equal((await driver.read('passenger_change')).driverId, null);
  }
  for (const extra of [{ skating: true }, { hp: 0 }, { rescue: { elapsed: .1 } }, { reaction: { kind: 'push' } }]) {
    await board(driver, rider);
    assert.equal((await rider.update({ ...walking, ...extra }, driver)).passenger, null);
    assert.equal((await rider.read('passenger_change')).driverId, null);
    assert.equal((await driver.read('passenger_change')).driverId, null);
  }
  await board(driver, rider);
  rider.close();
  assert.equal((await driver.read('passenger_change', rider.id)).driverId, null);
  const next = await join();
  await board(driver, next);
  driver.close();
  assert.equal((await next.read('passenger_change', next.id)).driverId, null);
  const newcomer = await join();
  assert.equal(newcomer.players.find(p => p.id === next.id).state.passenger, null);
});

const layout = JSON.parse(readFileSync(new URL('../design/layout.json', import.meta.url)));
const pose = p => [p.x, p.y, p.yaw];
for (const [ride, seat] of [[3, '电动车后座'], [5, '小卡车副驾'], [6, '半挂副驾']]) {
  test(`联机搭车：${seat}跟随车辆，司机和乘客可分别下车，乘客的车留在原位`, async t => {
    const server = await startLanServer({ port: 0, host: '127.0.0.1', quiet: true });
    const create = () => createSim({ ...layout, trees: [], bears: [], loanTruck: true });
    const driver = create(), rider = create(), d = driver.state, r = rider.state;
    const a = createLanNet(driver), b = createLanNet(rider);
    t.after(async () => { a.disconnect(); b.disconnect(); await server.close(); });
    Object.assign(d, { x: 80, y: 68 });
    Object.assign(d.truck, { x: 80, y: 70, ride });
    Object.assign(r, { x: 80, y: 72 });
    const parked = pose(r.truck);
    // Exercise the host in both seats.
    const order = ride === 5 ? [b, a] : [a, b];
    for (const [i, net] of order.entries()) {
      await net.connect({ mode: i ? 'join' : 'create', room: 'FOREST', name: net === a ? '司机' : '乘客',
        wsUrl: `ws://127.0.0.1:${server.port}/ws` });
    }
    const driverId = d.playerId, riderId = r.playerId;
    const car = () => b.peers.get(driverId)?.current;
    const guest = () => a.peers.get(riderId)?.current;
    async function sync(done) {
      const start = performance.now();
      do {
        a.tick(.08); b.tick(.08);
        await delay(4);
        assert.ok(performance.now() - start < 2000, `${done}: ${r.toast}`);
      } while (!done());
    }
    async function boardGuest() {
      rider.step(.05);
      assert.equal(r.boardAction, '搭车');
      rider.step(.05, { board: true });
      await sync(() => r.passenger === driverId && guest()?.passenger === driverId);
      assert.deepEqual([r.driving, r.ride, r.boardAction], [false, ride, '下车']);
    }
    driver.step(.05, { board: true });
    await sync(() => car()?.driving);
    await boardGuest();
    for (let i = 0; i < 14; i++) driver.step(.05, { forward: 1, right: .2 });
    assert.ok(d.x > 81 && d.truck.speed > 1);
    await sync(() => Math.abs(car().truck.speed - d.truck.speed) < .01 && Math.hypot(car().truck.x - d.x, car().truck.y - d.y) < .002);
    const movingPose = pose(car().truck);
    assert.ok(r.thirdPerson);
    rider.step(.05, { camera: true });
    for (let i = 0; i < 3; i++) {
      rider.step(.05, { forward: -1, right: -1, turn: .2, jump: true, strike: true, dodge: true, attack: 1 });
    }
    assert.ok(!r.thirdPerson && r.viewYaw > .1);
    assert.equal(r.passengerTruck, car().truck);
    assert.deepEqual(pose(r), movingPose);
    assert.deepEqual(pose(car().truck), movingPose);
    assert.ok(Math.hypot(r.x - d.x, r.y - d.y) < .002);
    assert.ok(!r.air && !r.swing && !r.dodge && !r.repelTime);
    rider.step(.05, { board: true });
    assert.ok(!r.seatPending && r.passenger);
    assert.match(r.toast, /停稳/);
    rider.step(.05, { map: true });
    for (let i = 0; i < 18; i++) driver.step(.05);
    await sync(() => car().truck.speed === 0);
    assert.ok(r.mapOpen && r.passenger);
    assert.deepEqual(pose(r), pose(car().truck));
    assert.deepEqual(pose(guest().truck), parked);
    rider.step(.05, { map: true });
    rider.step(.05, { board: true });
    await sync(() => !r.passenger && !guest().passenger);
    assert.ok(rider.canWalk(r.x, r.y) && Math.hypot(r.x - d.x, r.y - d.y) > 1);
    await boardGuest();
    // The guest stays on the parked vehicle, including while the owner gets back in.
    async function parkAndLeave() {
      driver.step(.05, { board: true });
      assert.equal(d.driving, false);
      await sync(() => !car().driving);
      rider.step(.05);
      assert.equal(r.passenger, driverId);
      assert.equal(guest().passenger, driverId);
      assert.equal(r.boardAction, '下车');
      assert.deepEqual(pose(r), pose(car().truck));
      assert.ok(Math.hypot(r.x - d.x, r.y - d.y) > 1);
    }
    await parkAndLeave();
    driver.step(.05, { board: true });
    await sync(() => car().driving);
    assert.equal(r.passenger, driverId);
    await parkAndLeave();
    if (ride === 3) {
      const spot = pose(d.truck);
      driver.step(.05, { reset: true });
      await sync(() => Math.hypot(car().x - d.x, car().y - d.y) < .01);
      assert.deepEqual(pose(d.truck), spot);
      assert.equal(r.passenger, driverId);
      assert.deepEqual(pose(r), pose(car().truck));
      rider.step(.05, { board: true });
    }
    if (ride === 5) b.disconnect();
    if (ride === 6) a.disconnect();
    await sync(() => !r.passenger && (ride === 3 ? !guest().passenger : !car() && !guest()));
    assert.ok(!r.passengerTruck && !r.seatPending && !r.driving && rider.canWalk(r.x, r.y));
    assert.deepEqual(pose(r.truck), parked);
    assert.equal(r.truck.speed, 0);
  });
}
