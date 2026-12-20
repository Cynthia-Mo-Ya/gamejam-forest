import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { get } from 'node:http';
import test from 'node:test';
import { startLanServer } from '../server/lan-server.mjs';

const track = await readFile(new URL('../assets/cinematics/opening.m4a', import.meta.url));
const size = track.length;

async function serve(t) {
  const lan = await startLanServer({ host: '127.0.0.1', port: 0, quiet: true });
  t.after(() => lan.close());
  const base = `http://127.0.0.1:${lan.port}`;
  return { server: lan.server, url: base + '/assets/cinematics/opening.m4a', base };
}

test('开场音轨 HEAD 返回类型与长度，完整 GET 正常播到结尾', async t => {
  const { url } = await serve(t);
  for (const method of ['HEAD', 'GET']) {
    const response = await fetch(url, { method });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'audio/mp4');
    assert.equal(response.headers.get('accept-ranges'), 'bytes');
    assert.equal(response.headers.get('content-length'), String(size));
    assert.equal(response.headers.get('content-range'), null);
    const data = Buffer.from(await response.arrayBuffer());
    if (method === 'HEAD') assert.equal(data.length, 0);
    else assert.ok(data.equals(track));
  }
});

test('开场音轨支持首字节探测、定长、尾段和开放区间请求', async t => {
  const { url } = await serve(t);
  for (const [range, start, end] of [
    ['bytes=0-1', 0, 1],
    ['bytes=64-127', 64, 127],
    ['bytes=-256', size - 256, size - 1],
    [`bytes=${size - 128}-`, size - 128, size - 1],
    [`bytes=${size - 16}-${size + 100}`, size - 16, size - 1],
  ]) {
    const response = await fetch(url, { headers: { Range: range } });
    assert.equal(response.status, 206, range);
    assert.equal(response.headers.get('content-type'), 'audio/mp4');
    assert.equal(response.headers.get('content-range'), `bytes ${start}-${end}/${size}`);
    assert.equal(response.headers.get('content-length'), String(end - start + 1));
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(track.subarray(start, end + 1)));
  }
});

test('开场音轨拒绝越界、反向、空区间及多段请求', async t => {
  const { url } = await serve(t);
  for (const range of [`bytes=${size}-`, 'bytes=8-4', 'bytes=-', 'bytes=-0', 'bytes=x-y', 'bytes=0-2,10-12']) {
    const response = await fetch(url, { headers: { Range: range } });
    assert.equal(response.status, 416, range);
    assert.equal(response.headers.get('content-range'), `bytes */${size}`);
    assert.equal((await response.arrayBuffer()).byteLength, 0);
  }
});

test('跳过开场可中断音轨下载，随后仍能读房间列表并重播', { timeout: 5000 }, async t => {
  const { url, base, server } = await serve(t);
  const closed = new Promise(resolve => {
    server.once('request', (_, res) => res.once('close', () => resolve(res.writableFinished)));
  });
  await new Promise((resolve, reject) => {
    get(url, { headers: { Range: 'bytes=0-' } }, response => {
      response.once('error', reject);
      response.once('data', () => {
        response.destroy();
        resolve();
      });
    }).once('error', reject);
  });
  assert.equal(await closed, false, '跳过时停止发送剩余音轨');
  const lobby = await fetch(base + '/api/rooms');
  assert.deepEqual((await lobby.json()).rooms, []);
  const replay = await fetch(url, { headers: { Range: 'bytes=0-1' } });
  assert.equal(replay.status, 206);
  assert.deepEqual(Buffer.from(await replay.arrayBuffer()), track.subarray(0, 2));
});
