import type {BridgeSpan,Ground} from '../core/geography.ts';
import type {Terrain} from '../world/layout.ts';
import type {ObstacleBuilder} from '../world/obstacles.ts';
import type {DisplayBed} from '../gameplay/tailgate.ts';
import {segment,type Trunk,type Capsule,type Polygon,type Shape} from './contact-shapes.ts';
import {railLayout} from '../gameplay/routes.ts';
import {entrances} from '../gameplay/travel.ts';
import {rockContours} from '../world/rock-collision.ts';
import {cabinObstacles} from '../world/cabin-collision.ts';
import {roadsideObstacles} from '../world/roadside-collision.ts';
import {townObstacles} from '../world/town-collision.ts';
import {denObstacles} from '../gameplay/den-layout.ts';

const {min,max,floor,cos,sin}=Math;
type Buckets=Map<number,Shape[]>;

// Finite heights are both side clearances and landing surfaces. Individual
// fixtures can supply their own height or profile when the top isn't level.
const hopHeights:Record<string,number>={
  River_Cobbles:.30,Road_Reflector:.70,Road_Flag:3.48,
  Home_Bucket:.54,Home_Clothesline:3.065,
  Home_Fences:1.085,Home_FencePost:1.415,
  Guardrail:1.53,Guardrail_Post:1.87,
  Bridge_NorthStone_Rail:1.033,
  Cargo_Yard_RackRail:1.894,Cargo_Yard_RackPost:2.445,
  Road_SlopeSigns:3.57,Cargo_Yard_SellWoodSign:2.57,
  Shop_Planter:.615,Shop_Sill:1.278,Cabin_Sill:1.22
};

function capsule(ax:number,ay:number,bx:number,by:number,r:number,label:string):Capsule{
  return {...segment(ax,ay,bx,by,r,label),hop:hopHeights[label]??Infinity,
    x0:min(ax,bx)-r,y0:min(ay,by)-r,x1:max(ax,bx)+r,y1:max(ay,by)+r};
}

// The largest contact probe expands each cell once. A query reads only
// the cell under its centre. Leave room on either bank for scenery outside
// the walkable bounds and derive the row stride from the actual map width.
function index(stride:number,probe:number,cells:Buckets,fixed?:Buckets,displays?:Set<number>){
  return (shape:Shape)=>{
    const {x0,x1,y0,y1}=shape;
    for(let x=floor((x0-probe)/4);x<=floor((x1+probe)/4);x++){
      for(let y=floor((y0-probe)/4);y<=floor((y1+probe)/4);y++){
        const key=x+y*stride;
        if(shape.displayId!==undefined)displays?.add(key);
        let bucket=cells.get(key);
        if(!bucket)cells.set(key,bucket=[]);
        else if(fixed?.get(key)===bucket)cells.set(key,bucket=bucket.slice());
        bucket.push(shape);
      }
    }
  };
}

function buildings(layout:Terrain,add:ObstacleBuilder){
  for(const [key,[x0,y0,x1,y1]] of Object.entries(layout.buildings_minxy_maxxy??{})){
    add.box((x0+x1)*.5,(y0+y1)*.5,x1-x0,y1-y0,0,'NoParking');
    // The dealership is a roof on four posts, without enclosing walls.
    if(key==='garage')continue;
    const door=layout.nodes?.[entrances[key]];
    if(!door)continue;
    for(const x of [x0,x1]){
      if(door.x===x){
        add.segment(x,y0,x,door.y-1.2,.14,'Wall');
        add.segment(x,door.y+1.2,x,y1,.14,'Wall');
      }else add.segment(x,y0,x,y1,.15,'Wall');
    }
    for(const y of [y0,y1]){
      if(door.y===y){
        add.segment(x0,y,door.x-1.2,y,.14,'Wall');
        add.segment(door.x+1.2,y,x1,y,.14,'Wall');
      }else add.segment(x0,y,x1,y,.15,'Wall');
    }
  }
}

function bake(layout:Terrain,probe:number,foot:number,trunk:BridgeSpan|undefined){
  const cells:Buckets=new Map(),displays=new Set<number>();
  const stride=Math.ceil((layout.width??192)/4)+32;
  const place=index(stride,probe,cells,undefined,displays);
  const add={
    segment(ax:number,ay:number,bx:number,by:number,r:number,label:string){
      const shape=capsule(ax,ay,bx,by,r,label);
      place(shape);
      return shape;
    },
    circle(x:number,y:number,r:number,label:string){return this.segment(x,y,x,y,r,label)},
    polygon(points:number[][],label:string,displayId?:number){
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      let area=0;
      for(let i=0,j=xs.length-1;i<xs.length;j=i++)area+=xs[j]*ys[i]-ys[j]*xs[i];
      if(area<0)points=points.slice().reverse();
      const edges=points.map(([x,y],i)=>{
        const [u,v]=points[(i+1)%points.length];
        return segment(x,y,u,v,0,label);
      });
      const shape:Polygon={edges,label,displayId,hop:hopHeights[label]??Infinity,
        x0:min(...xs),y0:min(...ys),x1:max(...xs),y1:max(...ys)};
      place(shape);
      return shape;
    },
    box(x:number,y:number,w:number,d:number,yaw=0,label:string,displayId?:number){
      const c=cos(yaw)*.5,s=sin(yaw)*.5;
      const shape=this.polygon([[w,d],[-w,d],[-w,-d],[w,-d]].map(([u,v])=>[x+u*c-v*s,y+v*c+u*s]),label,displayId);
      shape.axisAligned=!yaw;
      return shape;
    }
  };
  buildings(layout,add);
  if(trunk)add.circle(trunk.x-trunk.halfLength-2.15,trunk.y,2.48,'Standing_Cedar');
  if(layout.edges&&layout.nodes){
    const valley={...layout,nodes:layout.nodes};
    roadsideObstacles(valley,add);
    townObstacles(valley,add);
    denObstacles(valley,add);
    // Guardrails use the exact same segmented path as the rendered beams.
    // Gaps remain at all pull-outs, so a truck can enter each shop safely.
    const {rails,posts}=railLayout(valley);
    for(const [[x,y],[u,v]] of rails)
      add.segment(x,y,u,v,.13,'Guardrail');
    for(const [x,y] of posts)add.circle(x,y,.16,'Guardrail_Post');
  }
  const rockHeight=rockContours(layout,add);
  const cabinTop=cabinObstacles(layout,add,foot);
  for(const b of layout.stones??[]){
    const {x,y,rx,rz,angle}=b;
    const reach=(rx-rz)*.91,c=cos(angle)*reach,s=sin(angle)*reach;
    add.segment(x-c,y-s,x+c,y+s,.91*rz,'River_Cobbles');
  }
  return {stride,cells,displays,rockHeight,cabinTop};
}

// The weak key is the source map, never a room or its live bridge. Private
// copies are needed only for trees and the open/closed showroom tailgates.
const published=new WeakMap<Terrain,ReturnType<typeof bake>>();
export function obstacleGrid(terrain:Terrain,standing:Iterable<Trunk>,stands:Record<number,DisplayBed>|undefined,
  trunk:BridgeSpan|undefined,ground:Ground,probe:number,foot:number){
  const cache=terrain.customScene===false&&trunk&&!terrain.treeBridge;
  let fixed=cache?published.get(terrain):undefined;
  if(!fixed){
    fixed=bake(terrain,probe,foot,trunk);
    if(cache)published.set(terrain,fixed);
  }
  const {stride,displays,cabinTop,rockHeight}=fixed;
  const cells=cache?new Map(fixed.cells):fixed.cells;
  const local=new Map<Shape,Shape>();
  for(const key of displays){
    const bucket=cells.get(key)!;
    cells.set(key,bucket.map(shape=>{
      if(shape.displayId===undefined)return shape;
      let bound=local.get(shape);
      if(!bound){
        bound={...shape,stand:stands?.[shape.displayId]};
        local.set(shape,bound);
      }
      return bound;
    }));
  }
  const place=index(stride,probe,cells,cache?fixed.cells:undefined);
  for(const tree of standing){
    const r=max(.35,(tree.scale??1)*(tree.kind==='birch'?.32:.43));
    const trunk=capsule(tree.x,tree.y,tree.x,tree.y,r,'Tree');
    trunk.tree=tree;
    place(trunk);
    if(tree.wood)trunk.topRadius=1.13*min(.32,max(.19,(tree.scale||1)*tree.wood.radius));
  }
  const terrainTop:Ground=(x,y)=>rockHeight(x,y,ground);
  const terrainHeight:Ground=cabinTop?(x,y)=>cabinTop(x,y)||terrainTop(x,y):terrainTop;
  const at=(x:number,y:number)=>cells.get(floor(x/4)+floor(y/4)*stride);
  return {at,terrainTop,terrainHeight};
}
