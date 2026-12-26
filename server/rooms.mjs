import {poseVersion,decodePose} from '../play/protocol/pose-wire.js';
import {worldVersion,decodeBatch} from '../play/protocol/world-wire.js';
import {broadcast} from './room-broadcast.mjs';
import {leaveTruck} from './room-trucks.mjs';
import {setPassenger} from './room-pose.mjs';
import {handleAction} from './room-actions.mjs';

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

// Each server owns its own registry and a single clock while rooms exist.
export function createRooms(createWorld, development) {
  const rooms = new Map();
  let worldTimer;
  function advanceRooms() {
    const now = performance.now();
    for (const room of rooms.values()) room.world.advance(now);
  }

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

  function leaveRoom(client) {
    const room = client.room;
    if (!room) return;
    if (client.driver) setPassenger(client, null);
    leaveTruck(client);
    if (client.rider) setPassenger(client.rider, null);
    room.players.delete(client.id);
    room.world.leave(client);
    client.room = null;
    if (room.players.size === 0) {
      room.world.dispose();
      rooms.delete(room.code.toUpperCase());
      if (!rooms.size) clearInterval(worldTimer);
      return;
    }
    broadcast(room, { type: 'player_leave', playerId: client.id, name: client.name });
    if (room.hostId === client.id) {
      const nextHost = room.players.values().next().value;
      room.hostId = nextHost.id;
      broadcast(room, { type: 'host_change', hostId: nextHost.id, hostName: nextHost.name });
    }
  }

  function join(client, msg) {
    const fail = message => client.send({ type: 'room_error', message });
    const code = cleanLabel(msg.room);
    const name = cleanLabel(msg.name);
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
      };
      room.world = createWorld(room.players, packet => broadcast(room, packet));
      rooms.set(key, room);
      if (rooms.size === 1) worldTimer = setInterval(advanceRooms, 1000 / 60).unref();
    } else if (msg.mode !== 'join') {
      return fail('请刷新页面后重新进入多人游戏。');
    } else if (!room) {
      return fail('房间已关闭，请重新选择。');
    }
    client.room = room;
    client.eagerPose = msg.eagerPose === true;
    client.poseDelta = msg.poseDelta === true;
    client.compactPose = client.poseDelta && msg.poseVersion === poseVersion;
    client.poseBatch = client.compactPose && msg.poseBatch === true;
    client.logBatch = msg.logBatch === true;
    client.compactWorld = msg.worldVersion === worldVersion;
    client.roomWheel = msg.roomWheel === true;
    client.truckSlot = msg.sharedTrucks && client.logBatch ? client.id : undefined;
    client.truckRevision = client.truckPending = 0;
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

    const member = p => ({
      id: p.id,
      boardSlot: p.boardSlot,
      truckSlot: p.truckSlot,
      name: p.name,
      color: p.color,
      isHost: p.id === room.hostId,
      awaitingPose: p.eagerPose && !p.lastState || undefined,
    });
    const players = [...room.players.values()].map(p => ({
      ...member(p),
      state: p.lastState && { ...p.lastState, face: p.face },
      at: p.sampleAt,
    }));

    client.send({
      type: 'welcome',
      freeBoards: true,
      sharedTrucks: !!client.truckSlot,
      poseDelta: client.poseDelta,
      poseVersion: client.compactPose ? poseVersion : undefined,
      logBatch: client.logBatch,
      worldVersion: client.compactWorld ? worldVersion : undefined,
      roomWheel: client.roomWheel,
      serverWorld: true,
      snapshotFollows: true,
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
      player: member(client),
    }, client.id);

    room.world.snapshot(client);
  }

  function handleMessage(client, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (Array.isArray(msg)) {
      if (!client.compactPose) return;
      msg = decodePose(msg, false);
    } else if (msg?.type === 'log_batch' && msg.wire !== undefined) {
      if (!client.compactWorld || !client.logBatch) return;
      msg = decodeBatch(msg);
    }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'join') return join(client, msg);
    if (client.room) handleAction(client, msg, development);
  }

  function listRooms() {
    return [...rooms.values()].map(r => {
      const hostPlayer = r.players.get(r.hostId);
      return {
        code: r.code,
        hostName: hostPlayer?.name || '房主',
        count: r.players.size,
        coins: r.coins,
        bestOrder: r.bestOrder,
      };
    });
  }

  function close() {
    clearInterval(worldTimer);
    for (const room of rooms.values()) {
      for (const player of room.players.values()) player.room = null;
      room.world.dispose();
    }
    rooms.clear();
  }
  return {handleMessage,leaveRoom,listRooms,close};
}
