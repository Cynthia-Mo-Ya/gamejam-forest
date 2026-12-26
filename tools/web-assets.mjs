import {restoreScene} from '../play/data/restore-scene.ts';
import {readJson,readPackedScene} from './packed-scene.mjs';

export async function loadAssets(){
  const [layout,[scene,geometry]]=await Promise.all([
    readJson('./design/layout.json'),
    readPackedScene('./play/dev/scene.json','./play/dev/geometry.bin'),
  ]);
  return restoreScene(layout,scene,geometry);
}
