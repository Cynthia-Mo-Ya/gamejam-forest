import * as T from '../vendor/three.module.min.js';
import { propInstances } from '../../packages/world/props.js';
import { paint } from './paint.js';
import { sceneLighting } from './light.js';
import { dayPhase, dayPhases } from '../../packages/gameplay/day-cycle.js';
import { staged } from '../runtime/loading-steps.js';

// Match the editor's grouping without reparenting live rooms, interactive
// props or camera-dependent models. Their transforms belong to the game.
const groups = {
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
export function placeProps(scene, layout, source, meshes) {
  scene.remove(...meshes);
  const palettes = new Map();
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

function* applyPaint(scene, colors) {
  // The published palette includes hundreds of trees. Resolve the building
  // groups in one traversal and preserve the palette's original paint order.
  const byName = new Map(), buildings = [];
  for (const [id, parts] of Object.entries(colors)) {
    if (!Object.hasOwn(groups, id)) continue;
    const roots = [];
    for (const name of groups[id]) byName.set(name, roots);
    buildings.push({ id, parts, roots });
  }
  if (!buildings.length) return;
  scene.traverse(node => byName.get(node.name)?.push(node));
  for (const { id, parts, roots } of buildings) {
    const object = { userData: {}, traverse: (fn) => roots.forEach((root) => root.traverse(fn)) };
    paint({ id, category: '建筑', object }, parts);
    yield;
  }
}
// Precompute linear colours. Only the transition needs to change the uniforms.
const skyColors = values => Object.fromEntries(
  Object.entries(values).map(([key, value]) => [key, key.endsWith('Color') ? new T.Color(value) : value])
);

function dayLighting(lighting, daytime) {
  const skies = dayPhases.map(({values}, i) => skyColors(i === 0 && daytime ? {...values, ...daytime} : values));
  let previous;
  const mixed = {};
  return seconds => {
    const phase = dayPhase(seconds);
    // The valley moves the sun's target with the player even under a steady sky.
    if (phase === previous) return lighting.update();
    previous = phase;
    const index = Math.floor(phase), t = phase - index;
    const a = skies[index], b = skies[(index + 1) % skies.length];
    if (!t) return lighting.apply(a);
    for (const key in a) {
      if (a[key].isColor) {
        (mixed[key] ??= new T.Color()).lerpColors(a[key], b[key], t);
      } else if (key === 'azimuth') {
        // Keep the sun and its shadows on the shorter arc between presets.
        mixed[key] = a[key] + ((b[key] - a[key] + 540) % 360 - 180) * t;
      } else {
        mixed[key] = typeof a[key] === 'number' ? T.MathUtils.lerp(a[key], b[key], t) : a[key];
      }
    }
    lighting.apply(mixed);
  };
}

export const sceneEffects = staged(function* (scene, renderer, draft, playtest = true) {
  const lighting = sceneLighting(scene, renderer);
  if (!draft) return { update: dayLighting(lighting) };
  const lights = new T.Group();
  function updateLamps(lamps) {
    lights.traverse((object) => {
      if (object.isLight) object.dispose();
    });
    lights.clear();
    for (const lamp of lamps) {
      if (!lamp.visible) continue;
      const group = new T.Group(),
        spot = lamp.kind === 'spot';
      group.position.fromArray(lamp.p);
      group.rotation.set(...lamp.r.map(T.MathUtils.degToRad));
      group.scale.fromArray(lamp.s);
      const light = spot ? new T.SpotLight() : new T.PointLight();
      light.color.set(lamp.color);
      light.intensity = lamp.intensity;
      light.distance = lamp.distance;
      if (spot) {
        light.angle = T.MathUtils.degToRad(lamp.angle);
        light.penumbra = lamp.penumbra;
        light.target.position.set(0, -1, 0);
        group.add(light.target);
      }
      group.add(light);
      lights.add(group);
    }
  }
  yield* applyPaint(scene, draft.paint);
  scene.add(lights);
  updateLamps(draft.lamps);
  // Published scenery keeps its daytime palette while sharing the room clock.
  if (!playtest) return { update: dayLighting(lighting, draft.env) };
  lighting.apply(draft.env);
  return {
    update: lighting.update,
    preview(live) {
      draft.env = live.env;
      if (JSON.stringify(draft.lamps) !== JSON.stringify(live.lamps)) {
        draft.lamps = live.lamps;
        updateLamps(live.lamps);
      }
      lighting.apply(draft.env);
    },
  };
});
