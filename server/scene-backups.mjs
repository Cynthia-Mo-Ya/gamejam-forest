import {randomUUID} from 'node:crypto';
import {mkdir, readdir, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const limit = 5 * 1024 * 1024;
const generated = /^scene-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[a-f0-9-]{36}\.json$/;

async function writeBackup(directory, body) {
  await mkdir(directory, {recursive:true, mode:0o700});
  const name = 'scene-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID() + '.json';
  const file = join(directory, name);
  // Publish only complete JSON files, even if the server stops during a write.
  try {
    await writeFile(file + '.tmp', body, {flag:'wx', mode:0o600, flush:true});
    await rename(file + '.tmp', file);
  } finally {
    await rm(file + '.tmp', {force:true});
  }
  const names = (await readdir(directory)).filter(name => generated.test(name)).sort();
  for (const old of names.slice(0, -30)) await rm(join(directory, old), {force:true});
}

export function localEditor(req) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host);
}

// Only the editor served on this machine can write. There is no download route.
export async function saveSceneBackup(req, res, rootDir) {
  const scheme = req.socket.encrypted ? 'https' : 'http';
  const {host, origin} = req.headers;
  if (req.method !== 'POST') return res.writeHead(405).end();
  if (!localEditor(req) || origin !== scheme + '://' + host) return res.writeHead(403).end();
  if (req.headers['content-type'] !== 'application/json') return res.writeHead(415).end();
  if (Number(req.headers['content-length']) > limit) return res.writeHead(413).end();
  let body;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks);
    const scene = JSON.parse(body);
    if (scene?.format !== 'timber-valley-scene-v1' || !scene.env || !scene.edits || !scene.paint ||
        !Array.isArray(scene.copies) || !Array.isArray(scene.deleted) || !Array.isArray(scene.lamps))
      return res.writeHead(400).end();
  } catch {
    return res.writeHead(400).end();
  }
  try {
    await writeBackup(join(rootDir, '.work', 'scene-backups'), body);
    res.writeHead(204).end();
  } catch {
    res.writeHead(500).end();
  }
}
