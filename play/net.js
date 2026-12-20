// 局域网实时联机同步客户端（房主权威 + 本地预测 + 团队共享金币）
import {peerBody,playerSpacing} from './collision.js';

const STATE_INTERVAL = 0.05;   // 20 Hz 玩家状态同步
const WORLD_INTERVAL = 0.066;  // 15 Hz 房主世界（原木 + 护林熊）同步

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function packLog(log) {
  return {
    netId: log.netId,
    kind: log.kind,
    basePrice: log.basePrice,
    multiplier: log.multiplier ?? 1,
    radius: log.radius,
    x: +((log.x ?? 0).toFixed(3)),
    y: +((log.y ?? 0).toFixed(3)),
    height: +((log.height ?? 0).toFixed(3)),
    rotation: log.rotation ? log.rotation.map(v => +v.toFixed(4)) : [0, 0, 0, 1],
    falling: !!log.falling,
    carrierId: log.carrierId || null,
  };
}

function packBear(b) {
  return {
    x: +((b.x ?? 0).toFixed(3)),
    y: +((b.y ?? 0).toFixed(3)),
    yaw: +((b.yaw ?? 0).toFixed(3)),
    visible: !!b.visible,
    chasing: !!b.chasing,
    walking: !!b.walking,
    legs: +((b.legs ?? 0).toFixed(3)),
    gait: +((b.gait ?? 0).toFixed(4)),
    stride: +((b.stride ?? 0).toFixed(3)),
    windup: +((b.windup ?? 0).toFixed(3)),
    windupTotal: +((b.windupTotal ?? 0.75).toFixed(3)),
    rise: +((b.rise ?? 0).toFixed(3)),
    rush: +((b.rush ?? 0).toFixed(3)),
    followThrough: +((b.followThrough ?? 0).toFixed(3)),
    ram: +((b.ram ?? 0).toFixed(3)),
    attack: b.attack || '',
    rage: !!b.rage,
    stun: +((b.stun ?? 0).toFixed(3)),
    hit: +((b.hit ?? 0).toFixed(3)),
    howl: +((b.howl ?? 0).toFixed(3)),
    howlDuration: +((b.howlDuration ?? 0).toFixed(3)),
    denimHit: b.denimHit || '',
    denimTime: +((b.denimTime ?? 0).toFixed(3)),
    denimDuration: +((b.denimDuration ?? 0).toFixed(3)),
    denimYaw: +((b.denimYaw ?? 0).toFixed(3)),
    launchHeight: +((b.launchHeight ?? 0).toFixed(3)),
    gasFlee: +((b.gasFlee ?? 0).toFixed(3)),
    resist: +((b.resist ?? 0).toFixed(3)),
    hitFlee: +((b.hitFlee ?? 0).toFixed(3)),
    sprint: +((b.sprint ?? 0).toFixed(3)),
    tool: b.tool || '',
    toolAction: b.toolAction || '',
    toolProgress: +((b.toolProgress ?? 0).toFixed(3)),
  };
}

export function createLanNet(sim, onChange = () => {}) {
  const s = sim.state;
  const physics = sim.physics;
  let ws = null;
  let connected = false;
  let playerId = null;
  let roomCode = '';
  let hostId = null;
  let isHost = false;
  let myName = '';
  let myColor = 0xffde34;
  let logSeq = 1;
  let spendSeq = 1;
  let stateTimer = 0;
  let worldTimer = 0;
  let clientHitCooldown = 0;

  // 远程玩家表: id -> { id, name, color, isHost, target, current }
  const peers = new Map();
  // 全局原木索引: netId -> log object
  const logsById = new Map();
  // 成员端护林熊插值目标
  const bearTargets = [];

  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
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
    const set = new Set([...s.drops, ...s.cargo]);
    if (s.carrying) set.add(s.carrying);
    return [...set];
  }

  function emitChange() {
    onChange(getInfo());
  }

  function getInfo() {
    return {
      connected,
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
      skating: false, driving: false, running: false,
      axe: 0, jeans: 1, swing: 0, swingTool: -1, snapTime: 0,
      repelTime: 0, repelSkill: 0, repelYaw: 0, dodge: 0, dodgeYaw: 0,
      clampReach: 2.25, springReach: 1.45, gasLeft: 0,
      carryingKind: null, carryingRadius: 0.21,
      face: null,
      truck: null, skateboard: null, speed: 0,
    };
    const st = info.state ? { ...base, ...info.state } : base;
    return {
      id: info.id,
      boardSlot: info.boardSlot,
      name: info.name || '伐木工',
      color: info.color ?? 0x58c4ff,
      isHost: !!info.isHost,
      target: { ...st },
      current: { ...st },
      lastSeen: info.state ? performance.now() : null,
    };
  }

  function packSelfState() {
    const out = {
      x: +(s.x.toFixed(3)),
      y: +(s.y.toFixed(3)),
      yaw: +(s.yaw.toFixed(3)),
      pitch: +((s.pitch || 0).toFixed(3)),
      air: +((s.air || 0).toFixed(3)),
      vertical: +s.vertical.toFixed(3),
      reaction: s.reaction,
      playerGuard: s.playerGuard > 0,
      rideHome: !!s.rideHome,
      mapOpen: !!s.mapOpen,
      riderYaw: +((s.riderYaw ?? s.yaw).toFixed(3)),
      skating: !!s.skating,
      skateSpeed: +s.skateSpeed.toFixed(3),
      skateYaw: +s.skateYaw.toFixed(3),
      driving: !!s.driving,
      running: !!s.running,
      axe: s.axe,
      jeans: s.jeans,
      swing: +((s.swing || 0).toFixed(3)),
      swingTool: s.swingTool ?? -1,
      swingDuration: s.swingDuration,
      punchSide: s.punchSide,
      snapTime: +((s.snapTime || 0).toFixed(3)),
      repelSkill: s.repelSkill || 0,
      repelTime: +((s.repelTime || 0).toFixed(3)),
      repelYaw: +((s.repelYaw || 0).toFixed(3)),
      clampReach: +((s.clampReach ?? 2.25).toFixed(3)),
      springReach: +((s.springReach ?? 1.45).toFixed(3)),
      gasLeft: +((s.gasLeft || 0).toFixed(3)),
      dodge: +((s.dodge || 0).toFixed(3)),
      dodgeYaw: +((s.dodgeYaw || 0).toFixed(3)),
      carryingKind: s.carrying ? s.carrying.kind : null,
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
    const logs = allLocalLogs().map(log => {
      ensureLogId(log);
      if (log === s.carrying) log.carrierId = playerId;
      return packLog(log);
    });
    const bears = s.bears.map(packBear);
    send({
      type: 'world_snapshot',
      targetId,
      trees,
      logs,
      bears,
    });
  }

  function applyWorldSnapshot(msg) {
    for (const item of msg.trees || []) {
      const tree = s.trees[item.index];
      if (!tree) continue;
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
    if (Array.isArray(msg.bears)) {
      msg.bears.forEach((b, i) => {
        if (!s.bears[i]) return;
        Object.assign(s.bears[i], b);
        bearTargets[i] = { ...b };
      });
    }
    if (typeof msg.coins === 'number') s.coins = msg.coins;
    if (typeof msg.bestOrder === 'number') s.bestOrder = Math.max(s.bestOrder, msg.bestOrder);
  }

  function applyWorldTick(msg) {
    if (isHost) return;
    const seen = new Set();
    for (const spec of msg.logs || []) {
      if (!spec.netId) continue;
      seen.add(spec.netId);
      let log = logsById.get(spec.netId);
      // 本地正扛着或已装在自己车斗里的原木，保留本地物理权威
      if (log && (log === s.carrying || s.cargo.includes(log))) {
        if (spec.multiplier != null) log.multiplier = spec.multiplier;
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
    for (const [id, log] of [...logsById.entries()]) {
      if (seen.has(id)) continue;
      if (log === s.carrying || s.cargo.includes(log)) continue;
      physics.removeLog(log);
      logsById.delete(id);
    }
    if (Array.isArray(msg.bears)) {
      msg.bears.forEach((b, i) => {
        if (!s.bears[i]) return;
        bearTargets[i] = b;
      });
    }
  }

  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'welcome': {
        connected = true;
        playerId = msg.playerId;
        roomCode = msg.room;
        hostId = msg.hostId;
        isHost = !!msg.isHost;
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
          if (isHost) send({ type: 'tree_regrow', index: tree.index });
        };
        hooks.boardSlot = msg.boardSlot;
        sim.setNet(hooks);
        send({ type: 'state', state: packSelfState() });
        sim.say(isHost ? `已创建房间 ${roomCode}（你是房主）` : `已加入房间 ${roomCode}`, 3);
        emitChange();
        break;
      }
      case 'player_join': {
        const p = msg.player;
        if (!p || p.id === playerId) return;
        peers.set(p.id, createPeerEntry(p));
        sim.say(`${p.name} 加入了林场`, 2.4);
        emitChange();
        break;
      }
      case 'player_leave': {
        const p = peers.get(msg.playerId);
        peers.delete(msg.playerId);
        // 释放该断线玩家扛着的原木标记
        for (const log of logsById.values()) {
          if (log.carrierId === msg.playerId) {
            log.carrierId = null;
            if (isHost) physics.setLogPose(log, { x: log.x, y: log.y, height: Math.max(1, log.height), rotation: log.rotation }, false);
          }
        }
        if (p) sim.say(`${p.name} 离开了林场`, 2.2);
        emitChange();
        break;
      }
      case 'host_change': {
        hostId = msg.hostId;
        const wasHost = isHost;
        isHost = hostId === playerId;
        for (const p of peers.values()) p.isHost = p.id === hostId;
        if (!wasHost && isHost) {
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
        if (isHost && msg.targetId) buildWorldSnapshot(msg.targetId);
        break;
      }
      case 'world_snapshot': {
        applyWorldSnapshot(msg);
        break;
      }
      case 'world_tick': {
        applyWorldTick(msg);
        break;
      }
      case 'player_state': {
        const peer = peers.get(msg.id);
        if (!peer || !msg.state) return;
        const previous = peer.lastSeen == null ? null : peer.target;
        peer.target = { ...peer.target, ...msg.state };
        peer.body = peerBody(s,previous,peer.target);
        peer.lastSeen = performance.now();
        break;
      }
      case 'player_hit': {
        const peer = peers.get(msg.by);
        if (peer && sim.receivePlayerHit(peer, msg.action)) {
          send({ type: 'state', state: packSelfState() });
        }
        break;
      }
      case 'tree_hit': {
        if (!isHost) return;
        const from = msg.fromX != null ? { x: msg.fromX, y: msg.fromY } : peers.get(msg.by)?.current;
        const res = sim.applyRemoteTreeHit(msg.index, msg.damage, msg.mark, from);
        if (res) {
          if (res.log) ensureLogId(res.log);
          send({
            type: 'tree_state',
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
        if (isHost) return;
        const tree = s.trees[msg.index];
        if (!tree) return;
        if (msg.mark) {
          const previous = tree.marks.findIndex(p => Math.hypot(p.x - msg.mark.x, p.y - msg.mark.y, p.z - msg.mark.z) < 0.055);
          const prior = previous < 0 ? 0 : tree.marks.splice(previous, 1)[0].damage;
          tree.marks.push({ ...msg.mark, damage: (msg.mark.damage || 1) + prior });
          if (tree.marks.length > 12) tree.marks.shift();
        }
        tree.hits = msg.hits;
        if (msg.cut && !tree.cut) {
          physics.markTreeCut(tree);
        }
        if (msg.log && msg.log.netId && !logsById.has(msg.log.netId)) {
          const log = physics.spawnRemoteLog({ ...msg.log, kinematic: true });
          logsById.set(msg.log.netId, log);
        }
        break;
      }
      case 'tree_regrow': {
        if (isHost) return;
        const tree = s.trees[msg.index];
        if (tree) physics.regrowTree(tree);
        break;
      }
      case 'snap_trees': {
        if (!isHost) return;
        const from = msg.fromX != null ? { x: msg.fromX, y: msg.fromY } : peers.get(msg.by)?.current;
        const felled = sim.applyRemoteSnap(msg.indices || [], from);
        for (const { tree, log } of felled) {
          ensureLogId(log);
          send({
            type: 'tree_state',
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
        if (!isHost) return;
        const log = logsById.get(msg.logId);
        if (!log) return;
        if (log === s.carrying || (log.carrierId && log.carrierId !== msg.by)) return;
        log.carrierId = msg.by;
        physics.setLogPose(log, { x: log.x, y: log.y, height: -50, rotation: log.rotation }, true);
        send({ type: 'log_claimed', logId: msg.logId, carrierId: msg.by });
        break;
      }
      case 'log_claimed': {
        const log = logsById.get(msg.logId);
        if (!log) return;
        log.carrierId = msg.carrierId;
        if (msg.carrierId !== playerId && log !== s.carrying) {
          physics.setLogPose(log, { x: log.x, y: log.y, height: -50, rotation: log.rotation }, true);
        }
        break;
      }
      case 'log_drop': {
        if (!isHost) return;
        const log = logsById.get(msg.logId);
        if (!log) return;
        log.carrierId = null;
        physics.setLogPose(log, {
          x: msg.x,
          y: msg.y,
          height: msg.height,
          rotation: msg.rotation,
          falling: false,
          carrierId: null,
        }, false);
        break;
      }
      case 'log_sold': {
        for (const id of msg.logIds || []) {
          const log = logsById.get(id);
          if (log) {
            physics.removeLog(log);
            logsById.delete(id);
          }
        }
        break;
      }
      case 'bear_repel': {
        if (!isHost) return;
        // The host must use the attacker's replicated state: gas knockback
        // depends on its remaining cloud lifetime, not the host's own state.
        const peer=peers.get(msg.by)?.current;
        const source={...peer,
          x:msg.fromX??peer?.x??0,
          y:msg.fromY??peer?.y??0,
          gasLeft:msg.gasLeft??peer?.gasLeft??0,
          repelYaw:msg.repelYaw??peer?.repelYaw};
        sim.applyRemoteBearRepel(msg.bearIndex,msg.mode,source);
        break;
      }
      case 'team_coins': {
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
    get isClient() { return connected && !isHost; },
    onPlayerHit(targetId, action) {
      // Flush the contact frame before the event, even between 20 Hz ticks.
      send({ type: 'state', state: packSelfState() });
      send({ type: 'player_hit', targetId, action });
    },
    nextLogId,
    onTreeHit(index, damage, mark) {
      send({ type: 'tree_hit', index, damage, mark, fromX: s.x, fromY: s.y });
    },
    onHostTreeState(tree, mark, log) {
      if (log) ensureLogId(log);
      send({
        type: 'tree_state',
        index: tree.index,
        hits: tree.hits,
        cut: tree.cut,
        mark: mark || null,
        log: log ? packLog(log) : null,
      });
    },
    onSnapTrees(indices) {
      send({ type: 'snap_trees', indices, fromX: s.x, fromY: s.y });
    },
    onLogPick(log) {
      const id = ensureLogId(log);
      log.carrierId = playerId;
      send({ type: 'log_pick', logId: id });
    },
    onLogDrop(log) {
      const id = ensureLogId(log);
      log.carrierId = null;
      send({
        type: 'log_drop',
        logId: id,
        x: log.x,
        y: log.y,
        height: log.height,
        rotation: log.rotation,
      });
    },
    onSell(logs, paid, baseValue) {
      const logIds = logs.map(l => l.netId).filter(Boolean);
      for (const id of logIds) logsById.delete(id);
      send({
        type: 'coins_add',
        delta: paid,
        baseValue,
        logIds,
        reason: `交货 ${logs.length} 根`,
      });
    },
    onSpend(cost, itemName) {
      send({
        type: 'coins_spend',
        cost,
        reqId: spendSeq++,
        itemName,
      });
    },
    onBearRepel(bearIndex, mode) {
      send({ type: 'bear_repel', bearIndex, mode, fromX: s.x, fromY: s.y,
        gasLeft:s.gasLeft||0,repelYaw:s.repelYaw });
    },
    tickClientBears(dt) {
      clientHitCooldown = Math.max(0, clientHitCooldown - dt);
      const alpha = Math.min(1, dt * 12);
      let anyChase = false;
      let nearestDanger = Infinity;
      let maxWindup = 0;

      for (let i = 0; i < s.bears.length; i++) {
        const b = s.bears[i];
        const target = bearTargets[i];
        if (target) {
          const prevX = b.x, prevY = b.y;
          b.x = lerp(b.x, target.x, alpha);
          b.y = lerp(b.y, target.y, alpha);
          b.yaw = lerpAngle(b.yaw || 0, target.yaw, alpha);
          const moved = Math.hypot(b.x - prevX, b.y - prevY);
          b.visible = target.visible;
          b.chasing = target.chasing;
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
          b.denimDuration = target.denimDuration;
          b.denimYaw = target.denimYaw;
          b.launchHeight = lerp(b.launchHeight || 0, target.launchHeight || 0, alpha);
          b.gasFlee = target.gasFlee;
          b.resist = target.resist;
          b.hitFlee = target.hitFlee;
          b.sprint = target.sprint;
          b.tool = target.tool || '';
          b.toolAction = target.toolAction || '';
          b.toolProgress = target.toolProgress || 0;
        }
        if (b.visible && b.chasing) {
          const dist = Math.hypot(b.x - s.x, b.y - s.y);
          if (dist < 28) anyChase = true;
          if (dist < nearestDanger) nearestDanger = dist;
          if (dist < 8) maxWindup = Math.max(maxWindup, b.windup || 0, b.rise || 0);
          // 成员本地受击判定：熊近身攻击且玩家未闪避/无敌
          if (!s.defeat && dist < 1.85 && (b.hit > 0 || b.attack === 'bow') && !s.dodge && clientHitCooldown <= 0 && !s.driving && !s.rideHome) {
            clientHitCooldown = 1.6;
            s.hp = Math.max(0, (s.hp ?? 3) - 1);
            if (s.hp <= 0) {
              sim.caught(b);
            } else {
              sim.say('被护林熊撞到了！', 2);
            }
          }
        }
      }
      s.chase = anyChase;
      s.danger = nearestDanger;
      s.windup = maxWindup;
    },
  };

  function connect({ mode = 'join', room, name, wsUrl }) {
    disconnect();
    return new Promise((resolve, reject) => {
      const url = wsUrl || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
      const socket = new WebSocket(url);
      ws = socket;
      let settled = false;

      socket.addEventListener('open', () => {
        if (socket === ws) send({ type: 'join', mode, room, name });
      });

      socket.addEventListener('message', ev => {
        if (socket !== ws) return;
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
        connected = false;
        sim.setNet(null);
        s.onTreeRegrow = null;
        peers.clear();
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
    connected = false;
    sim.setNet(null);
    s.onTreeRegrow = null;
    peers.clear();
    emitChange();
  }

  function tick(dt) {
    if (!connected) return;
    // 平滑插值所有远程玩家姿态
    const alpha = Math.min(1, dt * 14);
    for (const peer of peers.values()) {
      const c = peer.current, t = peer.target;
      const prevX = c.x, prevY = c.y;
      // Don't animate a respawn through the crowd, or leave an avatar
      // trailing inside the local body when two players move together.
      const body = peer.body ?? t;
      const snap = Math.hypot(c.x-t.x,c.y-t.y)>4 || Math.hypot(c.x-s.x,c.y-s.y)<playerSpacing+.15;
      c.x = lerp(c.x, body.x, snap ? 1 : alpha);
      c.y = lerp(c.y, body.y, snap ? 1 : alpha);
      c.yaw = lerpAngle(c.yaw, t.yaw, alpha);
      c.riderYaw = lerpAngle(c.riderYaw, t.riderYaw ?? t.yaw, alpha);
      c.pitch = lerp(c.pitch, t.pitch || 0, alpha);
      c.air = lerp(c.air, t.air || 0, snap ? 1 : alpha);
      c.vertical = t.vertical ?? 0;
      c.reaction = t.reaction;
      c.rideHome = t.rideHome;
      c.skateSpeed = t.skateSpeed;
      c.speed = dt > 0 ? Math.min(1, Math.hypot(c.x - prevX, c.y - prevY) / (dt * 5)) : 0;
      c.skating = t.skating;
      c.driving = t.driving;
      c.running = t.running;
      c.axe = t.axe;
      c.jeans = t.jeans;
      c.swing = t.swing;
      c.swingTool = t.swingTool;
      c.swingDuration = t.swingDuration;
      c.punchSide = t.punchSide;
      c.snapTime = t.snapTime;
      c.repelSkill = t.repelSkill;
      c.repelTime = t.repelTime;
      c.repelYaw = t.repelYaw;
      c.clampReach = lerp(c.clampReach ?? 2.25,t.clampReach ?? 2.25,alpha);
      c.springReach = lerp(c.springReach ?? 1.45,t.springReach ?? 1.45,alpha);
      c.gasLeft = t.gasLeft || 0;
      c.dodge = t.dodge;
      c.dodgeYaw = t.dodgeYaw;
      c.carryingKind = t.carryingKind;
      c.carryingRadius = t.carryingRadius;
      c.face = t.face || null;
      if (t.truck) {
        if (!c.truck || c.truck.ride !== t.truck.ride) {
          c.truck = { ...t.truck };
        } else {
          c.truck.x = lerp(c.truck.x, t.truck.x, alpha);
          c.truck.y = lerp(c.truck.y, t.truck.y, alpha);
          c.truck.yaw = lerpAngle(c.truck.yaw, t.truck.yaw, alpha);
          c.truck.speed = t.truck.speed;
          c.truck.tailgate = lerp(c.truck.tailgate || 0, t.truck.tailgate || 0, alpha);
          c.truck.bend = lerp(c.truck.bend || 0, t.truck.bend || 0, alpha);
          c.truck.lean = lerp(c.truck.lean || 0, t.truck.lean || 0, alpha);
        }
      } else {
        c.truck = null;
      }
      // Ridden decks follow the interpolated avatar. A parked deck must
      // appear directly in its spot, never glide across the other boards.
      c.skateboard = t.skateboard;
    }

    stateTimer += dt;
    if (stateTimer >= STATE_INTERVAL) {
      stateTimer = 0;
      send({ type: 'state', state: packSelfState() });
    }

    if (isHost && peers.size > 0) {
      worldTimer += dt;
      if (worldTimer >= WORLD_INTERVAL) {
        worldTimer = 0;
        const logs = allLocalLogs().map(log => {
          ensureLogId(log);
          if (log === s.carrying) log.carrierId = playerId;
          return packLog(log);
        });
        const bears = s.bears.map(packBear);
        send({ type: 'world_tick', logs, bears });
      }
    }
  }

  return {
    connect,
    disconnect,
    tick,
    peers,
    getInfo,
    get connected() { return connected; },
    get isHost() { return isHost; },
  };
}
