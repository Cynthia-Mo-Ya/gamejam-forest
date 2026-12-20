import {restoreAssets} from './packed-scene.mjs';
import layout from '../design/layout.json';
import scene from '../.work/package-stage/scene.json';
import bytes from '../.work/package-stage/geometry.bin';

export function loadAssets() {
  return restoreAssets(layout,scene,bytes);
}
