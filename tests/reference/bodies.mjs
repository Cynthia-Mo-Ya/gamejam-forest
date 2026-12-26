import {Heightfield as HistoricalHeightfield} from './cannon-es.min.js';
export * from './cannon-es.min.js';

// All ground tiles use unit samples and the same -90° rotation about X.
// A stock Heightfield reports infinite bounds, so every previously visited
// tile used to be tested against every step of a throw, even across the map.
export class Heightfield extends HistoricalHeightfield{
  calculateWorldAABB(p,_rotation,lower,upper){
    // Cover both the Rapier triangles and Cannon's pillars below them.
    // Keep seam points inside both tiles after f32 conversion.
    const pad=.001;
    lower.set(p.x-pad,p.y+Math.min(0,2*this.minValue)-1-pad,p.z-(this.data[0].length-1)-pad);
    upper.set(p.x+this.data.length-1+pad,p.y+this.maxValue+pad,p.z+pad);
  }
}
