// Keep this entry independent of Three and gameplay. The source client
// uses its own renderer, layout and scene restorer with these same bytes.
import {unpack} from './unpack.mjs';
import sceneUrl from '../.work/package-stage/scene.json';
import geometryUrl from '../.work/package-stage/geometry.bin';

async function read(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Cannot load ' + url);
  return response;
}

export function readScene() {
  return Promise.all([
    read(sceneUrl).then(r => r.json()),
    read(geometryUrl).then(r => r.arrayBuffer()).then(bytes=>unpack(new Uint8Array(bytes))),
  ]);
}
