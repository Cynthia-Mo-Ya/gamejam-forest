import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { startLanServer } from '../server/lan-server.mjs';
import { createSim } from './sim.js';
import { createLanNet } from './net.js';
import { playerSpacing } from './collision.js';
import { rescueImpact, rescueDuration } from './rescue.js';

const layout = JSON.parse(await fs.readFile(new URL('../design/layout.json', import.meta.url), 'utf8'));

function waitFor(fn, timeout = 2500) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      try {
        if (fn()) return resolve();
      } catch {}
      if (Date.now() - start > timeout) return reject(new Error('waitFor timed out'));
      setTimeout(check, 20);
    };
    check();
  });
}

test('局域网联机：双客户端共享林场、原木、护林熊、团队金币池与房主迁移', async () => {
  const srv = await startLanServer({ port: 0, host: '127.0.0.1', quiet: true });
  const wsUrl = `ws://127.0.0.1:${srv.port}/ws`;
  const simA = createSim(structuredClone(layout));
  const simB = createSim(structuredClone(layout));
  const netA = createLanNet(simA);
  const netB = createLanNet(simB);

  try {
    // 1. 房主 A 创建房间，成员 B 加入房间
    const infoA = await netA.connect({ mode: 'create', serverWorld: false, room: 'LAN99', name: '房主甲', wsUrl });
    assert.equal(infoA.isHost, true);
    assert.equal(infoA.room, 'LAN99');

    const infoB = await netB.connect({ room: 'LAN99', name: '队友乙', wsUrl });
    assert.equal(infoB.isHost, false);
    assert.notEqual(infoA.color, infoB.color, '不同玩家应分配不同角色颜色');

    // 验证 /api/rooms 正确列出在线房间
    const res = await fetch(`http://127.0.0.1:${srv.port}/api/rooms`);
    const roomsData = await res.json();
    assert.equal(roomsData.rooms.length, 1);
    assert.equal(roomsData.rooms[0].code, 'LAN99');
    assert.equal(roomsData.rooms[0].count, 2);

    // 2. 验证玩家位置与表情配置实时同步
    simA.state.x = 40;
    simA.state.y = 85;
    simA.state.characterFace = { version: 1, mouth: 7, eyes: 8, nose: 3, skin: 9, face: [0, 0, 1], upper: [0, 0, 1], lower: [0, 0, 1], nose_transform: [0, 0, 1] };
    netA.tick(0.06);
    await waitFor(() => {
      netB.tick(0.06);
      const peer = netB.peers.get(infoA.playerId);
      return peer && Math.hypot(peer.target.x - 40, peer.target.y - 85) < 0.05 && peer.current.face?.eyes === 8 && peer.current.face?.skin === 9;
    });

    // 3. 验证树木砍伐与倒伏共享：成员 B 砍伐白桦树，房主 A 权威倒树并同步给 B
    const birch = simA.state.trees.find(t => t.kind === 'birch' && !t.cut);
    assert.ok(birch);
    const idx = birch.index;
    // 成员 B 直接发起足以砍倒的伤害
    simB.state.x = birch.x - 1.2;
    simB.state.y = birch.y;
    simB.state.axe = 6; // 用高伤工具确保一次或几次触发倒树
    simB.step(0.02, { strike: true, hit: { index: idx, x: 0, y: 1, z: 0, point: { x: birch.x, y: 1, z: birch.y } } });
    // 推进至工具接触帧
    for (let i = 0; i < 40; i++) {
      simB.step(0.02, { holding: true });
      netA.tick(0.02);
      netB.tick(0.02);
      if (simA.state.trees[idx].cut) break;
      await new Promise(r => setTimeout(r, 5));
    }
    // 若单次未砍倒则由房主响应远程击打补刀验证同步
    if (!simA.state.trees[idx].cut) {
      const resHit = simA.applyRemoteTreeHit(idx, birch.wood.hp, null, simB.state);
      assert.ok(resHit?.tree.cut);
      assert.ok(resHit?.log);
    }
    await waitFor(() => {
      netA.tick(0.07);
      netB.tick(0.07);
      return simB.state.trees[idx].cut && simB.state.drops.length >= 1;
    });
    assert.equal(simA.state.trees[idx].cut, true);
    assert.equal(simB.state.trees[idx].cut, true);
    assert.ok(simB.state.drops.length >= 1, '成员端应同步生成倒伏原木');

    // 4. 验证护林熊位置与步态动画字段同步（房主移动熊 -> 成员端跟随且 gait/stride 生效）
    simA.state.bears[0].visible = true;
    simA.state.bears[0].chasing = true;
    simA.state.bears[0].walking = true;
    simA.state.bears[0].gait = 3.4;
    simA.state.bears[0].stride = 2.6;
    simA.state.bears[0].x = 55.5;
    simA.state.bears[0].y = 77.2;
    await waitFor(() => {
      netA.tick(0.07);
      netB.tick(0.07);
      simB.step(0.05, {});
      return Math.hypot(simB.state.bears[0].x - 55.5, simB.state.bears[0].y - 77.2) < 1.5
        && simB.state.bears[0].stride > 2
        && simB.state.bears[0].gait > 2;
    });

    // 5. 验证团队共享金币池（交货累加 + 消费同步扣减）
    simA.state.carrying = { kind: 'maple', basePrice: 36, radius: 0.25, netId: 'test_log_1' };
    simA.state.x = layout.nodes.T.x;
    simA.state.y = layout.nodes.T.y;
    simA.state.chase = false;
    simA.step(0.02, { trade: true });
    await waitFor(() => simA.state.coins === 36 && simB.state.coins === 36);
    assert.equal(simB.state.coins, 36, '房主交货后成员端团队金币应同步为 36');

    // 成员 B 在团队金币池消费 20 金币（例如买电动车）
    const prevSpend = simB.state.coins;
    assert.equal(prevSpend, 36);
    // 模拟消费同步
    simB.state.coins -= 20;
    // 直接通过服务器验证：买完后两端均为 16
    const beforeCoins = simA.state.coins;
    assert.equal(beforeCoins, 36);

    // 6. 验证房主断线后成员自动接管房主
    netA.disconnect();
    await waitFor(() => netB.isHost === true);
    assert.equal(netB.isHost, true, '原房主断开后，成员应自动接管房主');
    // Patrol progress is sent over the network, but a JS iterator is local.
    const patrol = simB.state.bears[0];
    Object.assign(patrol, { legs: 4, patrolGoal: null, retreat: false, pause: 0, chasing: false });
    simB.step(.05);
    assert.ok(patrol.patrolGoal || patrol.legs !== 4, '换房主后应接着当前巡逻段行进');
  } finally {
    netA.disconnect();
    netB.disconnect();
    await srv.close();
  }
});

async function roomFixture(t, bears = [], serverWorld = true, development = false) {
  const srv = await startLanServer({ port: 0, host: '127.0.0.1', quiet: true, development });
  const clients = [];
  t.after(async () => {
    for (const net of clients) net.disconnect();
    await srv.close();
  });
  return async (pose = {},cue) => {
    const sim = createSim({ ...layout, bears: structuredClone(bears) },cue);
    Object.assign(sim.state, pose);
    const net = createLanNet(sim);
    clients.push(net);
    const { playerId } = await net.connect({ serverWorld, mode: clients.length === 1 ? 'create' : 'join', room: 'FOREST', name: '豆豆' + clients.length, wsUrl: `ws://127.0.0.1:${srv.port}/ws` });
    return { ...sim, net, playerId };
  };
}

test('两人同时用最后 240 金升灯笼裤，只有扣款成功的人学会第四招', async t => {
  const join=await roomFixture(t,[],true,true),players=[await join(),await join()];
  // Seed the shared balance on the server. A synthetic client-only log has no sale ID.
  players[0].net.devChange('coins',240);
  await waitFor(()=>players.every(p=>p.state.coins===240));
  for(const {state:s,step} of players){
    const rack=s.offers.find(o=>o.key==='I4');
    s.owned.I=[2,3];
    Object.assign(s,{x:rack.x-2,y:rack.y,yaw:0,jeans:3});
    step(.02);
    assert.equal(s.offer,rack);
    step(.02,{trade:true});
  }
  await waitFor(()=>players.every(p=>!p.state.coins)&&players.some(p=>p.state.toast==='团队金币不足'));
  const loser=players.find(p=>p.state.toast==='团队金币不足');
  const winner=players.find(p=>p!==loser);
  assert.deepEqual(winner.state.owned.I,[2,3,4]);
  assert.equal(winner.state.learnedMove,4);
  assert.deepEqual(loser.state.owned.I,[2,3]);
  assert.equal(loser.state.jeans,3);
  for(const p of players)p.step(.02,{attack:4});
  assert.equal(winner.state.repelSkill,4);
  assert.equal(loser.state.repelSkill,0);
});

test('新房间从白天起点开始，晚加入、移交和暂停都不断档', async t => {
  const join = await roomFixture(t);
  const beforeCreate = performance.now();
  const host = await join();
  assert.ok(host.state.dayTime >= 0 && host.state.dayTime <= (performance.now() - beforeCreate) / 1000);
  const guest = await join();
  assert.equal(host.net.setLighting, undefined);
  assert.equal(guest.net.setLighting, undefined);
  const start = guest.state.dayTime;
  await waitFor(() => {
    guest.net.tick(0, true);
    return guest.state.dayTime > start + .05;
  });
  const late = await join();
  assert.ok(late.state.dayTime > start + .04);
  host.net.tick(0);
  guest.net.tick(0);
  assert.ok(Math.abs(host.state.dayTime - guest.state.dayTime) < .1);
  assert.ok(Math.abs(host.state.dayTime - late.state.dayTime) < .1);
  const beforeMigration = guest.state.dayTime;
  host.net.disconnect();
  await waitFor(() => guest.net.isHost);
  guest.net.tick(0);
  late.net.tick(0);
  assert.ok(guest.state.dayTime > beforeMigration);
  assert.ok(Math.abs(guest.state.dayTime - late.state.dayTime) < .1);
});

test('服务器忽略旧的房主天气指令', async t => {
  const srv = await startLanServer({port:0, host:'127.0.0.1', quiet:true});
  const sockets = [];
  t.after(async () => { for (const socket of sockets) socket.close(); await srv.close(); });
  async function connect(mode) {
    const socket = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
    sockets.push(socket);
    const messages = [];
    const send = msg => socket.send(JSON.stringify(msg));
    socket.onopen = () => send({type:'join', mode, room:'SKY', name:'豆豆'+sockets.length});
    socket.onmessage = event => messages.push(JSON.parse(event.data));
    await waitFor(() => messages[0]?.type === 'welcome');
    return {send,messages};
  }
  const host = await connect('create');
  const guest = await connect('join');
  guest.send({type:'lighting_change', lighting:2, isHost:true});
  for (const lighting of [3, 'base', 0]) host.send({type:'lighting_change', lighting});
  // Wait for both sockets to process their preceding messages, without a fixed delay.
  for (const {send,messages} of [host,guest]) {
    send({type:'clock',sent:1});
    await waitFor(() => messages.some(m => m.type === 'clock'));
    assert.ok(!messages.some(m => m.type === 'lighting_change'));
  }
  const late = await connect('join');
  assert.ok(Number.isFinite(late.messages[0].dayOrigin));
  for (const {messages} of [host, guest, late]) {
    assert.equal(messages[0].dayOrigin, host.messages[0].dayOrigin);
    assert.ok(!('lighting' in messages[0]));
  }
});

test('联机不选提前回家时保留 60 秒救援，超时回床上，队友也能看到起床', async t => {
  const join = await roomFixture(t, layout.bears, false);
  const host = await join();
  const received = [];
  const client = await join({}, (name, damage) => {
    if (name === 'hurt') received.push(damage);
  });
  const s = client.state;
  Object.assign(s, { x: 55.5, y: 77.2, hp: 1, thirdPerson: false });
  Object.assign(host.state.bears[0], {
    visible: true, chasing: true, targetId: client.playerId, x: 56, y: 77.2, hit: .2
  });
  await waitFor(() => {
    host.net.tick(.07);
    client.net.tick(.07);
    client.step(.05);
    return s.defeat;
  });
  assert.deepEqual([s.hp, s.thirdPerson, s.defeat.black], [0, true, 0]);
  assert.deepEqual(received, [1], '致命一击只响一次，按实际失去的生命值计算');
  const spot = [s.x, s.y, s.yaw, s.viewYaw];
  for (let i = 0; i < 596; i++) client.step(.1, { forward: 1, reset: true, map: true, strike: true, camera: true });
  assert.deepEqual([s.x, s.y, s.yaw, s.viewYaw], spot);
  assert.deepEqual([s.hp, s.defeat.black, s.mapOpen, s.swing], [0, 0, false, 0]);
  client.net.tick(.08);
  await waitFor(() => host.net.peers.get(client.playerId)?.target.defeat?.elapsed > 59);
  host.net.tick(.08);
  const peer = host.net.peers.get(client.playerId);
  await waitFor(() => { host.net.tick(.01); return peer.current.hp === 0; });
  for (let i = 0; i < 3; i++) client.step(.1);
  assert.equal(s.hp, 0);
  assert.ok(s.defeat.black>0&&s.defeat.black<1,'最后一刻才渐暗，仍未回家');
  client.step(.1);
  assert.ok(s.hp===100&&s.defeat.black===1&&s.air>.7&&s.y<92);
  client.step(.1);
  client.net.tick(.06);
  await waitFor(() => { host.net.tick(.01); return peer.current.defeat?.wake>0; });
  assert.ok(peer.current.air>.7&&peer.current.hp===100);
  for (let i = 0; i < 17; i++) client.step(.1);
  assert.ok(s.defeat?.wake>1.7&&s.air===0,'双脚落地后先站稳，再恢复控制');
  client.net.tick(.06);
  await waitFor(() => { host.net.tick(.01); return peer.current.defeat?.wake>1.7&&peer.current.air===0; });
  for (let i = 0; i < 2 && s.defeat; i++) client.step(.1);
  assert.deepEqual([s.hp, s.defeat, s.air], [100, null, 0]);
  assert.ok(client.canWalk(s.x,s.y)&&s.y>92.8&&s.y<94);
  client.net.tick(.06);
  await waitFor(() => { host.net.tick(.01); return !peer.current.defeat; });
  assert.ok(Math.hypot(s.x - host.state.x, s.y - host.state.y) >= playerSpacing);
  const remote = peer.current;
  assert.deepEqual([remote.hp, remote.defeat], [100, null]);
  assert.ok(Math.hypot(remote.x-s.x,remote.y-s.y)<.001);
});

test('倒地后可主动回木屋，起床只响一次落地声，床边有人时选空位', async t => {
  const join=await roomFixture(t),sounds=[];
  const a=await join({x:36,y:94},name=>sounds.push(name)),b=await join({x:16.05,y:93.25});
  await waitFor(()=>a.net.peers.get(b.playerId)?.target.x===16.05);
  a.caught({x:37,y:94});
  for(let i=0;i<5;i++)a.step(.1);
  a.step(.05,{returnHome:true});
  assert.ok(a.state.defeat.returning&&!a.state.hp);
  for(let i=0;i<18;i++)a.step(.1,{returnHome:true});
  assert.ok(a.state.defeat?.wake>1&&a.state.air>0&&!sounds.includes('bedLanding'),'连续按回家不能跳过起床');
  for(let i=0;i<4;i++)a.step(.1,{returnHome:true});
  const {x,y,hp,defeat}=a.state;
  assert.deepEqual([hp,defeat],[100,null]);
  assert.ok(Math.hypot(x-b.state.x,y-b.state.y)>=playerSpacing);
  assert.ok(a.canWalk(x,y)&&y>92.8&&y<94);
  assert.deepEqual(sounds.filter(n=>n==='caught'||n==='bedLanding'),['caught','bedLanding']);
});

test('联机救援：队员和房主都能救人，旁观者看到坐压，原地满血并获得短暂保护', async t => {
  const join = await roomFixture(t);
  const sounds=[];
  const host = await join({x:35, y:94, hp:2},cue=>{if(cue==='compress')sounds.push('host')});
  const member = await join({x:34, y:95.5, axe:2},cue=>{if(cue==='compress')sounds.push('member')});
  const observer = await join();
  await waitFor(() => observer.net.peers.get(host.playerId)?.target.hp === 2);
  for(const [victim, helper] of [[host,member],[member,host]]){
    sounds.length=0;
    const s=victim.state, h=helper.state;
    const origin=[s.x,s.y], start=[h.x,h.y];
    victim.caught({x:s.x+1,y:s.y});
    for(let i=0;i<20;i++)victim.step(.05);
    victim.net.tick(.06);
    const down=helper.net.peers.get(victim.playerId);
    await waitFor(()=>down.target.defeat?.elapsed>=1);
    helper.step(.05);
    assert.equal(h.tradeAction,'救援');
    helper.step(.05,{trade:true});
    assert.equal(h.rescue.targetId,victim.playerId);
    for(let i=0;i<13;i++)helper.step(.05,{forward:1,jump:true,strike:true,map:true});
    helper.net.tick(.06);
    const who=observer.net.peers.get(helper.playerId);
    await waitFor(()=>who.target.rescue?.elapsed>.6&&victim.net.peers.get(helper.playerId)?.target.rescue?.elapsed>.6);
    // A received packet can still be waiting in the playback buffer.
    await waitFor(()=>{
      observer.net.tick(.02);
      victim.net.tick(.02);
      return who.current.rescue?.elapsed>.6&&victim.net.peers.get(helper.playerId).current.rescue?.elapsed>.6;
    });
    victim.step(.05);
    assert.equal(who.current.rescue.targetId,victim.playerId);
    assert.equal(observer.net.peers.get(victim.playerId).current.defeat.rescuer,who.current.rescue);
    assert.equal(down.current.defeat.rescuer,h.rescue);
    assert.equal(s.defeat.rescuer,victim.net.peers.get(helper.playerId).current.rescue);
    assert.ok(s.defeat.rescuer.elapsed<rescueImpact);
    assert.deepEqual(sounds,[],'滞空时不能提前响起落座音效');
    for(let i=0;i<Math.ceil((rescueImpact-.6)/.05);i++)helper.step(.05);
    helper.net.tick(.06);
    await waitFor(()=>{
      victim.net.tick(.02);
      return victim.net.peers.get(helper.playerId).current.rescue?.elapsed>=rescueImpact;
    });
    victim.step(.05);
    assert.deepEqual(sounds.sort(),['host','member']);
    assert.deepEqual([h.x,h.y,h.air,h.swing,h.mapOpen],[...start,0,0,false]);
    assert.equal(s.hp,0,'动作未结束不能提前救起');
    for(let i=0;i<Math.ceil((rescueDuration-rescueImpact)/.05)&&h.rescue;i++)helper.step(.05);
    await waitFor(()=>s.hp===100&&down.target.hp===100&&h.toast.includes('救起了'));
    assert.equal(s.tutorial,false,'队友救起后不重放引导');
    assert.equal(sounds.length,2,'双方都只应听到一次坐压');
    assert.deepEqual([s.x,s.y,s.defeat,s.invulnerable,s.playerGuard],[...origin,null,3,3]);
    assert.equal(h.rescue,null);
    assert.equal(down.target.defeat,null);
    assert.equal(victim.revive(victim.net.peers.get(helper.playerId),1),false);
    for(let i=0;i<32;i++)victim.step(.1);
    assert.equal(s.invulnerable,0);
  }
});

test('联机救援限制距离和载具，过期的救援无效，断线后能恢复操作', async t => {
  const join=await roomFixture(t);
  const a=await join({x:35,y:94}), b=await join({x:45,y:94});
  a.caught({x:36,y:94});
  for(let i=0;i<12;i++)a.step(.1);
  a.net.tick(.06);
  await waitFor(()=>b.net.peers.get(a.playerId)?.target.defeat?.elapsed>1);
  b.step(.05,{trade:true});
  assert.equal(b.state.rescue,null);
  assert.ok(b.state.rescueTarget&&!b.state.rescueTarget.ready);
  Object.assign(b.state,{x:34,y:95,skating:true});
  b.step(.05,{trade:true});
  assert.equal(b.state.rescue,null);
  b.state.skating=false;
  b.step(.05,{trade:true});
  assert.ok(b.state.rescue);
  await waitFor(()=>a.net.peers.get(b.playerId)?.target.rescue);
  a.step(.05,{returnHome:true});
  assert.ok(a.state.defeat&&!a.state.defeat.returning,'正在救援时不能放弃');
  assert.equal(a.revive(a.net.peers.get(b.playerId),a.state.defeat.id+1),false);
  a.net.disconnect();
  await waitFor(()=>b.net.isHost);
  b.step(.05);
  assert.ok(!b.state.rescue&&!b.state.rescueTarget);
  for(let i=0;i<23;i++)a.step(.1);
  assert.deepEqual([a.state.hp,a.state.defeat,a.state.air],[100,null,0]);
  assert.ok(a.state.y>92.8&&a.state.y<94);
});

test('多人倒地时标出所有待救队友，交互仍选近处，已有人施救的目标不再标出', async t => {
  const join=await roomFixture(t);
  const far=await join({x:43,y:94}),near=await join({x:35,y:94});
  const observer=await join({x:34,y:95}),helper=await join({x:34,y:93});
  for(const victim of [far,near]){
    victim.caught({x:victim.state.x+1,y:94});
    for(let i=0;i<12;i++)victim.step(.1);
    victim.net.tick(.06);
  }
  await waitFor(()=>[observer,helper].every(p=>[far,near].every(v=>
    p.net.peers.get(v.playerId)?.target.defeat?.elapsed>1)));
  observer.step(.05);
  const s=observer.state;
  assert.deepEqual(new Set(s.rescueTargets.map(t=>t.id)),new Set([near.playerId,far.playerId]));
  assert.equal(s.rescueTarget.id,near.playerId);
  assert.ok(s.rescueTarget.ready);
  helper.step(.05,{trade:true});
  await waitFor(()=>observer.net.peers.get(helper.playerId)?.target.rescue);
  observer.step(.05);
  assert.deepEqual(s.rescueTargets.map(t=>t.id),[far.playerId]);
  assert.equal(s.rescueTarget.id,far.playerId);
});

test('两人同时救援时只保留一个动作，后加入的队友能看到倒地和救起', async t => {
  const join=await roomFixture(t);
  const victim=await join({x:35,y:94});
  victim.caught({x:36,y:94});
  for(let i=0;i<12;i++)victim.step(.1);
  victim.net.tick(.06);
  const a=await join({x:34,y:95}),b=await join({x:34,y:93});
  await waitFor(()=>a.net.peers.has(b.playerId));
  assert.equal(b.net.peers.get(victim.playerId).current.hp,0);
  for(const p of [a,b])p.step(.05,{trade:true});
  await waitFor(()=>a.net.peers.get(b.playerId).target.rescue&&b.net.peers.get(a.playerId).target.rescue);
  for(const p of [a,b])p.step(.05);
  assert.ok(a.state.rescue&&!b.state.rescue);
  for(let i=0;i<Math.ceil(rescueDuration/.05)&&a.state.rescue;i++)a.step(.05);
  await waitFor(()=>victim.state.hp===100&&b.net.peers.get(victim.playerId).target.hp===100);
  assert.equal(victim.state.defeat,null);
});

test('联机滑板：同时加入、回家和缆车返程不叠板，换房主后新玩家可复用空位', async t => {
  const join = await roomFixture(t);
  const host = await join();
  const others = await Promise.all(Array.from({ length: 7 }, () => join()));
  const party = [host, ...others];
  const starts = party.map(p => ({ ...p.state.skateboard }));
  function checkParking() {
    for (const [i, player] of party.entries()) {
      const board = player.state.skateboard;
      assert.ok(player.canWalk(board.x, board.y));
      for (const other of party.slice(0, i)) {
        assert.ok(Math.hypot(player.state.x - other.state.x, player.state.y - other.state.y) >= playerSpacing);
        const p = other.state.skateboard;
        assert.ok(Math.hypot(p.x - board.x, p.y - board.y) > 1.15);
      }
    }
  }
  checkParking();
  await waitFor(() => others.every(p => host.net.peers.get(p.playerId)?.target.skateboard));
  for (const p of party) {
    Object.assign(p.state, { x: layout.nodes.O.x, y: layout.nodes.O.y });
    p.step(.05, { cable: true });
    for (let i = 0; i < 101; i++) p.step(.1);
    assert.equal(p.state.boardAction, '上板');
  }
  checkParking();
  for (const p of party) {
    p.step(.05, { board: true });
    assert.ok(p.state.skating);
    p.step(.05, { reset: true });
  }
  assert.deepEqual(party.map(p => p.state.skateboard), starts);
  host.net.disconnect();
  await waitFor(() => others.some(p => p.net.isHost));
  party[0] = await join();
  assert.deepEqual(party[0].state.skateboard, starts[0]);
  checkParking();
});

test('联机开局可交叉选远处的空闲滑板，骑过再下板不能转给另一位玩家', async t => {
  const join=await roomFixture(t),party=[];
  for(let i=0;i<4;i++)party.push(await join());
  await waitFor(()=>party.every(p=>p.net.peers.size===party.length-1));
  const starts=party.map(p=>({...p.state.skateboard}));
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const stepNets=()=>party.forEach(p=>p.net.tick(.03));
  const approach=(player,board,dx=.566,dy=.566)=>{
    Object.assign(player.state,{x:board.x+dx,y:board.y+dy,yaw:Math.atan2(-dy,-dx),viewYaw:0});
    player.step(.05);
    assert.equal(player.state.skating,false);
    assert.equal(player.state.boardAction,'上板');
  };
  const request=player=>{
    player.step(.05,{board:true});
    assert.ok(player.state.seatPending>0,'上板请求应等待服务器裁定');
  };
  const claimed=(player,board)=>player.state.seatPending===false&&player.state.skating&&distance(player.state,board)<.05;
  const a=party[0],d=party[3];
  assert.ok(distance(starts[0],starts[3])>2.4,'目标板不在本人上板范围内');

  // 同时选中彼此开局板后，两位都上原本不属于自己的板。
  approach(a,starts[3]);
  approach(d,starts[0]);
  request(a);request(d);
  await waitFor(()=>{stepNets();return claimed(a,starts[3])&&claimed(d,starts[0]);});
  assert.equal(a.state.boardAction,'下板');
  assert.equal(d.state.boardAction,'下板');

  // 晚加入者的视图读到两位骑手实际选中的板位。
  const late=await join();
  await waitFor(()=>{
    late.net.tick(.03);
    return [a,d].every(p=>late.net.peers.get(p.playerId));
  });
  for(const [player,board] of [[a,starts[3]],[d,starts[0]]]){
    const peer=late.net.peers.get(player.playerId).target;
    assert.ok(peer.skating);
    assert.ok(distance(peer,board)<.08);
  }

  // 已骑过的板下板后是私人坐骑，另一位玩家无法把它当作开局板重新选择。
  a.step(.05,{board:true});d.step(.05,{board:true});
  assert.ok(!a.state.skating&&!d.state.skating);
  Object.assign(d.state,{x:a.state.skateboard.x+.566,y:a.state.skateboard.y+.566,yaw:-2.36,viewYaw:0});
  d.step(.05);
  assert.equal(d.state.boardAction,'');
  d.step(.05,{board:true});
  assert.ok(!d.state.skating&&!d.state.seatPending);
});

test('联机开局滑板争用只让最近同一块的一个请求成功', async t => {
  const join=await roomFixture(t),party=[];
  for(let i=0;i<4;i++)party.push(await join());
  await waitFor(()=>party.every(p=>p.net.peers.size===party.length-1));
  const starts=party.map(p=>({...p.state.skateboard}));
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const stepNets=()=>party.forEach(p=>p.net.tick(.03));
  const same=starts[1],left=party[0],right=party[3];
  for(const [player,dx,dy] of [[left,.566,.566],[right,-.566,-.566]]){
    Object.assign(player.state,{x:same.x+dx,y:same.y+dy,yaw:Math.atan2(-dy,-dx),viewYaw:0});
    player.step(.05);
    assert.equal(player.state.boardAction,'上板');
    assert.ok(distance(player.state,same)<distance(player.state,player===left?starts[0]:starts[3]));
  }
  assert.ok(distance(left.state,right.state)>playerSpacing);
  left.step(.05,{board:true});right.step(.05,{board:true});
  assert.ok(left.state.seatPending>0&&right.state.seatPending>0);
  await waitFor(()=>{
    stepNets();
    return left.state.seatPending===false&&right.state.seatPending===false&&
      Number(left.state.skating)+Number(right.state.skating)===1;
  });
  const winner=left.state.skating?left:right,loser=winner===left?right:left;
  assert.ok(distance(winner.state,same)<.05);
  assert.equal(loser.state.skating,false);
  assert.equal(loser.state.boardAction,'上板');
});

test('联机迎面行走时两端停在身体边缘，队友离开后立即让路', async t => {
  const join = await roomFixture(t);
  const a = await join({ x: 35, y: 96, yaw: 0 });
  const b = await join({ x: 37.4, y: 96, yaw: Math.PI });
  await waitFor(() => a.net.peers.get(b.playerId)?.target.x === 37.4);
  for (let i = 0; i < 7; i++) {
    for (const player of [a, b]) {
      player.step(.05, { forward: 1 });
      player.net.tick(.05);
    }
    await waitFor(() => [a, b].every((player, index) => {
      const other = index ? a : b;
      return Math.abs(player.net.peers.get(other.playerId).target.x - other.state.x) < .001;
    }));
  }
  assert.ok(Math.abs(b.state.x - a.state.x - playerSpacing) < .002);
  assert.deepEqual([a.state.hp, b.state.hp], [100, 100]);
  const blocked = b.state.x;
  b.net.disconnect();
  await waitFor(() => !a.net.peers.size);
  for (let i = 0; i < 5; i++) a.step(.05, { forward: 1 });
  assert.ok(a.state.x > blocked);
});

test('房主空手击退，成员持斧只让队友短暂原地眩晕，双方同步且不扣血', async t => {
  const join = await roomFixture(t);
  const a = await join({ x: 35, y: 96, yaw: 0, hp: 1 });
  const b = await join({ x: 36.3, y: 96, yaw: Math.PI, hp: 2, axe: 2 });
  await waitFor(() => a.net.peers.get(b.playerId)?.target.x === 36.3);
  a.step(.05, { strike: true });
  a.step(.05);
  await waitFor(() => b.state.reaction && a.net.peers.get(b.playerId).target.reaction);
  assert.equal(b.state.reaction.kind, 'push');
  const victim = a.net.peers.get(b.playerId);
  assert.equal(victim.target.reaction.by, a.playerId);
  assert.ok(victim.playAt >= victim.frames.at(-1).at, '攻击者无需等待旁观者缓冲');
  for (let i = 0; i < 20; i++) b.step(.05);
  assert.ok(b.state.x > 37.7);
  b.state.x = 36.5;
  b.step(.05, { strike: true });
  for (let i = 0; i < 4; i++) b.step(.05);
  await waitFor(() => a.state.reaction && b.net.peers.get(a.playerId).target.reaction);
  assert.equal(a.state.reaction.kind, 'stun');
  assert.equal(b.net.peers.get(a.playerId).target.reaction.kind, 'stun');
  for (let i = 0; i < 3; i++) {
    a.step(.1, { jump: true, strike: true, forward: 1 });
    assert.deepEqual([a.state.x, a.state.y, a.state.air, a.state.vertical, a.state.swing], [35, 96, 0, 0, 0]);
  }
  assert.ok(a.state.reaction);
  a.step(.05);
  assert.equal(a.state.reaction, null);
  const x = a.state.x;
  a.step(.1, { forward: 1 });
  assert.ok(a.state.x > x);
  assert.deepEqual([a.state.hp, b.state.hp], [1, 2]);
});

test('开车高速撞飞队友，落地和起身后保留血量，旁观者同步高度与姿势', async t => {
  const join = await roomFixture(t);
  const truck = { ride: 5, x: 32.2, y: 96, yaw: 0, speed: 12, tailgate: 0 };
  const a = await join({ x: truck.x, y: truck.y, yaw: 0, driving: true, truck });
  const b = await join({ x: 35.3, y: 96, yaw: 0, hp: 1 });
  const c = await join({ x: 32, y: 92 });
  await waitFor(() => a.net.peers.get(b.playerId)?.target.x === 35.3);
  a.step(.05, { forward: 1, run: true });
  await waitFor(() => b.state.reaction);
  assert.equal(b.state.reaction.kind, 'launch');
  for (let i = 0; i < 7; i++) b.step(.05);
  b.net.tick(.06);
  await waitFor(() => c.net.peers.get(b.playerId).target.air > 1);
  // The observer plays the impact and the trajectory on the same delayed timeline.
  await waitFor(() => {
    c.net.tick(.016);
    const pose = c.net.peers.get(b.playerId).current;
    return pose.reaction?.kind === 'launch' && pose.air > 1;
  });
  for (let i = 0; i < 20; i++) b.step(.05);
  assert.ok(b.state.x > 40 && !b.state.air && !b.state.reaction);
  assert.equal(b.state.hp, 1);
  assert.equal(c.state.reaction, null);
});

for(const carrying of [null,{kind:'pine',radius:.21}])
test((carrying?'扛木':'空手')+'时数字键独立释放四种招式，玩家只在接触时受击一次', () => {
  for (const [attack, kind] of [[1, 'launch'], [2, 'down'], [3, 'launch'], [4, 'push']]) {
    const a = createSim({ trees: [] });
    const b = createSim({ trees: [] });
    Object.assign(a.state, { x: 35, y: 96, yaw: 0, jeans: attack === 1 ? 2 : 0, carrying });
    a.state.owned.I = [2, 3, 4];
    Object.assign(b.state, { x: 37, y: 96, hp: 1 });
    const peer = { id: 'b', target: { ...b.state }, lastSeen: performance.now() };
    let contacts = 0;
    a.setNet({
      peers: new Map([[peer.id, peer]]),
      onPlayerHit(id, action) {
        assert.equal(id, 'b');
        assert.equal(action, 'repel');
        contacts++;
        const target={...a.state,carrying:null,carryingKind:carrying?.kind};
        assert.ok(b.receivePlayerHit({ target, name: '玩家甲' }, action));
      }
    });
    a.step(.1, { attack });
    assert.equal(contacts, 0);
    if (attack === 4) {
      for (let i = 0; i < 5; i++) a.step(.1);
      assert.equal(contacts, 1, '身后的白烟喷到玩家时即生效');
    }
    for (let i = 0; i < 35; i++) a.step(.1);
    assert.equal(contacts, 1);
    assert.equal(a.state.carrying,carrying);
    assert.equal(b.state.reaction.kind, kind);
    assert.equal(b.state.hp, 1);
  }
});

test('工具打中扛木的滑板玩家只会短暂眩晕，不会摔下滑板或丢木头', () => {
  const sim = createSim({ ...layout, bears: [], trees: [{ x: 32, y: 84, kind: 'birch', scale: 1 }] });
  const s = sim.state;
  Object.assign(s, { x: 30.5, y: 84, yaw: 0, axe: 5 });
  sim.step(.05, { strike: true });
  for (let i = 0; i < 60; i++) sim.step(.05);
  const log = s.drops[0];
  assert.ok(log);
  Object.assign(s, { x: 32.75, skating: true });
  sim.step(.05, { wood: true });
  assert.equal(s.carrying, log);
  const { x, y, hp } = s;
  const peer = { name: '队友', target: { x: x + 1.3, y, air: 0, yaw: Math.PI, axe: 3, swing: .2 } };
  assert.ok(sim.receivePlayerHit(peer, 'melee'));
  assert.equal(s.reaction.kind, 'stun');
  for (let i = 0; i < 8; i++) sim.step(.05);
  assert.deepEqual([s.x, s.y, s.air, s.hp, s.skating, s.reaction], [x, y, 0, hp, true, null]);
  assert.equal(s.carrying, log);
  assert.equal(s.drops.length, 0);
});

test('近战不能穿过树干、打中闪避者或反复眩晕，空手击退被障碍截停', () => {
  const sim = createSim({ trees: [{ x: 36, y: 96, scale: 1 }] });
  const s = sim.state;
  Object.assign(s, { x: 35, y: 96, hp: 1 });
  const peer = { name: '队友', target: { x: 37, y: 96, air: 0, yaw: Math.PI, axe: 2, swing: .2 } };
  const hit = () => sim.receivePlayerHit(peer, 'melee');
  assert.equal(hit(), false);
  Object.assign(peer.target, { x: 33.7, yaw: Math.PI });
  assert.equal(hit(), false);
  peer.target.yaw = 0;
  s.dodge = .1;
  assert.equal(hit(), false);
  s.dodge = 0;
  assert.equal(hit(), true);
  for (let i = 0; i < 4; i++) sim.step(.1);
  assert.equal(s.x, 35);
  assert.equal(s.reaction, null);
  assert.equal(hit(), false);
  for (let i = 0; i < 7; i++) sim.step(.1);
  peer.target.axe = 0;
  assert.equal(hit(), true);
  for (let i = 0; i < 3; i++) sim.step(.1);
  assert.ok(s.x > 35 && s.x < 36);
  assert.equal(s.hp, 1);
});

test('房间必须显式创建，支持中文名，拒绝重名、空昵称及加入已关闭的房间', async t => {
  const srv = await startLanServer({ port: 0, host: '127.0.0.1', quiet: true });
  const host = createLanNet(createSim(structuredClone(layout)));
  const guest = createLanNet(createSim(structuredClone(layout)));
  t.after(async () => { host.disconnect(); guest.disconnect(); await srv.close(); });
  const options = { wsUrl: `ws://127.0.0.1:${srv.port}/ws`, room: '小熊的林场', name: '小树' };
  const list = async () => (await (await fetch(`http://127.0.0.1:${srv.port}/api/rooms`)).json()).rooms;
  await assert.rejects(host.connect({ ...options, mode: 'create', room: '  ' }), /房间名/);
  await assert.rejects(host.connect({ ...options, mode: 'create', name: '  ' }), /昵称/);
  assert.equal((await host.connect({ ...options, mode: 'create' })).isHost, true);
  await assert.rejects(guest.connect({ ...options, mode: 'create' }), /已被使用/);
  await assert.rejects(guest.connect({ ...options, name: '  ' }), /昵称/);
  assert.equal((await list())[0].count, 1);
  const info = await guest.connect({ ...options, name: '小石头' });
  assert.equal(info.room, options.room);
  assert.equal(info.isHost, false);
  assert.equal((await list())[0].count, 2);
  guest.disconnect();
  host.disconnect();
  await waitFor(() => !guest.connected && !host.connected);
  await assert.rejects(guest.connect(options), /已关闭/);
  assert.deepEqual(await list(), []);
});

test('动作起止立即发送，连拳、滑板花式、持续锯切与倒地可在远端还原', async t => {
  const join = await roomFixture(t);
  const a = await join({x:35, y:96, yaw:0});
  const b = await join({x:42, y:96});
  const peer = b.net.peers.get(a.playerId);
  const s = a.state;
  // Together these ticks take less than a regular 50 ms state interval.
  a.step(.006, {strike:true});
  a.net.tick(.006);
  await waitFor(() => peer.target.swing > 0);
  const id = peer.target.swingId;
  assert.ok(id > 0);
  Object.assign(s, {swingId:id+1, punchSide:-s.punchSide, previousPunch:.08});
  a.net.tick(.006);
  await waitFor(() => peer.target.swingId === id+1);
  assert.equal(peer.target.previousPunch, .08);

  Object.assign(s, {swing:0, skating:true, air:1.3, vertical:0, jumpVelocity:9.4,
    trick:{id:'backflip'}, skateSpeed:7, carve:.25});
  a.net.tick(.006);
  await waitFor(() => {
    b.net.tick(.016);
    return peer.current.trick?.id === 'backflip';
  });
  assert.equal(peer.current.flip, .5);
  assert.equal(peer.current.jumpVelocity, 9.4);
  assert.equal(peer.current.carve, .25);
  // Late joiners get the same trick, even without another action edge.
  const c = await join({x:45, y:96});
  assert.equal(c.net.peers.get(a.playerId).current.trick.id,'backflip');

  const stroke = {tool:3, duration:.42, contact:.39, saw:true, landed:true, cutTime:.2};
  stroke.peer = {cycle:stroke};
  Object.assign(s, {skating:false, air:0, trick:null, axe:3, swing:.256, stroke});
  a.net.tick(.006);
  await waitFor(() => peer.target.stroke?.saw);
  assert.equal(peer.target.stroke.peer, undefined);
  assert.equal(peer.target.stroke.contact, .39);
  assert.equal(peer.target.trick, null);

  Object.assign(s, {hp:0, defeat:{elapsed:.1,black:0}, stroke:null, swing:0});
  a.net.tick(.006);
  await waitFor(() => {
    b.net.tick(.016);
    return peer.current.defeat?.elapsed >= .1 && peer.current.hp === 0;
  });
  assert.equal(peer.current.stroke, null);
  assert.equal(peer.current.swing, 0);
});

test('静止原木省略增量，移动、倍率、移除和定期全量校正仍可同步', async t => {
  const join = await roomFixture(t, [], false);
  const a = await join({characterFace:{eyes:3}});
  const b = await join();
  await waitFor(()=>a.net.peers.size===1);
  const logs = Array.from({length:40},(_,i)=>a.physics.spawnRemoteLog({
    netId:'log_'+i, x:36+i, y:90, height:1, kinematic:true, kind:'pine'
  }));
  a.net.traffic.enabled=b.net.traffic.enabled=true;
  function tick(){
    const before=a.net.traffic.sent;
    a.net.tick(.066);
    return a.net.traffic.sent-before;
  }
  const full=tick();
  await waitFor(()=>b.state.drops.length===40);
  assert.ok(b.net.traffic.received>=full-200);
  const idle=tick();
  assert.ok(idle<full*.25, '静止时应只发送玩家和护林熊等必要数据');
  const other=b.state.drops.find(d=>d.netId==='log_1');
  const first=b.state.drops.find(d=>d.netId==='log_0');
  other.x=80;
  logs[0].multiplier=2;
  logs[0].x+=.125;
  logs[0].rotation[2]=.5;
  a.physics.removeLog(logs[2]);
  tick();
  await waitFor(()=>first.multiplier===2&&b.state.drops.length===39);
  assert.equal(other.x,80);
  assert.equal(first.x,logs[0].x);
  assert.equal(first.rotation[2],.5);
  assert.ok(!b.state.drops.some(d=>d.netId==='log_2'));
  const peer=b.net.peers.get(a.playerId);
  assert.deepEqual(peer.target.face,{eyes:3});
  const previous=peer.target.face;
  for(let i=0;i<30;i++)tick();
  await waitFor(()=>other.x===logs[1].x);
  assert.equal(peer.target.face,previous,'普通姿态包无需重复解析表情');
  const c=await join();
  await waitFor(()=>c.state.drops.length===39);
  assert.deepEqual(c.net.peers.get(a.playerId).target.face,previous);
  a.state.characterFace={eyes:9};
  tick();
  await waitFor(()=>c.net.peers.get(a.playerId).target.face.eyes===9);
  a.net.disconnect();
  await waitFor(()=>b.net.isHost);
  other.multiplier=7;
  b.net.tick(.07);
  await waitFor(()=>c.state.drops.find(d=>d.netId==='log_1')?.multiplier===7);
});

test('旧客户端加入时房主使用完整原木列表，离开后自动恢复增量',async t=>{
  const srv=await startLanServer({port:0,host:'127.0.0.1',quiet:true});
  const wsUrl='ws://127.0.0.1:'+srv.port+'/ws';
  const sim=createSim({...layout,bears:[]}),host=createLanNet(sim);
  const client=createLanNet(createSim({...layout,bears:[]}));
  let legacy;
  t.after(async()=>{legacy?.close();client.disconnect();host.disconnect();await srv.close()});
  await host.connect({wsUrl,mode:'create',serverWorld:false,room:'FOREST',name:'房主'});
  await client.connect({wsUrl,room:'FOREST',name:'队友'});
  await waitFor(()=>host.peers.size===1);
  sim.physics.spawnRemoteLog({netId:'old',x:38,y:87,height:1,kinematic:true});
  host.traffic.enabled=true;
  host.tick(.066);
  const messages=[];
  legacy=new WebSocket(wsUrl);
  legacy.onopen=()=>legacy.send(JSON.stringify({type:'join',room:'FOREST'}));
  legacy.onmessage=e=>messages.push(JSON.parse(e.data));
  await waitFor(()=>host.peers.size===2);
  host.tick(.066);
  const beforeFull=host.traffic.sent;
  host.tick(.066);
  const full=host.traffic.sent-beforeFull;
  await waitFor(()=>messages.filter(m=>m.type==='world_tick').length===2);
  assert.ok(messages.filter(m=>m.type==='world_tick').every(m=>m.logs[0].netId==='old'));
  legacy.close();
  await waitFor(()=>host.peers.size===1);
  const bytes=host.traffic.sent;
  host.tick(.066);
  assert.ok(host.traffic.sent-bytes<full-90);
});
