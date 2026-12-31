import {byteRange} from '../packages/protocol/byte-range.ts';
import type {IncomingMessage, ServerResponse, OutgoingHttpHeaders} from 'node:http';
import {createReadStream} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {gzip} from 'node:zlib';
import {sceneFormat} from '../packages/core/scene-format.ts';

interface AssetOptions {
  trialVersion?: string;
  clientDir?: string | null;
  development?: boolean;
  quiet?: boolean;
}

interface Manifest {
  version?: string;
  audience?: string;
  entry: string;
  preload: string[];
  sources: Record<string,number>;
  files?: Record<string,number>;
  scene?: {format: number; loader: string; sources: string[]; files: string[]};
}

interface ClientBuild {
  mode: 'source' | 'scene' | 'bundle';
  reason: string;
  preload?: string[];
  version?: string;
  entry?: string;
  loader?: string;
}

const MIME: Record<string,string> = {
  '.html': 'text/html; charset=utf-8',
  '.tsx': 'text/javascript; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

const compress = promisify(gzip);
const packFile = /^\/_lan\/([\w-]+-[A-Z0-9]{8}\.(?:js|bin|json))$/;
const compressible = /\.(?:js|ts|mjs|html|css|json|glb|gltf|ttf|svg|wasm|wav|gdshader|gdshaderinc)$/i;

const budget = 32 * 1024 * 1024;

// Check both the URL and the resolved target. A symlink in the project must
// never publish the server's private credentials or a hidden workspace.
function privatePath(root: string, file: string) {
  const name = path.relative(root, file);
  const [first]=name.toLowerCase().split(path.sep);
  // Gameplay, including the opening, is self-contained under play and packages.
  return path.isAbsolute(name) || name.split(path.sep).some(part => part.startsWith('.')) ||
    ['tests','server','node_modules','artifacts','抖音版','tools'].includes(first) ||
    /^(?:package(?:-lock)?\.json|tsconfig(?:\..*)?\.json|.*\.md)$/i.test(path.basename(name)) ||
    /\.(?:test\.[cm]?[jt]s|pem|key|p12|pfx|jks|crt|cer)$/i.test(name);
}

// A specific refusal takes precedence over the wildcard.
function acceptsGzip(header = '') {
  let wildcard = false;
  for (const token of header.toLowerCase().split(',')) {
    const [codec, quality] = token.trim().split(/\s*;\s*q\s*=\s*/);
    const allowed = quality === undefined || Number(quality) > 0;
    if (codec === 'gzip') return allowed;
    if (codec === '*') wildcard = allowed;
  }
  return wildcard;
}

// Safari probes the first bytes before it requests the opening soundtrack.
// Read just the requested interval, and stop disk I/O when the player skips.
function serveMedia(req: IncomingMessage, res: ServerResponse, filePath: string, size: number, headers: OutgoingHttpHeaders) {
  if (res.destroyed) return;
  headers['Accept-Ranges'] = 'bytes';
  let start = 0, end = size - 1;
  const header = req.headers.range;
  const partial = req.method === 'GET' && header !== undefined;
  if (partial) {
    const range = byteRange(header, size);
    if (!range) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 });
      return res.end();
    }
    start = range.start;
    end = range.end;
    headers['Content-Range'] = range.contentRange;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(partial ? 206 : 200, headers);
  if (req.method === 'HEAD' || !size) return res.end();
  const stream = createReadStream(filePath, { start, end });
  res.once('close', () => stream.destroy());
  stream.once('error', () => res.destroy());
  stream.pipe(res);
}

// A gameplay edit requires a fresh entry but can keep the converted models.
// Old manifests have just one validity check and cannot safely split the two.
async function currentBuild(project: string, dir: string, development: boolean): Promise<ClientBuild> {
  const raw = (reason: string): ClientBuild => ({mode:'source',reason});
  try {
    const {version,audience,entry,preload,sources,scene,files={}}: Manifest = JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));
    if (scene && scene.format !== sceneFormat) return raw('场景格式已变化');
    const outputs = new Set([entry,...preload,...Object.keys(files)]);
    if (scene) {
      outputs.add(scene.loader);
      for (const file of scene.files) outputs.add(file);
    }
    for (const name of outputs) {
      if (name==='valley-sw.js' && /^[a-f0-9]{20}$/.test(version ?? '')) continue;
      if (typeof name !== 'string' || !packFile.test('/_lan/'+name)) return raw('资源文件名无效');
    }
    const changed = new Set<string>(), missing = new Set<string>();
    await Promise.all([
      ...Object.entries(sources).map(async ([name,mtime])=>{
        const stat = await fs.stat(path.resolve(project,name)).catch(()=>null);
        if (stat?.mtimeMs !== mtime) changed.add(name);
      }),
      ...Array.from(outputs, async name=>{
        const stat = await fs.stat(path.join(dir,name)).catch(()=>null);
        if (!stat?.isFile() || !stat.size || (files[name]!=null && stat.size!==files[name])) missing.add(name);
      }),
    ]);
    if (scene) {
      const stale = scene.sources.find(name=>!Object.hasOwn(sources,name)||changed.has(name));
      if (stale) return raw('场景输入已变化 '+stale);
      const lost = [scene.loader,...preload,...scene.files].find(name=>missing.has(name));
      if (lost) return raw('场景文件缺失或不完整 '+lost);
    }
    // A source development server may share the converted scene, but the
    // published player entry has no developer panel or its commands.
    if (development && audience === 'player') {
      const reason = '开发服使用源码入口';
      return scene ? {mode:'scene',loader:scene.loader,preload,reason} : raw(reason);
    }
    const input = Object.keys(sources).find(name=>changed.has(name));
    const absent = Array.from(outputs).find(name=>missing.has(name));
    if (!input && !absent) return {mode:'bundle',entry,preload,version,reason:entry};
    const reason = input ? '脚本或配置已变化 '+input : '构建文件缺失或不完整 '+absent;
    return scene ? {mode:'scene',loader:scene.loader,preload,reason} : raw(reason);
  } catch (error) {
    return raw(error instanceof Error && 'code' in error && error.code==='ENOENT'?'未生成联机包':'联机包清单无效');
  }
}

export function staticFiles(directory: string,{clientDir=null,development=false,quiet=false,trialVersion}: AssetOptions={}) {
  const root = path.resolve(directory);
  let realRoot: string | undefined, realClientDir: string | undefined;
  const cache = new Map<string,Buffer>(), pending = new Map<string,Promise<Buffer>>();
  let size = 0, lastStatus: string | undefined, checking: Promise<ClientBuild> | null = null;

  // Reuse only finished, compressed assets. Players entering a new room
  // together share one read and one compression job per asset revision.
  function packed(file: string, tag: string, read: ()=>Promise<Uint8Array>) {
    const key = file + tag;
    if (cache.has(key)) {
      const bytes = cache.get(key)!;
      cache.delete(key);
      cache.set(key, bytes);
      return bytes;
    }
    if (pending.has(key)) return pending.get(key)!;
    const job = read().then(bytes => compress(bytes, {level: 5})).then(bytes => {
      if (bytes.length > budget) return bytes;
      while (size + bytes.length > budget) {
        const oldest = cache.keys().next().value!;
        size -= cache.get(oldest)!.length;
        cache.delete(oldest);
      }
      cache.set(key, bytes);
      size += bytes.length;
      return bytes;
    }).finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  }

  return async function serve(req: IncomingMessage, res: ServerResponse, pathname: string) {
    try {
      const name = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
      const asset = clientDir && name.match(packFile);
      const ui = name==='/packages/ui/browser.tsx';
      const service = name === '/valley-sw.js' && clientDir && !development;
      const target = service ? path.join(clientDir!,'valley-sw.js') : asset ? path.join(clientDir!, asset[1]) : path.resolve(root, '.' + name);
      if (!asset && !service && privatePath(root, target)) return res.writeHead(403).end('Forbidden');
      const file = await fs.realpath(target);
      const base = asset || service ? (realClientDir ??= await fs.realpath(clientDir!)) : (realRoot ??= await fs.realpath(root));
      if (privatePath(base, file)) return res.writeHead(403).end('Forbidden');
      const stat = await fs.stat(file);
      if (!stat.isFile()) return res.writeHead(404).end('Not Found');
      const html = name === '/index.html';
      const local = html && development && req.socket.remoteAddress === req.socket.localAddress;
      // Share concurrent lobby checks, but always recheck on the next refresh.
      const build = (html || service) && clientDir ? await (checking ??= currentBuild(root, clientDir, development)
        .finally(()=>{checking=null})) : null;
      if (trialVersion && build && build.version!==trialVersion)
        return res.writeHead(503).end('Player build changed. Restart npm run public.');
      if (service && !build?.version) return res.writeHead(404).end('No player build');
      if (build && !quiet) {
        const mode = {bundle:'完整加速包',scene:'最新源码和缓存场景',source:'源码和原始模型'}[build.mode];
        const status = '[联机资源] '+mode+'（'+build.reason+'）';
        if (status !== lastStatus) console.log(status);
        lastStatus = status;
      }
      const zip = !ui && stat.size > 700 && compressible.test(file) && acceptsGzip(req.headers['accept-encoding']);
      const revision = build?.version || build?.entry || build?.loader || 'src';
      const etag = `W/"${stat.ino}-${stat.size}-${stat.mtimeMs}-${stat.ctimeMs}-${revision}-${+development}-${+local}-${+zip}"`;
      const headers: OutgoingHttpHeaders = {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': asset ? (trialVersion?'private':'public')+', max-age=31536000, immutable' : 'no-cache',
        'Vary':'Accept-Encoding', 'ETag':etag,
      };
      if (build?.version) headers['X-Valley-Build'] = build.version;
      if (zip) headers['Content-Encoding'] = 'gzip';
      const tags = req.headers['if-none-match']?.split(',').map(s=>s.trim());
      if(ui){
        delete headers.ETag;
        headers['Cache-Control']='no-store';
      }
      if (!ui && (tags?.includes(etag) || tags?.includes('*'))) return res.writeHead(304,headers).end();

      if (headers['Content-Type'] === 'audio/mp4' || headers['Content-Type'] === 'video/mp4') {
        return serveMedia(req, res, file, stat.size, headers);
      }

      async function read() {
        if (ui) {
          const {build} = await import('esbuild');
          const {outputFiles} = await build({entryPoints:[file],write:false,bundle:true,minify:true,format:'esm',
            target:['chrome119','safari15'],platform:'browser'});
          return outputFiles[0].contents;
        }
        const data = await fs.readFile(file);
        if (file.endsWith('.ts')) {
          const {stripTypeScriptTypes} = await import('node:module');
          return Buffer.from(stripTypeScriptTypes(data.toString('utf8')));
        }
        if (!html) return data;
        let page = data.toString('utf8');
        if (development) page = page.replace('<html ', '<html data-dev-tools ');
        if (local) page = page.replace('<html ', '<html data-development ');
        if (build?.version) page = page.replace('<html ',`<html data-offline-build="${build.version}" `);
        if (build?.preload) {
          const links = build.preload.map(asset=>
            `<link rel="preload" as="fetch" crossorigin href="/_lan/${asset}">`).join('\n');
          page = page.replace('</head>',links+'\n</head>');
          // The comparison server also serves the pre-TypeScript worktree.
          if (build.entry) page = page.replace(/\.\/play\/boot\.[jt]s(?=['"])/,'/_lan/'+build.entry);
          else page = page.replace('<html ',`<html data-scene-loader="/_lan/${build.loader}" `);
        }
        return Buffer.from(page);
      }
      const head = req.method === 'HEAD';
      const data = ui ? await read() : zip ? await packed(file,etag,read) : head && !html && !file.endsWith('.ts') ? null : await read();
      headers['Content-Length'] = data?.length ?? stat.size;
      res.writeHead(200,headers).end(head ? undefined : data);
    } catch (err) {
      if (err instanceof URIError) return res.writeHead(400).end('Bad Request');
      res.writeHead(404).end('Not Found');
    }
  };
}
