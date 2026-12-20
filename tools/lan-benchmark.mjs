// node tools/lan-benchmark.mjs [players]
// Use real loopback sockets and game serializers. Replay identical poses to
// isolate the player channel from rendering, physics and random bear movement.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startLanServer} from '../server/lan-server.mjs';
import {createLanNet} from '../play/net.js';
import {createSim} from '../play/sim.js';
import {defaults} from '../play/face-config.js';
import layout from '../design/layout.json' with {type:'json'};

const count = Number(process.argv[2] ?? 8);
assert.ok(Number.isSafeInteger(count) && count >= 2, '至少需要两人');
const hz = 20, frames = 40, seconds = frames / hz;
const baseline = [];
let meter;

// Observe bytes at the WebSocket boundary without changing the game client.
const Socket = globalThis.WebSocket;
class MeteredSocket extends Socket {
  constructor(url) {
    super(url);
    this.addEventListener('message', e => {
      if (!meter) return;
      const {type} = JSON.parse(e.data);
      if (type !== 'player_state' && type !== 'player_state_delta') return;
      meter.received++;
      meter.down += Buffer.byteLength(e.data);
    });
  }
  send(raw) {
    if (meter) {
      const {type} = JSON.parse(raw);
      if (type === 'state' || type === 'state_delta') {
        meter.sent++;
        meter.up += Buffer.byteLength(raw);
        if (type === 'state') meter.full++;
      }
    }
    super.send(raw);
  }
}

async function until(check) {
  const start = performance.now();
  while (!check()) {
    assert.ok(performance.now() - start < 3000, '等待姿态同步超时');
    await wait(1);
  }
}

async function replay(poseDelta) {
  const server = await startLanServer({host:'127.0.0.1', port:0, quiet:true});
  const wsUrl = `ws://127.0.0.1:${server.port}/ws`;
  const players = [], rows = [];
  let sample = 0;
  try {
    for (let i = 0; i < count; i++) {
      const sim = createSim({...layout, tutorial:false});
      const net = createLanNet(sim);
      const state = sim.state;
      Object.assign(state, {x:40 + i, y:85, yaw:0, toolIdle:3, characterFace:defaults(),
        jumpVelocity:0, bearRecoil:null, deliveryChase:false, deliveryPace:0});
      players.push({net, state});
      await net.connect({wsUrl, room:'压测', mode:i ? 'join' : 'create', name:'玩家' + i, poseDelta});
    }
    await until(() => players.every(({net}) => net.peers.size === count - 1 &&
      [...net.peers.values()].every(peer => peer.lastSeen !== null)));

    for (const moving of [false, true]) {
      meter = {sent:0, received:0, up:0, down:0, full:0};
      const start = performance.now();
      for (let frame = 1; frame <= frames; frame++) {
        for (const {net, state} of players) {
          if (moving) {
            state.x += .18;
            state.yaw = frame / 40;
            state.running = true;
          }
          net.tick(1 / hz);
        }
        await until(() => meter.received >= frame * count * (count - 1));
        // Check every reconstructed sample, including unchanged fields, for
        // every receiver. IDs and player order match across the two runs.
        for (const {net} of players) {
          for (const [id, peer] of net.peers) {
            if (poseDelta) assert.deepEqual(peer.target, baseline[sample++], '姿态不一致 ' + id);
            else baseline.push(peer.target);
          }
        }
        await wait(Math.max(0, start + frame * 1000 / hz - performance.now()));
      }
      assert.equal(meter.sent, count * frames);
      assert.equal(meter.received, count * (count - 1) * frames);
      assert.equal(meter.full, count * (poseDelta ? 1 : frames));
      const rate = bytes => +(bytes / seconds / 1000).toFixed(2);
      rows.push({场景:moving ? '跑动转向' : '静止', 姿态:poseDelta ? '增量' : '完整',
        每端上行:rate(meter.up / count), 每端下行:rate(meter.down / count),
        服务总下行:rate(meter.down), 实测秒数:+((performance.now() - start) / 1000).toFixed(2)});
      meter = null;
    }
    if (poseDelta) assert.equal(sample, baseline.length);
    return rows;
  } finally {
    meter = null;
    for (const {net} of players) net.disconnect();
    await server.close();
  }
}

try {
  globalThis.WebSocket = MeteredSocket;
  const full = await replay(false), delta = await replay(true);
  console.log(`本机 ${count} 人，每场 ${frames} 次采样，按 ${hz} Hz 折算 kB/s。仅统计姿态 JSON 的 UTF-8 字节，排除入房、世界同步、时钟和协议头。`);
  console.table(full.flatMap((row, i) => [row, delta[i]]));
  for (const [i, row] of full.entries()) {
    assert.ok(delta[i].每端上行 < row.每端上行 && delta[i].服务总下行 < row.服务总下行);
  }
  console.log(`已核对 ${baseline.length} 次接收姿态，完整包与增量一致。`);
} finally {
  globalThis.WebSocket = Socket;
}
