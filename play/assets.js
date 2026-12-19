// Browser development entry. The offline build supplies an embedded implementation.
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {petCatalog} from './pet-catalog.mjs';
import {vehicleFiles} from './vehicle-assets.mjs';

// Keep the pet-lodge's authored displays and all Ranger bear placeholders.
// These are only the old wild encounter meshes that must not enter runtime.
const removedWildlife=/^(Hive_|Bees_|Animal_(?:Deer|Fox|Hare|Owl)(?:_|$))/;
function stripNonBearWildlife(scene){
  const remove=[];
  scene.traverse(node=>{if(removedWildlife.test(node.name))remove.push(node)});
  for(const node of remove)node.removeFromParent();
  return scene;
}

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
  return {layout,model:stripNonBearWildlife(gltf.scene),vehicles:Object.fromEntries(vehicles),bear,doudou,pets:Object.fromEntries(pets),tools:tools.scene};
}
