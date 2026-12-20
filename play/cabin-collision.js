import {fixtures,southWindows} from './cabin-layout.js';
import {cabinMirror} from './cabin-mirror.js';

// Match the local axes in cabin.js. The rug is part of the floor. Books,
// cushions and blankets share the surface of the furniture carrying them.
export function cabinObstacles(layout,add,foot){
  const bounds=layout.buildings_minxy_maxxy?.cabin;
  if(!bounds)return null;
  const [west,north,east,south]=bounds,cx=(west+east)/2,cy=(north+south)/2;
  const tops=[];
  for(const [name,[x,z,w,d,height,yaw=0]] of Object.entries(fixtures)){
    // Three's positive rotation about Y points towards negative map Y.
    // Keep quarter turns axis aligned so log physics sees a solid tabletop.
    const across=Math.abs(yaw)===Math.PI/2;
    const box=add.box(cx+x,cy+z,across?d:w,across?w:d,across?0:-yaw,'Cabin_'+name);
    if(height){
      box.hop=.012+height;
      tops.push({box,x:cx+x,z:cy+z,w:w/2,d:d/2,c:Math.cos(yaw),s:Math.sin(yaw)});
    }
  }
  const mirror=cabinMirror(layout);
  add.box(mirror.x,mirror.y,mirror.width,mirror.depth,0,'Cabin_Mirror');

  // Interior faces of the timber walls in carpentry.js. In particular the
  // gaps behind the desk and chest are narrower than a walking character.
  const length=east-west,depth=south-north,wing=depth/2-1.2;
  add.box(west+.275,cy,.55,depth,0,'Cabin_Wall');
  for(const side of [-1,1]){
    add.box(cx,cy+side*(depth/2-.18),length,.36,0,'Cabin_Wall');
    add.box(east-.275,cy+side*(wing/2+1.2),.55,wing,0,'Cabin_Wall');
    add.box(east-.71,cy+side*3.25,.32,2.1,0,'Cabin_Sill');
  }
  for(const x of [-4.2,-.8])add.box(cx+x,north+.50,1.87,.20,0,'Cabin_Sill');
  for(const [x,w] of southWindows)add.box(cx+x,south-.50,w+.52,.20,0,'Cabin_Sill');

  // Share the existing static-surface landing path. Only the portion of a
  // foot over a top supplies support, not the wider obstacle clearance.
  return (x,y)=>{
    if(x<=west||x>=east||y<=north||y>=south)return 0;
    let top=0;
    for(const b of tops){
      const u=(x-b.x)*b.c-(y-b.z)*b.s,v=(x-b.x)*b.s+(y-b.z)*b.c;
      const dx=Math.max(0,Math.abs(u)-b.w),dy=Math.max(0,Math.abs(v)-b.d);
      if(dx*dx+dy*dy>=(.7*foot)**2)continue;
      // The 19 cm throw is higher than a single walking step. Let the sole
      // roll up either folded edge over the width of a footprint.
      const edge=Math.abs(v-1.08)-.395;
      const quilt=b.box.label==='Cabin_Bed'?Math.max(0,.19-Math.max(0,edge)):0;
      top=Math.max(top,b.box.hop+quilt);
    }
    return top;
  };
}
