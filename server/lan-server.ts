#!/usr/bin/env node
import type {IncomingMessage,ServerResponse} from 'node:http';
import {Socket} from 'node:net';
import type {Duplex} from 'node:stream';
import type {Credentials} from './lan-tls.ts';
import {traceJoin,clientResult,type JoinLog} from './join-diagnostics.ts';
import {directPath,leavePath,statusPath} from '../packages/protocol/direct.ts';
import {loadDirectPeer} from './direct-peer.ts';
import type {GameSocket} from './websocket.ts';
import type {TrialAccess} from './trial-access.ts';
import {createPool,workerCount} from './workers/pool.ts';
import {createRooms} from './rooms.ts';
import {inputVersion} from '../packages/protocol/input.ts';
import {roomCapacity} from '../packages/protocol/rooms.ts';
import {acceptWebSocket} from './websocket.ts';
import http from 'node:http';
import https from 'node:https';
import {json} from 'node:stream/consumers';
import {once} from 'node:events';
import {defaultPort, getLanAddresses, serverOptions} from './lan-tls.ts';
import {playerAuthority} from './player-authority.ts';
import {createRoomWorld,publishedRooms,published} from './room-world.ts';
import {serverPhysics} from './server-physics.ts';
import {staticFiles} from './static-files.ts';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, '..');

interface ServerOptions {
  trial?: TrialAccess;
  joinLog?: JoinLog;
  webOnly?: boolean;
  host?: string;
  port?: number;
  tls?: Credentials;
  rootDir?: string;
  clientDir?: string | null;
  quiet?: boolean;
  development?: boolean;
  workers?: number;
  scriptedClients?: boolean;
  serveBuild?: (req: IncomingMessage, res: ServerResponse, pathname: string) => Promise<boolean>;
  createWorld?: Parameters<typeof createRooms>[0];
  registry?: Awaited<ReturnType<typeof createPool>>;
  authority?: Parameters<typeof createRooms>[2];
}
interface Lobby {
  rooms: unknown[];
  lanUrls: string[];
  development: boolean;
  incremental: boolean;
  instance?: string;
}
type LaunchOptions = ServerOptions & {port: number; tls: Credentials; development: boolean};

// Both public launchers and browser benchmarks use the shipping solver.
// Keep the socket server injectable for clock-controlled and fallback tests.
export async function startGameServer(options: ServerOptions={}){
  // Ephemeral loopback protocol tests exercise both WS and WSS. All player
  // launchers, including the loopback behind Quick Tunnel, use WebRTC only.
  const fixture=!options.trial&&options.port===0&&options.host==='127.0.0.1';
  if(!fixture)options={...options,webOnly:true};
  if(options.createWorld)return startLanServer(options);
  const scripted=fixture&&options.scriptedClients===true;
  const count=workerCount(options.workers??process.env.GAME_WORKERS);
  if(count){
    const registry=await createPool(count,!!options.development);
    try{return await startLanServer({...options,registry,workers:count})}
    catch(error){await registry.close();throw error}
  }
  const World=await serverPhysics();
  if(!options.quiet)console.log('[联机物理] Rapier');
  return startLanServer({...options,createWorld:publishedRooms(World),authority:scripted?undefined:playerAuthority(published,World)});
}

export async function startLanServer({
  port = defaultPort, host = '0.0.0.0', tls, rootDir = DEFAULT_ROOT, quiet = false, development = false, serveBuild,
  createWorld = createRoomWorld, registry, authority, workers=0, trial, joinLog, webOnly=false,
  clientDir = rootDir === DEFAULT_ROOT ? path.join(DEFAULT_ROOT, '.work/lan') : null,
}: ServerOptions = {}) {
  if (trial && (development || serveBuild || host!=='127.0.0.1' || port!==0 || !clientDir))
    throw Error('公网试玩仅允许本机临时端口和玩家构建。');
  // macOS and Windows can allow a wildcard listener alongside a loopback
  // lobby on the same port. Keep local and LAN players in the same world.
  if (tls && port && (host === '0.0.0.0' || host === '127.0.0.1')) {
    const lobby = await existingLobby({port,tls});
    if (lobby) throw Object.assign(new Error(`端口 ${port} 已有豆豆谷服务`), { code: 'EADDRINUSE', port, lobby });
  }
  const serve = staticFiles(rootDir,{clientDir,development,quiet,trialVersion:trial?.version});
  const instance=instanceId(rootDir,workers);
  const clients = new Set<GameSocket>();
  let direct:ReturnType<typeof loadDirectPeer>|undefined;
  let nextClientId = 1;
  const rooms = registry ?? createRooms(createWorld, development, authority);

  async function handleRequest(req: IncomingMessage, res: ServerResponse) {
    const url = URL.parse(req.url || '/', 'http://localhost');
    if (!url) return res.writeHead(400).end('Bad Request');
    if (trial && !trial.allowRequest(req,res,url.pathname)) return;
    if(url.pathname===statusPath&&trial&&joinLog){
      const valid=(req.headers['content-length']??'0')==='0'&&clientResult(req,joinLog);
      req.resume();
      return res.writeHead(valid?204:400).end();
    }
    if(url.pathname===leavePath){
      const key=req.headers['x-valley-leave'];
      if(req.method!=='POST'||typeof key!=='string'||!/^[-_a-zA-Z0-9]{32}$/.test(key)||
        !trial&&req.headers.origin!==(tls?'https://':'http://')+req.headers.host)
        return res.writeHead(403).end();
      req.resume();
      (await direct?.catch(()=>null))?.exit(key,trial?.scope(req));
      return res.writeHead(204).end();
    }
    if(url.pathname===directPath){
      if(req.method!=='POST'||req.headers['content-type']!=='application/sdp'||
          (!trial&&req.headers.origin!==(tls?'https://':'http://')+req.headers.host))
        return res.writeHead(403).end();
      const id='p'+nextClientId++;
      const record=joinLog&&traceJoin(req,joinLog,id);
      if(record)res.once('finish',()=>record('协商响应 HTTP '+res.statusCode));
      try{
        direct??=loadDirectPeer(trial);
        const rtc=await direct;
        await rtc.accept(req,res,id,
          (client,text)=>rooms.handleMessage(client,text),client=>rooms.leaveRoom(client),rooms.recover,record);
      }catch{
        if(!res.headersSent)res.writeHead(503).end();
      }
      return;
    }
    // Old bookmarks should open the same lobby, including room invitations.
    if (url.pathname === '/TimberValley.html') {
      return res.writeHead(302, { Location: '/' + url.search }).end();
    }
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (url.pathname === '/api/rooms') {
      const lanUrls = trial ? [] : lobbyUrls();
      const allowed=trial?.allowedRoom(req);
      // Only the local launcher needs to distinguish checkouts. Keep the
      // filesystem path and the launcher's probe out of the public directory.
      if (!trial && req.headers['x-valley-probe']==='1' && req.socket.remoteAddress==='127.0.0.1')
        res.setHeader('X-Valley-Instance',instance);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({
        rooms:rooms.listRooms().filter(room=>!allowed||room.code===allowed), lanUrls, development, incremental:!!serveBuild,
      }));
      return;
    }

    if (serveBuild && await serveBuild(req, res, url.pathname)) return;
    await serve(req, res, url.pathname);
  }

  function handleUpgrade(req: IncomingMessage,socket: Duplex,head: Buffer) {
    if (!(socket instanceof Socket)) return socket.destroy();
    // Only local protocol fixtures and load drivers need a WebSocket.
    if (webOnly || (trial && (!trial.allowSocket(req) || clients.size>=roomCapacity))) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    acceptWebSocket(req,socket,head,client=>{
      client.id = `p${nextClientId++}`;
      clients.add(client);
      client.listen(raw=>rooms.handleMessage(client,raw),()=>{
        if (clients.delete(client)) rooms.leaveRoom(client);
      });
    });
  }

  // Trials terminate HTTPS at Cloudflare. Plain HTTP must stay on loopback.
  if (!tls && (port !== 0 || host !== '127.0.0.1')) throw Error('游戏服务需要 HTTPS 证书。');
  const server = tls ? https.createServer({key:tls.key, cert:tls.cert}, handleRequest) : http.createServer(handleRequest);
  const certificate = tls && new crypto.X509Certificate(tls.cert);
  server.on('upgrade', handleUpgrade);
  server.listen(port, host);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('无法确定游戏服务的监听端口。');
  const actualPort = address.port;
  function lobbyUrls() {
    return getLanAddresses().filter(ip => !certificate || certificate.checkIP(ip))
      .map(ip => `${tls ? 'https' : 'http'}://${ip}:${actualPort}`);
  }

  const heartbeat = setInterval(() => {
    for (const client of [...clients]) {
      if (!client.alive) {
        client.close(1001);
        clients.delete(client);
        rooms.leaveRoom(client);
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
      clearInterval(heartbeat);
      if(direct)(await direct.catch(()=>null))?.close();
      const stopped = new Promise(resolve => server.close(resolve));
      for (const c of clients) c.close(1001);
      clients.clear();
      await Promise.all([rooms.close(),stopped]);
    },
  };
}

function printLobby({port, tls, development}: ServerOptions, urls: string[], running = false) {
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

function isLobby(value: unknown): value is Lobby {
  return !!value && typeof value === 'object' &&
    'rooms' in value && Array.isArray(value.rooms) &&
    'lanUrls' in value && Array.isArray(value.lanUrls) && value.lanUrls.every(url=>typeof url==='string') &&
    'development' in value && typeof value.development==='boolean' &&
    'incremental' in value && typeof value.incremental==='boolean';
}

function instanceId(rootDir=DEFAULT_ROOT,workers=0) {
  return crypto.createHash('sha256').update(JSON.stringify([path.resolve(rootDir),inputVersion,workers,directPath])).digest('hex');
}

async function existingLobby({port, tls}: {port: number; tls: Credentials}) {
  try {
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      https.get(`https://127.0.0.1:${port}/api/rooms`, {
        headers:{'X-Valley-Probe':'1'},
        ca:tls.ca ?? tls.cert, allowPartialTrustChain:true, signal:AbortSignal.timeout(1500),
      }, resolve).on('error', reject);
    });
    const data = await json(response);
    const instance=response.headers['x-valley-instance'];
    if (response.statusCode === 200 && isLobby(data)) return {...data,instance:typeof instance==='string'?instance:undefined};
  } catch {}
}

// Both launchers reuse a matching lobby without moving to another port.
export async function launchServer(options: LaunchOptions, startDev?: (options: ServerOptions)=>Promise<unknown>) {
  try {
    await (startDev ?? startGameServer)(options);
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'EADDRINUSE') throw error;
    const lobby = 'lobby' in error && isLobby(error.lobby) ? error.lobby : await existingLobby(options);
    if (!lobby) throw Error(`端口 ${options.port} 已被占用，请先停止该服务。`);
    if (lobby.development !== options.development) throw Error('当前服务的修改器设置不同，请在本局结束后停止旧服务再重新启动。');
    if (lobby.incremental !== !!startDev) throw Error('当前服务的增量构建设置不同，请先停止旧服务。');
    if (lobby.instance!==instanceId(options.rootDir,workerCount(options.workers??process.env.GAME_WORKERS))) {
      throw Error(`端口 ${options.port} 上运行的是另一份项目、旧版本或不同的房间进程配置。请更换端口，或等本局结束后停止旧服务。`);
    }
    printLobby(options, lobby.lanUrls, true);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const raw = args.includes('--raw');
  await launchServer({...serverOptions(args), development:raw, clientDir:raw ? null : undefined});
}
