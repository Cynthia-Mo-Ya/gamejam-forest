import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile, spawnSync} from 'node:child_process';
import {promisify} from 'node:util';
import {X509Certificate} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import https from 'node:https';
import {inputVersion} from '../packages/protocol/input.ts';
import {launchServer,startGameServer,startLanServer} from './lan-server.ts';
import {getLanAddresses, localCertificate, serverOptions} from './lan-tls.ts';

const skip = spawnSync('openssl', ['version']).error?.code === 'ENOENT' && '自动签发需要 OpenSSL';
const options = {port:0, host:'127.0.0.1', quiet:true};
async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'doudou-tls-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  return dir;
}

test('HTTPS 端口和证书配置错误时不静默降级或读取项目内私钥', () => {
  assert.throws(() => serverOptions([], {HTTPS_PORT:'65536'}), /HTTPS_PORT/);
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
      https.get('https://127.0.0.1:'+srv.port+'/',{ca},res=>{
        let html = '';
        res.setEncoding('utf8').on('data',chunk=>{html+=chunk}).on('end',()=>resolve(html)).on('error',reject);
      }).on('error',reject);
    });
    assert.equal(page.includes('data-dev-tools'),development);
    const launch = (...args) => promisify(execFile)(process.execPath,
      ['server/lan-server.ts',String(srv.port),...args], {
        env:{...process.env,LAN_TLS_CERT:cert,LAN_TLS_KEY:key},timeout:5000
      });
    const normal = [], dev = ['--raw'];
    assert.match((await launch(...(development ? dev : normal))).stdout,/已在运行/);
    await assert.rejects(launch(...(development ? normal : dev)),{code:1,stderr:/修改器/});
  }
});

test('全网卡和本机监听启动前均通过 HTTPS 识别同端口回环大厅', {skip}, async t => {
  const tls = localCertificate([],await workspace(t));
  const srv = await startLanServer({...options,tls});
  t.after(() => srv.close());
  for (const host of ['0.0.0.0','127.0.0.1']) {
    await assert.rejects(async () => {
      const duplicate = await startLanServer({host,port:srv.port,tls,quiet:true});
      await duplicate.close();
    }, {code:'EADDRINUSE',port:srv.port,message:/已有豆豆谷服务/});
  }
});

test('原始模块与增量开发服不能误复用对方的端口', {skip}, async t => {
  const tls = localCertificate([],await workspace(t));
  for (const incremental of [true,false]) {
    const srv = await startLanServer({...options,tls,development:true,serveBuild:incremental ? async()=>false : undefined});
    t.after(() => srv.close());
    const config = {...options,tls,development:true,port:srv.port};
    const startDev = opts => startLanServer({...opts,serveBuild:async()=>false});
    await assert.rejects(launchServer(config,incremental ? undefined : startDev),/增量构建/);
  }
});

test('HTTPS 校验证书，两名玩家通过同一端口用 WSS 建房和加入', {skip}, async t => {
  const dir = await workspace(t);
  const tls = localCertificate(getLanAddresses(),dir);
  const caFile = join(dir,'trusted.pem');
  const certFile = join(dir,'server.pem'), keyFile = join(dir,'server.key');
  await writeFile(caFile,new X509Certificate(await readFile(tls.caFile)).toString());
  await writeFile(certFile,tls.cert);
  await writeFile(keyFile,tls.key,{mode:0o600});
  const env = {LAN_TLS_KEY:keyFile, LAN_TLS_CERT:certFile};
  assert.equal(serverOptions([],{...env,PORT:'9999'}).port,8443);
  assert.equal(serverOptions(['9543'],env).port,9543);
  assert.equal(serverOptions(['--raw'],env).port,8443);
  const custom = serverOptions([],{...env, HTTPS_PORT:'0'});
  const srv = await startGameServer({...options,...custom,workers:0});
  t.after(() => srv.close());
  const secure = 'https://127.0.0.1:'+srv.port;
  await assert.rejects(fetch('http://127.0.0.1:'+srv.port+'/'));
  const request = opts => new Promise((resolve,reject) => {
    https.get(secure+'/api/health',opts,res=>{res.resume();resolve(res.statusCode)}).on('error',reject);
  });
  await assert.rejects(request({ca:[]}), {code:/UNABLE_TO_(VERIFY_LEAF_SIGNATURE|GET_ISSUER_CERT_LOCALLY)/});
  await assert.rejects(request({ca:await readFile(caFile),servername:'other.example'}), {code:'ERR_TLS_CERT_ALTNAME_INVALID'});
  await assert.rejects(startLanServer({...options,tls,port:srv.port}), {code:'EADDRINUSE'});

  // Scope the test CA to one child process, including Node's native WebSocket.
  await promisify(execFile)(process.execPath, ['--input-type=module','-e',`
    import assert from 'node:assert/strict';
    const secure = process.argv[1],inputVersion=Number(process.argv[2]);
    const join = (url, mode) => new Promise((resolve,reject) => {
      const ws = new WebSocket(url.replace('http','ws')+'/ws');
      ws.onerror = e => reject(e.error);
      let welcome,snapshot=false;
      ws.onopen = () => ws.send(JSON.stringify({type:'join',inputVersion,room:'一号林场',name:mode,mode}));
      ws.onmessage = ({data}) => {
        const msg = JSON.parse(data);
        if (msg.type === 'room_error') reject(Error(msg.message));
        if (msg.type === 'welcome') {
          assert.equal(msg.inputVersion,inputVersion);
          welcome=msg;
          ws.send(JSON.stringify({type:'inputs',first:1,frames:[{forward:1}]}));
        }
        if (msg.type === 'world_snapshot') snapshot=true;
        if (msg.type === 'correction') {
          assert.ok(welcome && snapshot);
          assert.equal(msg.seq,1);
          resolve({ws,msg:welcome});
        }
      };
    });
    const host = await join(secure,'create'), guest = await join(secure,'join');
    assert.ok(host.msg.serverWorld && guest.msg.serverWorld);
    assert.equal(guest.msg.hostId, host.msg.playerId);
    const lobby = async base => (await fetch(base+'/api/rooms')).json();
    const a = await lobby(secure);
    assert.equal(a.rooms[0].count,2);
    assert.ok(Array.isArray(a.lanUrls));
    assert.ok(a.lanUrls.every(url=>url.startsWith('https://') && new URL(url).port === new URL(secure).port));
    const invite = await fetch(secure+'/TimberValley.html?room=V');
    assert.equal(invite.url,secure+'/?room=V');
    assert.match(await invite.text(),/多人游戏/);
    guest.ws.close();
    host.ws.close();
  `,secure,String(inputVersion)],{env:{...process.env,NODE_EXTRA_CA_CERTS:caFile},timeout:12000});
});

test('重启时不误用其他工作树或不同房间进程数的旧服务', {skip}, async t => {
  const dir=await workspace(t),tls=localCertificate([],dir);
  const srv=await startLanServer({...options,tls,development:false});
  t.after(()=>srv.close());
  const config={...options,tls,port:srv.port,development:false};
  for(const variant of [{rootDir:dir},{workers:1}]){
    await assert.rejects(launchServer({...config,...variant}),/另一份项目|房间进程/);
  }
  const data=await new Promise((resolve,reject)=>{
    https.get('https://127.0.0.1:'+srv.port+'/api/rooms',{ca:tls.ca},res=>{
      assert.equal(res.headers['x-valley-instance'],undefined);
      let body='';
      res.setEncoding('utf8').on('data',part=>{body+=part}).on('end',()=>resolve(JSON.parse(body))).on('error',reject);
    }).on('error',reject);
  });
  assert.deepEqual(data.rooms,[]);
});
