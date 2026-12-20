import fs from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {gzip} from 'node:zlib';

const compress = promisify(gzip);
const packFile = /^\/_lan\/([\w-]+-[A-Z0-9]{8}\.(?:js|bin|json))$/;
const compressible = /\.(?:js|mjs|html|css|json|glb|gltf|bin|ttf|svg|wasm|wav|gdshader|gdshaderinc)$/i;

function acceptsGzip(value = '') {
  const encodings = value.toLowerCase().split(',').map(s=>s.trim());
  const accepted = encodings.find(s=>/^gzip(?:\s*;|$)/.test(s)) ?? encodings.find(s=>s.startsWith('*'));
  return accepted !== undefined && !/;\s*q\s*=\s*0(?:\.0*)?\s*$/.test(accepted);
}

// A developer editing source should see those changes even before the next build.
async function currentBuild(project, dir) {
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));
    await Promise.all(Object.entries(manifest.sources).map(async ([name,mtime])=>{
      if ((await fs.stat(path.resolve(project,name))).mtimeMs !== mtime) throw Error('Stale build');
    }));
    return manifest;
  } catch {
    return null;
  }
}

export function createStaticFiles({rootDir, project, clientDir, development, mime}) {
  const root = path.resolve(rootDir);
  // Multiple browsers often ask for the same model at the same time. Share the
  // in-flight compression and keep a bounded cache of completed responses.
  const pending = new Map(), cache = new Map();
  let total = 0;
  const limit = 48 * 1024 * 1024;
  async function encoded(key, read) {
    if (cache.has(key)) return cache.get(key);
    if (pending.has(key)) return pending.get(key);
    const job = read().then(data=>compress(data, {level:5}));
    pending.set(key, job);
    try {
      const bytes = await job;
      if (bytes.length <= limit) {
        while (total + bytes.length > limit) {
          const oldest = cache.keys().next().value;
          total -= cache.get(oldest).length;
          cache.delete(oldest);
        }
        cache.set(key, bytes);
        total += bytes.length;
      }
      return bytes;
    } finally {
      pending.delete(key);
    }
  }

  return async function serve(req, res, pathname) {
    try {
      const name = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
      const packed = clientDir && name.match(packFile);
      const file = packed ? path.join(clientDir, packed[1]) : path.resolve(root, '.' + name);
      const relative = path.relative(root,file);
      if (!packed && (relative.startsWith('..') || relative.startsWith('.work' + path.sep))) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      const stat = await fs.stat(file);
      if (!stat.isFile()) return res.writeHead(404).end('Not Found');
      const html = name === '/index.html';
      const local = html && development && req.socket.remoteAddress === req.socket.localAddress;
      const build = html && clientDir && await currentBuild(project, clientDir);
      const zip = stat.size > 700 && compressible.test(file) && acceptsGzip(req.headers['accept-encoding']);
      const etag = `W/"${stat.ino}-${stat.size}-${stat.mtimeMs}-${build?.entry || 'src'}-${+local}-${+zip}"`;
      const headers = {
        'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': packed ? 'public, max-age=31536000, immutable' : 'no-cache',
        'Vary':'Accept-Encoding', 'ETag':etag,
      };
      if (zip) headers['Content-Encoding'] = 'gzip';
      const tags = req.headers['if-none-match']?.split(',').map(s=>s.trim());
      if (tags?.includes(etag) || tags?.includes('*')) return res.writeHead(304,headers).end();

      async function read() {
        const data = await fs.readFile(file);
        if (!html) return data;
        let page = data.toString('utf8');
        if (local) page = page.replace('<html ', '<html data-development ');
        if (build) {
          const links = build.preload.map(asset=>
            `<link rel="preload" as="fetch" crossorigin href="/_lan/${asset}">`).join('\n');
          page = page.replace('./play/boot.js','/_lan/'+build.entry).replace('</head>',links+'\n</head>');
        }
        return Buffer.from(page);
      }
      const data = zip ? await encoded(file+etag,read) : await read();
      headers['Content-Length'] = data.length;
      res.writeHead(200,headers).end(req.method==='HEAD' ? undefined : data);
    } catch (err) {
      if (err instanceof URIError) return res.writeHead(400).end('Bad Request');
      res.writeHead(404).end('Not Found');
    }
  };
}
