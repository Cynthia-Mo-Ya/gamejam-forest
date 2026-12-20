// All terminal dimensions are in map metres. The road enters from +Y,
// while the cabins pass between the corner posts along the X axis.
export const terminal={halfWidth:5.9,halfDepth:5.6,postX:5.32,postZ:4.92,foot:.76,
  lane:2.5,ropeHeight:4.42};

export function cableStops(layout){
  const [x,y]=layout.cable?.to??[79,76];
  return [layout.nodes?.[layout.cable?.from??'O']??{x:362,y:34},{x,y}];
}

export function stationPosts(place){
  for(const sx of [-1,1])for(const sz of [-1,1])
    place(sx*terminal.postX,sz*terminal.postZ,sx,sz);
}
