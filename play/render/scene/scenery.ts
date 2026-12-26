import * as T from '../../vendor/three.module.min.js';
import { propInstances } from '../../../packages/world/props.ts';
import { paint } from './palette.ts';
import { sceneLighting } from './lighting.ts';
import {dayLighting} from './sky-cycle.ts';
import type {Renderer} from '../../runtime/renderer.ts';
import type {Terrain,SceneEdits,ScenePaint} from '../../../packages/world/layout.ts';
import type {propPivots} from '../../../packages/world/props.ts';
import { staged } from '../../runtime/loading-steps.ts';

// Apply the published palette without reparenting live rooms, interactive
// props or camera-dependent models. Their transforms belong to the game.
const groups:Record<string,string[]> = {
  cabin: ['Carpentry_Cabin', 'Cabin_Furnishings'],
  tools: ['Carpentry_ToolShop', 'Interior_tools'],
  garage: ['Carpentry_Garage', 'Interior_garage'],
  denim: ['Carpentry_DenimShop', 'Interior_denim'],
  prize: ['Carpentry_PrizeShop', 'Interior_prize'],
  pets: ['Carpentry_PetShop', 'Interior_pets'],
  mill: ['Market_Scale', 'Carpentry_Scale', 'WeighStation'],
  den: ['Hollow_Den'],
  'station-valley': ['Cable_Valley_Terminal'],
  'station-mountain': ['Cable_Mountain_Terminal'],
  'north-bridge': ['Carpentry_NorthStone'],
  laundry: ['Detail_HomeLife'],
  fences: ['Roadside_Fences'],
  rack: ['Roadside_Yard', 'Roadside_RackLogs'],
};
// Bake each palette once per prop, never into the source. Clone the meshes
// so visibility (notably loose straw) and instance matrices stay independent.
export function placeProps(scene:T.Scene, layout:Terrain, source:keyof typeof propPivots, meshes:T.Object3D[]) {
  scene.remove(...meshes);
  const palettes = new Map<string|undefined,T.Object3D[]>();
  return propInstances(layout, source).map(({id, matrix, paint: colors}) => {
    const object = new T.Group();
    object.name = id;
    object.applyMatrix4(matrix);
    const key = colors && JSON.stringify(colors);
    const painted = palettes.get(key);
    for (const mesh of painted ?? meshes) object.add(mesh.clone());
    if (colors && !painted) {
      paint({id, category:'道具', object}, colors);
      palettes.set(key, object.children);
    }
    scene.add(object);
    return object;
  });
}

function* applyPaint(scene:T.Scene, colors:SceneEdits['paint']) {
  // The published palette includes hundreds of trees. Resolve the building
  // groups in one traversal and preserve the palette's original paint order.
  const byName = new Map<string,T.Object3D[]>();
  const buildings:{id:string;parts:ScenePaint;roots:T.Object3D[]}[]=[];
  for (const [id, parts] of Object.entries(colors)) {
    if (!parts||!Object.hasOwn(groups, id)) continue;
    const roots:T.Object3D[] = [];
    for (const name of groups[id]) byName.set(name, roots);
    buildings.push({ id, parts, roots });
  }
  if (!buildings.length) return;
  scene.traverse(node => byName.get(node.name)?.push(node));
  for (const { id, parts, roots } of buildings) {
    const object = { userData: {}, traverse: (fn:(node:T.Object3D)=>void) => roots.forEach((root) => root.traverse(fn)) };
    paint({ id, category: '建筑', object }, parts);
    yield;
  }
}
// Precompute linear colours. Only the transition needs to change the uniforms.
export const sceneEffects = staged(function* (scene:T.Scene, renderer:Renderer, data?:SceneEdits) {
  const lighting = sceneLighting(scene, renderer);
  if (!data) return { update: dayLighting(lighting) };
  yield* applyPaint(scene, data.paint);
  for (const lamp of data.lamps??[]) {
    if (!lamp.visible) continue;
    const group = new T.Group(),
      spot = lamp.kind === 'spot';
    group.position.fromArray(lamp.p);
    const [x,y,z]=lamp.r.map(T.MathUtils.degToRad);
    group.rotation.set(x,y,z);
    group.scale.fromArray(lamp.s);
    const light = spot ? new T.SpotLight() : new T.PointLight();
    light.color.set(lamp.color);
    light.intensity = lamp.intensity;
    light.distance = lamp.distance;
    if (spot && light instanceof T.SpotLight) {
      light.angle = T.MathUtils.degToRad(lamp.angle);
      light.penumbra = lamp.penumbra;
      light.target.position.set(0, -1, 0);
      group.add(light.target);
    }
    group.add(light);
    scene.add(group);
  }
  return { update: dayLighting(lighting, data.env) };
});
