// Same packed scene as the offline client, without base64-wrapping the geometry.
import {restoreScene} from '../play/data/restore-scene.ts';
import {readScene} from './lan-scene.mjs';
import layout from '../design/layout.json';

export async function loadAssets() {
  const [scene, geometry] = await readScene();
  return restoreScene(layout, scene, geometry);
}
