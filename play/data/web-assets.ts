import type {SourceMap} from './scene-types.ts';
import {restoreScene} from './restore-scene.ts';
import {readJson,readPackedScene} from './packed-scene.ts';

export async function loadAssets(){
  const [layout,[scene,geometry]]=await Promise.all([
    readJson<SourceMap>('./design/layout.json'),
    readPackedScene('./play/dev/scene.json','./play/dev/geometry.bin'),
  ]);
  return restoreScene(layout,scene,geometry);
}
