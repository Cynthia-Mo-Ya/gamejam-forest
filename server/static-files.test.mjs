import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, symlink, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startLanServer} from './lan-server.ts';

test('不公开密钥、隐藏文件和指向站点外的符号链接', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'tv-private-'));
  const rootDir = join(dir,'public');
  await mkdir(join(rootDir,'.work'),{recursive:true});
  const server = await startLanServer({rootDir, host:'127.0.0.1', port:0, quiet:true});
  t.after(async () => {
    await server.close();
    await rm(dir, {recursive:true});
  });
  const status = async path => (await fetch('http://127.0.0.1:'+server.port+path)).status;
  for (const file of ['server.key','chain.PEM','.env','.work/secret.txt']) {
    await writeFile(join(rootDir,file),'secret');
    assert.equal(await status('/'+file),403);
  }
  assert.equal(await status('/%2ework/secret.txt'),403);
  if (process.platform !== 'win32') {
    await writeFile(join(dir,'private'),'secret');
    await symlink('../private',join(rootDir,'alias.txt'));
    await symlink('.work/secret.txt',join(rootDir,'hidden.txt'));
    assert.equal(await status('/alias.txt'),403);
    assert.equal(await status('/hidden.txt'),403);
  }
});

test('局域网压缩模型和 WASM，支持条件请求和 HEAD，同名资源更新后立即失效', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'tv-static-'));
  const server = await startLanServer({rootDir, host: '127.0.0.1', port: 0, quiet: true});
  t.after(async () => {
    await server.close();
    await rm(rootDir, {recursive: true});
  });
  const get = (path, headers = {}, method = 'GET') =>
    fetch('http://127.0.0.1:' + server.port + path, {headers, method});
  const data = 'wood'.repeat(5000);
  const file = join(rootDir, 'forest.glb');
  await writeFile(file, data);
  const [packed, copy] = await Promise.all([get('/forest.glb'), get('/forest.glb')]);
  const length = packed.headers.get('content-length');
  const etag = packed.headers.get('etag');
  assert.ok(etag && Number(length) < data.length / 2);
  assert.equal(packed.headers.get('content-encoding'), 'gzip');
  assert.equal(packed.headers.get('vary'), 'Accept-Encoding');
  assert.equal(await packed.text(), data);
  assert.equal(await copy.text(), data);
  const head = await get('/forest.glb', {}, 'HEAD');
  assert.equal(head.headers.get('content-length'), length);
  assert.equal(await head.text(), '');
  const cached = await get('/forest.glb', {'if-none-match': '"other", ' + etag});
  assert.equal(cached.status, 304);
  assert.equal(await cached.text(), '');
  for (const value of ['identity', 'gzip;q=0, *;q=1', 'br']) {
    const response = await get('/forest.glb', {'accept-encoding': value, 'if-none-match': etag});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-encoding'), null);
    assert.equal(await response.text(), data);
  }
  await writeFile(file, data + '!');
  const updated = await get('/forest.glb', {'if-none-match': etag});
  assert.notEqual(updated.headers.get('etag'), etag);
  assert.equal(await updated.text(), data + '!');
  await writeFile(join(rootDir, 'physics.wasm'), data);
  const wasm = await get('/physics.wasm');
  assert.equal(wasm.headers.get('content-type'), 'application/wasm');
  assert.equal(await wasm.text(), data);
  const health = await get('/api/health');
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await health.json(), {ok:true});
  assert.equal((await get('/missing.glb')).status, 404);
});

test('游戏 HTTP 入口不公开测试物理引擎、服务端、依赖与构建目录',async t=>{
  const server=await startLanServer({host:'127.0.0.1',port:0,quiet:true});
  t.after(()=>server.close());
  const status=async path=>(await fetch('http://127.0.0.1:'+server.port+path,{method:'HEAD'})).status;
  for(const path of ['/tests/reference/cannon-es.min.js','/server/rooms.ts','/SERVER/player-authority.ts',
    '/node_modules/three/package.json','/tools/bundle.mjs','/tools/cg/stage.ts','/tools/cg/record.mjs',
    '/tools/cg/live.js','/play/sim.test.mjs','/AGENTS.md','/package-lock.json']){
    assert.equal(await status(path),403,path);
  }
  for(const path of ['/play/opening/live.ts','/packages/core/entities.ts','/play/vendor/rapier.wasm']){
    assert.equal(await status(path),200,path);
  }
});
