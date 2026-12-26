import {restoreScene} from '../play/data/restore-scene.ts';
import layout from '../design/layout.json';
import scene from '../.work/package-stage/scene.json';
import {unpack} from './unpack.mjs';
import packed from '../.work/package-stage/geometry.bin';

export async function loadAssets(){
  return restoreScene(layout,scene,await unpack(packed));
}
