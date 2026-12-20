import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile, spawnSync} from 'node:child_process';
import {promisify} from 'node:util';
import {X509Certificate} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import https from 'node:https';
import {startLanServer} from './lan-server.mjs';
import {getLanAddresses, localCertificate, serverOptions} from './lan-tls.mjs';

const skip = spawnSync('openssl', ['version']).error?.code === 'ENOENT' && '自动签发需要 OpenSSL';
const options = {port:0, httpsPort:0, host:'127.0.0.1', quiet:true};
async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'doudou-tls-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  return dir;
}

test('HTTP 启动无需证书，显式配置错误时不静默降级或读取项目内私钥', () => {
  assert.deepEqual(serverOptions([], {}), {port:8173});
  assert.deepEqual(serverOptions(['--raw','8180'], {}), {port:8180});
  assert.throws(() => serverOptions(['--https'], {HTTPS_PORT:'8173'}), /HTTPS_PORT/);
  assert.throws(() => serverOptions([], {LAN_TLS_CERT:'missing'}), /LAN_TLS_KEY/);
  assert.throws(() => serverOptions([], {LAN_TLS_CERT:'missing', LAN_TLS_KEY:'package.json'}), /项目目录之外/);
});

test('局域网根证书跨启动复用，只为本机及当前内网 IP 签发，临时证书和私钥不残留', {skip}, async t => {
  const dir = await workspace(t);
  const first = localCertificate(['10.1.0.4','198.18.0.1'], dir);
  const second = localCertificate(['192.168.0.5'], dir);
  assert.equal(first.fingerprint,second.fingerprint);
  const root = new X509Certificate(await readFile(first.caFile));
  assert.ok(root.ca);
  const cert = new X509Certificate(second.cert);
  assert.ok(cert.verify(root.publicKey));
  assert.equal(cert.ca,false);
  assert.ok(cert.checkIP('192.168.0.5') && cert.checkIP('127.0.0.1') && cert.checkIP('::1') && cert.checkHost('localhost'));
  assert.equal(cert.checkIP('10.1.0.4'),undefined);
  assert.equal(new X509Certificate(first.cert).checkIP('198.18.0.1'),undefined);
  assert.deepEqual(await readdir(dir), ['lan-ca']);
  if (process.platform !== 'win32') assert.equal((await stat(join(dir,'lan-ca','ca.key'))).mode & 0o077,0);
});

test('本机已有房间服务时，局域网监听不能在同一端口另建大厅', async t => {
  const local=await startLanServer(options);
  t.after(()=>local.close());
  await assert.rejects(async()=>{
    const duplicate=await startLanServer({port:local.port,quiet:true});
    await duplicate.close();
  },{code:'EADDRINUSE',port:local.port});
  const rooms=await (await fetch('http://127.0.0.1:'+local.port+'/api/rooms')).json();
  assert.deepEqual(rooms.rooms,[]);
});

test('HTTPS 开发服提供修改器，普通服关闭修改器，启动时不混用两种房间服务', {skip}, async t => {
  const dir = await workspace(t);
  const tls = localCertificate([],dir);
  const ca = new X509Certificate(await readFile(tls.caFile)).toString();
  const cert = join(dir,'server.pem'), key = join(dir,'server.key');
  await writeFile(cert,tls.cert);
  await writeFile(key,tls.key,{mode:0o600});
  for (const development of [true,false]) {
    const srv = await startLanServer({...options,tls,development});
    t.after(() => srv.close());
    const page = await new Promise((resolve,reject) => {
      https.get('https://127.0.0.1:'+srv.httpsPort+'/',{ca},res=>{
        let html = '';
        res.setEncoding('utf8').on('data',chunk=>{html+=chunk}).on('end',()=>resolve(html)).on('error',reject);
      }).on('error',reject);
    });
    assert.equal(page.includes('data-dev-tools'),development);
    const launch = (...args) => promisify(execFile)(process.execPath,
      ['server/lan-server.mjs',String(srv.port),'--https',...args], {
        env:{...process.env,LAN_TLS_CERT:cert,LAN_TLS_KEY:key,HTTPS_PORT:String(srv.httpsPort)},timeout:5000
      });
    const normal = [], dev = ['--dev-tools'];
    assert.match((await launch(...(development ? dev : normal))).stdout,/已在运行/);
    await assert.rejects(launch(...(development ? normal : dev)),{code:1,stderr:/修改器/});
  }
});

test('HTTPS 校验证书，WSS 建房和 WS 加入共用服务器世界与邀请端口', {skip}, async t => {
  const dir = await workspace(t);
  const tls = localCertificate(getLanAddresses(),dir);
  const caFile = join(dir,'trusted.pem');
  const certFile = join(dir,'server.pem'), keyFile = join(dir,'server.key');
  await writeFile(caFile,new X509Certificate(await readFile(tls.caFile)).toString());
  await writeFile(certFile,tls.cert);
  await writeFile(keyFile,tls.key,{mode:0o600});
  const custom = serverOptions(['--raw','0'],{HTTPS_PORT:'0',LAN_TLS_KEY:keyFile,LAN_TLS_CERT:certFile});
  const srv = await startLanServer({...options,...custom});
  t.after(() => srv.close());
  const secure = 'https://127.0.0.1:'+srv.httpsPort;
  const legacy = 'http://127.0.0.1:'+srv.port;
  const request = opts => new Promise((resolve,reject) => {
    https.get(secure+'/api/health',opts,res=>{res.resume();resolve(res.statusCode)}).on('error',reject);
  });
  await assert.rejects(request({ca:[]}), {code:/UNABLE_TO_(VERIFY_LEAF_SIGNATURE|GET_ISSUER_CERT_LOCALLY)/});
  await assert.rejects(request({ca:await readFile(caFile),servername:'other.example'}), {code:'ERR_TLS_CERT_ALTNAME_INVALID'});
  await assert.rejects(startLanServer({...options,tls,httpsPort:srv.httpsPort}), {code:'EADDRINUSE'});

  // Scope the test CA to one child process, including Node's native WebSocket.
  await promisify(execFile)(process.execPath, ['--input-type=module','-e',`
    import assert from 'node:assert/strict';
    const [secure, legacy] = process.argv.slice(1);
    const join = (url, mode) => new Promise((resolve,reject) => {
      const ws = new WebSocket(url.replace('http','ws')+'/ws');
      ws.onerror = e => reject(e.error);
      ws.onopen = () => ws.send(JSON.stringify({type:'join',room:'一号林场',name:mode,mode,serverWorld:true}));
      ws.onmessage = ({data}) => {
        const msg = JSON.parse(data);
        if (msg.type === 'room_error') reject(Error(msg.message));
        if (msg.type === 'welcome') resolve({ws,msg});
      };
    });
    const host = await join(secure,'create'), guest = await join(legacy,'join');
    assert.ok(host.msg.serverWorld && guest.msg.serverWorld);
    assert.equal(guest.msg.hostId, host.msg.playerId);
    const lobby = async base => (await fetch(base+'/api/rooms')).json();
    const a = await lobby(secure), b = await lobby(legacy);
    assert.equal(a.rooms[0].count,2);
    assert.deepEqual(a.rooms,b.rooms);
    assert.deepEqual(a.lanUrls,b.httpsUrls);
    assert.equal(a.httpsPort,Number(new URL(secure).port));
    assert.ok(a.lanUrls.every(url=>url.startsWith('https://') && new URL(url).port === new URL(secure).port));
    assert.ok(b.lanUrls.every(url=>url.startsWith('http://')));
    const invite = await fetch(secure+'/TimberValley.html?room=V');
    assert.equal(invite.url,secure+'/?room=V');
    assert.match(await invite.text(),/多人游戏/);
    guest.ws.close();
    host.ws.close();
  `,secure,legacy],{env:{...process.env,NODE_EXTRA_CA_CERTS:caFile},timeout:12000});
});
