import * as T from '../vendor/three.module.min.js';
import { propInstances } from './props.js';
import { paint } from './paint.js';
import { sceneLighting, presets } from './light.js';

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
// Tint copies independently. In particular, a differently coloured copy
// must not recolour the shared source geometry or its siblings.
export function placeProps(scene, layout, source, meshes) {
  scene.remove(...meshes);
  return propInstances(layout, source).map(({id, matrix, paint: colors}) => {
    const object = new T.Group();
    object.name = id;
    object.applyMatrix4(matrix);
    for (const mesh of meshes) object.add(mesh.clone());
    if (colors) paint({id, category:'道具', object}, colors);
    scene.add(object);
    return object;
  });
}

function applyPaint(scene, colors) {
  for (const [id, parts] of Object.entries(colors)) {
    if (!Object.hasOwn(groups, id)) continue;
    const roots = [];
    scene.traverse((node) => {
      if (groups[id].includes(node.name)) roots.push(node);
    });
    const object = { userData: {}, traverse: (fn) => roots.forEach((root) => root.traverse(fn)) };
    paint({ id, category: '建筑', object }, parts);
  }
}
export function sceneEffects(scene, renderer, draft) {
  // The original game uses a south-west sun, with no altitude falloff.
  const original = {
    sunColor: '#ffdda3',
    sunIntensity: 3.94,
    azimuth: 232.03,
    elevation: 43.29,
    skyColor: '#468fce',
    horizonColor: '#ffeecf',
    cloudOpacity: 1,
    ambientColor: '#d1e5ff',
    groundColor: '#ffb968',
    ambientIntensity: 1.03,
    rimIntensity: 0.29,
    fogColor: '#f9e0c4',
    fogDensity: 0.0075,
    fogFalloff: 0,
    shadowStrength: 1,
  };
  let lighting;
  function apply(env) {
    lighting ??= sceneLighting(scene, renderer);
    lighting.apply(env);
  }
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
  if (draft) {
    applyPaint(scene, draft.paint);
    scene.add(lights);
    updateLamps(draft.lamps);
    apply(draft.env);
  }
  return {
    update() {
      lighting?.update();
    },
    select(index, live) {
      if (live) {
        draft.env = live.env;
        if (JSON.stringify(draft.lamps) !== JSON.stringify(live.lamps)) {
          draft.lamps = live.lamps;
          updateLamps(live.lamps);
        }
      }
      apply(index === 'base' ? (draft?.env ?? original) : index < 0 ? draft.env : presets[index].values);
    },
  };
}
