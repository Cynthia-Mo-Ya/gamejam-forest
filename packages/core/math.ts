export interface Point { x: number; y: number }
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const d2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const near = (a: Point, b: Point, r: number) => d2(a, b) <= r;
