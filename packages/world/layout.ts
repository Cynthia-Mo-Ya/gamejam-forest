import type {Geography} from '../core/geography.ts';
import type {Point} from '../core/math.ts';
import {surface} from '../gameplay/travel.ts';
import {trunkFrame,rootDepth} from '../gameplay/trunk-frame.ts';

export interface Transform {
  p: number[];
  r: number[];
  s: number[];
  visible?: boolean;
}
export interface Swatch {tint:string | number; mix:number}
export type ScenePaint=Record<string,Swatch | undefined>;
type Lamp=Transform & {color:string|number;intensity:number;distance:number} & (
  {kind:'point'} | {kind:'spot';angle:number;penumbra:number}
);
export interface SceneEdits {
  env?:Partial<typeof import('../gameplay/lighting-presets.ts').daylight>;
  lamps?:Lamp[];
  edits: Record<string, Transform | undefined>;
  paint: Record<string, ScenePaint | undefined>;
  deleted: string[];
  copies: (Transform & {source:string; id:string})[];
}
export interface TreeSeed extends Point {
  kind?: string;
  grove?: string | null;
  depthScale?: number;
  heightScale?: number;
  seedIndex?: number;
  seedX?: number;
  turn?: number;
  paint?: ScenePaint;
  scale: number;
  rootOffset?: number;
}
export interface RiverStone extends Point {
  angle: number;
  rx: number;
  rz: number;
  top: number;
  small?:boolean;
  ford?:boolean;
  paint?:ScenePaint;
}
export interface Terrain extends Geography {
  customScene?:boolean;
  sceneData?:SceneEdits;
  trees?:Point[];
  originalTrees?:Point[];
  stones?:RiverStone[];
}
export interface MapSource {
  width: number;
  height: number;
  trees: TreeSeed[];
  stones?: RiverStone[];
}
type Projected<T, Placement> = T & Point & {paint:ScenePaint|undefined} & Placement;

// The scene uses Three.js metres. Simulation coordinates start at the
// north-west corner. Keep original indices as seeds even after deletion.
const degrees = Math.PI / 180;
export function sceneInstances(data: SceneEdits, id: string) {
  const rows = [];
  if (!data.deleted.includes(id)) rows.push({ id, pose: data.edits[id], paint: data.paint[id] });
  for (const copy of data.copies)
    if (copy.source === id)
      rows.push({ id: copy.id, pose: data.edits[copy.id] || copy, paint: data.paint[copy.id] });
  return rows.filter((row) => row.pose?.visible !== false);
}

function project<T extends Point, Placement extends object>(
  items: T[], prefix: string, layout: MapSource, scene: SceneEdits,
  convert: (item: T, index: number, scale: number, turn: number, pose: Transform | undefined, instance: string) => Placement,
  appendCopies = false
) {
  // Keep existing network tree IDs stable when publishing extra instances.
  const originals: Projected<T, Placement>[] = [], copies: Projected<T, Placement>[] = [];
  items.forEach((item, index) => {
    const id = prefix + String(index).padStart(3, '0');
    for (const { id: instance, pose, paint } of sceneInstances(scene, id)) {
      const x = pose ? pose.p[0] + 96 : item.x,
        y = pose ? pose.p[2] + 64 : item.y;
      if (x < 0 || x > layout.width || y < 0 || y > layout.height || !Number.isFinite(x + y))
        throw Error('物体超出林场范围，请移回地图内。');
      const scale = Math.min(4, Math.max(0.25, pose?.s[0] ?? 1));
      const turn = (pose?.r[1] ?? 0) * degrees;
      const target = appendCopies && instance !== id ? copies : originals;
      target.push({ ...item, x, y, paint, ...convert(item, index, scale, turn, pose, instance) });
    }
  });
  return originals.concat(copies);
}
export function projectLayout<T extends MapSource>(layout: T, scene: SceneEdits, published?: boolean): Omit<T,'trees'|'stones'> & ReturnType<typeof projectScene>;
export function projectLayout<T extends MapSource>(layout: T, scene: null | undefined, published?: boolean): T;
export function projectLayout<T extends MapSource>(layout: T, scene: SceneEdits | null | undefined, published = false) {
  return scene ? {...layout,...projectScene(layout,scene,published)} : layout;
}

function projectScene(layout: MapSource, scene: SceneEdits, published: boolean) {
  const trees = project(layout.trees, 'tree-', layout, scene, (tree, index, scale, turn, pose, instanceId) => ({
    instanceId,
    // Map labels are one-based. Protect only 红枫 439 · 副本 81.
    protected: instanceId === 'copy-81' && index === 438 && tree.kind === 'maple',
    heightScale: tree.scale * Math.min(4, Math.max(0.25, pose?.s[1] ?? 1)),
    depthScale: tree.scale * Math.min(4, Math.max(0.25, pose?.s[2] ?? 1)),
    seedIndex: index,
    seedX: tree.x,
    scale: tree.scale * scale,
    turn,
  }), published);
  // Preserve small vertical edits. Older copies can still have the source
  // tree's elevation after moving across slopes. Snap those back to the soil
  // if the stump would be buried or the trunk base would float.
  for (const tree of trees) {
    const pose = scene.edits[tree.instanceId];
    if (!pose) continue;
    const offset = pose.p[1] - surface(layout, tree.x, tree.y);
    if (offset >= -.25 && offset + .055 <= rootDepth * trunkFrame(tree).height) tree.rootOffset = offset;
  }
  const stones = project(layout.stones ?? [], 'river-rock-', layout, scene, (stone, _index, scale, turn, pose) => ({
    angle: stone.angle - turn,
    rx: stone.rx * scale,
    rz: stone.rz * scale,
    top: pose ? pose.p[1] + stone.rx * scale : stone.top,
  }));
  return { trees, stones, originalTrees: layout.trees, sceneData: scene, customScene: !published };
}
