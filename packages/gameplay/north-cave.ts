// The edited passage continues across the old map edge onto the foothills.
// Its three outer limits lie inside the surrounding sandstone.
export const caveNorth = -16, caveWest = 44, caveEast = 92;
export function northLimit(layout: {sceneDraft?: object}, x: number) {
  if (!layout.sceneDraft || x <= caveWest || x >= caveEast) return 1;
  return Math.max(caveNorth,1-Math.min(x-caveWest,caveEast-x));
}

export function foothillRise(x:number,z:number) {
  return 1+.31*Math.sin(.61*x+.53*z)+.17*Math.cos(.86*z-.32*x);
}

// Sample the same two sloping strips as Canyon_Foothills. Each row fans
// out from the centre of the map, so its X coordinates change with depth.
export function caveFloor(width:number,x:number,depth:number) {
  const [near,far,low,high] = depth<=4 ? [0,4,0,.82] : [4,22,.82,7];
  const t = (depth-near)/(far-near);
  const u = (x+depth)/(1+2*depth/width);
  const left = Math.floor(u*2)/2;
  const a = foothillRise(left-96,-64), b = foothillRise(left+.5-96,-64);
  // Split the quad along the diagonal from near-right to far-left.
  const gap = x-(left+(2*left/width-1)*depth);
  const weight = Math.min(1-t, gap/(.5+near/width));
  const rest = (gap-weight*(.5+near/width))/(.5+far/width);
  return .055 + low*((1-t-weight)*a+weight*b) + high*((t-rest)*a+rest*b);
}
