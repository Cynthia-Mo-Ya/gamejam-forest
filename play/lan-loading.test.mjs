import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, copyFile, writeFile, rm, stat, utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startLanServer} from '../server/lan-server.mjs';
import {invitationBase} from './lan-ui.js';

test('邀请优先用同一网卡的 HTTPS 地址，保留反代域名和旧服务的 HTTP 入口',()=>{
  const lanUrls = ['http://10.1.0.4:8173', 'http://192.168.0.5:8173'];
  const httpsUrls = ['https://10.1.0.4:8443', 'https://192.168.0.5:8443'];
  const base = url => invitationBase(new URL(url), {lanUrls, httpsUrls});
  assert.equal(base('http://127.0.0.1:8173'), httpsUrls[0]);
  assert.equal(base('https://localhost:8443'), httpsUrls[0]);
  assert.equal(base(lanUrls[1]+'/?room=V'), httpsUrls[1]);
  assert.equal(base('https://games.example:9443'), 'https://games.example:9443');
  assert.equal(base('http://10.1.0.40:8173'), 'http://10.1.0.40:8173');
  assert.equal(invitationBase(new URL('http://localhost:8173'), {lanUrls}), lanUrls[0]);
  assert.equal(invitationBase(new URL('https://localhost'), {lanUrls}), 'https://localhost');
});

async function fixture(t) {
  const rootDir = await mkdtemp(join(tmpdir(), 'forest-lan-'));
  const clientDir = join(rootDir, 'client');
  await mkdir(clientDir);
  await copyFile(new URL('../index.html', import.meta.url), join(rootDir,'index.html'));
  const server = await startLanServer({host:'127.0.0.1',port:0,quiet:true,development:true,rootDir,clientDir});
  t.after(async () => {
    await server.close();
    await rm(rootDir, {recursive:true,force:true});
  });
  const get = (url,headers={},method='GET') => fetch('http://127.0.0.1:'+server.port+url,{headers,method});
  return {rootDir,clientDir,get};
}

test('游戏首页提供单人和多人选择，旧地址保留邀请，构建目录不提供单机入口', async t=>{
  const {get} = await fixture(t);
  const response = await get('/TimberValley.html?room=forest');
  assert.equal(response.redirected, true);
  assert.equal(response.url, new URL('/?room=forest', response.url).href);
  const page = await response.text();
  assert.match(page, /单人游戏/);
  assert.match(page, /多人游戏/);
  assert.match(page, /npm start/);
  assert.doesNotMatch(page, /TimberValley\.html/);
  assert.equal((await get('/.work/dist/TimberValley.html')).status, 403);
});

test('联机资源按浏览器支持压缩，协商缓存命中后不再传输，更新后立即生效', async t=>{
  const {rootDir,get} = await fixture(t);
  const path = join(rootDir,'scene.glb');
  const body = 'model data '.repeat(10000);
  await writeFile(path,body);
  const zip = {'accept-encoding':'gzip, deflate'};
  const results = await Promise.all(Array.from({length:4},()=>get('/scene.glb',zip)));
  for(const result of results) {
    assert.equal(result.headers.get('content-encoding'),'gzip');
    assert.equal(result.headers.get('vary'),'Accept-Encoding');
    assert.ok(Number(result.headers.get('content-length'))<body.length);
    assert.equal(await result.text(),body);
  }
  const headers = {...zip,'if-none-match':results[0].headers.get('etag')};
  const hit = await get('/scene.glb',headers);
  assert.equal(hit.status,304);
  assert.equal(await hit.text(),'');
  const plain = await get('/scene.glb',{...headers,'accept-encoding':'gzip;q=0, identity'});
  assert.equal(plain.headers.get('content-encoding'),null);
  assert.equal(await plain.text(),body);
  await writeFile(path,body+'new');
  assert.equal(await (await get('/scene.glb',headers)).text(),body+'new');
  const head = await get('/scene.glb',zip,'HEAD');
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
  assert.equal((await get('/api/rooms')).headers.get('cache-control'),'no-store');
});

test('联机包按版本长期缓存，源文件变更时回退到开发入口', async t=>{
  const {rootDir,clientDir,get} = await fixture(t);
  const source = join(rootDir,'index.html');
  const entry = 'boot-ABCDEFGH.js';
  const asset = 'geometry-00000001.bin';
  await writeFile(join(clientDir,entry),'// script');
  await writeFile(join(clientDir,asset),'packed');
  await writeFile(join(clientDir,'manifest.json'),JSON.stringify({
    entry,preload:[asset],sources:{[source]:(await stat(source)).mtimeMs}
  }));
  const response = await get('/');
  const html = await response.text();
  assert.ok(html.includes('data-development'));
  assert.ok(html.includes('/_lan/'+entry));
  assert.ok(html.includes('/_lan/'+asset));
  const data = await get('/_lan/'+asset);
  assert.match(data.headers.get('cache-control'),/immutable/);
  assert.equal(await data.text(),'packed');
  assert.equal((await get('/_lan/manifest.json')).status,404);
  await utimes(source,100,100);
  const updated = await get('/',{'if-none-match':response.headers.get('etag')});
  assert.equal(updated.status,200);
  assert.ok((await updated.text()).includes('./play/boot.js'));
});
