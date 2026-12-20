#!/usr/bin/env node
import http from 'node:http';
import https from 'node:https';
import {getLanAddresses, serverOptions} from './lan-tls.mjs';
import {createRoomWorld} from './room-world.mjs';
import {staticFiles} from './static-files.mjs';
import {saveSceneBackup} from './scene-backups.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { canBeHit, playerImpact } from '../play/player-combat.js';
import { canRescue, rescueDuration, rescueWindow } from '../play/rescue.js';
import { canBoardPassenger, passengerStopped } from '../play/passenger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const PALETTE = [
  0xffde34, // 暖黄
  0x58c4ff, // 天蓝
  0xff7b66, // 珊瑚红
  0x6ce39a, // 薄荷绿
  0xc98bff, // 丁香紫
  0xffa94d, // 橙金
  0xf272b6, // 樱花粉
  0x72e8e0, // 碧青
];

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD = 2 * 1024 * 1024;

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

class WsClient {
  constructor(socket, id) {
    this.socket = socket;
    this.id = id;
    this.closed = false;
    this.alive = true;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragOpcode = 0;
    this.room = null;
    this.name = '伐木工';
    this.color = PALETTE[0];
    this.lastState = null;
    this.driver = null;
    this.rider = null;
  }

  send(obj, frame) {
    if (this.closed || this.socket.destroyed) return frame;
    try {
      frame ??= encodeWsFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
      this.socket.write(frame);
    } catch {
      this.close();
    }
    return frame;
  }

  ping() {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(encodeWsFrame(0x9, Buffer.alloc(0)));
    } catch {
      this.close();
    }
  }

  pong(payload = Buffer.alloc(0)) {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(encodeWsFrame(0xa, payload));
    } catch {
      this.close();
    }
  }

  close(code = 1000) {
    if (this.closed) return;
    this.closed = true;
    try {
      const buf = Buffer.allocUnsafe(2);
      buf.writeUInt16BE(code, 0);
      this.socket.end(encodeWsFrame(0x8, buf));
    } catch {
      this.socket.destroy();
    }
  }

  feed(chunk, onMessage, onClose) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        const bigLen = this.buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_PAYLOAD)) {
          this.close(1009);
          onClose();
          return;
        }
        len = Number(bigLen);
        offset = 10;
      }

      if (len > MAX_PAYLOAD) {
        this.close(1009);
        onClose();
        return;
      }

      const maskBytes = masked ? 4 : 0;
      if (this.buffer.length < offset + maskBytes + len) return;

      let payload = this.buffer.subarray(offset + maskBytes, offset + maskBytes + len);
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) unmasked[i] = payload[i] ^ mask[i & 3];
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      this.buffer = this.buffer.subarray(offset + maskBytes + len);

      if (opcode === 0x8) {
        this.close(1000);
        onClose();
        return;
      }
      if (opcode === 0x9) {
        this.pong(payload);
        continue;
      }
      if (opcode === 0xa) {
        this.alive = true;
        continue;
      }

      if (opcode === 0x0) {
        this.fragments.push(payload);
        if (fin) {
          const full = Buffer.concat(this.fragments);
          const op = this.fragOpcode;
          this.fragments = [];
          this.fragOpcode = 0;
          if (op === 0x1) onMessage(full.toString('utf8'));
        }
      } else if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          if (opcode === 0x1) onMessage(payload.toString('utf8'));
        } else {
          this.fragOpcode = opcode;
          this.fragments = [payload];
        }
      }
    }
  }
}

export async function startLanServer({
  port = 8173, host = '0.0.0.0', rootDir = DEFAULT_ROOT, quiet = false, development = false, serveBuild,
  tls, httpsPort = 8443,
  clientDir = rootDir === DEFAULT_ROOT ? path.join(DEFAULT_ROOT, '.work/lan') : null,
} = {}) {
  // macOS and Windows can allow a wildcard listener alongside a loopback
  // lobby on the same port. Keep local and LAN players in the same world.
  if (port && (host === '0.0.0.0' || host === '127.0.0.1')) {
    const lobby = await existingLobby(port);
    if (lobby) throw Object.assign(new Error(`端口 ${port} 已有豆豆谷服务`), { code: 'EADDRINUSE', port, lobby });
  }
  const serve = staticFiles(rootDir,{clientDir,development,quiet});
  const rooms = new Map();
  const clients = new Set();
  let nextClientId = 1;

  function cleanLabel(value) {
    if (typeof value !== 'string') return '';
    const label = value.trim().normalize('NFC');
    return label.length <= 16 && !/[\p{Cc}\p{Cf}]/u.test(label) ? label : '';
  }

  function pickColor(room) {
    const used = new Set([...room.players.values()].map(c => c.color));
    for (const color of PALETTE) {
      if (!used.has(color)) return color;
    }
    return PALETTE[room.colorCursor++ % PALETTE.length];
  }

  function broadcast(room, msg, excludeId = null, posePatch) {
    // Encode once per format, even in rooms with older clients.
    let frame, patchFrame;
    for (const peer of room.players.values()) {
      if (peer.id === excludeId) continue;
      if (posePatch && peer.poseDelta) patchFrame = peer.send(posePatch, patchFrame);
      else frame = peer.send(msg, frame);
    }
  }

  // Both ends of the seat change together. Update the cached state too,
  // so a late join sees the same occupant even before the next 20 Hz tick.
  function setPassenger(rider, driver) {
    if (rider.driver) rider.driver.rider = null;
    rider.driver = driver;
    if (driver) driver.rider = rider;
    const driverId = driver?.id ?? null;
    rider.lastState.passenger = driverId;
    broadcast(rider.room, { type: 'passenger_change', id: rider.id, driverId });
  }

  function leaveRoom(client) {
    const room = client.room;
    if (!room) return;
    if (client.driver) setPassenger(client, null);
    if (client.rider) setPassenger(client.rider, null);
    room.players.delete(client.id);
    room.world?.leave(client);
    client.room = null;
    if (room.players.size === 0) {
      room.world?.dispose();
      rooms.delete(room.code.toUpperCase());
      return;
    }
    broadcast(room, { type: 'player_leave', playerId: client.id, name: client.name });
    if (room.hostId === client.id) {
      const nextHost = room.players.values().next().value;
      room.hostId = nextHost.id;
      broadcast(room, { type: 'host_change', hostId: nextHost.id, hostName: nextHost.name });
    }
  }

  function handleMessage(client, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'join') {
      const fail = message => client.send({ type: 'room_error', message });
      const code = cleanLabel(msg.room);
      // Older clients send only the room code. They may join an existing
      // room, but only an explicit create request can open a new one.
      const legacy = msg.mode === undefined;
      const name = cleanLabel(msg.name) || (legacy ? '伐木工' + client.id : '');
      if (!name) return fail('请填写游戏昵称，最多 16 个字符。');
      if (!code) return fail('请填写房间名，最多 16 个字符。');
      if (client.room) return fail('请先退出当前房间。');
      const key = code.toUpperCase();
      let room = rooms.get(key);
      // Check and reserve in one turn. The room list can change after selection.
      if (msg.mode === 'create') {
        if (room) return fail('房间名已被使用，请换个名字。');
        room = {
          code,
          hostId: client.id,
          // One monotonic origin keeps every client in the same part of the
          // day, including late joins and host migration.
          dayOrigin: performance.now(),
          players: new Map(),
          coins: 0,
          bestOrder: 0,
          colorCursor: 0,
          createdAt: Date.now(),
        };
        if (msg.serverWorld === true) {
          room.world = createRoomWorld(room.players, packet => broadcast(room, packet));
        }
        rooms.set(key, room);
      } else if (!legacy && msg.mode !== 'join') {
        return fail('请刷新页面后重新进入多人游戏。');
      } else if (!room) {
        return fail('房间已关闭，请重新选择。');
      }
      if (room.world && !msg.serverWorld) return fail('请刷新游戏页面后加入服务器房间。');
      client.room = room;
      client.deltaSync = msg.deltaSync === true;
      client.poseDelta = msg.poseDelta === true;
      client.logBatch = !!room.world && msg.logBatch === true;
      // Keep parking independent of host migration, colours and connection IDs.
      const occupied = new Set([...room.players.values()].map(p => p.boardSlot));
      client.boardSlot = 0;
      while (occupied.has(client.boardSlot)) client.boardSlot++;
      client.lastState = null;
      client.face = null;
      client.sampleAt = 0;
      client.lastImpact = 0;
      client.rescuer = null;
      client.rescuing = null;
      client.color = pickColor(room);
      client.name = name;
      room.players.set(client.id, client);

      const players = [...room.players.values()].map(p => ({
        id: p.id,
        deltaSync: p.deltaSync,
        boardSlot: p.boardSlot,
        name: p.name,
        color: p.color,
        isHost: p.id === room.hostId,
        state: p.lastState && { ...p.lastState, face: p.face },
        at: p.sampleAt,
      }));

      client.send({
        type: 'welcome',
        freeBoards: true,
        deltaSync: true,
        poseDelta: client.poseDelta,
        logBatch: client.logBatch,
        serverWorld: !!room.world,
        serverTime: performance.now(),
        playerId: client.id,
        boardSlot: client.boardSlot,
        room: room.code,
        hostId: room.hostId,
        isHost: client.id === room.hostId,
        dayOrigin: room.dayOrigin,
        color: client.color,
        name: client.name,
        coins: room.coins,
        bestOrder: room.bestOrder,
        players,
      });

      broadcast(room, {
        type: 'player_join',
        player: {
          id: client.id,
          deltaSync: client.deltaSync,
          boardSlot: client.boardSlot,
          name: client.name,
          color: client.color,
          isHost: client.id === room.hostId,
        },
      }, client.id);

      if (room.world) room.world.snapshot(client);
      else if (client.id !== room.hostId) {
        const hostClient = room.players.get(room.hostId);
        hostClient?.send({ type: 'sync_request', targetId: client.id });
      }
      return;
    }

    const room = client.room;
    if (!room) return;
    if (room.world && room.world.handle(client, msg)) return;
    const isHost = !room.world && room.hostId === client.id;
    const hostClient = room.players.get(room.hostId);

    switch (msg.type) {
      case 'dev_change': {
        if (!development || !room.world) return;
        if (msg.action === 'coins' && Number.isInteger(msg.value) && msg.value >= 0 && msg.value <= 999999) {
          room.coins = msg.value;
          broadcast(room, { type: 'team_coins', coins: room.coins, byName: client.name, dev: true });
        } else if (msg.action === 'tree') {
          room.world.setHealth(msg.index, msg.value);
        } else if (msg.action === 'cooldown') {
          client.snapReady = 0;
        }
        break;
      }
      case 'clock': {
        client.send({ type: 'clock', sent: msg.sent, serverTime: performance.now() });
        break;
      }
      case 'board_request': {
        const rider = client.lastState;
        const owner = [...room.players.values()].find(p =>
          msg.starter && p.lastState?.skateboard?.starter === msg.starter &&
          !p.lastState.skating && !p.lastState.rideHome);
        const spot = owner?.lastState.skateboard;
        // Poses are rounded to millimetres on the wire.
        const inReach = rider && spot && Math.hypot(rider.x - spot.x, rider.y - spot.y) <= 2.401;
        if (!inReach || !rider.skateboard?.starter || rider.skating || rider.driving || client.driver ||
            rider.defeat || rider.rideHome || rider.reaction || rider.air || rider.onBed) {
          client.send({ type: 'board_taken' });
          break;
        }
        // Exchange the two parked positions, leaving player/respawn slots alone.
        // Removing the starter id commits this choice before the next request.
        const spare = rider.skateboard;
        rider.skateboard = { x: spot.x, y: spot.y, yaw: spot.yaw };
        const boards = [{ id: client.id, board: rider.skateboard }];
        if (owner !== client) {
          owner.lastState.skateboard = spare;
          boards.push({ id: owner.id, board: spare });
        }
        broadcast(room, { type: 'board_choice', boards });
        break;
      }
      case 'passenger_request': {
        const driver = room.players.get(msg.driverId);
        const now = Date.now();
        if (msg.driverId === null) {
          // Emergency return must work in transit, and a suspended driver
          // may never send a stopped frame.
          if (client.driver && (msg.reset === true || now - client.driver.lastUpdate > 1000 ||
              passengerStopped(client.driver.lastState.truck))) {
            setPassenger(client, null);
            return;
          }
        } else if (driver && driver !== client && !driver.rider && !driver.driver &&
            !client.driver && !client.rider && client.lastState && driver.lastState &&
            now - client.lastUpdate <= 1000 && now - driver.lastUpdate <= 1000 &&
            canBoardPassenger(client.lastState, driver.lastState)) {
          setPassenger(client, driver);
          return;
        }
        client.send({ type: 'passenger_denied' });
        break;
      }
      case 'state_delta':
      case 'state': {
        const delta = msg.type === 'state_delta';
        const fields = msg.state;
        if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return;
        // The first full pose defines all fields, including nullable ones.
        // Restore the whole pose before applying any gameplay checks.
        if (delta && (!client.poseDelta || !client.lastState ||
            Object.keys(fields).some(key => !Object.hasOwn(client.lastState, key)))) return;
        // Initial decks stay where the server last assigned them. A full pose
        // already in transit when a swap happened can still name the old deck.
        if (fields.skateboard?.starter) {
          if (client.lastState) fields.skateboard = client.lastState.skateboard;
          else fields.skateboard.starter = client.id;
        }
        // Older clients also merge face changes. Don't resend a cached face
        // with every expanded pose. The welcome snapshot uses client.face.
        const payload = delta ? { ...client.lastState, face:undefined, ...fields } : fields;
        // Preserve the capture interval across bursts, but bound clock errors
        // and keep the stream ordered even during a clock correction.
        const now = performance.now();
        const at = Number.isFinite(msg.at) ? Math.min(now, Math.max(now - 200, msg.at)) : now;
        client.sampleAt = Math.max(client.sampleAt, at);
        // The seat stays with the parked vehicle when its owner steps out.
        if (client.rider && (payload.truck?.ride !== client.lastState.truck.ride ||
            payload.hp === 0 || payload.rideHome || payload.defeat)) setPassenger(client.rider, null);
        if (client.driver && (payload.driving || payload.skating || payload.rideHome || payload.defeat ||
            payload.rescue || payload.hp === 0 || payload.carryingKind || payload.reaction)) setPassenger(client, null);
        payload.passenger = client.driver?.id ?? null;
        // Seat changes are broadcast separately. A patch cannot override them.
        if (delta && fields.passenger !== undefined) fields.passenger = payload.passenger;
        if (payload.defeat?.id !== client.lastState?.defeat?.id) {
          client.fellAt = Date.now();
          client.rescuer = null;
        }
        const r = payload.rescue;
        if (r?.elapsed === 0) {
          const victim = room.players.get(r.targetId)?.lastState;
          client.rescuing = victim?.defeat?.id === r.defeatId && canRescue(payload, victim) ? r : null;
        } else if (!r || r.targetId !== client.rescuing?.targetId || r.defeatId !== client.rescuing?.defeatId) {
          client.rescuing = null;
        }
        // Late joiners need the full face even between appearance changes.
        if (payload.face !== undefined) client.face = payload.face;
        client.lastState = payload;
        client.lastUpdate = Date.now();
        const sample = { type: 'player_state', id: client.id, at: client.sampleAt, state: payload };
        broadcast(room, sample, client.id, delta ?
          { type: 'player_state_delta', id: client.id, at: client.sampleAt, state: fields } : undefined);
        break;
      }
      case 'player_rescue': {
        const target = room.players.get(msg.targetId);
        const now = Date.now();
        // Check both ends of the sit animation and allow only one result
        // for this fall, even if two helpers pressed the key together.
        if (!target || target === client || target.rescuer || !client.rescuing ||
            client.rescuing.targetId !== target.id || client.rescuing.defeatId !== msg.defeatId ||
            client.lastState.rescue?.elapsed !== rescueDuration || target.lastState?.defeat?.id !== msg.defeatId ||
            now - target.fellAt >= rescueWindow * 1000 || now - client.lastUpdate > 1000 ||
            now - target.lastUpdate > 1000 || !canRescue(client.lastState, target.lastState)) return;
        target.rescuer = client.id;
        target.send({ type: 'player_rescue', by: client.id, defeatId: msg.defeatId });
        break;
      }
      case 'rescued': {
        if (client.rescuer && client.rescuer === msg.by) {
          if (msg.ok) room.players.get(msg.by)?.send({ type: 'rescued', id: client.id });
          else client.rescuer = null;
        }
        break;
      }
      case 'player_hit': {
        const target = room.players.get(msg.targetId);
        const now = Date.now();
        if (!target || target === client || now - target.lastImpact < 200 ||
            now - client.lastUpdate > 1000 || now - target.lastUpdate > 1000) return;
        const impact = playerImpact(client.lastState, target.lastState, msg.action, .35);
        if (!impact) return;
        target.lastImpact = now;
        target.send({ type: 'player_hit', by: client.id, action: msg.action, impact, at: client.sampleAt });
        break;
      }
      case 'log_hit': {
        // The host owns the projectile, even when another player threw it.
        // Only its collision result may request a stun. No client-supplied
        // reaction duration, damage or impulse crosses this boundary.
        if (!isHost || !Number.isFinite(msg.yaw)) return;
        const target = room.players.get(msg.targetId), by = room.players.get(msg.throwerId);
        const now = Date.now();
        if (!target || !by || target === by || target === client ||
            now - target.lastImpact < 200 || now - target.lastUpdate > 1000 ||
            !target.lastState || !canBeHit(target.lastState)) return;
        target.lastImpact = now;
        target.send({ type: 'log_hit', by: by.id, yaw: msg.yaw });
        break;
      }
      case 'world_snapshot': {
        if (!isHost) return;
        const target = room.players.get(msg.targetId);
        if (target) {
          target.send({
            type: 'world_snapshot',
            trees: msg.trees || [],
            logs: msg.logs || [],
            bears: msg.bears || [],
            coins: room.coins,
            bestOrder: room.bestOrder,
          });
        }
        break;
      }
      case 'world_delta':
      case 'world_tick': {
        if (!isHost) return;
        broadcast(room, {
          type: msg.type,
          removed: Array.isArray(msg.removed) ? msg.removed : undefined,
          logs: msg.logs || [],
          bears: msg.bears || [],
        }, client.id);
        break;
      }
      case 'tree_hit': {
        if (isHost) {
          broadcast(room, { type: 'tree_state', ...msg, by: client.id }, client.id);
        } else {
          hostClient?.send({ type: 'tree_hit', ...msg, by: client.id, byName: client.name });
        }
        break;
      }
      case 'tree_state': {
        if (!isHost) return;
        broadcast(room, { ...msg, type: 'tree_state' }, client.id);
        break;
      }
      case 'tree_regrow': {
        if (!isHost) return;
        broadcast(room, { type: 'tree_regrow', index: msg.index }, client.id);
        break;
      }
      case 'snap_trees': {
        if (isHost) {
          broadcast(room, { type: 'snap_trees', indices: msg.indices || [], by: client.id }, client.id);
        } else {
          hostClient?.send({
            type: 'snap_trees',
            indices: msg.indices || [],
            fromX: msg.fromX,
            fromY: msg.fromY,
            by: client.id,
            byName: client.name,
          });
        }
        break;
      }
      case 'log_pick': {
        if (isHost) {
          broadcast(room, { type: 'log_claimed', logId: msg.logId, carrierId: client.id }, client.id);
        } else {
          hostClient?.send({ type: 'log_pick', logId: msg.logId, by: client.id });
        }
        break;
      }
      case 'log_claimed': {
        if (!isHost) return;
        broadcast(room, { type: 'log_claimed', logId: msg.logId, carrierId: msg.carrierId }, client.id);
        break;
      }
      case 'log_drop': {
        if (isHost) {
          broadcast(room, { type: 'log_released', ...msg, by: client.id }, client.id);
        } else {
          hostClient?.send({ type: 'log_drop', ...msg, by: client.id });
        }
        break;
      }
      case 'bear_repel': {
        if (!isHost) {
          hostClient?.send({
            type: 'bear_repel',
            bearIndex: msg.bearIndex,
            mode: msg.mode,
            fromX: msg.fromX,
            fromY: msg.fromY,
            gasLeft: msg.gasLeft,
            repelYaw: msg.repelYaw,
            by: client.id,
          });
        }
        break;
      }
      case 'coins_add': {
        const {delta,baseValue} = room.world
          ? room.world.sell(client, Array.isArray(msg.logIds) ? msg.logIds : [])
          : {delta: Math.max(0, Math.floor(Number(msg.delta) || 0)),
             baseValue: Math.max(0, Math.floor(Number(msg.baseValue) || 0))};
        if (delta > 0) {
          room.coins += delta;
          if (baseValue > room.bestOrder) room.bestOrder = baseValue;
        }
        if (!room.world && Array.isArray(msg.logIds) && msg.logIds.length && !isHost) {
          hostClient?.send({ type: 'log_sold', logIds: msg.logIds, by: client.id });
        } else if (Array.isArray(msg.logIds) && msg.logIds.length && isHost) {
          broadcast(room, { type: 'log_sold', logIds: msg.logIds, by: client.id }, client.id);
        }
        broadcast(room, {
          type: 'team_coins',
          coins: room.coins,
          bestOrder: room.bestOrder,
          delta,
          byId: client.id,
          byName: client.name,
          reason: msg.reason || '交货',
        });
        break;
      }
      case 'coins_spend': {
        const cost = Math.max(0, Math.floor(Number(msg.cost) || 0));
        const reqId = msg.reqId;
        if (room.coins >= cost) {
          room.coins -= cost;
          client.send({ type: 'spend_result', reqId, ok: true, coins: room.coins });
          broadcast(room, {
            type: 'team_coins',
            coins: room.coins,
            bestOrder: room.bestOrder,
            delta: -cost,
            byId: client.id,
            byName: client.name,
            reason: msg.itemName ? `购买 ${msg.itemName}` : '商店消费',
          });
        } else {
          client.send({ type: 'spend_result', reqId, ok: false, coins: room.coins });
        }
        break;
      }
      case 'ping_loc': {
        broadcast(room, {
          type: 'ping_loc',
          x: msg.x,
          y: msg.y,
          byId: client.id,
          byName: client.name,
          color: client.color,
        }, client.id);
        break;
      }
      default:
        break;
    }
  }

  // Both transports use the same rooms, clients and authoritative simulation.
  async function handleRequest(req, res) {
    const url = URL.parse(req.url || '/', 'http://localhost');
    if (!url) return res.writeHead(400).end('Bad Request');
    // Old bookmarks should open the same lobby, including room invitations.
    if (url.pathname === '/TimberValley.html') {
      return res.writeHead(302, { Location: '/' + url.search }).end();
    }
    if (url.pathname === '/api/scene-backup') return saveSceneBackup(req, res, rootDir);
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (url.pathname === '/api/rooms') {
      const ips = getLanAddresses();
      const httpsUrls = secureUrls(ips);
      const lanUrls = req.socket.encrypted ? httpsUrls : ips.map(ip => `http://${ip}:${req.socket.localPort}`);
      const list = [...rooms.values()].map(r => {
        const hostPlayer = r.players.get(r.hostId);
        return {
          code: r.code,
          hostName: hostPlayer?.name || '房主',
          count: r.players.size,
          coins: r.coins,
          bestOrder: r.bestOrder,
        };
      });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ rooms: list, lanUrls, httpsUrls, httpsPort: httpsServer?.address()?.port, development, incremental: !!serveBuild }));
      return;
    }

    if (serveBuild && await serveBuild(req, res, url.pathname)) return;
    await serve(req, res, url.pathname);
  }

  function handleUpgrade(req, socket) {
    const url = URL.parse(req.url || '/', 'http://localhost');
    if (url?.pathname !== '/ws' || req.headers.upgrade?.toLowerCase() !== 'websocket') {
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const client = new WsClient(socket, `p${nextClientId++}`);
    clients.add(client);

    const cleanup = () => {
      if (!clients.has(client)) return;
      clients.delete(client);
      leaveRoom(client);
    };

    socket.on('data', chunk => {
      client.alive = true;
      client.feed(chunk, raw => handleMessage(client, raw), cleanup);
    });
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  const server = http.createServer(handleRequest);
  const httpsServer = tls && https.createServer({key:tls.key, cert:tls.cert}, handleRequest);
  const certificate = tls && new crypto.X509Certificate(tls.cert);
  const secureUrls = ips => {
    const bound = httpsServer?.address();
    if (!bound) return [];
    return ips.filter(ip => certificate.checkIP(ip)).map(ip => `https://${ip}:${bound.port}`);
  };
  function listen(listener, number) {
    listener.on('upgrade', handleUpgrade);
    return new Promise((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(number, host, () => {
        listener.off('error', reject);
        resolve();
      });
    });
  }
  function stop(listener) {
    return new Promise(resolve => listener.close(resolve));
  }
  await listen(server, port);
  if (httpsServer) {
    try {
      await listen(httpsServer, httpsPort);
    } catch (error) {
      await stop(server);
      throw error;
    }
  }

  const worldTimer = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) room.world?.advance(now);
  }, 1000 / 60);
  worldTimer.unref();

  const heartbeat = setInterval(() => {
    for (const client of [...clients]) {
      if (!client.alive) {
        client.close(1001);
        clients.delete(client);
        leaveRoom(client);
        continue;
      }
      client.alive = false;
      client.ping();
    }
  }, 15000);
  heartbeat.unref?.();

  const actualPort = server.address().port;
  const lanIps = getLanAddresses();
  if (!quiet) {
    printLobby(actualPort, lanIps, secureUrls(lanIps), tls, development);
    if (!clientDir) console.log('[联机资源] '+(serveBuild?'开发增量构建':'源码和原始模型'));
  }
  return {
    server, port:actualPort, lanIps, httpsServer, httpsPort:httpsServer?.address().port,
    async close() {
      clearInterval(worldTimer);
      clearInterval(heartbeat);
      for (const c of clients) c.close(1001);
      await Promise.all([stop(server), httpsServer && stop(httpsServer)]);
    },
  };
}

export function printLobby(port, lanIps, httpsUrls, tls, development, running = false) {
  console.log(running ? '\n🌲 豆豆谷已在运行，可直接使用现有首页。' : '\n🌲 豆豆谷 · 游戏服务已启动');
  if (development) console.log('   开发修改器已对所有玩家开放，进入林场按 F2 或点齿轮 → 修改器。仅在可信局域网使用。');
  for (const url of httpsUrls) console.log(`   局域网 WebGPU（HTTPS + WSS）：${url}/`);
  if (tls?.caFile) {
    console.log(`   每台设备需先信任房主的公开根证书：${tls.caFile}`);
    console.log(`   SHA-256：${tls.fingerprint}`);
    console.log('   仅通过可信渠道分享这份 .cer，切勿分享私钥或整个目录。');
  }
  if (tls && !httpsUrls.length) console.log('   证书未覆盖当前局域网 IPv4 地址，请使用证书对应的域名或检查网络。');
  console.log(`   本机首页：http://127.0.0.1:${port}/`);
  for (const ip of lanIps) console.log(`   局域网兼容入口（WebGL 2）：http://${ip}:${port}/`);
  if (!tls && !httpsUrls.length) console.log('   如需局域网 WebGPU，请停止服务后运行 '+(development ? 'npm run dev' : 'npm start -- --https')+'。');
  if (!lanIps.length) console.log('   未检测到局域网 IPv4 地址，请检查网络连接');
  console.log('   打开首页，选择「孤腚伐木」单人游玩，或「群腚伐木」联机。\n');
}

export async function existingLobby(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/rooms`, {
      signal: AbortSignal.timeout(1500), redirect: 'error',
    });
    const data = await response.json();
    if (response.ok && Array.isArray(data.rooms) && Array.isArray(data.lanUrls)) return data;
  } catch {}
}

async function main() {
  const args = process.argv.slice(2);
  const options = serverOptions(args);
  const {port, tls, httpsPort} = options;
  const raw = args.includes('--raw');
  const development = raw || args.includes('--dev-tools');
  try {
    await startLanServer({ ...options, development, clientDir: raw ? null : undefined });
  } catch (err) {
    if (err.code === 'EADDRINUSE' && err.port === port) {
      // Reuse an active lobby instead of splitting players across two servers.
      const data = err.lobby ?? await existingLobby(port);
      if (data && (!tls || data.httpsPort === httpsPort)) {
        if (!!data.development !== development) {
          console.error('当前服务的修改器'+(data.development ? '已开启' : '未开启')+'，与本次启动选项不同。请在本局结束后停止旧服务再重新启动。');
          process.exitCode = 1;
          return;
        }
        return printLobby(port, getLanAddresses(), data.httpsUrls || [], undefined, development, true);
      }
    }
    throw err;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    console.error('启动游戏服务失败:', err.message);
    if (err.code === 'EADDRINUSE') console.error('请先停止占用该端口的服务，或通过 PORT 和 HTTPS_PORT 分别指定端口。');
    process.exit(1);
  });
}
