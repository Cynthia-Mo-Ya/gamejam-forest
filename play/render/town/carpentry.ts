import {BuildingGeometry} from './building-geometry.ts';
import {bridgePlan} from '../../../packages/world/town-collision.ts';
import {elevation} from '../../../packages/gameplay/mountain.ts';
import {cabinDress,cabinLight} from './cabin-exterior.ts';
import {storefront} from './storefront.ts';
import {crossing} from './bridge-deck.ts';
import * as T from '../../vendor/three.module.min.js';
import type {Valley} from '../../data/valley.ts';
import {type Batch,type Models,batch} from './building-batch.ts';
import {woodAtlas} from './building-atlas.ts';
import {cream,iron,brass,shops,entrance} from './shop-models.ts';

const {sin,cos,PI}=Math;

// The loading scale is a flush inlay above the GLB's original 36-sided disk.
// The painted log stack and four inbound arrows remain below the target ring.
function unloading(b:Batch,layout:Valley,names:Models){
  // The extended-map GLB already has the market scale lifted to its terrain
  // elevation. Rebuilding it locally avoids applying that height twice.
  if(!layout.edges?.FT)b.include(names.Market_Scale);
  const low=b.count(),{x,y}=layout.nodes.T;
  const f=b.facade(x,y,-1,0);
  function ring(u:number,d:number,h:number,inner:number,outer:number,color:number,steps=36){
    const p=(i:number,r:number)=>f.point(u+cos(i*2*PI/steps)*r,h,d+sin(i*2*PI/steps)*r);
    for(let i=0;i<steps;i++)b.quad([p(i,outer),p(i,inner),p(i+1,inner),p(i+1,outer)],color);
  }
  const chord=(t:number)=>Math.sqrt(Math.max(0,7.53**2-t*t));
  for(let i=0;i<40;i++){
    const z=(i-20)*.375;
    const h=z+.369,a=chord(z),c=chord(h),n=Math.ceil((a+c)/4.3);
    for(let j=0;j<n;j++){
      const u=2*j/n-1,v=2*(j+1)/n-1;
      const light=(.83+.21*b.r())*(1-.32*(z/7.5)**4);
      b.quad([f.point(c*u,.1,h),f.point(c*v-.013,.1,h),f.point(a*v-.013,.1,z),f.point(a*u,.1,z)],
        0xdba269,b.wood(),light);
    }
  }
  ring(0,0,.102,7.412,7.833,iron);
  ring(0,0,.105,7.289,7.427,brass);
  ring(0,0,.106,7.766,7.85,0xb68452);
  for(let j=0;j<36;j++){
    const a=(j+.5)*PI/18;
    f.top(7.6*cos(a),.112,7.6*sin(a),.09,.09,0xd5b281);
  }
  const ink=0x823a21;
  ring(0,0,.105,2.368,2.618,ink);
  ring(0,0,.108,2.4,2.56,cream);
  for(const [u,d] of [[-.78,.633],[.78,.633],[0,-.718]]){
    ring(u,d,.104,.01,.75,ink,16);
    ring(u,d,.108,.01,.6,cream,16);
    ring(u,d,.111,.24,.342,ink,16);
  }
  for(const [nx,nz] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const side=b.facade(x,y,nx,nz);
    for(const d of [3.878,4.586])for(const sign of [-1,1]){
      b.quad([side.point(0,.117,d),side.point(sign*.88,.117,d+.462),
        side.point(sign*.88,.117,d+.816),side.point(0,.117,d+.354)],cream);
    }
  }
  return low;
}

// Only the draw-range callbacks survive scene construction.
export function dressBuildings(scene:T.Scene,layout:Valley,names:Models){
  const updates=build(scene,layout,names);
  return (camera:T.Camera)=>{for(const update of updates)update(camera)};
}

function build(scene:T.Scene,layout:Valley,names:Models){
  const material=new T.MeshLambertMaterial({map:woodAtlas(),vertexColors:true,side:T.DoubleSide});
  // The closed deck casts from its underside. Avoid fine shadow stripes on
  // the upward-facing paving, especially with the smaller mobile shadow map.
  const paving=material.clone();
  paving.shadowSide=T.BackSide;
  const buffer=new BuildingGeometry();
  const updates:((camera:T.Camera)=>void)[]=[];
  const foundation=(node:string)=>{
    const p=layout.nodes[node];
    // The cabin and bridge meshes are already world-height geometry. Mountain
    // buildings are local shells, so use the raw pad height rather than the
    // walkable room surface, which includes its .328 m indoor floor.
    return !p||node==='H'||node==='U'?0:elevation(p.x,p.y);
  };
  function group(name:string,build:(b:Batch)=>number,node:string,shop=false){
    const surface=node==='U'?paving:material;
    const b=batch(scene,name==='Cabin'?cabinLight(material,layout):surface,name,232+updates.length,shop,buffer);
    updates.push(b.finish(build(b),foundation(node)));
  }
  group('Cabin',b=>cabinDress(b,layout,names),'H');
  for(const shop of shops)group(shop.name,b=>storefront(b,shop,layout,names),entrance(shop),true);
  group('NorthStone',b=>crossing(b,names,bridgePlan(layout,'U')),'U');
  group('Scale',b=>unloading(b,layout,names),'T');
  // The middle ford is an event tree and the southern crossing has been
  // removed from the route. Hide any legacy export meshes at both sites.
  for(const name of ['Bridge_Foot','Bridge_MiddleTimber','Bridge_SouthSteel','Bridge_Steel'])
    if(names[name])names[name].visible=false;
  return updates;
}
