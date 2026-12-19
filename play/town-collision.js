import {gates} from './tailgate.js';
import {entrances,crossings} from './travel.js';
import {showroom} from './fleet.js';
import {cableStops,stationPosts,terminal} from './cable-plan.js';

// Metres along each storefront, relative to its door. Shared with the renderer.
export const shopWindows={
  tools:[-3.12,3.12],pets:[-4,4],denim:[-3.12,3.12],
  garage:[-3.03,3.03],prize:[-3.12,3.12]
};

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
    for(const side of [-1,1]){
      box(mid+side*(span/2-.345),.406,.348,.334,'Shop_AwningPost');
      box(mid+side*1.32,.032,.232,.615,'Shop_Jamb');
    }
    for(const offset of offsets){
      const u=mid+offset;
      if(kind==='garage'){
        box(u,.0705,2.94,.786,'Garage_Shutter');
      }else{
        box(u,.529,1.354,.512,'Shop_Planter');
        box(u,.046,1.972,.716,'Shop_Sill');
        for(const s of [-1,1])box(u+s*1.08,.236,.395,.073,'Shop_Shutter');
      }
    }
    // Keep a clear approach of 8 m or more from the doorway. Only large
    // fixtures project into the aisle. The small shelf props have no collider.
    if(kind==='tools')box(mid,-10.6,10,1.3,'Tool_Rack');
    // The garage is a walk-in showroom; keep its former interior counter out
    // of the west-door aisle and let the four vehicle footprints own the room.
    if(kind==='denim')for(const u of [-4.5,-1.5,1.5,4.5])box(mid+u,-8.28,1.3,.85,'Denim_Display');
    if(kind==="pets")box(mid,-11.2,12,1.55,"Shop_Kennels");
    if(kind==='prize'){
      box(mid,-7.26,1.69,1.45,'Prize_Drum');
      box(mid,-9.42,3.9,1.7,'Prize_Counter');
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
  // One collision definition for all three vehicle bridges.  It replaces the
  // old mixed freight/foot pair, keeps each deck at its authored clear width,
  // and leaves both mouths open for steering into the span.
  for(const [id,kind] of [['U','NorthStone'],['M','MiddleTimber'],['S','SouthSteel']]){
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

export function townObstacles(layout,add){
  if(layout.cable)for(const stop of cableStops(layout)){
    stationPosts((x,z)=>add.box(stop.x+x,stop.y+z,terminal.foot,terminal.foot,0,'Cable_Post'));
  }
  if(layout.nodes.F){
    const {x,y,width,depth}=millSite(layout);
    add.box(x,y,depth,width,0,'Timber_Mill');
  }
  storefronts(layout,add);
  bridges(layout,add);

  // Pet shop static pair and the seven price-tag plinths keep the entrance
  // aisle free while matching market.js pet coordinates.
  const lodge=layout.nodes?.Y??{x:157,y:59},beaver=lodge.x-4,dog=lodge.x+4,animalY=lodge.y+2.8;
  add.segment(beaver,animalY-.15,beaver,animalY+.34,.61,'Animal_Beaver');
  add.box(beaver,animalY-.82,.58,1.1,0,'Animal_Beaver_Tail');
  add.segment(dog,animalY-.4,dog,animalY+.52,.48,'Animal_Dog');
  add.circle(dog,animalY+.88,.31,'Animal_Dog_Snout');
  add.segment(dog,animalY-.61,dog,animalY-.92,.11,'Animal_Dog_Tail');
  add.segment(dog,animalY-.92,dog-.23,animalY-.8,.1,'Animal_Dog_Tail');
  for(const [x,y,label] of [[326,154,'Cat'],[334,154,'Beaver'],[334,150.8,'Dog'],[326,150.8,'Woodpecker'],[331.5,159,'Maodie'],[328.5,159,'Raccoon'],[325.5,159,'Naiwa']])add.circle(x,y,.62,'Pet_Display_'+label);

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
