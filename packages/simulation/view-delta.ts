// A private, ordered channel from a local simulation to its renderer.
// References matter here. One trunk may be in drops, a tree fall and a
// wager at the same time. Motion interpolation also keys poses by identity.
type Scalar = number | boolean | string | null | undefined;
type Field = Scalar | [id: number];
type Values = Record<string, unknown>;
type Tree = {hits: number; cut: boolean; marks: unknown[]; fall: unknown; regrowIn?: number};
interface State {
  trees: Tree[];
  bears: object[];
  displayBeds: Record<string, object>;
  treeBridge: object;
}
interface Patch {
  id: number;
  set: Record<string, Field>;
  unset?: string[];
}
export interface ViewDelta {
  create: number[]; // negative for a new array
  patch: Patch[];
  drop: number[];
}

// These objects already belong to the scene, the spatial index or the HUD.
// Both threads construct the same map. Negative node IDs name its trees.
function bind(state: State, add: (object: object, id: number) => void) {
  let next = 0;
  add(state, next++);
  add(state.treeBridge, next++);
  for (const bear of state.bears) add(bear, next++);
  for (const bed of Object.values(state.displayBeds)) add(bed, next++);
  state.trees.forEach((tree, index) => add(tree, -index - 1));
  return next;
}

const local = new Set(['trees', 'offers', 'characterColor', 'characterFace', 'riderYaw', 'ride', 'flip']);
const treeFields = ['hits', 'cut', 'marks', 'fall', 'regrowIn'] as const;
interface Node {
  id: number;
  visited: number;
  previous: Values;
}

export function viewWriter(state: State) {
  const nodes = new Map<object, Node>();
  const dynamic = new Set<object>();
  let next = bind(state, (item, id) => nodes.set(item, {id, visited: 0, previous: Object.create(null)}));
  const trees = state.trees.map(item => nodes.get(item)!);
  const active = new Uint8Array(trees.length);
  let visit = 0;
  let frame: ViewDelta;

  function inspect(item: object, node: Node, tree = false) {
    if (node.visited === visit) return;
    node.visited = visit;
    const previous = node.previous;
    const values = item as Values;
    let patch: Patch | undefined;
    const keys = tree ? treeFields : Object.keys(values);
    for (const key of keys) {
      if (item === state && local.has(key)) continue;
      const value = values[key];
      if (typeof value === 'function' || value instanceof WeakSet || value instanceof WeakMap) continue;
      const child = value && typeof value === 'object' ? lookup(value) : null;
      if (previous[key] === value) continue;
      previous[key] = value;
      patch ??= {id: node.id, set: Object.create(null)};
      patch.set[key] = child ? [child.id] : value as Scalar;
    }
    if (Array.isArray(item)) {
      if (previous.length !== item.length) {
        patch ??= {id: node.id, set: Object.create(null)};
        patch.set.length = item.length;
        const oldLength = Number(previous.length ?? 0);
        for (let i = item.length; i < oldLength; i++) delete previous[i];
        previous.length = item.length;
      }
    } else if (!tree) {
      for (const key in previous) {
        if (Object.hasOwn(values, key)) continue;
        delete previous[key];
        patch ??= {id: node.id, set: Object.create(null)};
        (patch.unset ??= []).push(key);
      }
    }
    if (patch) frame.patch.push(patch);
  }

  function lookup(value: object) {
    let node = nodes.get(value);
    if (!node) {
      node = {id: next++, visited: 0, previous: Object.create(null)};
      nodes.set(value, node);
      dynamic.add(value);
      frame.create.push(Array.isArray(value) ? -node.id : node.id);
    }
    if (node.id >= 0) inspect(value, node);
    return node;
  }

  function capture(): ViewDelta {
    visit++;
    frame = {create: [], patch: [], drop: []};
    lookup(state);
    // Static forest geometry and species data never cross the channel.
    // A final patch after regrowth removes the stump and old strike marks.
    for (let i = 0; i < trees.length; i++) {
      const tree = state.trees[i];
      if (!tree.hits && !tree.cut && !active[i]) continue;
      inspect(tree, trees[i], true);
      active[i] = tree.hits || tree.cut ? 1 : 0;
      if (!active[i]) trees[i].previous = Object.create(null);
    }
    for (const item of dynamic) {
      const node = nodes.get(item)!;
      if (node.visited === visit) continue;
      dynamic.delete(item);
      nodes.delete(item);
      frame.drop.push(node.id);
    }
    return frame;
  }
  return {capture, id: (value: object) => nodes.get(value)?.id};
}

export function viewReader(state: State) {
  const items = new Map<number, Values>();
  const ids = new WeakMap<object, number>();
  function add(item: object, id: number) {
    items.set(id, item as Values);
    ids.set(item, id);
  }
  bind(state, add);
  // These two values depend on private simulation closures. Camera, board
  // and rider getters instead derive their values directly from view data.
  for (const key of ['pendingSnap', 'displayId']) {
    Object.defineProperty(state, key, {value: undefined, writable: true, configurable: true, enumerable: true});
  }
  function apply(frame: ViewDelta) {
    for (const id of frame.create) add(id < 0 ? [] : {}, Math.abs(id));
    for (const {id, set, unset} of frame.patch) {
      const item = items.get(id)!;
      for (const key in set) {
        const value = set[key];
        item[key] = Array.isArray(value) ? items.get(value[0]) : value;
      }
      if (unset) for (const key of unset) delete item[key];
    }
    for (const id of frame.drop) items.delete(id);
  }
  return {apply, id: (value: object) => ids.get(value)};
}
