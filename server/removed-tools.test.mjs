import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startLanServer} from './lan-server.mjs';

for (const development of [false, true]) {
  test((development?'开发服':'网页服')+'移除旧场景写入接口，保留且隔离已有的本地文件', async t => {
    const rootDir = await mkdtemp(join(tmpdir(), 'tv-published-map-'));
    t.after(() => rm(rootDir, {recursive:true}));
    const dir = join(rootDir, '.work', 'scene-backups');
    const saved = 'scene-手动保存.json';
    await writeFile(join(rootDir, 'index.html'), '<html lang="zh">');
    await mkdir(dir, {recursive:true});
    await writeFile(join(dir, saved), 'keep');
    await symlink(join(dir, saved), join(rootDir, 'shortcut.json'));
    const server = await startLanServer({rootDir, host:'127.0.0.1', port:0, quiet:true, development});
    try {
      const origin = 'http://127.0.0.1:' + server.port;
      const html = await (await fetch(origin)).text();
      assert.doesNotMatch(html,/data-scene-backup/);
      assert.equal(html.includes('data-dev-tools'),development);
      const endpoint = origin + '/api/scene-backup';
      const scene = {format:'timber-valley-scene-v1', env:{}, edits:{}, paint:{}, copies:[], deleted:[], lamps:[]};
      assert.equal((await fetch(endpoint)).status,404);
      const response = await fetch(endpoint, {
        method:'POST', headers:{origin, 'Content-Type':'application/json'}, body:JSON.stringify(scene)
      });
      assert.equal(response.status,404);
      assert.deepEqual(await readdir(dir),[saved]);
      assert.equal(await readFile(join(dir,saved),'utf8'),'keep');
      assert.equal((await fetch(origin+'/.work/scene-backups/'+saved)).status,403);
      assert.equal((await fetch(origin+'/shortcut.json')).status,403);
    } finally {
      await server.close();
    }
  });
}
