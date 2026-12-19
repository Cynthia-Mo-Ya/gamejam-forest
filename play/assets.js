// Browser development entry. The offline build supplies an embedded implementation.
import {GLTFLoader} from './vendor/GLTFLoader.js';

export async function loadAssets() {
  const [layout, gltf] = await Promise.all([
    fetch('./design/layout.json').then(r => r.json()),
    new GLTFLoader().loadAsync('./scene/valley.glb')
  ]);
  return {layout, model:gltf.scene};
}
