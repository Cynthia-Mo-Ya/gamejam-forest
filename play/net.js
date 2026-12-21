// Every LAN player consumes the same server world, including the room creator.
import {poseVersion,encodePose,decodePose} from './pose-wire.js';
import {worldVersion,ownerPose,decodeWorld} from './world-wire.js';
import {sameLog,packLog,withinThrowReach,maxLogBatch} from './world-sync.js';
import {nearTable,newTable} from './casino.js';
import {addMark} from './harvest.js';
import {confirmPetWork} from './pet-work.js';
import {peerBody} from './collision.js';
import {maxHp} from './health.js';
import {syncBears} from './bear-sync.js';
import {tickForestTracks} from './forest-sync.js';
import {packSelfState,actionKey,createRoomClock,queuePose,renderPeer} from './player-sync.js';

const STATE_INTERVAL = 0.05;   // 20 Hz 玩家状态同步
const POSE_INTERVAL = 40;     // Full pose every ~2 s, sooner during action bursts.
// About three loaded-truck samples waiting for the network. Leave room
// for actions and ownership updates instead of queuing obsolete transforms.
const backlogBytes = 8192;
const encoder = new TextEncoder();
function byteLength(text) {
  return /[^\x00-\x7f]/.test(text) ? encoder.encode(text).length : text.length;
}

export function createLanNet(sim, onChange = () => {}, onPeerTreeHit) {
  const s = sim.state;
  const physics = sim.physics;
  let ws = null;
  let connected = false;
  let playerId = null;
  let roomCode = '';
  let hostId = null;
  let isHost = false;
  let dayOrigin = 0;
  let myName = '';
  let myColor = 0xffde34;
  let spendSeq = 1;
  let pendingPurchase = null;
  let stateTimer = 0, suspended = false;
  let clock, nextProbe, lastAction, lastPaused, sampleTicks;
  let prevX, prevY, speed = 0;

  // 远程玩家表: id -> { id, name, color, isHost, target, current }
  const peers = new Map();
  // Show seats immediately. Clients promising an initial pose become
  // interactive only when their position and parked deck arrive. Older
  // clients can wait for a room event before sending their first pose.
  const roster = new Map();
  // 全局原木索引: netId -> log object
  const logsById = new Map();
  // Only the owner's solver has their moving truck.
  const attached = new Map();
  let logBatch = false, compactWorld = false, refreshIn = 0;
  function attachment(log) {
    if (s.cargo.includes(log)) return 'cargo';
    return 'near';
  }

  function syncAttachments(now, congested) {
    const full = refreshIn === 0;
    refreshIn = full ? POSE_INTERVAL - 1 : refreshIn - 1;
    const logs = [];
    for (const [log, entry] of attached) {
      if (log === s.carrying) { attached.delete(log); continue; }
      const load = attachment(log);
      if (load !== 'cargo' && !s.drops.includes(log)) {
        // Keep live bodies indexed so the next world update reuses them.
        if (!physics.getLogBody(log)) logsById.delete(log.netId);
        send({type:'log_recover',logId:log.netId});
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
      if (!full && prev?.load === load && prev.loose === loose && (congested || sameLog(log, prev))) continue;
      const pose = entry.last = packLog(log);
      pose.load = load;
      pose.loose = loose;
      // Absolute transforms let the room apply each item independently.
      const {netId:logId,x,y,height,rotation} = pose;
      logs.push(compactWorld?ownerPose(pose):{logId,x,y,height,rotation,load,loose});
      if (logs.length === maxLogBatch) {
        send({type:'log_batch',logs,wire:compactWorld?worldVersion:undefined});
        logs.length = 0;
      }
    }
    if (logs.length) send({type:'log_batch',logs,wire:compactWorld?worldVersion:undefined});
  }
  const seen = new Set();
  const traffic = { sent: 0, received: 0, enabled: false };
  let lastFace;
  let poseBaseline, poseFullIn, compactPose;
  const bears = syncBears(sim);

  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const text = JSON.stringify(msg);
      ws.send(text);
      if (traffic.enabled) traffic.sent += byteLength(text);
    }
  }

  function emitChange() {
    onChange(getInfo());
  }

  function getInfo() {
    return {
      connected, serverWorld:connected,
      playerId,
      room: roomCode,
      hostId,
      isHost,
      name: myName,
      color: myColor,
      coins: s.coins,
      players: [
        ...(connected ? [{ id: playerId, name: myName, color: myColor, isHost, self: true }] : []),
        ...[...roster.values()].map(p => ({ id: p.id, name: p.name, color: p.color, isHost: p.isHost, self: false })),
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
      boardSlot: info.boardSlot,
      truckSlot: info.truckSlot,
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

  function registerPeer(info) {
    const peer=createPeerEntry(info);
    roster.set(info.id,peer);
    if(info.state||!info.awaitingPose)peers.set(info.id,peer);
  }

  function sendPose(action = actionKey(s)) {
    lastAction = action;
    const state = packSelfState(s, speed, suspended);
    lastPaused = state.paused;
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
      const msg = { type: full ? 'state' : 'state_delta', at, state: fields };
      send(compactPose ? encodePose(msg) : msg);
      return;
    }
    // The face editor replaces the configuration on confirmation.
    if (state.face === lastFace) state.face = undefined;
    else lastFace = state.face;
    send({ type: 'state', at, state });
  }

  function probeClock(now) {
    send({ type: 'clock', sent: now });
    nextProbe = now + 3000;
  }

  function leaveRoom() {
    if (connected) {
      bears.leave();
      // The room sends the barrier's owner but not the bear's drag plan.
      // Mirror bearTactics.cancel so local AI can clear it once the road is safe.
      for (const barrier of s.bearBarriers) {
        if (barrier.owner == null) continue;
        barrier.owner = null;
        barrier.ttl = 9;
      }
      Object.assign(s.roulette,newTable());
      // The last snapshot may be airborne. Let it fall locally once its
      // original authority is gone, without awarding a second impact.
      for (const log of s.drops) {
        if (log.carrierId) physics.setLogPose(log, {x:log.x, y:log.y, carrierId:null, height:sim.ground(log.x,log.y)+1}, false);
        else physics.setLogPose(log, {}, false);
      }
    }
    connected = isHost = false;
    playerId = hostId = null;
    roomCode = myName = '';
    myColor = 0xffde34;
    logsById.clear();
    pendingPurchase = null;
    attached.clear();
    sim.setNet(null);
    peers.clear();
    roster.clear();
  }

  function applyWorldSnapshot(msg) {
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
    applyWorldTick(msg, true);
  }

  function applyWorldTick(msg, snapshot = false) {
    if (msg.bridge) Object.assign(s.treeBridge, msg.bridge);
    const delta = msg.type === 'world_delta';
    if (!delta) seen.clear();
    for (const spec of msg.logs || []) {
      if (!spec.netId) continue;
      if (!delta) seen.add(spec.netId);
      let log = logsById.get(spec.netId);
      // A delayed acknowledgment of our pickup must not pull the predicted
      // throw back underground before the server processes its release.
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
    if (!delta) for (const [id, log] of logsById) {
      if (seen.has(id)) continue;
      if (log === s.carrying || s.cargo.includes(log)) continue;
      physics.removeLog(log);
      logsById.delete(id);
    }
    if (Array.isArray(msg.bears)) msg.bears.forEach((b, i) => bears.receive(b, i, snapshot));
    if (msg.wheel) sim.receiveWheel(msg.wheel,logsById,snapshot);
    if (msg.forest) sim.receiveForest(msg.forest,snapshot);
  }

  function changeTrucks(msg) {
    let revision = msg.revision;
    for (const {id, slot, truck, cargo, revision: next} of msg.changes || []) {
      if (id === playerId) {
        hooks.truckSlot = slot;
        revision = next;
        for (const log of s.cargo) attached.delete(log);
        const load = cargo.map(pose => {
          let log = logsById.get(pose.netId);
          if (!log) {
            log = physics.spawnRemoteLog(pose);
            logsById.set(pose.netId, log);
          }
          attached.set(log, {until:performance.now()+2000});
          return {log, pose};
        });
        physics.changeTruck(truck, load);
      } else {
        const peer = peers.get(id);
        if (!peer) continue;
        peer.truckSlot = slot;
        const driving = id === msg.driverId;
        const patch = {truck, driving, loaded:driving && cargo.length > 0, strap:null};
        if (driving) Object.assign(patch, {x:truck.x, y:truck.y, yaw:truck.yaw});
        peer.target = {...peer.target, ...patch};
        Object.assign(peer.current, patch);
        peer.body = peer.target;
        peer.frames.length = 0;
      }
    }
    for (const {id, driverId} of msg.seats || []) {
      if (id === playerId) {
        s.passenger = driverId;
        sim.syncPassenger();
      } else {
        const peer = peers.get(id);
        if (!peer) continue;
        peer.target = {...peer.target, passenger:driverId};
        peer.current.passenger = driverId;
        peer.body = peer.target;
        peer.frames.length = 0;
      }
    }
    if (msg.driverId === playerId) sim.confirmDriver();
    if (revision) {
      send({type:'truck_ack', revision});
      poseFullIn = 0;
      sendPose();
    }
  }

  function handleServerMessage(msg, initialWorld) {
    switch (msg.type) {
      case 'clock':
        clock?.observe(msg.sent, performance.now(), msg.serverTime);
        break;
      case 'welcome': {
        poseBaseline = msg.poseDelta === true ? Object.create(null) : null;
        compactPose = poseBaseline && msg.poseVersion === poseVersion;
        poseFullIn = 0;
        lastFace = undefined;
        const now = performance.now();
        clock = createRoomClock(msg.serverTime, now);
        // Opening the face studio blocks the main thread. Start probing on the
        // first game tick so loading time isn't mistaken for network latency.
        nextProbe = now;
        connected = true;
        suspended = false;
        stateTimer = speed = 0;
        sampleTicks = 0;
        playerId = msg.playerId;
        roomCode = msg.room;
        hostId = msg.hostId;
        isHost = !!msg.isHost;
        dayOrigin = Number.isFinite(msg.dayOrigin) ? msg.dayOrigin : 0;
        s.dayTime = (clock.now(now) - dayOrigin) / 1000;
        logBatch = msg.logBatch === true;
        compactWorld = msg.worldVersion === worldVersion;
        refreshIn = 0;
        physics.reset();
        Object.assign(s.roulette,newTable());
        s.roulette.unavailable = !msg.roomWheel;
        logsById.clear();
        attached.clear();
        for (const b of s.bears) b.heartDamage = b.heartStage = b.heartTime = 0;
        myName = msg.name;
        myColor = msg.color;
        if (!s.characterFace) s.characterColor = myColor;
        if (typeof msg.coins === 'number') s.coins = msg.coins;
        s.bestOrder = msg.bestOrder ?? 0;
        peers.clear();
        roster.clear();
        for (const p of msg.players || []) {
          if (p.id !== playerId) registerPeer(p);
        }
        hooks.sharedTrucks = msg.sharedTrucks === true;
        hooks.truckSlot = playerId;
        hooks.boardSlot = msg.boardSlot;
        hooks.freeBoards = msg.freeBoards === true;
        sim.setNet(hooks);
        if(initialWorld)applyWorldSnapshot(initialWorld);
        prevX = s.x;
        prevY = s.y;
        sendPose();
        sim.say(isHost ? `已创建房间 ${roomCode}（你是房主）` : `已加入房间 ${roomCode}`, 3);
        emitChange();
        break;
      }
      case 'player_join': {
        const p = msg.player;
        if (!p || p.id === playerId) return;
        registerPeer(p);
        sim.say(`${p.name} 加入了林场`, 2.4);
        emitChange();
        break;
      }
      case 'player_leave': {
        const p = roster.get(msg.playerId);
        if (s.passenger === msg.playerId) sim.setPassenger(null);
        peers.delete(msg.playerId);
        roster.delete(msg.playerId);
        if (p) sim.say(`${p.name} 离开了林场`, 2.2);
        emitChange();
        break;
      }
      case 'host_change': {
        hostId = msg.hostId;
        isHost = hostId === playerId;
        for (const p of roster.values()) p.isHost = p.id === hostId;
        sim.say(isHost ? '你成为了新房主' : msg.hostName + ' 成为了新房主', 2.4);
        emitChange();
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
        const peer = roster.get(msg.id);
        if (!peer || !msg.state) return;
        const previous = peer.lastSeen == null ? null : peer.target;
        if (!previous && msg.type === 'player_state_delta') return;
        const now = performance.now();
        const target = { ...peer.target, ...msg.state };
        const received = clock.now(now);
        const at = msg.at ?? received;
        if (!queuePose(peer, at, target, received)) return;
        if(!previous)peers.set(msg.id,peer);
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
      case 'truck_slot':
        if (msg.id === playerId) hooks.truckSlot = msg.slot;
        else if (peers.has(msg.id)) peers.get(msg.id).truckSlot = msg.slot;
        break;
      case 'truck_change':
        changeTrucks(msg);
        break;
      case 'truck_denied':
        s.seatPending = false;
        sim.say('车辆已被开走或不在附近', 1.5);
        break;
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
        if (msg.by !== playerId && peers.has(msg.by) &&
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
        if (s.driving && s.bears[msg.index]) {
          s.strikeCargo(s.bears[msg.index],msg.kind);
          if (msg.kind === 'ram') {s.truck.speed *= .57;s.ramShake = .5;}
        }
        break;
      case 'tree_state': {
        const tree = s.trees[msg.index];
        if (!tree || tree.protected) return;
        const source = peers.get(msg.by);
        const damage = msg.hits - tree.hits;
        const contact = source && !tree.cut && damage > 0;
        if (msg.clearMarks) tree.marks.length = 0;
        addMark(tree, msg.mark, damage);
        tree.hits = msg.hits;
        if (msg.cut && !tree.cut) {
          physics.markTreeCut(tree);
        }
        confirmPetWork(s, tree, msg.by === playerId && msg.pet ? damage : 0);
        sim.treeHealth(tree, msg.by === playerId && !msg.pet);
        if (contact) onPeerTreeHit?.(s, tree, source, msg.pet);
        if (msg.log && msg.log.netId && !logsById.has(msg.log.netId)) {
          const log = physics.spawnRemoteLog({ ...msg.log, kinematic: true }, tree);
          logsById.set(msg.log.netId, log);
        }
        break;
      }
      case 'tree_regrow': {
        const tree = s.trees[msg.index];
        if (tree) physics.regrowTree(tree);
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
      case 'wheel_state':
        sim.receiveWheel(msg.wheel,logsById,false);
        if (msg.reason) sim.say(msg.reason);
        break;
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
      case 'team_coins': {
        if (Number.isSafeInteger(msg.trips)) s.trips=msg.trips;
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
    isClient: true,
    sendState() {
      // The stop pose can immediately return a borrowed load to its owner.
      if (attached.size && !s.driving) syncAttachments(performance.now(), false);
      sendPose();
    },
    requestTruck(peer) {
      sendPose();
      if (attached.size) syncAttachments(performance.now(), false);
      send({type:'truck_request', slot:peer?.truckSlot ?? hooks.truckSlot, ride:(peer?.target ?? s).truck.ride});
    },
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
    onTreeHit(index, mark, pet, loud) {
      sendPose();
      send({ type: 'tree_hit', index, mark, pet, loud });
    },
    onSnapTrees(indices) {
      sendPose();
      send({ type: 'snap_trees', indices });
    },
    onLogPick(log) {
      sendPose();
      const id = log.netId;
      if (!id) return;
      logsById.set(id, log);
      attached.delete(log);
      log.carrierId = playerId;
      send({ type: 'log_pick', logId: id });
    },
    onLogDrop(log, throwSpec) {
      const id = log.netId;
      if (!id) return;
      logsById.set(id, log);
      log.carrierId = null;
      // A grip snagged far behind the player can still be released normally.
      if (throwSpec && !withinThrowReach(s, log, sim.ground)) throwSpec = undefined;
      const rug = !throwSpec && nearTable(sim.layout.nodes?.Z,log);
      if (throwSpec || rug) sendPose();
      const load = attachment(log);
      const local = !throwSpec && !rug && (load !== 'near' ||
        !!s.truck && Math.hypot(log.x-s.truck.x,log.y-s.truck.y)<9);
      const body = rug && physics.getLogBody(log);
      if (local) attached.set(log, {until:performance.now()+2000});
      else attached.delete(log);
      send({
        type: 'log_drop', local,
        motion: body ? [...body.velocity.toArray(),...body.angularVelocity.toArray()] : undefined,
        ...(local && logBatch ? {load,loose:load==='cargo' && !!log.loose} : {}),
        logId: id,
        throwSpec,
        x: log.x,
        y: log.y,
        height: log.height,
        rotation: log.rotation,
      });
    },
    onWheel(bet,stakes) {
      sendPose();
      send({type:stakes?'wheel_spin':'wheel_choose',bet,logIds:stakes?.map(log=>log.netId)});
    },
    onForestBell() {
      sendPose();
      send({type:'forest_bell'});
    },
    onSell(logs) {
      const logIds = logs.map(l => l.netId).filter(Boolean);
      for (const log of logs) attached.delete(log);
      for (const id of logIds) logsById.delete(id);
      send({
        type: 'coins_add',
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
      sendPose();
      send({ type: 'bear_repel', bearIndex, mode });
    },
    tickClientBears: bears.tick,
  };

  function connect({ mode = 'join', room, name, wsUrl, poseDelta = true, logBatch = true, compact = true }) {
    disconnect();
    return new Promise((resolve, reject) => {
      const url = wsUrl || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
      const socket = new WebSocket(url);
      ws = socket;
      let settled = false;
      let welcome;

      socket.addEventListener('open', () => {
        if (socket === ws) send({ type: 'join', mode, room, name, poseDelta, logBatch, roomWheel:true, eagerPose:true, sharedTrucks:true,
          poseBatch:compact && poseDelta,
          poseVersion:compact && poseDelta ? poseVersion : undefined,
          worldVersion:compact ? worldVersion : undefined });
      });

      socket.addEventListener('message', ev => {
        if (socket !== ws) return;
        if (traffic.enabled) traffic.received += byteLength(ev.data);
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (Array.isArray(msg)) {
          if (!settled || !compactPose) return;
          if (Array.isArray(msg[0])) {
            for (const row of msg) {
              const pose = Array.isArray(row) && decodePose(row, true);
              if (pose) handleServerMessage(pose);
            }
            return;
          }
          msg = decodePose(msg, true);
        } else if (msg?.wire !== undefined && (msg.type === 'world_tick' || msg.type === 'world_delta')) {
          if (!settled || !compactWorld) return;
          msg = decodeWorld(msg);
        }
        if (!msg) return;
        if (!settled && (msg.type === 'room_error' || (msg.type === 'welcome' && !msg.serverWorld))) {
          settled = true;
          socket.close();
          reject(new Error(msg.message || '请更新联机服务后再加入房间。'));
          return;
        }
        // The two ordered WebSocket messages can arrive in different
        // tasks. Publish the connection only once peers, trees and logs
        // agree. Older servers still complete admission on welcome alone.
        if(!settled&&msg.type==='welcome'&&msg.snapshotFollows===true){
          welcome=msg;
          return;
        }
        if(welcome){
          if(msg.type!=='world_snapshot')return;
          const snapshot=msg;
          msg=welcome;
          welcome=null;
          handleServerMessage(msg,snapshot);
        }else handleServerMessage(msg);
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

  function tick(dt, paused = false, frameDt = dt) {
    if (!connected) return;
    suspended = paused;
    const now = performance.now();
    if (now >= nextProbe) probeClock(now);
    const roomTime = clock.now(now);
    // This continues while the local simulation is paused, so opening a menu
    // never makes a player fall behind the room's day/night cycle.
    s.dayTime = (roomTime - dayOrigin) / 1000;
    s.bellTime = Math.max(0,s.bellTime-dt);
    tickForestTracks(s,dt);
    for (const peer of peers.values()) {
      if (peer.frames.length) peer.current = renderPeer(peer, s, roomTime, frameDt);
    }
    if (s.passenger) sim.syncPassenger();
    // The helper and the body must use the exact same sampled impact time.
    attachRescue(s.rescue);
    for (const {current} of peers.values()) attachRescue(current.rescue);

    // A display-only frame must not consume local movement or send a pose.
    if (dt === 0 && frameDt > 0) return;
    const distance = Math.hypot(s.x-prevX, s.y-prevY);
    speed = dt > 0 && distance <= dt*12+.01 ? Math.min(1, distance/(dt*5)) : 0;
    prevX = s.x;
    prevY = s.y;
    stateTimer += dt;
    const due = Math.floor((stateTimer + 1e-9) / STATE_INTERVAL);
    let congested = false;
    if (due) {
      stateTimer = Math.max(0, stateTimer - due * STATE_INTERVAL);
      // Count 20 Hz slots rather than checking wall time on slot boundaries.
      // A frame arriving 1 ms early must not cost another 50 ms of movement.
      sampleTicks += due;
      const queued = ws.bufferedAmount;
      const every = queued >= 4*backlogBytes ? 4 : queued >= backlogBytes ? 2 : 1;
      congested = sampleTicks < every;
    }
    // Coalesce only periodic samples. Do not advance a delta baseline
    // until its frame has been sent. Keep the two-second refresh cadence
    // and resume from the last sent pose as soon as the queue drains.
    const sample = due && (!congested || poseBaseline && poseFullIn === 0);
    if (sample) sampleTicks = 0;
    const action = actionKey(s);
    if (sample || action !== lastAction || lastPaused !== (paused || !!s.mapPaused)) sendPose(action);
    else if (congested && poseBaseline) poseFullIn--;
    if (due && attached.size) syncAttachments(now, congested);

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
      if (connected) send({type:'dev_change', action, value, index});
    },
    tick,
    traffic,
    peers,
    getInfo,
    get connected() { return connected; },
    get isHost() { return isHost; },
  };
}
