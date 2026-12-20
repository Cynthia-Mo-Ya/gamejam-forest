import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startLanServer} from './lan-server.mjs';

test('本机场景备份只接受同源 JSON，轮换 30 份，保留用户文件且不对外提供下载', async t => {
  const rootDir = await mkdtemp(join(tmpdir(), 'tv-backups-'));
  const dir = join(rootDir, '.work', 'scene-backups');
  const server = await startLanServer({rootDir, host:'127.0.0.1', port:0, quiet:true});
  t.after(async () => {
    await server.close();
    await rm(rootDir, {recursive:true});
  });
  const origin = 'http://127.0.0.1:' + server.port;
  const endpoint = origin + '/api/scene-backup';
  const submit = async (body, headers) => (await fetch(endpoint, {
    method:'POST', headers:{origin, 'Content-Type':'application/json', ...headers}, body
  })).status;
  const scene = {format:'timber-valley-scene-v1', env:{}, edits:{}, paint:{}, copies:[], deleted:[], lamps:[]};
  await writeFile(join(rootDir, 'index.html'), '<html lang="zh">');
  assert.match(await (await fetch(origin)).text(), /data-scene-backup/);
  assert.equal((await fetch(endpoint)).status,405);
  assert.equal(await submit('{}', {origin:'http://localhost:8000'}),403);
  assert.equal(await submit('{}', {'Content-Type':'text/plain'}),415);
  assert.equal(await submit('x'.repeat(5*1024*1024+1)),413);
  assert.equal(await submit('{'),400);
  assert.equal(await submit('{}'),400);
  assert.equal(await submit(JSON.stringify(scene)),204);
  await writeFile(join(dir,'scene-手动保存.json'),'keep');
  for(let i=1;i<=31;i++){
    scene.env.azimuth = i;
    assert.equal(await submit(JSON.stringify(scene)),204);
  }
  const files = (await readdir(dir)).sort();
  assert.equal(files.length,31);
  assert.equal(await readFile(join(dir,'scene-手动保存.json'),'utf8'),'keep');
  const latest = files.filter(f=>/^scene-\d/.test(f)).at(-1);
  assert.deepEqual(JSON.parse(await readFile(join(dir, latest),'utf8')),scene);
  assert.equal((await fetch(origin+'/.work/scene-backups/'+latest)).status,403);
});
