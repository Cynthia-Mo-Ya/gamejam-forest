import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, copyFile, writeFile, rm, stat, utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startLanServer} from '../server/lan-server.ts';
import {invitationBase} from './lan/lan-ui.ts';
import {sceneFormat} from '../packages/core/scene-format.ts';
import {gzipSync} from 'node:zlib';
import {unpack,unpackResponse} from './data/unpack.ts';

test('在线场景按分块响应解压，离线版接受非零偏移的同一段字节，不读整包副本',async()=>{
  const input=Uint8Array.from({length:128003},(_,i)=>i%199);
  const compressed=gzipSync(input);
  const bytes=new Uint8Array(compressed.length+20);
  bytes.set(compressed,9);
  const view=bytes.subarray(9,9+compressed.length);
  const response={arrayBuffer:()=>assert.fail('整包读取'),body:new ReadableStream({
    start(c){
      for(let i=0;i<view.length;i+=13)c.enqueue(view.subarray(i,i+13));
      c.close();
    }
  })};
  assert.deepEqual(await unpackResponse(response),input);
  assert.deepEqual(await unpack(view),input);
  assert.deepEqual(view,new Uint8Array(compressed));
  await assert.rejects(unpackResponse(new Response(view.slice(0,-8))));
});

test('缺少流式解压时两种入口都使用同一套兼容解码',async t=>{
  const native=globalThis.DecompressionStream;
  t.after(()=>{globalThis.DecompressionStream=native});
  globalThis.DecompressionStream=undefined;
  const bytes=new TextEncoder().encode('豆豆谷地形与几何');
  const compressed=new Uint8Array(gzipSync(bytes));
  assert.deepEqual(await unpackResponse(new Response(compressed)),bytes);
  assert.deepEqual(await unpack(compressed),bytes);
});

test('邀请地址只替换回环主机，保留当前局域网地址或反代域名',()=>{
  const lanUrls = ['https://10.1.0.4:8443', 'https://192.168.0.5:8443'];
  const base = url => invitationBase(new URL(url), {lanUrls});
  assert.equal(base('https://127.0.0.1:8443'), lanUrls[0]);
  assert.equal(base('https://localhost:8443'), lanUrls[0]);
  assert.equal(base(lanUrls[1]+'/?room=V'), lanUrls[1]);
  assert.equal(base('https://games.example:9443'), 'https://games.example:9443');
  assert.equal(invitationBase(new URL('https://localhost'), {}), 'https://localhost');
});

async function fixture(t,development=true) {
  const rootDir = await mkdtemp(join(tmpdir(), 'forest-lan-'));
  const clientDir = join(rootDir, 'client');
  await mkdir(clientDir);
  await copyFile(new URL('../index.html', import.meta.url), join(rootDir,'index.html'));
  const server = await startLanServer({host:'127.0.0.1',port:0,quiet:true,development,rootDir,clientDir});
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
  assert.match(page, /npm run dev/);
  assert.match(page, /https:\/\/127\.0\.0\.1:8443\//);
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

test('跨工作树对照加载两种源码入口对应的玩家包，构建失效时保留原入口',async t=>{
  const {rootDir,clientDir,get}=await fixture(t,false);
  const source=join(rootDir,'index.html'),entry='boot-ABC12345.js';
  await writeFile(join(clientDir,entry),'// player');
  for(const ext of ['js','ts']){
    const original="./play/boot."+ext;
    const script="import('"+original+"')";
    await writeFile(source,'<html lang="zh"><head></head><script>'+script+'</script></html>');
    await writeFile(join(clientDir,'manifest.json'),JSON.stringify({
      audience:'player',entry,preload:[],sources:{'index.html':(await stat(source)).mtimeMs}
    }));
    const page=await (await get('/')).text();
    assert.ok(page.includes("import('/_lan/"+entry+"')"),page);
    assert.ok(!page.includes(original));
    await utimes(source,100,100);
    assert.ok((await (await get('/')).text()).includes(script));
  }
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
  assert.ok((await updated.text()).includes('./play/boot.ts'));
});

test('脚本失效时复用场景，模型、解码器、格式或分包失效时回退，重建无需重启',async t=>{
  const {rootDir,clientDir,get}=await fixture(t);
  const entry='boot-ABCDEFGH.js',loader='lan-scene-ABCDEFGH.js',chunk='chunk-00000000.js';
  const preload=['scene-11111111.json','geometry-22222222.bin'];
  const files=Object.fromEntries([entry,loader,chunk,...preload].map(name=>[name,4]));
  for(const name of Object.keys(files))await writeFile(join(clientDir,name),'data');
  const sources={};
  async function source(name){
    const path=join(rootDir,name);
    await writeFile(path,'source');
    sources[name]=(await stat(path)).mtimeMs;
  }
  for(const name of ['game.js','model.glb','restore.js'])await source(name);
  const scene={loader,format:sceneFormat,sources:['model.glb','restore.js'],files:[loader,chunk,...preload]};
  const publish=()=>writeFile(join(clientDir,'manifest.json'),JSON.stringify({entry,preload,sources,files,scene}));
  let tag;
  async function check(mode){
    const res=await get('/',tag?{'if-none-match':tag}:{});
    assert.equal(res.status,200);
    tag=res.headers.get('etag');
    const page=await res.text();
    assert.ok(page.includes(mode==='bundle'?'/_lan/'+entry:'./play/boot.ts'));
    assert.equal(page.includes('data-scene-loader="/_lan/'+loader+'"'),mode==='scene');
    for(const file of preload)assert.equal(page.includes('/_lan/'+file),mode!=='source');
    assert.equal((await get('/',{'if-none-match':tag})).status,304);
  }
  await publish();
  await check('bundle');
  // A development host can reuse the scene from a stripped player build.
  await writeFile(join(clientDir,'manifest.json'),JSON.stringify({audience:'player',entry,preload,sources,files,scene}));
  await check('scene');
  await publish();
  await check('bundle');
  await utimes(join(rootDir,'game.js'),100,100);
  await check('scene');
  for(const input of scene.sources){
    await utimes(join(rootDir,input),100,100);
    await check('source');
    await source(input);
    await publish();
    await check('scene');
  }
  for(const file of [chunk,loader,...preload]){
    await writeFile(join(clientDir,file),'tr');
    await check('source');
    await writeFile(join(clientDir,file),'data');
    await check('scene');
  }
  scene.format++;
  await publish();
  await check('source');
  scene.format=sceneFormat;
  await source('game.js');
  await publish();
  await check('bundle');
  await rm(join(clientDir,entry));
  await check('scene');
  await rm(join(clientDir,preload[1]));
  await check('source');
});

test('标题尚未就绪时撤回建房，旧对话框的完成与取消都不能干扰下一次进房',async t=>{
  const {createLanUi}=await import('./lan/lan-ui.ts');
  const dialogs=[],events=[];
  const load={querySelector:()=>dialogs.find(d=>d.open)};
  const hud={querySelector:q=>q==='.rg-load'?load:{}};
  for(const [key,value] of Object.entries({document:{querySelector:()=>hud},location:new URL('https://localhost/')})){
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else delete globalThis[key]});
    Object.defineProperty(globalThis,key,{value,configurable:true});
  }
  const ui=createLanUi({
    mountLobby(parent,options){
      const dialog={open:true,options};
      dialogs.push(dialog);
      return dialog;
    },
    mountRoomPanel(){return {update(){},dispose(){}}}
  },{async connect({room}){events.push(room)},disconnect(){events.push('cancel')}});
  ui.open(true);
  const first=dialogs[0].options.join({room:'林场一'});
  dialogs[0].open=false;
  dialogs[0].options.cancel();
  ui.open(false);
  const second=dialogs[1].options.join({room:'林场二'});
  ui.ready(()=>{},()=>{});
  await Promise.all([first,second]);
  dialogs[0].options.cancel();
  assert.deepEqual(events,['cancel','林场二']);
});

test('残缺或重复的房间列表可以重试，空列表与满房仍是正常状态',async()=>{
  const {readListing,roomCapacity}=await import('../packages/protocol/rooms.ts');
  const full={code:'林场A',hostName:'小林',count:roomCapacity,coins:50,bestOrder:9};
  assert.deepEqual(readListing({rooms:[]}),{rooms:[],lanUrls:[]});
  assert.deepEqual(readListing({rooms:[full]}).rooms,[full]);
  for(const data of [{},null,{rooms:[null]},{rooms:[full],lanUrls:[null]},
    {rooms:[{...full,coins:undefined}]},{rooms:[{...full,bestOrder:undefined}]},
    {rooms:[full,{...full,code:'林场a'}]},{rooms:[{...full,count:0}]},{rooms:[{...full,count:roomCapacity+1}]}]){
    assert.equal(readListing(data),undefined);
  }
});

test('房间链接绑定实例，公开网址和房间名中不携带邀请凭据',async()=>{
  const {roomInvitation}=await import('./lan/lan-ui.ts');
  const base='https://forest.example',room='橡树 & 小溪';
  const url=new URL(roomInvitation(base,{room,instance:'id1',invite:'secret'}));
  assert.equal(url.searchParams.get('room'),room);
  assert.equal(url.searchParams.get('join'),'id1');
  assert.equal(url.hash,'#invite=secret');
  assert.ok(!url.search.includes('secret'));
  assert.equal(new URL(roomInvitation(base,{room,instance:'id1'})).hash,'');
});

test('网络面板只报告实际选中的地址族和传输协议，不暴露 IP',async()=>{
  const {selectedRoute}=await import('./lan/direct-peer.ts');
  const stats=new Map([
    ['old',{type:'candidate-pair',state:'succeeded',remoteCandidateId:'other'}],
    ['route',{type:'transport',selectedCandidatePairId:'pair'}],
    ['pair',{type:'candidate-pair',localCandidateId:'client',remoteCandidateId:'server'}],
    ['client',{protocol:'udp'}],['other',{address:'192.0.2.1'}]
  ]);
  assert.equal(selectedRoute(stats),'UDP');
  stats.set('server',{address:'2001:db8::1'});
  assert.equal(selectedRoute(stats),'IPv6 · UDP');
  stats.set('server',{address:'192.0.2.2'});
  assert.equal(selectedRoute(stats),'IPv4 · UDP');
  stats.set('server',{address:'masked.local'});
  stats.set('client',{address:'2001:db8::3',protocol:'udp'});
  assert.equal(selectedRoute(stats),'IPv6 · UDP');
  stats.delete('route');
  assert.equal(selectedRoute(stats),'');
});
