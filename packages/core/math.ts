export interface Point { x: number; y: number }
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const d2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const near = (a: Point, b: Point, r: number) => d2(a, b) <= r;

export const heading=(a:Point,b:Point)=>Math.atan2(b.y-a.y,b.x-a.x);
export const point=(x:number,y:number):Point=>({x,y});
export const offset=(p:Point,angle:number,distance:number)=>
  point(p.x+Math.cos(angle)*distance,p.y+Math.sin(angle)*distance);
