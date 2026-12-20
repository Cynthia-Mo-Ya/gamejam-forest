// LAN rooms use a server world when negotiated with the lobby.
import {sameLog,packLog,packBear,validThrow,withinThrowReach,maxLogBatch} from './world-sync.js';
import {onRug} from './casino.js';
import {addMark} from './harvest.js';
import {peerBody} from './collision.js';
import {maxHp,takeBearHit} from './health.js';
import {hasTimber} from './delivery.js';
import {actionKey,createRoomClock,queuePose,renderPeer} from './player-sync.js';

const STATE_INTERVAL = 0.05;   // 20 Hz 玩家状态同步
const POSE_INTERVAL = 40;     // Full pose every ~2 s, sooner during action bursts.
const WORLD_INTERVAL = 0.066;  // 15 Hz 房主世界（原木 + 护林熊）同步
const FULL_INTERVAL = 30; // Refresh absolute poses about every two seconds.

const encoder = new TextEncoder();
function byteLength(text) {
  return /[^\x00-\x7f]/.test(text) ? encoder.encode(text).length : text.length;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function createLanNet(sim, onChange = () => {}, onPeerTreeHit) {
  const s = sim.state;
  const physics = sim.physics;
  let ws = null;
  let connected = false;
  let playerId = null;
  let roomCode = '';
  let hostId = null;
  let isHost = false, serverWorld = false;
  const ownsWorld = () => isHost && !serverWorld;
  let dayOrigin = 0;
  let myName = '';
  let myColor = 0xffde34;
  let logSeq = 1;
  let spendSeq = 1;
  let pendingPurchase = null;
  let stateTimer = 0, suspended = false;
  let worldTimer = 0;
  let clientHitCooldown = 0;
  let clock, nextProbe, lastAction;
  let prevX, prevY, speed = 0;

  // 远程玩家表: id -> { id, name, color, isHost, target, current }
  const peers = new Map();
  // 全局原木索引: netId -> log object
  const logsById = new Map();
  // Only the owner's solver has their moving truck and betting table.
  const attached = new Map();
  let logBatch = false, refreshIn = 0;
  function attachment(log) {
    if (s.cargo.includes(log)) return 'cargo';
    return onRug(sim.layout.nodes?.Z, log.x, log.y) ? 'rug' : 'near';
  }

  function syncAttachments(now) {
    const full = refreshIn === 0;
    refreshIn = full ? POSE_INTERVAL - 1 : refreshIn - 1;
    const logs = [];
    for (const [log, entry] of attached) {
      if (log === s.carrying) { attached.delete(log); continue; }
      const load = attachment(log);
      if (load !== 'cargo' && !s.drops.includes(log)) {
        // Keep live bodies indexed so the next world update reuses them.
        // Only the actual roulette settlement can consume a missing log.
        if (!physics.getLogBody(log)) logsById.delete(log.netId);
        send({type:log.wagerLost?'log_wager_lost':'log_recover',logId:log.netId});
        attached.delete(log);
        continue;
      }
      const local = load !== 'near' || now < entry.until;
      // Ownership changes always use the reliable, standalone event.
      if (!local || !logBatch) {
        send({type:'log_drop',logId:log.netId,...packLog(log),local});
        if (!local) attached.delete(log);
        continue;
      }
      const loose = load === 'cargo' && !!log.loose;
      const prev = entry.last;
      if (!full && prev?.load === load && prev.loose === loose && sameLog(log, prev)) continue;
      const pose = entry.last = packLog(log);
      pose.load = load;
      pose.loose = loose;
      // Absolute transforms let the room apply each item independently.
      const {netId:logId,x,y,height,rotation,multiplier} = pose;
      logs.push({logId,x,y,height,rotation,multiplier,load,loose});
      if (logs.length === maxLogBatch) {
        send({type:'log_batch',logs});
        logs.length = 0;
      }
    }
    if (logs.length) send({type:'log_batch',logs});
  }
  const localLogs = new Set(), sentLogs = new Map(), seen = new Set();
  const traffic = { sent: 0, received: 0, enabled: false };
  let serverDelta = false, lastFace, fullIn = 0;
  let poseBaseline, poseFullIn;
  // 成员端护林熊插值目标
  const bearTargets = [];
  const pendingHits = new Set();

  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const text = JSON.stringify(msg);
      ws.send(text);
      if (traffic.enabled) traffic.sent += byteLength(text);
    }
  }

  function nextLogId() {
    return `${playerId || 'h'}_${logSeq++}`;
  }

  function ensureLogId(log) {
    if (!log.netId) log.netId = nextLogId();
    logsById.set(log.netId, log);
    return log.netId;
  }

  function allLocalLogs() {
    localLogs.clear();
    for (const log of s.drops) localLogs.add(log);
    for (const log of s.cargo) localLogs.add(log);
    if (s.carrying) localLogs.add(s.carrying);
    return localLogs;
  }

  function sendWorld() {
    // Older clients interpret an omitted log as a deletion.
    let delta = serverDelta && fullIn > 0;
    for (const peer of peers.values()) if (!peer.deltaSync) delta = false;
    fullIn = delta ? fullIn - 1 : FULL_INTERVAL - 1;
    const logs = [], removed = [];
    const local = allLocalLogs();
    for (const log of local) {
      const id = ensureLogId(log);
      if (log === s.carrying) log.carrierId = playerId;
      if (delta && sameLog(log, sentLogs.get(id))) continue;
      const spec = packLog(log);
      logs.push(spec);
      sentLogs.set(id, spec);
    }
    for (const [id, log] of logsById) {
      if (local.has(log)) continue;
      // A tree event may have announced a log between two world ticks.
      if (!sentLogs.has(id)) removed.push(id);
      logsById.delete(id);
    }
    for (const id of sentLogs.keys()) {
      if (logsById.has(id)) continue;
      removed.push(id);
      sentLogs.delete(id);
    }
    send({ type: delta ? 'world_delta' : 'world_tick', logs,
      removed: delta && removed.length ? removed : undefined, bears: s.bears.map(b => packBear(b, playerId)) });
  }

  function emitChange() {
    onChange(getInfo());
  }

  function getInfo() {
    return {
      connected, serverWorld,
      playerId,
      room: roomCode,
      hostId,
      isHost,
      name: myName,
      color: myColor,
      coins: s.coins,
      players: [
        ...(connected ? [{ id: playerId, name: myName, color: myColor, isHost, self: true }] : []),
        ...[...peers.values()].map(p => ({ id: p.id, name: p.name, color: p.color, isHost: p.isHost, self: false })),
      ],
    };
  }

  function createPeerEntry(info) {
    const base = {
      x: 18, y: 97, yaw: 0, pitch: 0, air: 0, vertical: 0, riderYaw: 0,
      skating: false, driving: false, passenger: null, running: false, hp: maxHp, defeat: null, rescue: null,
      axe: 0, jeans: 1, swing: 0, swingTool: -1, snapTime: 0,
      repelTime: 0, repelSkill: 0, repelYaw: 0, dodge: 0, dodgeYaw: 0,
      shakeTime: 0,
      clampReach: 2.25, springReach: 1.45, gasLeft: 0,
      carryingKind: null, carryingRadius: 0.21,
      face: null,
      truck: null, skateboard: null, speed: 0,
    };
    const st = info.state ? { ...base, ...info.state } : base;
    const peer = {
      frames: [],
      playAt: -Infinity,
      id: info.id,
      deltaSync: info.deltaSync === true,
      boardSlot: info.boardSlot,
      name: info.name || '伐木工',
      color: info.color ?? 0x58c4ff,
      isHost: !!info.isHost,
      target: { ...st },
      current: { ...st },
      lastSeen: info.state ? performance.now() : null,
    };
    if (info.state) queuePose(peer, info.at ?? clock.now(performance.now()), peer.target);
    return peer;
  }

  function sendPose() {
    lastAction = actionKey(s);
    const state = packSelfState();
    const at = clock.now(performance.now());
    if (poseBaseline) {
      // WebSockets preserve order. An empty patch still timestamps a sample
      // for interpolation, contact checks and the room's liveness timeout.
      const full = poseFullIn === 0;
      poseFullIn = full ? POSE_INTERVAL - 1 : poseFullIn - 1;
      const fields = full ? state : {};
      for (const key in state) {
        // A removed optional field must survive JSON as an explicit clear.
        // Rescue, reaction and other nested objects can change in place.
        const value = state[key] ?? null;
        const signature = value && typeof value === 'object' ? JSON.stringify(value) : value;
        if (full || poseBaseline[key] !== signature) {
          fields[key] = value;
          poseBaseline[key] = signature;
        }
      }
      send({ type: full ? 'state' : 'state_delta', at, state: fields });
      return;
    }
    // The face editor replaces the configuration on confirmation.
    if (serverDelta && state.face === lastFace) state.face = undefined;
    else lastFace = state.face;
    send({ type: 'state', at, state });
  }

  function probeClock(now) {
    send({ type: 'clock', sent: now });
    nextProbe = now + 3000;
  }

  function packSelfState() {
    // Never serialize the live stroke: its target can reference a tree, bear
    // or peer (including that peer's entire playback buffer).
    const stroke = s.stroke;

    const out = {
      x: +(s.x.toFixed(3)),
      y: +(s.y.toFixed(3)),
      yaw: +(s.yaw.toFixed(3)),
      pitch: +((s.pitch || 0).toFixed(3)),
      air: +((s.air || 0).toFixed(3)),
      vertical: +s.vertical.toFixed(3),
      speed, hp: s.hp, paused: suspended || !!s.mapPaused,
      defeat: s.defeat && !s.hp ? { id: s.defeat.id, elapsed: s.defeat.elapsed, returning:s.defeat.returning }
        : s.defeat?.wake!=null ? { wake:s.defeat.wake } : null,
      rescue: s.rescue,
      jumpVelocity: s.jumpVelocity, onBed: !!s.onBed, onRock: !!s.onRock,
      trick: s.trick ? { id: s.trick.id } : null,
      flip: s.flip, carve: s.carve, impacts: s.impacts,
      swingId: s.swingId, previousPunch: s.previousPunch, swingPoint: s.swingPoint,
      toolTime: s.toolTime, toolIdle: s.toolIdle, approach: !!s.approach,
      heldTree: s.heldTree, stopCut: s.stopCut,
      stroke: stroke ? {
        tool: stroke.tool, duration: stroke.duration, contact: stroke.contact,
        saw: !!stroke.saw, landed: stroke.landed, cutTime: stroke.cutTime,
        ending: !!stroke.ending, frozen: stroke.frozen,
      } : null,
      reaction: s.reaction,
      bearRecoil: s.bearRecoil,
      playerGuard: s.playerGuard > 0,
      rideHome: !!s.rideHome,
      mapOpen: !!s.mapOpen,
      riderYaw: +((s.riderYaw ?? s.yaw).toFixed(3)),
      skating: !!s.skating,
      skateSpeed: +s.skateSpeed.toFixed(3),
      skateYaw: +s.skateYaw.toFixed(3),
      driving: !!s.driving,
      loaded: !!s.driving && hasTimber(s),
      running: !!s.running,
      axe: s.axe, pet: s.pet, deliveryChase: s.deliveryChase, deliveryPace: s.deliveryPace,
      jeans: s.jeans,
      swing: +((s.swing || 0).toFixed(3)),
      swingTool: s.swingTool ?? -1,
      swingDuration: s.swingDuration,
      punchSide: s.punchSide,
      snapTime: +((s.snapTime || 0).toFixed(3)),
      repelSkill: s.repelSkill || 0,
      repelTime: +((s.repelTime || 0).toFixed(3)),
      repelYaw: +((s.repelYaw || 0).toFixed(3)),
      shakeTime: +((s.shakeTime || 0).toFixed(3)),
      clampReach: +((s.clampReach ?? 2.25).toFixed(3)),
      springReach: +((s.springReach ?? 1.45).toFixed(3)),
      gasLeft: +((s.gasLeft || 0).toFixed(3)),
      dodge: +((s.dodge || 0).toFixed(3)),
      dodgeYaw: +((s.dodgeYaw || 0).toFixed(3)),
      carryingKind: s.carrying ? s.carrying.kind : null,
      throwTime: s.throwTime,
      carryingRadius: s.carrying ? +(s.carrying.radius.toFixed(3)) : 0.21,
      face: s.characterFace || null,
      truck: s.truck ? {
        ride: s.truck.ride,
        x: +(s.truck.x.toFixed(3)),
        y: +(s.truck.y.toFixed(3)),
        yaw: +(s.truck.yaw.toFixed(3)),
        speed: +((s.truck.speed || 0).toFixed(2)),
        tailgate: +((s.truck.tailgate || 0).toFixed(3)),
        bend: +((s.truck.bend || 0).toFixed(3)),
        lean: +((s.truck.lean || 0).toFixed(3)),
      } : null,
      skateboard: s.skateboard ? {
        starter: s.starterBoard || undefined,
        x: +(s.skateboard.x.toFixed(3)),
        y: +(s.skateboard.y.toFixed(3)),
        yaw: +(s.skateboard.yaw.toFixed(3)),
      } : null,
    };
    return out;
  }

  function buildWorldSnapshot(targetId) {
    const trees = [];
    for (const t of s.trees) {
      if (t.cut || t.hits > 0) {
        trees.push({ index: t.index, hits: t.hits, cut: t.cut });
      }
    }
    const logs = Array.from(allLocalLogs(), log => {
      ensureLogId(log);
      if (log === s.carrying) log.carrierId = playerId;
      return packLog(log);
    });
    const bears = s.bears.map(b => packBear(b, playerId));
    send({
      type: 'world_snapshot',
      targetId,
      trees,
      logs,
      bears,
    });
  }

  function receiveBear(data, i, snapshot = false) {
    const bear = s.bears[i], prev = bearTargets[i];
    if (!bear || !data) return;
    // Older hosts simulated all chases against themselves.
    data.targetId = data.chasing ? data.targetId ?? hostId : null;
    data.cargoChase = !!data.cargoChase;
    // The bear may still be chasing a different player. Use the thrower's
    // identity and the host's stun timer, independent of local animation time.
    if (!snapshot && data.logHitBy === playerId &&
        (prev?.logHitBy !== playerId || data.stun > prev.stun)) sim.confirmLogHit(bear.name);
    // A single impact spans several world packets, and the host can pause
    // mid-attack. Consume it once even if the player dodges or drops a log.
    if (!(data.hit > 0) || data.targetId !== playerId) pendingHits.delete(i);
    else if (!prev?.hit || prev.targetId !== playerId) pendingHits.add(i);
    data.flight ??= null;
    data.followUp ??= null;
    data.heartDamage = Math.max(0, Math.min(5, data.heartDamage | 0));
    data.heartStage = Math.max(0, Math.min(3, data.heartStage | 0));
    data.heartTime = Math.max(0, Math.min(1.1, Number(data.heartTime) || 0));
    // 房主暂停时仍会发包。同一次命中只允许缩短余时，避免旧帧重播碎心。
    if (!snapshot && prev && prev.heartDamage === data.heartDamage && prev.heartStage === data.heartStage) {
      data.heartTime = Math.min(prev.heartTime, data.heartTime);
    }
    bearTargets[i] = data;
    if (snapshot) Object.assign(bear, data);
  }

  function adoptBears() {
    // The latest packet may have arrived between simulation frames. Only
    // our own pursuers become local. The AI drops targets that have left.
    s.bears.forEach((b, i) => {
      Object.assign(b, bearTargets[i]);
      if (b.targetId === playerId) b.targetId = null;
      if (!b.flight) b.launchHeight = 0;
    });
  }

  function leaveRoom() {
    if (connected && !ownsWorld()) {
      adoptBears();
      // The last snapshot may be airborne. Let it fall locally once its
      // original authority is gone, without awarding a second impact.
      for (const log of allLocalLogs()) if (log.inFlight) physics.setLogPose(log, {}, false);
    }
    connected = false;
    pendingPurchase = null;
    clientHitCooldown = 0;
    pendingHits.clear();
    attached.clear();
    sim.setNet(null);
    s.onTreeRegrow = null;
    peers.clear();
  }

  function applyWorldSnapshot(msg) {
    if (msg.bridge) Object.assign(s.treeBridge, msg.bridge);
    for (const item of msg.trees || []) {
      const tree = s.trees[item.index];
      if (!tree || tree.protected) continue;
      if (item.marks) tree.marks = item.marks;
      if (item.cut) {
        physics.markTreeCut(tree);
      } else {
        tree.hits = item.hits;
      }
    }
    for (const spec of msg.logs || []) {
      if (!spec.netId) continue;
      let log = logsById.get(spec.netId);
      if (!log) {
        log = physics.spawnRemoteLog({ ...spec, kinematic: true });
        logsById.set(spec.netId, log);
      } else {
        physics.setLogPose(log, spec, true);
      }
    }
    if (!ownsWorld() && Array.isArray(msg.bears)) msg.bears.forEach((b, i) => receiveBear(b, i, true));
    if (typeof msg.coins === 'number') s.coins = msg.coins;
    if (typeof msg.bestOrder === 'number') s.bestOrder = Math.max(s.bestOrder, msg.bestOrder);
  }

  function applyWorldTick(msg) {
    if (ownsWorld()) return;
    if (msg.bridge) Object.assign(s.treeBridge, msg.bridge);
    const delta = msg.type === 'world_delta';
    seen.clear();
    for (const spec of msg.logs || []) {
      if (!spec.netId) continue;
      if (!delta) seen.add(spec.netId);
      let log = logsById.get(spec.netId);
      // A delayed acknowledgment of our pickup must not pull the predicted
      // throw back underground before the host processes its release.
      if (log?.inFlight && spec.carrierId === playerId) continue;
      // Keep the predicted pose through pickup and drop. A surviving stake
      // can only gain value, even when an older sample arrives after pickup.
      if (log && (attached.has(log) || log === s.carrying || s.cargo.includes(log))) {
        if (spec.multiplier > (log.multiplier ?? 1)) log.multiplier = spec.multiplier;
        continue;
      }
      if (!log) {
        log = physics.spawnRemoteLog({ ...spec, kinematic: true });
        logsById.set(spec.netId, log);
      } else {
        // 如果被远程队友扛着，移到地下隐藏避免地面出现幽灵原木（队友模型右肩会单独渲染）
        if (spec.carrierId && spec.carrierId !== playerId) {
          physics.setLogPose(log, { ...spec, height: -50 }, true);
        } else {
          physics.setLogPose(log, spec, true);
        }
      }
    }
    for (const id of delta ? (msg.removed || []) : logsById.keys()) {
      if (!delta && seen.has(id)) continue;
      const log = logsById.get(id);
      if (!log) continue;
      if (log === s.carrying || s.cargo.includes(log)) continue;
      physics.removeLog(log);
      logsById.delete(id);
    }
    if (Array.isArray(msg.bears)) msg.bears.forEach((b, i) => receiveBear(b, i));
  }

  function remoteSource(msg) {
    const peer = peers.get(msg.by)?.target;
    if (msg.fromX == null && !peer) return;
    return {playerId: msg.by, x: msg.fromX ?? peer.x, y: msg.fromY ?? peer?.y};
  }

  function releaseRemoteLog(msg) {
    const log = logsById.get(msg.logId);
    if (!log || log === s.carrying || log.carrierId !== msg.by) return;
    const {x, y, height, rotation, throwSpec} = msg;
    if (![x, y, height].every(Number.isFinite) || !Array.isArray(rotation) ||
        rotation.length !== 4 || !rotation.every(Number.isFinite) ||
        Math.abs(Math.hypot(...rotation) - 1) > .001) return;

    // Only the host arms a shared log. Use the thrower's latest coordinates,
    // allowing for a lagging shoulder grip and the board's extra height.
    if (throwSpec) {
      const peer = peers.get(msg.by), p = peer?.target;
      if (peer?.lastSeen == null || performance.now() - peer.lastSeen > 1000 ||
          !validThrow(p, msg, sim.ground)) return;
    }
    physics.setLogPose(log, {x, y, height, rotation, falling: false, carrierId: null}, false);
    // A pickup and release can occur between world ticks at the same pose.
    sentLogs.delete(log.netId);
    if (throwSpec) physics.launchLog(log, throwSpec, msg.by);
  }

  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'clock':
        clock?.observe(msg.sent, performance.now(), msg.serverTime);
        break;
      case 'welcome': {
        serverDelta = msg.deltaSync === true;
        poseBaseline = msg.poseDelta === true ? Object.create(null) : null;
        poseFullIn = 0;
        lastFace = undefined;
        sentLogs.clear();
        fullIn = 0;
        const now = performance.now();
        clock = createRoomClock(msg.serverTime, now);
        // Opening the face studio blocks the main thread. Start probing on the
        // first game tick so loading time isn't mistaken for network latency.
        nextProbe = now;
        connected = true;
        suspended = false;
        stateTimer = worldTimer = speed = 0;
        playerId = msg.playerId;
        roomCode = msg.room;
        hostId = msg.hostId;
        isHost = !!msg.isHost;
        dayOrigin = Number.isFinite(msg.dayOrigin) ? msg.dayOrigin : 0;
        s.dayTime = (clock.now(now) - dayOrigin) / 1000;
        serverWorld = msg.serverWorld === true;
        logBatch = serverWorld && msg.logBatch === true;
        refreshIn = 0;
        if (serverWorld) {
          physics.reset();
          logsById.clear();
          attached.clear();
        }
        bearTargets.length = 0;
        if (!ownsWorld()) for (const b of s.bears) b.heartDamage = b.heartStage = b.heartTime = 0;
        myName = msg.name;
        myColor = msg.color;
        if (!s.characterFace) s.characterColor = myColor;
        if (typeof msg.coins === 'number') s.coins = msg.coins;
        if (typeof msg.bestOrder === 'number') s.bestOrder = Math.max(s.bestOrder, msg.bestOrder);
        peers.clear();
        for (const p of msg.players || []) {
          if (p.id !== playerId) peers.set(p.id, createPeerEntry(p));
        }
        s.onTreeRegrow = tree => {
          if (ownsWorld()) send({ type: 'tree_regrow', index: tree.index });
        };
        hooks.boardSlot = msg.boardSlot;
        hooks.freeBoards = msg.freeBoards === true;
        sim.setNet(hooks);
        prevX = s.x;
        prevY = s.y;
        sendPose();
        sim.say(isHost ? `已创建房间 ${roomCode}（你是房主）` : `已加入房间 ${roomCode}`, 3);
        emitChange();
        break;
      }
      case 'player_join': {
        fullIn = 0;
        const p = msg.player;
        if (!p || p.id === playerId) return;
        peers.set(p.id, createPeerEntry(p));
        sim.say(`${p.name} 加入了林场`, 2.4);
        emitChange();
        break;
      }
      case 'player_leave': {
        const p = peers.get(msg.playerId);
        if (s.passenger === msg.playerId) sim.setPassenger(null);
        peers.delete(msg.playerId);
        // 释放该断线玩家扛着的原木标记
        for (const log of logsById.values()) {
          if (log.carrierId === msg.playerId) {
            log.carrierId = null;
            if (ownsWorld()) physics.setLogPose(log, { x: log.x, y: log.y, height: Math.max(1, log.height), rotation: log.rotation }, false);
          }
        }
        if (p) sim.say(`${p.name} 离开了林场`, 2.2);
        emitChange();
        break;
      }
      case 'host_change': {
        sentLogs.clear();
        fullIn = 0;
        hostId = msg.hostId;
        const wasHost = isHost;
        isHost = hostId === playerId;
        for (const p of peers.values()) p.isHost = p.id === hostId;
        if (!wasHost && ownsWorld()) {
          adoptBears();
          // 接管房主：将所有地面原木恢复动态物理
          for (const log of allLocalLogs()) {
            ensureLogId(log);
            if (!log.carrierId) {
              physics.setLogPose(log, { x: log.x, y: log.y, height: log.height, rotation: log.rotation }, false);
            }
          }
          sim.say('原房主已离开，你已接管房主权限', 3);
        } else {
          sim.say(`${msg.hostName} 成为了新房主`, 2.4);
        }
        emitChange();
        break;
      }
      case 'sync_request': {
        if (ownsWorld() && msg.targetId) buildWorldSnapshot(msg.targetId);
        break;
      }
      case 'world_snapshot': {
        applyWorldSnapshot(msg);
        break;
      }
      case 'world_delta':
      case 'world_tick': {
        applyWorldTick(msg);
        break;
      }
      case 'player_state_delta':
      case 'player_state': {
        const peer = peers.get(msg.id);
        if (!peer || !msg.state) return;
        const previous = peer.lastSeen == null ? null : peer.target;
        if (!previous && msg.type === 'player_state_delta') return;
        const now = performance.now();
        const target = { ...peer.target, ...msg.state };
        const at = msg.at ?? clock.now(now);
        if (!queuePose(peer, at, target)) return;
        // The attacker has already played contact locally. Other observers
        // see both the swing and its result on the normal buffered timeline.
        if (!previous?.reaction && target.reaction?.by === playerId) {
          peer.playAt = Math.max(peer.playAt, at);
          // Wait for the victim's confirmation in case they dodged during transit.
          if (target.reaction.kind === 'log') sim.confirmLogHit(peer.name);
        }
        peer.target = target;
        peer.body = peerBody(s, previous, target);
        peer.lastSeen = now;
        break;
      }
      case 'board_choice': {
        for (const { id, board } of msg.boards) {
          if (id === playerId) {
            sim.setStartingBoard(board);
            sendPose();
          } else {
            const peer = peers.get(id);
            if (!peer) continue;
            // A buffered pre-swap pose must not put the deck back.
            peer.target = { ...peer.target, skateboard: board };
            peer.current.skateboard = board;
            peer.frames.length = 0;
          }
        }
        break;
      }
      case 'board_taken':
        s.seatPending = false;
        sim.say('这块滑板已被选走，试试旁边的', 1.5);
        break;
      case 'passenger_change': {
        if (msg.id === playerId) {
          // A late reply must not pull the player back after a timeout.
          if (msg.driverId && (!s.seatPending || s.defeat || s.reaction)) {
            s.seatPending = false;
            hooks.requestPassenger(null, true);
            break;
          }
          sim.setPassenger(msg.driverId);
          sendPose();
        } else {
          const peer = peers.get(msg.id);
          if (!peer) break;
          if (msg.driverId === playerId) sim.say(peer.name + ' 上车了', 1.8);
          else if (peer.target.passenger === playerId) sim.say(peer.name + ' 下车了', 1.4);
          // A server seat change supersedes all buffered walking frames.
          peer.target = { ...peer.target, passenger: msg.driverId };
          Object.assign(peer.current, peer.target);
          peer.body = peer.target;
          peer.frames.length = 0;
        }
        break;
      }
      case 'passenger_denied':
        s.seatPending = false;
        sim.say(s.passenger ? '等车停稳再下车' : '没有空座，或车辆已开动', 1.6);
        break;
      case 'player_hit': {
        const peer = peers.get(msg.by);
        if (peer && sim.receivePlayerHit(peer, msg.action, msg.impact)) {
          // The victim reacts now. Advance the attacker to contact so the
          // fist cannot visibly trail the knockback on the victim's screen.
          if (Number.isFinite(msg.at)) peer.playAt = Math.max(peer.playAt, msg.at);
          sendPose();
        }
        break;
      }
      case 'log_hit': {
        if (!ownsWorld() && msg.by !== playerId && peers.has(msg.by) &&
            sim.receiveLogHit(msg.by, msg.yaw)) sendPose();
        break;
      }
      case 'player_rescue': {
        const peer = peers.get(msg.by);
        const ok = !!peer && sim.revive(peer, msg.defeatId);
        send({ type: 'rescued', by: msg.by, ok });
        sendPose();
        break;
      }
      case 'rescued': {
        const peer = peers.get(msg.id);
        if (peer) sim.say('你救起了' + peer.name + '！');
        break;
      }
      case 'tree_alarm':
        sim.treeAlarm();
        break;
      case 'bear_vehicle':
        if (serverWorld && s.driving && s.bears[msg.index]) {
          s.strikeCargo(s.bears[msg.index],msg.kind);
          if (msg.kind === 'ram') {s.truck.speed *= .57;s.ramShake = .5;}
        }
        break;
      case 'tree_hit': {
        if (!ownsWorld()) return;
        const res = sim.applyRemoteTreeHit(msg.index, msg.damage, msg.mark, remoteSource(msg));
        if (res) {
          onPeerTreeHit?.(s, res.tree, peers.get(msg.by), msg.pet);
          if (res.log) ensureLogId(res.log);
          send({
            type: 'tree_state',
            by: msg.by, pet: msg.pet,
            index: res.tree.index,
            hits: res.tree.hits,
            cut: res.tree.cut,
            mark: msg.mark || null,
            log: res.log ? packLog(res.log) : null,
          });
        }
        break;
      }
      case 'tree_state': {
        if (ownsWorld()) return;
        const tree = s.trees[msg.index];
        if (!tree || tree.protected) return;
        const source = peers.get(msg.by);
        const contact = source && !tree.cut && msg.hits > tree.hits;
        if (msg.clearMarks) tree.marks.length = 0;
        addMark(tree, msg.mark, msg.hits - tree.hits);
        tree.hits = msg.hits;
        if (msg.cut && !tree.cut) {
          physics.markTreeCut(tree);
        }
        sim.treeHealth(tree, msg.by === playerId && !msg.pet);
        if (contact) onPeerTreeHit?.(s, tree, source, msg.pet);
        if (msg.log && msg.log.netId && !logsById.has(msg.log.netId)) {
          const log = physics.spawnRemoteLog({ ...msg.log, kinematic: true }, tree);
          logsById.set(msg.log.netId, log);
        }
        break;
      }
      case 'tree_regrow': {
        if (ownsWorld()) return;
        const tree = s.trees[msg.index];
        if (tree) physics.regrowTree(tree);
        break;
      }
      case 'snap_trees': {
        if (!ownsWorld()) return;
        const felled = sim.applyRemoteSnap(msg.indices || [], remoteSource(msg));
        for (const { tree, log } of felled) {
          onPeerTreeHit?.(s, tree, peers.get(msg.by), false);
          ensureLogId(log);
          send({
            type: 'tree_state', by: msg.by,
            index: tree.index,
            hits: tree.hits,
            cut: true,
            mark: null,
            log: packLog(log),
          });
        }
        break;
      }
      case 'log_pick': {
        if (!ownsWorld()) return;
        const log = logsById.get(msg.logId);
        if (!log || log.inFlight) return;
        if (log === s.carrying || (log.carrierId && log.carrierId !== msg.by)) return;
        log.carrierId = msg.by;
        physics.setLogPose(log, { x: log.x, y: log.y, height: -50, rotation: log.rotation }, true);
        send({ type: 'log_claimed', logId: msg.logId, carrierId: msg.by });
        break;
      }
      case 'log_denied': {
        const log = logsById.get(msg.log.netId);
        if (!log) break;
        attached.delete(log);
        if (s.carrying === log) physics.release();
        physics.setLogPose(log, msg.log, true);
        sim.say('这根木头暂时无法抬起');
        break;
      }
      case 'log_claimed': {
        const log = logsById.get(msg.logId);
        if (!log || ((log.inFlight || attached.has(log)) && msg.carrierId === playerId)) return;
        attached.delete(log);
        log.carrierId = msg.carrierId;
        if (msg.carrierId !== playerId && log !== s.carrying) {
          physics.setLogPose(log, { x: log.x, y: log.y, height: -50, rotation: log.rotation }, true);
        }
        break;
      }
      case 'log_drop': {
        if (ownsWorld()) releaseRemoteLog(msg);
        break;
      }
      case 'log_wager_lost':
      case 'log_sold': {
        for (const id of msg.logIds || []) {
          const log = logsById.get(id);
          if (log) {
            attached.delete(log);
            physics.removeLog(log);
            logsById.delete(id);
          }
        }
        break;
      }
      case 'bear_repel': {
        if (!ownsWorld()) return;
        if (msg.mode === 0) {
          // 工具的朝向、装备和距离统一取接触帧，不能用滞后的插值姿态。
          const peer = peers.get(msg.by);
          if (peer?.lastSeen != null && performance.now() - peer.lastSeen < 1000) {
            sim.applyRemoteBearRepel(msg.bearIndex, 0, { ...peer.target, playerId: msg.by });
          }
          break;
        }
        // The host must use the attacker's replicated state: gas knockback
        // depends on its remaining cloud lifetime, not the host's own state.
        const peer=peers.get(msg.by)?.target;
        const source={...peer,playerId:msg.by,
          x:msg.fromX??peer?.x??0,
          y:msg.fromY??peer?.y??0,
          gasLeft:msg.gasLeft??peer?.gasLeft??0,
          repelYaw:msg.repelYaw??peer?.repelYaw};
        sim.applyRemoteBearRepel(msg.bearIndex,msg.mode,source);
        break;
      }
      case 'team_coins': {
        if (msg.dev) sim.say(msg.byName + ' 将团队金币设为 ' + msg.coins);
        if (typeof msg.coins === 'number') s.coins = msg.coins;
        if (typeof msg.bestOrder === 'number') s.bestOrder = Math.max(s.bestOrder, msg.bestOrder);
        if (msg.byId && msg.byId !== playerId && msg.delta) {
          const sign = msg.delta > 0 ? `+${msg.delta}` : `${msg.delta}`;
          sim.say(`${msg.byName} ${msg.reason || ''} ${sign} 金币 · 团队 ◎${s.coins}`, 2.6);
        }
        emitChange();
        break;
      }
      case 'spend_result': {
        if (typeof msg.coins === 'number') s.coins = msg.coins;
        if (pendingPurchase && pendingPurchase.reqId === msg.reqId) {
          const { equip } = pendingPurchase;
          pendingPurchase = null;
          if (msg.ok) equip();
        }
        if (!msg.ok) sim.say('团队金币不足', 1.8);
        emitChange();
        break;
      }
      default:
        break;
    }
  }

  const hooks = {
    peers,
    get playerId() { return playerId; },
    get isHost() { return connected && isHost; },
    get isClient() { return connected && !ownsWorld(); },
    get serverWorld() { return serverWorld; },
    sendState: sendPose,
    requestBoard(starter) {
      sendPose();
      send({ type: 'board_request', starter });
    },
    requestPassenger(driverId, reset = false) {
      sendPose();
      send({ type: 'passenger_request', driverId, reset });
    },
    onRescue(targetId, defeatId) {
      sendPose();
      send({ type: 'player_rescue', targetId, defeatId });
    },
    onPlayerHit(targetId, action) {
      // Flush the contact frame before the event, even between 20 Hz ticks.
      sendPose();
      send({ type: 'player_hit', targetId, action });
    },
    nextLogId,
    onTreeHit(index, damage, mark, pet, loud) {
      if (serverWorld) sendPose();
      send({ type: 'tree_hit', index, damage, mark, pet, loud, fromX: s.x, fromY: s.y });
    },
    onHostTreeState(tree, mark, log) {
      if (log) ensureLogId(log);
      send({
        type: 'tree_state', by: playerId,
        index: tree.index,
        hits: tree.hits,
        cut: tree.cut,
        mark: mark || null,
        log: log ? packLog(log) : null,
      });
    },
    onSnapTrees(indices) {
      if (serverWorld) sendPose();
      send({ type: 'snap_trees', indices, fromX: s.x, fromY: s.y });
    },
    onLogPick(log) {
      if (serverWorld) sendPose();
      const id = ensureLogId(log);
      attached.delete(log);
      log.carrierId = playerId;
      send({ type: 'log_pick', logId: id });
    },
    onLogDrop(log, throwSpec) {
      const id = ensureLogId(log);
      log.carrierId = null;
      if (ownsWorld()) sentLogs.delete(id);
      // A grip snagged far behind the player can still be released normally.
      if (throwSpec && !ownsWorld() && !withinThrowReach(s, log, sim.ground)) throwSpec = undefined;
      if (throwSpec) sendPose();
      const load = attachment(log);
      const local = serverWorld && !throwSpec && (load !== 'near' ||
        !!s.truck && Math.hypot(log.x-s.truck.x,log.y-s.truck.y)<9);
      if (local) attached.set(log, {until:performance.now()+2000});
      else attached.delete(log);
      send({
        type: 'log_drop', local,
        ...(local && logBatch ? {load,loose:load==='cargo' && !!log.loose} : {}),
        logId: id,
        throwSpec,
        x: log.x,
        y: log.y,
        height: log.height,
        rotation: log.rotation,
      });
    },
    onStakesSettled() {
      if (attached.size) syncAttachments(performance.now());
    },
    onLogHit(targetId, throwerId, yaw) {
      if (ownsWorld()) send({ type: 'log_hit', targetId, throwerId, yaw });
    },
    onSell(logs, paid, baseValue) {
      const logIds = logs.map(l => l.netId).filter(Boolean);
      for (const log of logs) attached.delete(log);
      for (const id of logIds) logsById.delete(id);
      send({
        type: 'coins_add',
        delta: paid,
        baseValue,
        logIds,
        reason: `交货 ${logs.length} 根`,
      });
    },
    get purchasePending() { return !!pendingPurchase; },
    onSpend(cost, itemName, equip) {
      const reqId = spendSeq++;
      if (equip) pendingPurchase = { reqId, equip };
      send({
        type: 'coins_spend',
        cost,
        reqId,
        itemName,
      });
    },
    onBearRepel(bearIndex, mode) {
      if (serverWorld || mode === 0) {
        sendPose();
        send({ type: 'bear_repel', bearIndex, mode });
        return;
      }
      send({ type: 'bear_repel', bearIndex, mode, fromX: s.x, fromY: s.y,
        gasLeft:s.gasLeft||0,repelYaw:s.repelYaw });
    },
    tickClientBears(dt) {
      clientHitCooldown = Math.max(0, clientHitCooldown - dt);
      s.invulnerable = Math.max(0, s.invulnerable - dt);
      const alpha = Math.min(1, dt * 12);
      const loaded = hasTimber(s);
      let anyChase = false;
      let nearestDanger = Infinity;
      let maxWindup = 0;

      for (let i = 0; i < s.bears.length; i++) {
        const b = s.bears[i];
        const target = bearTargets[i];
        const hit = pendingHits.delete(i);
        if (target) {
          const prevX = b.x, prevY = b.y;
          b.x = lerp(b.x, target.x, alpha);
          b.y = lerp(b.y, target.y, alpha);
          b.yaw = lerpAngle(b.yaw || 0, target.yaw, alpha);
          const moved = Math.hypot(b.x - prevX, b.y - prevY);
          b.visible = target.visible;
          b.chasing = target.chasing;
          b.targetId = target.targetId;
          b.cargoChase = target.cargoChase;
          b.walking = target.walking || moved > dt * 0.25;
          b.legs = target.legs;
          const stride = target.stride > 0 ? target.stride : 2.3;
          b.stride = stride;
          if (typeof target.gait === 'number') {
            if (typeof b.gait !== 'number' || Math.abs(target.gait - b.gait) > 2) {
              b.gait = target.gait;
            } else {
              // 结合本地平滑位移与房主步态相位，避免 15Hz 间隔导致卡顿或平移
              const stepped = b.gait + (b.walking ? moved / stride : 0);
              b.gait = lerp(stepped, target.gait, Math.min(1, dt * 8));
            }
          }
          b.windup = target.windup;
          b.windupTotal = target.windupTotal || 0.75;
          b.rise = target.rise;
          b.rush = target.rush || 0;
          b.followThrough = target.followThrough || 0;
          b.ram = target.ram || 0;
          b.attack = target.attack;
          b.rage = target.rage;
          b.stun = target.stun;
          b.hit = target.hit;
          b.howl = target.howl;
          b.howlDuration = target.howlDuration || 0;
          b.denimHit = target.denimHit;
          b.denimTime = target.denimTime;
          target.denimTime = Math.max(0, target.denimTime - dt);
          b.denimDuration = target.denimDuration;
          b.denimYaw = target.denimYaw;
          if (target.followUp && (target.followUp.denimTime -= dt) <= 0) target.followUp = null;
          b.followUp = target.followUp;
          b.flight = target.flight || null;
          b.launchHeight = lerp(b.launchHeight || 0, target.launchHeight || 0, alpha);
          b.gasFlee = target.gasFlee;
          b.resist = target.resist;
          b.hitFlee = target.hitFlee;
          b.retreat = !!target.retreat;
          b.safeFlee = target.safeFlee || 0;
          b.heartDamage = target.heartDamage;
          b.heartStage = target.heartStage;
          target.heartTime = Math.max(0, target.heartTime - dt);
          b.heartTime = target.heartTime;
          b.sprint = target.sprint;
          b.tool = target.tool || '';
          b.toolAction = target.toolAction || '';
          b.toolProgress = target.toolProgress || 0;
        }
        // Render every pursuit, but only warn and hurt its actual target.
        // A dropped log can precede the host's next world update.
        if (b.visible && b.chasing && b.targetId === playerId && (!b.cargoChase || loaded)) {
          const dist = Math.hypot(b.x - s.x, b.y - s.y);
          if (dist < 28) anyChase = true;
          if (dist < nearestDanger) nearestDanger = dist;
          if (dist < 8) maxWindup = Math.max(maxWindup, b.windup || 0, b.rise || 0);
          // 成员本地受击判定：熊近身攻击且玩家未闪避/无敌
          if (!s.devInvincible && hit && Math.hypot(target.x - s.x, target.y - s.y) < 3.1 &&
              !s.defeat && !s.invulnerable && !s.passenger && !s.dodge && clientHitCooldown <= 0 && !s.driving && !s.rideHome) {
            clientHitCooldown = 1.6;
            takeBearHit(s, target);
            if (s.hp <= 0) {
              sim.caught(b);
            } else {
              sim.say('被护林熊撞到了！还剩 ' + s.hp + '% 生命值', 2);
            }
          }
        }
      }
      s.chase = anyChase;
      s.danger = nearestDanger;
      s.windup = maxWindup;
    },
  };

  function connect({ mode = 'join', room, name, wsUrl, serverWorld = true, poseDelta = true, logBatch = true }) {
    disconnect();
    return new Promise((resolve, reject) => {
      const url = wsUrl || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
      const socket = new WebSocket(url);
      ws = socket;
      let settled = false;

      socket.addEventListener('open', () => {
        if (socket === ws) send({ type: 'join', mode, room, name, serverWorld, deltaSync: true, poseDelta, logBatch });
      });

      socket.addEventListener('message', ev => {
        if (socket !== ws) return;
        if (traffic.enabled) traffic.received += byteLength(ev.data);
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (!settled && msg.type === 'room_error') {
          settled = true;
          socket.close();
          reject(new Error(msg.message));
          return;
        }
        handleServerMessage(msg);
        if (!settled && msg.type === 'welcome') {
          settled = true;
          resolve(getInfo());
        }
      });

      socket.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          reject(new Error('无法连接到局域网联机服务器'));
        }
      });

      socket.addEventListener('close', () => {
        if (socket !== ws) {
          if (!settled) reject(new Error('联机连接已断开'));
          return;
        }
        const wasConnected = connected;
        leaveRoom();
        if (!settled) {
          settled = true;
          reject(new Error('联机连接已断开'));
        } else if (wasConnected) {
          sim.say('已与局域网房间断开连接，切换回本地游玩', 3);
        }
        emitChange();
      });
    });
  }

  function disconnect() {
    if (ws) {
      const prev = ws;
      ws = null;
      try { prev.close(1000); } catch {}
    }
    leaveRoom();
    emitChange();
  }

  function tick(dt, paused = false) {
    if (!connected) return;
    suspended = paused;
    const now = performance.now();
    if (now >= nextProbe) probeClock(now);
    const roomTime = clock.now(now);
    // This continues while the local simulation is paused, so opening a menu
    // never makes a player fall behind the room's day/night cycle.
    s.dayTime = (roomTime - dayOrigin) / 1000;
    for (const peer of peers.values()) {
      if (peer.frames.length) peer.current = renderPeer(peer, s, roomTime, dt);
    }
    if (s.passenger) sim.syncPassenger();
    // The helper and the body must use the exact same sampled impact time.
    attachRescue(s.rescue);
    for (const {current} of peers.values()) attachRescue(current.rescue);

    const distance = Math.hypot(s.x-prevX, s.y-prevY);
    speed = dt > 0 && distance <= dt*12+.01 ? Math.min(1, distance/(dt*5)) : 0;
    prevX = s.x;
    prevY = s.y;
    stateTimer += dt;
    const due = stateTimer >= STATE_INTERVAL;
    if (due) stateTimer %= STATE_INTERVAL;
    if (due || actionKey(s) !== lastAction) sendPose();
    if (serverWorld && due && attached.size) syncAttachments(now);

    if (ownsWorld() && peers.size > 0) {
      worldTimer += dt;
      if (worldTimer >= WORLD_INTERVAL) {
        worldTimer %= WORLD_INTERVAL;
        sendWorld();
      }
    }
  }

  function attachRescue(r) {
    if (!r) return;
    const fall = peers.get(r.targetId)?.current.defeat;
    if (fall && fall.id === r.defeatId) fall.rescuer = r;
  }

  return {
    connect,
    disconnect,
    devChange(action, value, index) {
      if (connected && serverWorld) send({type:'dev_change', action, value, index});
    },
    tick,
    traffic,
    peers,
    getInfo,
    get connected() { return connected; },
    get isHost() { return isHost; },
  };
}
