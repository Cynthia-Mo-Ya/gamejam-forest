import {toolsById} from './catalog.ts';
import type {Point} from '../core/math.ts';
export const glove={level:6,name:toolsById[6].name,radius:15,cooldown:45,duration:.68,contact:.24};

export function snapPose(remaining: number){
  const elapsed=glove.duration-remaining;
  const ease=(value: number)=>{
    const progress=Math.min(1,Math.max(0,value));
    return progress*progress*(3-2*progress);
  };
  const amount=ease(elapsed/.155)*ease(remaining/.29);
  const release=ease((elapsed-glove.contact+.06)/.08);
  return {amount,release};
}

export function snapTrees<T extends Point & {cut?: boolean; protected?: boolean}>(trees: readonly T[],center: Point,random=Math.random){
  const nearby=trees.filter(tree=>!tree.cut&&!tree.protected&&Math.hypot(tree.x-center.x,tree.y-center.y)<=glove.radius);
  const count=Math.ceil(nearby.length/2);
  for(let index=0;index<count;index++){
    const chosen=index+Math.floor(random()*(nearby.length-index));
    [nearby[index],nearby[chosen]]=[nearby[chosen],nearby[index]];
  }
  return nearby.slice(0,count);
}
