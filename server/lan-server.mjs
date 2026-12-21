#!/usr/bin/env node
import {poseVersion,decodePose} from '../play/pose-wire.js';
import {worldVersion,decodeBatch} from '../play/world-wire.js';
import {requestTruck,returnTruck,leaveTruck} from './room-trucks.mjs';
import {broadcast,flushMovement} from './room-broadcast.mjs';
import {acceptWebSocket} from './websocket.mjs';
import http from 'node:http';
import https from 'node:https';
import {json} from 'node:stream/consumers';
import {once} from 'node:events';
import {defaultPort, getLanAddresses, serverOptions} from './lan-tls.mjs';
import {createRoomWorld,publishedRooms} from './room-world.mjs';
import {serverPhysics} from './server-physics.mjs';
import {staticFiles} from './static-files.mjs';
import {saveSceneBackup} from './scene-backups.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { playerImpact } from '../play/player-combat.js';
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

// Both public launchers and browser benchmarks use the shipping solver.
// Keep the socket server injectable for clock-controlled and fallback tests.
export async function startGameServer(options={}){
  if(options.createWorld)return startLanServer(options);
  const World=await serverPhysics();
  if(!options.quiet)console.log('[联机物理] '+(World?'Rapier':'Cannon'));
  return startLanServer({...options,createWorld:publishedRooms(World)});
}

export async function startLanServer({
  port = defaultPort, host = '0.0.0.0', tls, rootDir = DEFAULT_ROOT, quiet = false, development = false, serveBuild,
  createWorld = createRoomWorld,
  clientDir = rootDir === DEFAULT_ROOT ? path.join(DEFAULT_ROOT, '.work/lan') : null,
} = {}) {
  // macOS and Windows can allow a wildcard listener alongside a loopback
  // lobby on the same port. Keep local and LAN players in the same world.
  if (tls && port && (host === '0.0.0.0' || host === '127.0.0.1')) {
    const lobby = await existingLobby({port,tls});
    if (lobby) throw Object.assign(new Error(`端口 ${port} 已有豆豆谷服务`), { code: 'EADDRINUSE', port, lobby });
  }
  const serve = staticFiles(rootDir,{clientDir,development,quiet});
  const rooms = new Map();
  const clients = new Set();
  let nextClientId = 1;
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

    if (msg.type === 'join') {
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
      return;
    }

    const room = client.room;
    if (!room) return;
    if (room.world.handle(client, msg)) return;

    switch (msg.type) {
      case 'dev_change': {
        if (!development) return;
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
      case 'truck_request':
        if (!requestTruck(client, msg)) client.send({ type: 'truck_denied' });
        break;
      case 'truck_ack':
        if (client.truckPending === msg.revision) client.truckPending = 0;
        break;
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
        // Ignore in-flight pre-exchange poses until the ordered ack and new full baseline.
        if (client.truckPending) return;
        const wasDriving = client.lastState?.driving || client.lastState?.rideHome;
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
        // The seat stays with the parked vehicle when its driver steps out.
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
        if (wasDriving && !payload.driving && !payload.rideHome) returnTruck(client);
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
        flushMovement(target);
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
        flushMovement(target);
        target.send({ type: 'player_hit', by: client.id, action: msg.action, impact, at: client.sampleAt });
        break;
      }
      case 'coins_add': {
        const {delta,baseValue,trips} = room.world.sell(client, Array.isArray(msg.logIds) ? msg.logIds : []);
        if (delta > 0) {
          room.coins += delta;
          if (baseValue > room.bestOrder) room.bestOrder = baseValue;
        }
        broadcast(room, {
          type: 'team_coins',
          coins: room.coins,
          bestOrder: room.bestOrder,
          trips, delta,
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
      const lanUrls = lobbyUrls();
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
      res.end(JSON.stringify({
        rooms:list, lanUrls, development, incremental:!!serveBuild,
      }));
      return;
    }

    if (serveBuild && await serveBuild(req, res, url.pathname)) return;
    await serve(req, res, url.pathname);
  }

  function handleUpgrade(req, socket) {
    const client = acceptWebSocket(req, socket);
    if (!client) return;
    client.id = `p${nextClientId++}`;
    client.room = client.driver = client.rider = null;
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

  // Only test and benchmark servers use a temporary HTTP loopback port.
  if (!tls && (port !== 0 || host !== '127.0.0.1')) throw Error('游戏服务需要 HTTPS 证书。');
  const server = tls ? https.createServer({key:tls.key, cert:tls.cert}, handleRequest) : http.createServer(handleRequest);
  const certificate = tls && new crypto.X509Certificate(tls.cert);
  server.on('upgrade', handleUpgrade);
  server.listen(port, host);
  await once(server, 'listening');
  const actualPort = server.address().port;
  function lobbyUrls() {
    return getLanAddresses().filter(ip => !certificate || certificate.checkIP(ip))
      .map(ip => `${tls ? 'https' : 'http'}://${ip}:${actualPort}`);
  }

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

  if (!quiet) {
    printLobby({port:actualPort, tls, development}, lobbyUrls());
    if (!clientDir) console.log('[联机资源] '+(serveBuild?'开发增量构建':'源码和原始模型'));
  }
  return {
    server, port:actualPort,
    async close() {
      clearInterval(worldTimer);
      clearInterval(heartbeat);
      for (const c of clients) c.close(1001);
      await new Promise(resolve => server.close(resolve));
    },
  };
}

function printLobby({port, tls, development}, urls, running = false) {
  console.log(running ? '\n🌲 豆豆谷已在运行，可直接使用现有首页。' : '\n🌲 豆豆谷 · 游戏服务已启动');
  if (development) console.log('   开发修改器已对所有玩家开放，进入林场按 F2 或点齿轮 → 修改器。仅在可信局域网使用。');
  for (const url of urls) console.log(`   电脑和手机共用：${url}/`);
  if (!urls.length) {
    if (tls?.caFile) console.log(`   本机首页：https://127.0.0.1:${port}/`);
    console.log('   未找到证书覆盖的局域网地址，请检查网络或使用证书对应的域名。');
  }
  if (tls?.caFile) {
    console.log(`   每台设备需先信任房主的公开根证书：${tls.caFile}`);
    console.log(`   SHA-256：${tls.fingerprint}`);
    console.log('   仅通过可信渠道分享这份 .cer，切勿分享私钥或整个目录。');
  }
  console.log('   打开首页，选择「孤腚伐木」单人游玩，或「群腚伐木」联机。\n');
}

async function existingLobby({port, tls}) {
  try {
    const response = await new Promise((resolve, reject) => {
      https.get(`https://127.0.0.1:${port}/api/rooms`, {
        ca:tls.ca ?? tls.cert, allowPartialTrustChain:true, signal:AbortSignal.timeout(1500),
      }, resolve).on('error', reject);
    });
    const data = await json(response);
    if (response.statusCode === 200 && Array.isArray(data.rooms) && Array.isArray(data.lanUrls)) return data;
  } catch {}
}

// Both launchers reuse a matching lobby without moving to another port.
export async function launchServer(options, startDev) {
  try {
    await (startDev ?? startGameServer)(options);
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    const lobby = error.lobby ?? await existingLobby(options);
    if (!lobby) throw Error(`端口 ${options.port} 已被占用，请先停止该服务。`);
    if (lobby.development !== options.development) throw Error('当前服务的修改器设置不同，请在本局结束后停止旧服务再重新启动。');
    if (lobby.incremental !== !!startDev) throw Error('当前服务的增量构建设置不同，请先停止旧服务。');
    printLobby(options, lobby.lanUrls, true);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const raw = args.includes('--raw');
  await launchServer({...serverOptions(args), development:raw, clientDir:raw ? null : undefined});
}
