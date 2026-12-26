import type {Geography,BridgeSpan} from '../core/geography.ts';
import {caveFloor,caveWest,caveEast} from './north-cave.ts';
import {elevation} from './mountain.ts';
import {terminal} from './cable-plan.ts';
// Use map coordinates here so walking, the camera and rendered water agree.
export const waterLevel=-.7;
export const smooth=(t:number)=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
// Share the deck footprints and the shallow channel between rendering,
// collision sampling and sound. Small simulation fixtures omit dimensions.
type Crossings=Record<string,BridgeSpan>;
const spans=new WeakMap<Geography,{byId:Crossings; entries:[string,BridgeSpan][]}>();
const emptyMap:Geography={width:0,height:0};
const defaults={U:[198,30,14,22],M:[188,72,5.6,22]};
// Static map previews show the completed route. Every simulation owns its
// own tree, shared by the river, vehicles, ground sampler and render loop.
export const passable=(layout:Geography,id:string)=>id!=='M'||!layout?.treeBridge||layout.treeBridge.phase==='open';
// Terrain construction and log heightfields query both decks at every
// sample. Cache only the footprints, never the tree bridge's live phase.
function bridgeTable(layout:Geography=emptyMap){
  const cached=spans.get(layout);
  if(cached)return cached;
  const byId:Crossings={};
  for(const [key,[x,y,w,l]] of Object.entries(defaults)){
    const node=layout.nodes?.[key];
    const [width=w,length=l]=layout.crossings_width_length_name?.[key]??[];
    byId[key]={x:node?.x??x,y:node?.y??y,halfWidth:Number(width)/2,halfLength:Number(length)/2};
  }
  const table={byId,entries:Object.entries(byId)};
  spans.set(layout,table);
  return table;
}
export const crossings=(layout:Geography)=>bridgeTable(layout).byId;

export function riverX(layout:Geography,y:number){
  const banks=layout.river_axis;
  if(!banks)return (layout.nodes?.U?.x??defaults.U[0])-3;
  for(let i=1;i<banks.length;i++){
    const end=banks[i];
    if(y<=end[1]){
      const start=banks[i-1];
      return start[0]+(end[0]-start[0])*(y-start[1])/(end[1]-start[1]);
    }
  }
  return banks.at(-1)![0];
}

export function riverBed(d:number,y:number,layout:Geography){
  // Keep the full river bed under the deck and the fallen tree.
  return -(1-smooth((d-5.4)/2.6))*1.56;
}

// The north stone bridge alone has edge beams under the parapets.
// Keep the full river width until the fallen trunk comes to rest.
export function deckAt(layout:Geography,x:number,y:number){
  for(const entry of bridgeTable(layout).entries){
    const [id,span]=entry;
    if(Math.abs(x-span.x)<=span.halfLength&&Math.abs(y-span.y)<=span.halfWidth+(id==='U'?.56:0)&&
      passable(layout,id))return entry;
  }
}
export function onBridge(x:number,y:number,layout:Geography){
  return !!deckAt(layout,x,y);
}

// Ease the wheels from the soil onto each deck over the approach slab.
// Share the blend with the vehicle's tyre offset to avoid a second step.
export function bridgeApproach(layout:Geography,x:number,y:number){
  for(const [id,span] of bridgeTable(layout).entries){
    if(!passable(layout,id)||Math.abs(y-span.y)>span.halfWidth)continue;
    // Spread the stone approach over the first five metres. A shorter
    // rise can bounce a scooter's load clear of its rack at midspan.
    return smooth((span.halfLength-Math.abs(x-span.x))/(id==='U'?5:3.4));
  }
  return 0;
}

export function waterDepth(layout:Geography,x:number,y:number){
  const d=Math.abs(x-riverX(layout,y));
  return d>=7.2||onBridge(x,y,layout)?0:Math.max(0,waterLevel-riverBed(d,y,layout));
}

export const entrances:Record<string,string>={cabin:'H',tools:'L',pets:'Y',denim:'I',garage:'V',prize:'Z'};
// Same eave heights as the shop shells. The ceiling planks are .109 below.
export const shopEaves:Record<string,number>={tools:3.74,pets:3.58,denim:4.4,prize:3.66};
const mountainFloor=.055;
export function rooms(layout:Geography){
  return Object.entries(layout.buildings_minxy_maxxy??{}).map(([key,bounds])=>{
    const id=entrances[key],door=layout.nodes?.[id];
    if(!door)throw Error('地图缺少建筑入口 '+key);
    const [x0,y0,x1,y1]=bounds;
    const across=door.x===x0||door.x===x1;
    const h=key==='cabin'?.29:.328;
    const contains=(x:number,y:number,margin=0)=>x>x0+margin&&x<x1-margin&&y>y0+margin&&y<y1-margin;
    const floor=(x:number,y:number)=>{
      // The open showroom is flush with its approach on all four sides.
      if(key==='garage')return contains(x,y)?mountainFloor:0;
      if(contains(x,y))return h;
      const dx=Math.abs(x-door.x),dy=Math.abs(y-door.y);
      if((across?dy:dx)>1.24||(across?dx:dy)>1.1)return 0;
      return .065+(h-.065)*smooth(1-(across?dx:dy)/1.1);
    };
    const ceiling=shopEaves[key]?shopEaves[key]-.109-h:Infinity;
    return {id,door,contains,floor,ceiling};
  });
}

const {sin,cos,exp,hypot}=Math;
const floors=new WeakMap<Geography,ReturnType<typeof rooms>>();
const active=(t:number,l:number,h:number,f:number)=>smooth((t-l)/f)*smooth((h-t)/f);
// The standing tree needs the future deck height while building its mesh,
// while movement and collision are still using the unobstructed riverbed.
export function trunkHeight(span:BridgeSpan,x:number,z:number){
  const approach=smooth((span.halfLength-Math.abs(x-span.x))/3.4);
  return .055+.32*approach*(1-.25*(z/span.halfWidth)**2);
}
export function surface(layout:Geography,x:number,y:number) {
  if(y<0&&layout.sceneData&&layout.width!==undefined&&x>=caveWest-4&&x<=caveEast+4)return caveFloor(layout.width,x,Math.min(-y,22));
  const bridge=deckAt(layout,x,y);
  if(bridge){
    const [id,span]=bridge;
    if(id==='M')return trunkHeight(span,x,y-span.y);
    if(Math.abs(y-span.y)>span.halfWidth)return .117;
    return .055+.075*bridgeApproach(layout,x,y);
  }
  const d=Math.abs(x-riverX(layout,y));
  // The ford has a long gravel apron instead of a step at the bank.
  if(d<12){
    return .055+riverBed(d,y,layout);
  }
  if((x>11&&x<29&&y>87&&y<103)||x>=(layout.nodes?.T?.x??Infinity)){
    if(!floors.has(layout))floors.set(layout,rooms(layout));
    for(const room of floors.get(layout)!){
      const floor=room.floor(x,y);
      if(floor)return elevation(room.door.x,room.door.y)+floor;
    }
  }
  // elevation starts from zero at 218. Skipping the first two metres of
  // its blend creates a vertical ledge on the north bridge exit.
  if(x>=218)return elevation(x,y)+mountainFloor;
  // These two banks have disjoint falloffs. Skip noise outside each
  // footprint, including the level strip along the home road.
  let z=0;
  if(y>0&&y<82&&x>1&&x<124){
    let h=1.28+.76*sin(x*.102+y*.085)+.5*cos(y*.178-x*.047);
    h+=3.95*exp(-(((x-32)/23)**2+((y-25)/17)**2))+2.2*exp(-(((x-69)/36)**2+((y-15)/12)**2));
    h*=.18+.82*smooth((hypot(x-84,y-70)-9)/10);
    z=h*active(x,1,124,19)*active(y,0,82,12)*smooth((d-8)/7);
  }else if(y>111&&y<176&&x>0&&x<166){
    z=active(y,111,176,14)*active(x,0,166,19)*(1.65+.85*sin(x*.09+y*.13)+.46*cos(x*.16-y*.08));
  }
  // Ease the northern grass bank down to the level planks and wheel tracks.
  const home=layout.cable?.to;
  if(home&&y<82&&Math.abs(x-home[0])<9&&Math.abs(y-home[1])<9)
    z*=smooth((Math.max(Math.abs(x-home[0])-terminal.halfWidth,Math.abs(y-home[1])-terminal.halfDepth)-.35)/2);
  if(x>54&&x<118){
    const dy=y-(x<65?100:x<77?100-(x-65)/6:x<90?98+(x-77)*3/13:101);
    if(dy> -12&&dy<13){
      const hill=3.1*exp(-(((x-76)/6.4)**2))+.16*exp(-(((x-83)/4)**2))*sin((x-76)*2.1);
      const slope=active(x,54,96,9)*hill*(.27+.73*smooth((3.9-dy)/7.8))+active(x,110,118,4)*1.02*smooth((.6-dy)/3.6);
      z+=slope*active(dy,-12,13,7);
    }
  }else if(x>122&&x<170){
    z+=active(x,122,170,16)*(1.2+.93*sin(.14*x+.026*y)+.24*cos(.14*x-.05*y));
  }
  return z+.055;
}

// Share the same road edges between ground materials and footsteps.
export function distances(layout:Geography & Required<Pick<Geography,"nodes"|"edges"|"width">>){
  // Index the enlarged winding roads once. The four-metre margin covers
  // the colour transition, wheel marks, verge gravel and grass clearings.
  const roads=new Map<number,number[][]>(),cell=(v:number)=>Math.floor(v/12),stride=cell(layout.width)+4;
  const add=([x,y]:number[],[u,v]:number[],w:number)=>{
    const a=u-x,b=v-y,pad=w+4;
    const segment=[x,y,a,b,1/(a*a+b*b||1),w];
    for(let i=cell(Math.min(x,u)-pad);i<=cell(Math.max(x,u)+pad);i++)
      for(let j=cell(Math.min(y,v)-pad);j<=cell(Math.max(y,v)+pad);j++){
        const key=i+stride*j;
        if(!roads.has(key))roads.set(key,[]);
        roads.get(key)!.push(segment);
      }
  };
  Object.values(layout.edges).forEach(e=>e.path.slice(1).forEach((p,i)=>add(e.path[i],p,e.width/2)));
  // Each storefront opens onto its own lay-by, with no paths across the cliffs.
  for(const [i,key] of [...'LVYIZ'].entries()){
    const p=layout.nodes[String(i+1)],door=layout.nodes[key];
    if(p&&door){
      add([p.x,p.y],[p.x,p.y],10);
      add([p.x,p.y],[door.x,door.y],6);
    }
  }
  const t=layout.nodes.T;
  if(t)add([t.x,t.y],[t.x,t.y],12);
  return (x:number,y:number)=>{
    let d=1e4, center=1e4;
    const segments=roads.get(cell(x)+stride*cell(y));
    if(segments)for(const [a,b,dx,dy,t,r] of segments){
      const u=x-a,v=y-b,l=Math.max(0,Math.min(1,(u*dx+v*dy)*t));
      const dist=Math.sqrt((u-dx*l)**2+(v-dy*l)**2);
      if(dist-r<d){d=dist-r;center=dist}
    }
    return [d,center];
  };
}
