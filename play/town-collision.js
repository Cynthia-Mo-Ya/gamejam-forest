import {gates} from './tailgate.js';
import {jeanStands} from './jeans.js';
import {wheelU,wheelDepth,wheelRadius} from './casino.js';
import {entrances,crossings} from './travel.js';
import {showroom} from './fleet.js';
import {cableStops,stationPosts,terminal} from './cable-plan.js';

// Metres along each storefront, relative to its door. Shared with the renderer.
export const shopWindows={
  tools:[-3.12,3.12],pets:[-4,4],denim:[-3.12,3.12],
  garage:[],prize:[-3.12,3.12]
};

// Floor footprints in metres [along the facade, inward, width, depth, label].
// Kept in door space so the floor shadows, camera and walking agree, including
// the north-facing pet lodge. Decorations on top of a fixture share its bounds.
export function shopFixtures(kind){
  const fixtures=[];
  if(kind==='garage'){
    for(const u of [-12.55,12.55])for(const v of [.45,13.55]){
      fixtures.push([u,v,.8,.8,'Garage_Post']);
    }
    return fixtures;
  }
  if(kind==='prize'){
    return [[wheelU,wheelDepth,2*wheelRadius,2*wheelRadius,'Shop_Wheel']];
  }
  if(kind==='pets'){
    fixtures.push([0,11.2,12,1.55,'Shop_Kennels']);
    for(const s of [-1,1]){
      fixtures.push([s*5.68,6,1.94,3.35,'Shop_Shelf'],[s*5.69,8.79,1.9,1.86,'Shop_Bench']);
    }
    return fixtures;
  }
  for(const s of [-1,1]){
    fixtures.push([s*3.94,3.36,1.42,2.4,'Shop_Bench'],[s*3.94,7,1.42,3.9,'Shop_Shelf']);
  }
  fixtures.push([0,13.25,9.3,.86,'Shop_Backwall']);
  if(kind==='denim'){
    for(const u of jeanStands)fixtures.push([u,10.05,1.62,1.15,'Shop_Display']);
  }else fixtures.push([0,11,4.45,1.65,'Shop_Counter']);
  return fixtures;
}

// The deck dimensions are usable space. Mount the guardrails and entrance
// posts on a pair of edge beams, clear of the walking and driving lanes.
export function bridgePlan(layout,id){
  const {x,y,halfWidth,halfLength:end}=crossings(layout)[id];
  const post=end-(id==='M'?1.32:.36);
  return {x,y,width:halfWidth*2,length:end*2,end,post,rail:halfWidth+.39};
}

function storefronts(layout,add){
  for(const [kind,offsets] of Object.entries(shopWindows)){
    const bounds=layout.buildings_minxy_maxxy?.[kind],door=layout.nodes?.[entrances[kind]];
    if(!bounds||!door)continue;
    const [x0,y0,x1,y1]=bounds;
    const vertical=door.x===x0||door.x===x1;
    const mid=vertical?door.y:door.x,span=vertical?y1-y0:x1-x0;
    const sign=door.x===x0||door.y===y0?-1:1;
    // Along a street facade, u is an absolute map coordinate, d points out.
    const box=(u,d,w,depth,label)=>{
      if(vertical)add.box(door.x+sign*d,u,depth,w,0,label);
      else add.box(u,door.y+sign*d,w,depth,0,label);
    };
    for(const [u,v,w,d,label] of shopFixtures(kind)){
      if(label==='Shop_Wheel')add.circle(door.x+v,door.y+u,w/2,label);
      else box(mid+u,-v,w,d,label);
    }
    if(kind==='garage')continue;
    for(const side of [-1,1]){
      box(mid+side*(span/2-.345),.406,.348,.334,'Shop_AwningPost');
      box(mid+side*1.32,.032,.232,.615,'Shop_Jamb');
    }
    for(const offset of offsets){
      const u=mid+offset;
      box(u,.529,1.354,.512,'Shop_Planter');
      box(u,.046,1.972,.716,'Shop_Sill');
      for(const s of [-1,1])box(u+s*1.08,.236,.395,.073,'Shop_Shutter');
    }
    // The other three walls have inset windows. Include the projecting
    // ledges, keeping the spaces between them and all floor space open.
    for(const x of [x0,x1])if(door.x!==x){
      const offset=x===x0?.027:-.027;
      for(const s of [-1,1])add.box(x+offset,(y0+y1)/2+s*(y1-y0)*.221,.571,1.713,0,'Shop_Sill');
    }
    for(const y of [y0,y1])if(door.y!==y){
      const offset=y===y0?.027:-.027;
      for(const s of [-1,1])add.box((x0+x1)/2+s*(x1-x0)*.248,y+offset,2.058,.571,0,'Shop_Sill');
    }
    // The two inside timbers meeting at each corner form one upright.
    for(const x of [x0+.233,x1-.233])for(const y of [y0+.233,y1-.233]){
      add.box(x,y,.298,.298,0,'Shop_CornerPost');
    }
  }
}

function bridges(layout,add){
  // Only the stone bridge has fixed rails. The fallen trunk has open sides.
  for(const [id,kind] of [['U','NorthStone']]){
    if(!layout.nodes?.[id])continue;
    const {x,y,end,rail}=bridgePlan(layout,id);
    for(const side of [-1,1]){
      add.segment(x-end+.8,y+side*rail,x+end-.8,y+side*rail,.15,'Bridge_'+kind+'_Rail');
      add.box(x-end+.17,y+side*rail,.54,.58,0,'Bridge_Anchor');
      add.box(x+end-.17,y+side*rail,.54,.58,0,'Bridge_Anchor');
    }
  }
}

// The weigh station occupies the east side of the level unloading pad.
export function millSite(layout){
  const t=layout.nodes.T;
  return {x:t.x+11,y:t.y,width:10.5,depth:4};
}

export function bellSite(layout){
  const t=layout.nodes.T;
  return {x:t.x-9.95,y:t.y+2.8,yaw:.62,post:1.44};
}

export function townObstacles(layout,add){
  if(layout.cable)for(const stop of cableStops(layout)){
    stationPosts((x,z)=>add.box(stop.x+x,stop.y+z,terminal.foot,terminal.foot,0,'Cable_Post'));
  }
  if(layout.nodes.F){
    const {x,y,width,depth}=millSite(layout);
    add.box(x,y,depth,width,0,'Timber_Mill');
    const b=bellSite(layout);
    for(const d of [-b.post,b.post])
      add.box(b.x+d*Math.cos(b.yaw),b.y-d*Math.sin(b.yaw),.53,.53,b.yaw,'Bell_Post');
  }
  storefronts(layout,add);
  bridges(layout,add);

  // Display vehicles share the model placements, including the trailer's
  // off-centre origin at the fifth wheel.
  if(layout.buildings_minxy_maxxy?.garage){
    for(const {id,x,y,yaw,length,width,offset} of showroom(layout)){
      add.box(x+offset*Math.cos(yaw),y+offset*Math.sin(yaw),length,width,yaw,'Showroom_'+id,id);
      const gate=gates[id];
      if(gate){
        const mid=gate.x-gate.length/2;
        add.box(x+mid*Math.cos(yaw),y+mid*Math.sin(yaw),gate.length,2*gate.width,yaw,'ShowroomGate_'+id,id);
      }
    }
  }
}
