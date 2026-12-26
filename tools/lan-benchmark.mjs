// node tools/lan-benchmark.mjs [players]
// Use real loopback sockets and game serializers. Replay identical poses to
// isolate the player channel from rendering, physics and random bear movement.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {saveBenchmark} from './benchmark-report.mjs';
import {startGameServer} from '../server/lan-server.mjs';
import {encodeWorld,decodeWorld} from '../packages/protocol/world-wire.ts';
import {decodePose} from '../packages/protocol/pose-wire.ts';
import {createLanNet} from '../play/net.js';
import {createSim} from '../packages/simulation/sim.js';
import {defaults} from '../packages/gameplay/face-config.ts';
import {rideStep} from '../packages/gameplay/commute.js';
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
      const length=Buffer.byteLength(e.data);
      meter.totalDown+=length;
      const data = JSON.parse(e.data);
      if(data.type==='world_delta'||data.type==='world_tick'){
        meter.world+=length;
        meter.worldSamples++;
        if(data.wire)meter.worldEncoded++;
        else{
          const compressed=JSON.stringify(encodeWorld(data));
          assert.deepEqual(decodeWorld(JSON.parse(compressed)),data);
          meter.sameWorld+=Buffer.byteLength(compressed);
        }
        return;
      }
      if (Array.isArray(data) && Array.isArray(data[0])) {
        for (const row of data) assert.equal(decodePose(row, true).type, 'player_state_delta');
        meter.received += data.length;
        meter.messages++;
        meter.down += length;
        return;
      }
      const {type} = Array.isArray(data) ? decodePose(data, true) : data;
      if (type !== 'player_state' && type !== 'player_state_delta') return;
      meter.messages++;
      meter.received++;
      meter.down += length;
    });
  }
  send(raw) {
    if (meter) {
      meter.totalUp+=Buffer.byteLength(raw);
      const data = JSON.parse(raw);
      const {type} = Array.isArray(data) ? decodePose(data, false) : data;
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

async function replay(poseDelta, compact = false) {
  const server = await startGameServer({scriptedClients:true,host:'127.0.0.1', port:0, quiet:true});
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
      await net.connect({wsUrl, room:'压测', mode:i ? 'join' : 'create', name:'玩家' + i, poseDelta, compact});
    }
    await until(() => players.every(({net}) => net.peers.size === count - 1 &&
      [...net.peers.values()].every(peer => peer.lastSeen !== null)));

    for (const scene of ['静止', '跑动转向', '宠物跟随', '宠物伐木', '小浣熊绑带', '缆车返程', '滑板翻转']) {
      const working = scene === '宠物伐木';
      const driving = scene === '小浣熊绑带';
      const riding = scene === '缆车返程', skating = scene === '滑板翻转';
      const moving = scene === '跑动转向' || scene === '宠物跟随' || driving || skating;
      meter = {sent:0, messages:0, received:0, up:0, down:0, full:0, totalUp:0, totalDown:0,
        world:0, worldSamples:0, worldEncoded:0, sameWorld:0};
      const start = performance.now();
      for (let frame = 1; frame <= frames; frame++) {
        for (const {net, state} of players) {
          if (moving) {
            state.x += .18;
            state.yaw = frame / 40;
          }
          state.running = moving && !driving && !skating;
          if (driving) {
            Object.assign(state,{pet:'Raccoon', petWork:null, driving:true});
            state.truck = {ride:5, x:state.x, y:state.y, yaw:state.yaw, speed:3.6,
              strap:frame < frames ? Array.from({length:9}, (_, i) => ({
                x:-.6, y:1 + Math.sin(i*Math.PI/8)*.5 + Math.floor(frame/5)*.01, z:(i-4)*.2
              })) : null};
          }
          if (scene === '宠物跟随' || working) {
            state.pet = 'Naiwa';
            state.petPose = {x:state.x-1, y:state.y+.8, yaw:state.yaw, speed:moving ? 3.6 : 0};
            state.petWork = working ? {id:state.pet, index:0, elapsed:frame/hz} : null;
          }
          if (riding) {
            // Include both the changing spline clock and its removal at arrival.
            if (frame === 1) {
              state.driving = false;
              state.truck.speed = 0;
              state.rideHome = {elapsed:8,progress:0};
            }
            rideStep(state, 1 / hz, () => {});
          }
          if (skating) {
            // The sim derives riderYaw and flip from the jump state.
            const t = Math.max(0,(frame - 5) / hz), air = Math.max(0,t * (9.4 - 11*t));
            Object.assign(state, {skating:true, skateSpeed:3.6, skateYaw:state.yaw, jumpVelocity:9.4,
              air, vertical:air ? 9.4 - 22*t : 0, trick:air ? {id:'backflip'} : null});
          }
          net.tick(1 / hz);
        }
        await until(() => meter.received >= frame * count * (count - 1));
        // Check every reconstructed sample, including unchanged fields, for
        // every receiver. IDs and player order match across the two runs.
        for (const {net} of players) {
          for (const [id, peer] of net.peers) {
            if (riding) assert.equal(!!peer.target.rideHome, frame < frames);
            if (skating) {
              const jumping = frame > 5 && frame <= 22;
              assert.equal(peer.target.trick?.id, jumping ? 'backflip' : undefined);
              assert.equal(peer.target.flip > 0 && peer.target.flip < 1, jumping);
            }
            if (poseDelta) assert.deepEqual(peer.target, baseline[sample++], '姿态不一致 ' + id);
            else baseline.push(peer.target);
          }
        }
        await wait(Math.max(0, start + frame * 1000 / hz - performance.now()));
      }
      assert.equal(meter.sent, count * frames);
      assert.equal(meter.received, count * (count - 1) * frames);
      assert.equal(meter.full, count * (poseDelta ? 1 : frames));
      assert.ok(meter.worldSamples>0);
      assert.equal(meter.worldEncoded,compact?meter.worldSamples:0);
      if(!compact)assert.ok(meter.sameWorld<meter.world);
      const rate = bytes => +(bytes / seconds / 1000).toFixed(2);
      rows.push({场景:scene, 姿态:compact ? '紧凑增量' : poseDelta ? '增量' : '完整',
        每端姿态消息每秒:meter.messages/count/seconds,每端上行:rate(meter.up / count), 每端下行:rate(meter.down / count),
        服务总下行:rate(meter.down), 世界下行:rate(meter.world/count),
        同包压缩后:rate((compact?meter.world:meter.sameWorld)/count),
        每端总上行:rate(meter.totalUp/count),每端总下行:rate(meter.totalDown/count),实测秒数:+((performance.now() - start) / 1000).toFixed(2)});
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
  const full = await replay(false), delta = await replay(true), compact = await replay(true, true);
  console.log(`本机 ${count} 人，每场 ${frames} 次采样，按 ${hz} Hz 折算 kB/s。按 JSON 的 UTF-8 字节统计，排除入房与协议头。前三个流量列仅含姿态，世界和总量列按每端统计。`);
  console.table(full.flatMap((row, i) => [row, delta[i], compact[i]]));
  for (const [i, row] of full.entries()) {
    assert.ok(delta[i].每端上行 < row.每端上行 && delta[i].服务总下行 < row.服务总下行);
    assert.ok(compact[i].每端上行 < delta[i].每端上行 && compact[i].服务总下行 < delta[i].服务总下行);
  }
  console.log(`已核对 ${baseline.length} 次接收姿态，完整包、增量和紧凑增量一致。已逐包核对原格式世界数据的编码往返。`);
  await saveBenchmark('lan',{count,hz,frames,checked:baseline.length,full,delta,compact});
} finally {
  globalThis.WebSocket = Socket;
}
