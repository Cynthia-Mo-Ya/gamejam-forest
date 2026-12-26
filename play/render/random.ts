// Keep procedural art reproducible across devices and separate from gameplay
// randomness. The 32-bit sequence fixes vertex colours and placement order.
export function random(seed:number){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
