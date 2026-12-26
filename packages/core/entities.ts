// IDs belong to a single world. They never alias a new entity after removal.
declare const entity: unique symbol;
export type Entity = number & {readonly [entity]: true};

type ComponentKey<C> = Extract<keyof C, string>;
type Tables<C> = { [K in keyof C]?: Map<Entity, C[K]> };

export class Entities<C extends object> {
  private next = 1;
  private readonly tables: Tables<C> = Object.create(null);
  private readonly active = new Set<Entity>();
  private readonly pending: (() => void)[] = [];
  private depth = 0;

  private table<K extends ComponentKey<C>>(key: K): Map<Entity,C[K]> {
    return this.tables[key] ??= new Map<Entity, C[K]>();
  }

  private change(edit: () => void) {
    if (this.depth) this.pending.push(edit);
    else edit();
  }

  create(components: Partial<C>): Entity {
    const id = this.next++ as Entity;
    this.change(() => {
      this.active.add(id);
      for (const key of Object.keys(components) as ComponentKey<C>[]) {
        const value = components[key];
        if (value !== undefined) this.table(key).set(id, value);
      }
    });
    return id;
  }

  set<K extends ComponentKey<C>>(id: Entity, key: K, value: C[K] | undefined) {
    this.change(() => {
      if (!this.active.has(id)) throw new Error('实体已释放 ' + id);
      if (value === undefined) this.tables[key]?.delete(id);
      else this.table(key).set(id, value);
    });
  }

  destroy(id: Entity) {
    this.change(() => {
      if (!this.active.delete(id)) return;
      for (const key in this.tables) this.tables[key]?.delete(id);
    });
  }

  get<K extends ComponentKey<C>>(id: Entity, key: K) { return this.tables[key]?.get(id); }
  count<K extends ComponentKey<C>>(key: K) { return this.tables[key]?.size ?? 0; }

  // Structural changes are visible after the outermost system's query.
  each<K extends ComponentKey<C>>(key: K, visit: (value: C[K], id: Entity) => void) {
    const table = this.tables[key];
    if (!table) return;
    this.depth++;
    try {
      table.forEach(visit);
    } finally {
      if (--this.depth === 0 && this.pending.length) {
        const queue = this.pending.splice(0);
        for (const apply of queue) apply();
      }
    }
  }
}
