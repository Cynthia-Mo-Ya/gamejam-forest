import {Entities, type Entity} from '../core/entities.ts';
import type {Point} from '../core/math.ts';
import {ChunkIndex} from './chunks.ts';
import {lockRange} from '../gameplay/harvest.ts';

interface Tree extends Point { index: number; cut: boolean; hits: number }
interface ForestComponents<T extends Tree> {
  position: Point;
  tree: T;
  bear: Point;
  player: Point;
  log: Point;
  rigidBody: object;
  stump: {tree:T; body:object};
}

// The renderer, simulation and collision system retain references to the
// same records. Felling and regrowth never invalidate a spatial candidate.
export function createForest<T extends Tree>(trees: T[], bears: Point[]) {
  const entities = new Entities<ForestComponents<T>>();
  const chunks = new ChunkIndex();
  const treeIds = new WeakMap<T, Entity>();
  function register(tree:T) {
    const id=entities.create({position:tree, tree});
    treeIds.set(tree,id);
    chunks.place(id,tree);
    return id;
  }
  for (const tree of trees) register(tree);
  for (const bear of bears) entities.create({position:bear, bear});
  const logs = new Map<Point, Entity>();
  // A stump is a phase of the original tree entity. Regrowth removes only
  // that component, preserving the map index, transform and render object.
  const lifecycle = {
    stump(tree:T, body:object) {
      const id=treeIds.get(tree)??register(tree);
      entities.set(id,'stump',{tree,body});
    },
    releaseStump(tree:T) {
      const id=treeIds.get(tree);
      if (id===undefined) return;
      const body=entities.get(id,'stump')?.body;
      if (body) entities.set(id,'stump',undefined);
      return body;
    },
    get growing() {return entities.count('stump')>0;},
    eachStump(visit:(stump:{tree:T; body:object})=>void) {
      entities.each('stump',visit);
    },
    added(log: Point, rigidBody: object) {
      logs.set(log, entities.create({position:log, log, rigidBody}));
    },
    removed(log: Point) {
      const id = logs.get(log);
      if (id !== undefined) entities.destroy(id);
      logs.delete(log);
    },
    clear() {
      entities.each('stump',(_,id)=>entities.set(id,'stump',undefined));
      for (const id of logs.values()) entities.destroy(id);
      logs.clear();
    }
  };
  const nearby: T[] = [];
  let x = NaN, y = NaN, extent = 0;
  function collect(id: Entity) {
    const tree = entities.get(id, 'tree');
    if (tree && Math.abs(tree.x-x)<=extent && Math.abs(tree.y-y)<=extent) nearby.push(tree);
  }
  function nearbyTrees(this: Point, range=lockRange) {
    if (Math.abs(this.x-x)+range<=extent && Math.abs(this.y-y)+range<=extent) return nearby;
    x = this.x;
    y = this.y;
    extent = Math.max(lockRange,range)+4;
    nearby.length = 0;
    chunks.visit(this,extent,collect);
    // Equal-distance hits and snap order must not depend on spatial bins.
    nearby.sort((a,b)=>a.index-b.index);
    return nearby;
  }
  function radius(at: Point) {
    return extent-Math.max(Math.abs(at.x-x),Math.abs(at.y-y));
  }
  return {entities, lifecycle, nearbyTrees, radius};
}
