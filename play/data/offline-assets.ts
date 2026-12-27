import {restoreScene} from './restore-scene.ts';
import layout from '../../design/layout.json';
import scene from '@scene/metadata';
import {unpack} from './unpack.ts';
import packed from '@scene/geometry';

export async function loadAssets(){
  return restoreScene(layout,scene,await unpack(packed));
}
