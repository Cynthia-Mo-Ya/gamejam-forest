import riverStones from '../../design/river-stones.json' with {type:'json'};
import defaultScene from '../../design/default-scene.json' with {type:'json'};
import {projectLayout, type MapSource, type SceneEdits} from './layout.ts';

// The northern cluster crosses the walkable boundary. Bring the four trunks
// in together, keeping their spacing. A fifth trunk is inside a cliff.
// Only adjust the exported positions, so later edits can move them freely.
const southOffsets = {'tree-134':6.5, 'tree-251':6.5, 'tree-344':6.5, 'copy-56':6.5, 'tree-046':4};
const originalEdits: SceneEdits['edits'] = defaultScene.edits;
function playableScene(scene: SceneEdits) {
  const edits = {...scene.edits};
  for (const [id, offset] of Object.entries(southOffsets)) {
    const pose = edits[id], original = originalEdits[id];
    if (!pose || !original || pose.p[0] !== original.p[0] || pose.p[2] !== original.p[2]) continue;
    const [x, h, z] = pose.p;
    edits[id] = {...pose, p:[x, h, z + offset]};
  }
  return {...scene, edits};
}

// Both the room simulation and each player start from the source map.
// A custom scene replaces the default placement data as a unit.
export function gameLayout<T extends MapSource>(layout: T, custom?: SceneEdits) {
  return projectLayout({stones:riverStones,...layout}, playableScene(custom ?? defaultScene), !custom);
}
