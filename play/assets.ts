import type {Mesh} from 'three';
import type {SourceMap,GameAssets,PackedScene} from './data/scene-types.ts';
interface SceneLoader {readScene():Promise<[PackedScene,Uint8Array<ArrayBuffer>]>}

// Browser development entry. The offline build supplies an embedded implementation.
import {petCatalog} from '../packages/gameplay/pet-catalog.ts';
import {vehicleFiles} from './data/vehicle-assets.ts';
import {studioModel,studioShaders} from './data/face-assets.ts';
import {cleanValleyModel} from './data/valley-model.ts';

export async function loadAssets():Promise<GameAssets> {
  const layoutRequest:Promise<SourceMap> = fetch('./design/layout.json').then(r => {
    if(!r.ok)throw Error('读取林场地图失败 '+r.status);
    return r.json();
  });
  const sceneLoader = document.documentElement.dataset.sceneLoader;
  if (sceneLoader) {
    try {
      const [layout, {restoreScene}, [scene, bytes]] = await Promise.all([
        layoutRequest,
        import('./data/restore-scene.ts'),
        import(sceneLoader).then((m:SceneLoader) => m.readScene()),
      ]);
      return await restoreScene(layout, scene, bytes);
    } catch (error) {
      console.warn('场景包读取失败，改用原始模型', error);
    }
  }
  const {GLTFLoader} = await import('./vendor/GLTFLoader.js');
  const loader = new GLTFLoader();
  const rig = (path:string) => loader.loadAsync(path).then(({scene,animations}) => ({scene,animations}));
  const [layout, gltf, vehicles, bear, doudou, pets, tools, bean, shaders] = await Promise.all([
    layoutRequest,
    loader.loadAsync('./scene/valley.glb'),
    Promise.all(Object.entries(vehicleFiles).map(async ([level, name]) => {
      const {scene} = await loader.loadAsync(`./assets/vehicles/${name}.glb`);
      return [level, scene] as const;
    })),
    rig('./assets/bears/ranger.glb'),
    rig('./assets/characters/doudou.glb'),
    Promise.all(petCatalog.map(async ({id})=>[id,await rig('./assets/pets/'+id+'.glb')] as const)),
    loader.loadAsync('./assets/tools/forestry.glb'),
    loader.loadAsync(studioModel),
    Promise.all(Object.entries(studioShaders).map(async ([name,path])=>{
      const response=await fetch(path);
      if(!response.ok)throw Error('Missing studio shader '+name);
      return [name,await response.text()] as const;
    }))
  ]);
  const mesh=bean.scene.getObjectByProperty('isMesh',true) as Mesh|undefined;
  if(!mesh)throw Error('捏脸模型缺少网格');
  const studio={geometry:mesh.geometry,shaders:Object.fromEntries(shaders)};
  return {layout,model:cleanValleyModel(gltf.scene),vehicles:Object.fromEntries(vehicles),bear,doudou,pets:Object.fromEntries(pets),tools:tools.scene,studio};
}
