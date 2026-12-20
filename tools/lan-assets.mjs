// Same packed scene as the offline client, without base64-wrapping the geometry.
import {restoreScene} from '../play/restore-scene.js';
import {unpack} from './unpack.mjs';
import layout from '../design/layout.json';
import sceneUrl from '../.work/package-stage/scene.json';
import geometryUrl from '../.work/package-stage/geometry.bin';

async function read(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Cannot load ' + url);
  return response;
}

export async function loadAssets() {
  const [scene, geometry] = await Promise.all([
    read(sceneUrl).then(r => r.json()),
    read(geometryUrl).then(r => r.arrayBuffer()).then(bytes=>unpack(new Uint8Array(bytes))),
  ]);
  return restoreScene(layout, scene, geometry);
}
