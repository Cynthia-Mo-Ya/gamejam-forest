// Browser development entry. The offline build supplies an embedded implementation.
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {petCatalog} from './pet-catalog.mjs';
import {vehicleFiles} from './vehicle-assets.mjs';
import {cleanValleyModel} from './valley-model.mjs';

export async function loadAssets() {
  const loader = new GLTFLoader();
  const rig = path => loader.loadAsync(path).then(({scene,animations}) => ({scene,animations}));
  const [layout, gltf, vehicles, bear, doudou, pets, tools] = await Promise.all([
    fetch('./design/layout.json').then(r => r.json()),
    loader.loadAsync('./scene/valley.glb'),
    Promise.all(Object.entries(vehicleFiles).map(async ([level, name]) => {
      const {scene} = await loader.loadAsync(`./assets/vehicles/${name}.glb`);
      return [level, scene];
    })),
    rig('./assets/bears/ranger.glb'),
    rig('./assets/characters/doudou.glb'),
    Promise.all(petCatalog.map(async ({id})=>[id,await rig('./assets/pets/'+id+'.glb')])),
    loader.loadAsync('./assets/tools/forestry.glb')
  ]);
  return {layout,model:cleanValleyModel(gltf.scene),vehicles:Object.fromEntries(vehicles),bear,doudou,pets:Object.fromEntries(pets),tools:tools.scene};
}
