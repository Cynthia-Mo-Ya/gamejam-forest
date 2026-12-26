import type {Point} from '../core/math.ts';
import type {Entity} from '../core/entities.ts';

// Sparse, unbounded coordinates. Keeping axes separate avoids collisions at
// negative coordinates or when a larger world extends the east edge of the map.
export class ChunkIndex {
  private readonly columns = new Map<number, Map<number, Set<Entity>>>();
  private readonly locations = new Map<Entity, {x:number; y:number}>();
  readonly size: number;

  constructor(size = 16) {
    if (!Number.isFinite(size) || size <= 0) throw new RangeError('非法区块边长');
    this.size = size;
  }

  place(id: Entity, point: Point) {
    const x = Math.floor(point.x / this.size), y = Math.floor(point.y / this.size);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) throw new RangeError('非法实体坐标');
    const previous = this.locations.get(id);
    if (previous?.x === x && previous.y === y) return;
    if (previous) this.remove(id);
    let column = this.columns.get(x);
    if (!column) this.columns.set(x, column = new Map());
    let bucket = column.get(y);
    if (!bucket) column.set(y, bucket = new Set());
    bucket.add(id);
    this.locations.set(id, {x, y});
  }

  remove(id: Entity) {
    const cell = this.locations.get(id);
    if (!cell) return;
    const column = this.columns.get(cell.x)!;
    const bucket = column.get(cell.y)!;
    bucket.delete(id);
    this.locations.delete(id);
    if (!bucket.size) column.delete(cell.y);
    if (!column.size) this.columns.delete(cell.x);
  }

  // This is the broad phase only. Narrow-phase rules depend on the caller.
  visit(center: Point, range: number, hit: (id: Entity) => void) {
    const x0 = Math.floor((center.x - range) / this.size);
    const y0 = Math.floor((center.y - range) / this.size);
    const x1 = Math.floor((center.x + range) / this.size);
    const y1 = Math.floor((center.y + range) / this.size);
    if (!Number.isFinite(center.x) || !Number.isFinite(center.y) || range < 0 || Number.isNaN(range)) return;
    if ((x1-x0+1)*(y1-y0+1) > this.locations.size ||
        !Number.isSafeInteger(x1) || !Number.isSafeInteger(y1)) {
      for (const [id, p] of this.locations)
        if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) hit(id);
      return;
    }
    for (let x=x0; x<=x1; x++) {
      const column = this.columns.get(x);
      if (column) for (let y=y0; y<=y1; y++) column.get(y)?.forEach(hit);
    }
  }
}
