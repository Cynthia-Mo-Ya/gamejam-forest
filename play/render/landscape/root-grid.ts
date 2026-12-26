import type {TerrainInput} from '../../data/valley.ts';

// Local proximity for contact darkening and forest-floor clearings. Rendering
// samples only the 3x3 neighbouring cells, never the full list of trees.
export function rootGrid(layout:Pick<TerrainInput,'width'|'trees'>){
  const cells=new Map<number,TerrainInput['trees']>(),stride=Math.ceil(layout.width/4)+3;
  for(const tree of layout.trees){
    const ix=tree.x>>2,iy=tree.y>>2;
    for(let a=ix-1;a<=ix+1;a++)for(let b=iy-1;b<=iy+1;b++){
      const key=a+b*stride;
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key)!.push(tree);
    }
  }
  const nearby=(x:number,y:number)=>cells.get((x>>2)+stride*(y>>2));
  // Contact shade scales with the trunk, but roadside foliage always leaves
  // a fixed 1.8 m clearance. Both use the same 4 m neighbourhood.
  function blocksPlant(x:number,y:number){
    const near=nearby(x,y);
    if(near)for(const tree of near)if((tree.x-x)**2+(tree.y-y)**2<3.24)return true;
    return false;
  }
  function distance(x:number,y:number){
    const near=nearby(x,y);
    let dist=16;
    if(near)for(const tree of near){
      const r=((tree.x-x)**2+(tree.y-y)**2)/tree.scale**2;
      if(r<dist)dist=r;
    }
    return Math.sqrt(dist);
  }
  return {distance,blocksPlant};
}
