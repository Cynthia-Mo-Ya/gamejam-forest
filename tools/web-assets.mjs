import {restoreScene} from '../play/restore-scene.js';
import {unpack} from './unpack.mjs';

async function read(path){
  const response=await fetch(path);
  if(!response.ok)throw Error('Missing asset '+path);
  return response;
}

export async function loadAssets(){
  const [layout,scene,geometry]=await Promise.all([
    read('./design/layout.json').then(r=>r.json()),
    read('./play/dev/scene.json').then(r=>r.json()),
    read('./play/dev/geometry.bin').then(r=>r.arrayBuffer()).then(bytes=>unpack(new Uint8Array(bytes)))
  ]);
  return restoreScene(layout,scene,geometry);
}
