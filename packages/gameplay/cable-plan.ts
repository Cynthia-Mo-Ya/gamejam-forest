import type {Point} from '../core/math.ts';
import type {Geography,RoofPanel} from '../core/geography.ts';
// Terminal dimensions in map metres. The cabins enter along the X axis.
export const terminal={halfWidth:5.9,halfDepth:5.6,postX:5.32,postZ:4.92,foot:.76,
  lane:2.5,ropeHeight:4.42};
// Only the timber canopy at home is lowered. The ropes and both platforms
// stay at their original docking heights.
export const valleyCanopy={span:6.64,depth:5.64,eave:4.98,rise:1.56,thickness:.19};
export function stationRoof(point:Point,base:number):RoofPanel{
  const {x,y}=point,{span,depth,eave,rise,thickness}=valleyCanopy;
  const grade=rise/span,face=thickness/2*Math.hypot(1,grade);
  return {x,y,rx:span+.075,ry:depth+.05,bottom:base+eave-.305,
    top(u:number){
      const d=Math.abs(u-x);
      return base+eave+rise-grade*Math.min(d,span)+face+(.145-face)*Math.max(0,1-d/.25);
    }};
}
const summit={x:362,y:34},valley={x:39,y:84};

export function cableStops(layout:Geography):[Point,Point]{
  const [x,y]=layout.cable?.to??[valley.x,valley.y];
  return [layout.nodes?.[layout.cable?.from??'O']??summit,{x,y}];
}

export function stationPosts(mountain:boolean,place:(x:number,y:number,sx:number,sz:number)=>void){
  // HE runs diagonally through the home deck. Pair the supports on the
  // northwest and southeast verges, leaving both the road and the sling clear.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=mountain||sx===sz?sx*terminal.postX:sz*6.24;
    place(x,sz*terminal.postZ,sx,sz);
  }
}

export function cablePoint(q:number,top=summit,home=valley){
  const t=Math.min(1,Math.max(0,q)),u=1-t,a=top,b=home,
    c={x:a.x-63,y:a.y+29},d={x:b.x+93,y:b.y+10};
  return {x:u*u*u*a.x+3*u*u*t*c.x+3*u*t*t*d.x+t*t*t*b.x,
    y:u*u*u*a.y+3*u*u*t*c.y+3*u*t*t*d.y+t*t*t*b.y};
}

// The overhead sheaves follow the cable. Place each pair of legs and its
// splayed braces independently, clear of the switchbacks and the JX fork.
export const towerFoot={leg:.75,radius:.15,reach:2.8,brace:.09};
export function cableTowers(layout:Geography){
  const [top,home]=cableStops(layout);
  return [[.22,-12,12],[.46,4,-13],[.69,3,8]].map(([t,dx,dy])=>{
    const anchor=cablePoint(t,top,home);
    return {anchor,base:{x:anchor.x+dx,y:anchor.y+dy}};
  });
}
