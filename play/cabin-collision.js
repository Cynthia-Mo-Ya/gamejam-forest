import {cabinMirror} from './cabin-mirror.js';

// Match the local axes in cabin.js. The rug is part of the floor. Books,
// cushions and blankets share the surface of the furniture carrying them.
export function cabinObstacles(layout,add,foot){
  const bounds=layout.buildings_minxy_maxxy?.cabin;
  if(!bounds)return null;
  const [west,north,east,south]=bounds,cx=(west+east)/2,cy=(north+south)/2;
  const tops=[];
  function fixture(label,x,y,w,d,height){
    const box=add.box(cx+x,cy+y,w,d,0,label);
    if(height){
      box.hop=.012+height; // furnishCabin's local floor offset
      tops.push(box);
    }
  }
  fixture('Cabin_Bed',-4.72,-3.70,2.68,3.25,.745);
  fixture('Cabin_Headboard',-4.72,-5.39,2.86,.16);
  fixture('Cabin_Nightstand',-2.78,-4.73,.58,.56);
  fixture('Cabin_Desk',-2.72,4.50,4.28,.73,1.11);
  fixture('Cabin_DeskCup',-.24,4.47,.24,.22,1.31);
  fixture('Cabin_Stool',-2.72,3.61,.72,.56,.46);
  fixture('Cabin_Shelf',-2.72,5.12,4.62,.54);
  fixture('Cabin_Tools',-6.47,-.98,.34,6.34);
  fixture('Cabin_Toolbox',-6.17,2.55,.64,1.13,.97);
  fixture('Cabin_Chest',4.88,-4.55,1.12,1.05,1.165);
  fixture('Cabin_Chair',4.72,2.62,1.45,1.34,.775);
  fixture('Cabin_ChairBack',4.72,3.13,1.45,.30,1.325);
  fixture('Cabin_SideTable',3.52,3.15,.68,.68);
  fixture('Cabin_Bookcase',5.12,4.37,1.83,.59);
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
  for(const x of [-2,1,4])add.box(cx+x,south-.50,2.37,.20,0,'Cabin_Sill');

  // Share the existing static-surface landing path. Only the portion of a
  // foot over a top supplies support, not the wider obstacle clearance.
  return (x,y)=>{
    if(x<=west||x>=east||y<=north||y>=south)return 0;
    let top=0;
    for(const b of tops){
      const dx=Math.max(b.x0-x,x-b.x1,0),dy=Math.max(b.y0-y,y-b.y1,0);
      if(dx*dx+dy*dy>=(.7*foot)**2)continue;
      // The 19 cm throw is higher than a single walking step. Let the sole
      // roll up either folded edge over the width of a footprint.
      const edge=Math.abs(y-cy+2.62)-.395;
      const quilt=b.label==='Cabin_Bed'?Math.max(0,.19-Math.max(0,edge)):0;
      top=Math.max(top,b.hop+quilt);
    }
    return top;
  };
}
