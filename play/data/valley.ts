import type {Layout} from '../../packages/simulation/state.ts';

// Simulation tests and server-side fixtures can use a small partial map.
// The 3D scene needs a complete landscape and its named landmarks.
type Landscape='width'|'height'|'nodes'|'edges'|'buildings_minxy_maxxy'|'river_axis'|'trees';
export type Valley=Layout & Required<Pick<Layout,Landscape>>;
export type TerrainInput=Pick<Valley,Landscape|'cable'|'crossings_width_length_name'|'treeBridge'>;

export function requireValley(layout:Layout):asserts layout is Valley{
  if(!layout.width||!layout.height||!layout.nodes?.T||!layout.edges||!layout.buildings_minxy_maxxy?.cabin||
     !layout.river_axis||!layout.trees)throw Error('林场缺少地形、建筑或道路数据');
}

// Exclude scene edits, model metadata and all non-cloneable runtime state
// from the startup job. A root needs only a position and relative size.
export function terrainInput(layout:Valley):TerrainInput{
  const {width,height,trees,nodes,edges,buildings_minxy_maxxy,river_axis,cable,crossings_width_length_name,treeBridge}=layout;
  return {width,height,trees:trees.map(({x,y,scale})=>({x,y,scale})),nodes,edges,
    buildings_minxy_maxxy,river_axis,cable,crossings_width_length_name,treeBridge};
}
