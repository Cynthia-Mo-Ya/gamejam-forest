// Terminal dimensions in map metres. The cabins enter along the X axis.
export const terminal={halfWidth:5.9,halfDepth:5.6,postX:5.32,postZ:4.92,foot:.76,
  lane:2.5,ropeHeight:4.42};
const summit={x:362,y:34},valley={x:39,y:84};

export function cableStops(layout){
  const [x,y]=layout.cable?.to??[valley.x,valley.y];
  return [layout.nodes?.[layout.cable?.from??'O']??summit,{x,y}];
}

export function stationPosts(mountain,place){
  // HE runs diagonally through the home deck. Pair the supports on the
  // northwest and southeast verges, leaving both the road and the sling clear.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=mountain||sx===sz?sx*terminal.postX:sz*6.24;
    place(x,sz*terminal.postZ,sx,sz);
  }
}

export function cablePoint(q,top=summit,home=valley){
  const t=Math.min(1,Math.max(0,q)),u=1-t,a=top,b=home,
    c={x:a.x-63,y:a.y+29},d={x:b.x+93,y:b.y+10};
  return {x:u*u*u*a.x+3*u*u*t*c.x+3*u*t*t*d.x+t*t*t*b.x,
    y:u*u*u*a.y+3*u*u*t*c.y+3*u*t*t*d.y+t*t*t*b.y};
}

// The overhead sheaves follow the cable. Place each pair of legs and its
// splayed braces independently, clear of the switchbacks and the JX fork.
export const towerFoot={leg:.75,radius:.15,reach:2.8,brace:.09};
export function cableTowers(layout){
  const [top,home]=cableStops(layout);
  return [[.22,-12,12],[.46,4,-13],[.69,3,8]].map(([t,dx,dy])=>{
    const anchor=cablePoint(t,top,home);
    return {anchor,base:{x:anchor.x+dx,y:anchor.y+dy}};
  });
}
