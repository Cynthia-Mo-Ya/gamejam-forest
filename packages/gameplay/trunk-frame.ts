export const rootDepth=.5;
// Keep the bark-space frame shared by the renderer and off-camera pet hits.
export function seeded(value:number) {
  let state = (value * 1103515245 + 12345) >>> 0;
  return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
}
interface Trunk {
  x: number;
  index?: number;
  seedIndex?: number;
  seedX?: number;
  turn?: number;
  scale?: number;
  heightScale?: number;
}
export function trunkFrame(tree: Trunk,index=tree.index??0){
  const random=seeded((tree.seedIndex??index)*991+(tree.seedX??tree.x)*17);
  const angle=random()*Math.PI*2+(tree.turn??0),scale=tree.scale||1;
  const height=(tree.heightScale??scale)*(.94+random()*.17);
  return {angle,scale,height,random};
}
