// Browser development entry. The offline build supplies an embedded implementation.
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {vehicleFiles} from './vehicle-assets.mjs';

export async function loadAssets() {
  const loader = new GLTFLoader();
  const [layout, gltf, vehicles, bear] = await Promise.all([
    fetch('./design/layout.json').then(r => r.json()),
    loader.loadAsync('./scene/valley.glb'),
    Promise.all(Object.entries(vehicleFiles).map(async ([level, name]) => {
      const {scene} = await loader.loadAsync(`./assets/vehicles/${name}.glb`);
      return [level, scene];
    })),
    loader.loadAsync('./assets/bears/ranger.glb').then(({scene,animations}) => ({scene,animations}))
  ]);
  return {layout, model:gltf.scene, vehicles:Object.fromEntries(vehicles), bear};
}
