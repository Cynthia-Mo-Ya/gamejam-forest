import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {faceAssets} from '../play/data/face-assets.ts';

// Hash both the immutable chunks and the unbundled resources used from HTML.
// Keep the entry, map, Rapier, sound and both rendering backends in one revision.
export async function buildCache(esbuild, outdir, files) {
  const html=readFileSync('index.html','utf8');
  const {sounds,...pictures}=faceAssets;
  const resources=new Set([
    ...Array.from(html.matchAll(/(?:href|src)="\.\/([^"]+)"/g), m=>m[1]),
    ...Object.values(pictures).map(file=>file.slice(2)),
    ...Object.values(sounds).map(file=>file.slice(2)),
    'assets/paper-map.png','play/vendor/rapier.wasm'
  ]);
  const dependencies=['play/runtime/game-cache.ts','packages/protocol/byte-range.ts','tools/build-cache.mjs','index.html',...resources];
  const paths=['/',...Array.from(resources,name=>'/'+name),
    ...Object.keys(files).sort().map(name=>'/_lan/'+name)];
  const hash=createHash('sha256').update(JSON.stringify(paths));
  for(const input of dependencies)hash.update(readFileSync(input));
  const version=hash.digest('hex').slice(0,20);
  await esbuild.build({
    entryPoints:['play/runtime/game-cache.ts'],outfile:outdir+'/valley-sw.js',
    bundle:true,minify:true,format:'iife',target:['chrome119','safari15'],
    define:{__VALLEY_CACHE__:JSON.stringify(version),__VALLEY_FILES__:JSON.stringify(paths)},
  });
  return {dependencies,version,paths};
}
