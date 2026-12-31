import {randomUUID} from 'node:crypto';
import type {WorldBroadcast} from '../packages/protocol/events.js';
import type {BroadcastRoom, Connection, Controller, RoomClient, RoomWorld} from './room-types.js';
import type {RoomListing} from '../packages/protocol/rooms.ts';
import {deliver} from './room-delivery.ts';
import {inputVersion} from '../packages/protocol/input.ts';
import {cleanLabel,roomCapacity} from '../packages/protocol/rooms.ts';
import {poseVersion,decodePose} from '../packages/protocol/pose-wire.ts';
import {worldVersion,decodeBatch} from '../packages/protocol/world-wire.ts';
import {broadcast} from './room-broadcast.ts';
import {leaveTruck} from './room-trucks.ts';
import {setPassenger} from './room-pose.ts';
import {handleAction} from './room-actions.ts';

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
type CreateWorld = (players: Map<string, RoomClient>, publish: (msg: WorldBroadcast)=>void)=>RoomWorld;
type CreatePlayer = (client: RoomClient, dispatch: (msg: {type:string})=>void)=>Controller;
type Request = Record<string,unknown>;

function admitted(connection: Connection): connection is RoomClient {
  return connection.room != null;
}

export function createRooms(createWorld: CreateWorld, development=false, authority?: CreatePlayer) {
  const rooms = new Map<string, BroadcastRoom>();
  let worldTimer: NodeJS.Timeout | undefined;
  function advanceRooms() {
    const now = performance.now();
    for (const room of rooms.values()) {
      if (authority) for (const player of room.players.values()) player.controller?.advance(now);
      room.world.advance(now);
    }
  }

  function pickColor(room: BroadcastRoom) {
    const used = new Set([...room.players.values()].map(c => c.color));
    for (const color of PALETTE) {
      if (!used.has(color)) return color;
    }
    return PALETTE[room.colorCursor++ % PALETTE.length];
  }

  function release(client: Connection) {
    client.controller?.dispose();
    client.controller=null;
    client.room=null;
  }

  function leaveRoom(client: Connection) {
    if (!admitted(client)) return;
    const room = client.room;
    if (client.driver) setPassenger(client, null);
    leaveTruck(client);
    if (client.rider) setPassenger(client.rider, null);
    room.players.delete(client.id);
    room.world.leave(client);
    release(client);
    if (room.players.size === 0) {
      if (room.poseTimer) clearTimeout(room.poseTimer);
      room.world.dispose();
      rooms.delete(room.code.toUpperCase());
      if (!rooms.size) clearInterval(worldTimer);
      return;
    }
    broadcast(room, { type: 'player_leave', playerId: client.id, name: client.name });
    if (room.hostId === client.id) {
      const nextHost = room.players.values().next().value!;
      room.hostId = nextHost.id;
      broadcast(room, { type: 'host_change', hostId: nextHost.id, hostName: nextHost.name });
    }
  }

  function join(connection: Connection, msg: Request) {
    const fail = (message: string) => deliver(connection,{ type: 'room_error', message });
    if (authority && msg.inputVersion!==inputVersion) return fail('游戏版本与联机服务不一致，请刷新后重试。');
    const code = cleanLabel(msg.room);
    const name = cleanLabel(msg.name);
    if (!name) return fail('请填写游戏昵称，最多 16 个字符。');
    if (!code) return fail('请填写房间名，最多 16 个字符。');
    if (connection.room) return fail('请先退出当前房间。');
    const key = code.toUpperCase();
    let room = rooms.get(key);
    // Check and reserve in one turn. The room list can change after selection.
    if (msg.mode === 'create') {
      if (room) return fail('房间名已被使用，请换个名字。');
      const players = new Map<string, RoomClient>();
      const created: BroadcastRoom = {
        code, players, instance:randomUUID(),
        world: createWorld(players, packet => broadcast(created, packet)),
        hostId: connection.id,
        // One monotonic origin keeps every client in the same part of the
        // day, including late joins and host migration.
        dayOrigin: performance.now(),
        coins: 0,
        bestOrder: 0,
        colorCursor: 0,
      };
      room = created;
      rooms.set(key, room);
      if (rooms.size === 1) worldTimer = setInterval(advanceRooms, 1000 / 60).unref();
    } else if (msg.mode !== 'join') {
      return fail('请刷新页面后重新进入多人游戏。');
    } else if (!room) {
      return fail('房间已关闭，请重新选择。');
    }
    if (msg.mode==='join'&&msg.instance!==undefined&&msg.instance!==room.instance)
      return fail('原房间已关闭，请使用新的邀请链接。');
    if (room.players.size>=roomCapacity) return fail('该房间已有 '+roomCapacity+' 人，请选择其他房间。');
    // Keep parking independent of host migration, colours and connection IDs.
    const occupied = new Set([...room.players.values()].map(p => p.boardSlot));
    let boardSlot = 0;
    while (occupied.has(boardSlot)) boardSlot++;
    const poseDelta = msg.poseDelta === true;
    const compactPose = poseDelta && msg.poseVersion === poseVersion;
    const logBatch = msg.logBatch === true;
    const client: RoomClient = Object.assign(connection, {
      room, name, boardSlot, poseDelta, compactPose, logBatch,
      eagerPose: msg.eagerPose === true,
      fastPose: compactPose && msg.fastPose === true,
      poseBatch: compactPose && msg.poseBatch === true,
      compactWorld: msg.worldVersion === worldVersion,
      roomWheel: msg.roomWheel === true,
      truckSlot: msg.sharedTrucks === true && logBatch ? connection.id : undefined,
      truckRevision: 0, truckPending: 0,
      lastState: null, face: null, sampleAt: 0, lastImpact: 0,
      rescuer: null, rescuing: null,
      color: pickColor(room),
    });
    if (authority) client.controller=authority(client,packet=>handleAction(client,packet,development));
    room.players.set(client.id, client);

    greet(client);
  }

  function recover(client:Connection,state:'pause'|'resume'){
    if(!admitted(client)||!client.controller)return;
    client.poseQueue=null;
    client.pendingMoves?.clear();
    const recovery=client.controller.recover(state==='resume');
    if(recovery)greet(client,recovery);
  }

  function greet(client:RoomClient,recovery?:import('../packages/protocol/events.js').Recovery){
    const room=client.room;
    const member = (p: RoomClient) => ({
      id: p.id,
      boardSlot: p.boardSlot,
      truckSlot: p.truckSlot,
      name: p.name,
      color: p.color,
      isHost: p.id === client.room.hostId,
      awaitingPose: p.eagerPose && !p.lastState || undefined,
    });
    const players = [...room.players.values()].map(p => ({
      ...member(p),
      state: p.lastState && { ...p.lastState, face: p.face },
      at: p.sampleAt,
    }));

    // A reconnect refreshes the browser only. Replaying welcome into the
    // authoritative pilot would reset its live physics and inventory.
    const recipient=recovery?{...client,send:client.send.bind(client),controller:null}:client;
    deliver(recipient,{
      type: 'welcome',recovery,
      inputVersion:client.controller?inputVersion:undefined,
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
      room: room.code, instance:room.instance,
      hostId: room.hostId,
      isHost: client.id === room.hostId,
      dayOrigin: room.dayOrigin,
      color: client.color,
      name: client.name,
      coins: room.coins,
      bestOrder: room.bestOrder,
      players,
    });

    if(!recovery)broadcast(room, {
      type: 'player_join',
      player: member(client),
    }, client.id);

    room.world.snapshot(recipient);
    client.controller?.commit();
  }

  function handleMessage(client: Connection, raw: string) {
    let data: unknown;
    try { data=JSON.parse(raw); } catch { return; }
    if (!data || typeof data!=='object') return;
    if (Array.isArray(data)) {
      // Scripted pose replays never reach the live input controller.
      if (!admitted(client) || client.controller || !client.compactPose) return;
      const pose=decodePose(data,false);
      if (pose) handleAction(client,pose,development);
      return;
    }
    const msg=data as Request;
    if (typeof msg.type!=='string') return;
    if (msg.type==='join') return join(client,msg);
    if (!admitted(client)) return;
    if (client.controller) {
      if (msg.type==='inputs') return client.controller.accept(msg);
      if (msg.type==='clock' && Number.isFinite(msg.sent)) return handleAction(client,msg,development);
      if (msg.type==='dev_change' && development) return handleAction(client,msg,true);
      if (msg.type==='ping_loc' && Number.isFinite(msg.x) && Number.isFinite(msg.y))
        return handleAction(client,msg,development);
      return;
    }
    if (msg.type==='log_batch' && msg.wire!==undefined) {
      if (!client.compactWorld || !client.logBatch) return;
      const batch=decodeBatch(msg);
      if (batch) handleAction(client,batch,development);
      return;
    }
    handleAction(client,msg,development);
  }

  function listRooms(): RoomListing[] {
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
      for (const player of room.players.values()) release(player);
      if (room.poseTimer) clearTimeout(room.poseTimer);
      room.world.dispose();
    }
    rooms.clear();
  }
  return {handleMessage,leaveRoom,listRooms,close,recover};
}
