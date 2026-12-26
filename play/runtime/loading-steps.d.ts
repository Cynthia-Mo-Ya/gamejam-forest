export function yieldForLoading(): Promise<void>;
export function buildInBatches<T>(steps: Generator<unknown, T, unknown>): Promise<T>;
export function buildNow<T>(steps: Generator<unknown, T, unknown>): T;
export function staged<A extends unknown[], T>(build: (...args: A) => Generator<unknown, T, unknown>): {
  (...args: A): T;
  batched(...args: A): Promise<T>;
};
interface TerrainGrid {
  rows: number;
  cols: number;
  positions: Float32Array;
  colors: Float32Array;
  path: Float32Array;
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
}
export function backgroundJob(data: 'poster'): Promise<ImageData | undefined>;
export function backgroundJob(data: {layout: object; mobile: boolean}): Promise<TerrainGrid | undefined>;
