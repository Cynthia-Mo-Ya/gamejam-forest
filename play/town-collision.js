import {entrances,crossings} from './travel.js';
import {showroom} from './fleet.js';
import {gates} from './tailgate.js';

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
    if(kind==="tools"||kind==="garage")box(mid,-11,kind==="garage"?3.5:4.45,1.65,"Shop_Counter");
    if(kind==="denim")for(const u of [-2.54,0,2.54])box(mid+u,-9.66,.79,.6,"Shop_Display");
    if(kind==="pets")box(mid,-11.2,12,1.55,"Shop_Kennels");
    if(kind==="prize"){
      box(mid,-8.68,1.69,1.45,"Shop_Drum");
      box(mid,-11.2,3.9,1.7,"Shop_Counter");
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
  const foot=layout.nodes?.M&&bridgePlan(layout,'M');
  const freight=layout.nodes?.U&&bridgePlan(layout,'U');
  for(const side of [-1,1]){
    if(foot){
      const {x,post,end}=foot,y=foot.y+side*foot.rail;
      add.box(x,y-side*.01,2*post,.28,0,'Bridge_Foot_Rail');
      for(const s of [-1,1]){
        add.box(x+s*post,y-side*.054,.562,.653,0,'Bridge_Foot_Post');
        add.box(x+s*(end-.13),y+side*.029,.287,.341,0,'Bridge_Foot_Anchor');
        // Backstay from the iron shoe up to walking head height.
        add.segment(x+s*(end-.044),y+side*.072,x+s*(end-.58),y+side*.072,.086,'Bridge_Foot_Cable');
      }
    }
    if(freight){
      const {x,post,length}=freight,y=freight.y+side*freight.rail;
      // Keep the actual deck protected while leaving a generous funnel at
      // both mouths.  The visual rail continues to the abutment, but a truck
      // turning onto the bridge no longer catches an invisible squared end.
      add.box(x,y-side*.013,length-3.25,.404,0,'Bridge_Freight_Rail');
      for(const s of [-1,1]){
        add.box(x+s*(post+.073),y-side*.028,.679,.627,0,'Bridge_Freight_Post');
        // Only the exposed side of each bearing obstructs a wading player.
        // The part under the road must never steal width from the truck.
        add.box(x+s*post*2/3,y+side*.307,1.301,.614,0,'Bridge_Freight_Pier');
      }
    }
  }
}

// The weigh station occupies the east side of the level unloading pad.
export function millSite(layout){
  const t=layout.nodes.T;
  return {x:t.x+11,y:t.y,width:10.5,depth:4};
}

export function townObstacles(layout,add){
  if(layout.nodes.F){
    const {x,y,width,depth}=millSite(layout);
    add.box(x,y,depth,width,0,'Timber_Mill');
  }
  storefronts(layout,add);
  bridges(layout,add);

  // build.py turns both lodge pets 180 degrees before export. Their tails
  // point north. The player's following companion has no static footprint.
  const lodge=layout.nodes?.Y??{x:157,y:59},beaver=lodge.x-4,dog=lodge.x+4,animalY=lodge.y+2.8;
  add.segment(beaver,animalY-.15,beaver,animalY+.34,.61,'Animal_Beaver');
  add.box(beaver,animalY-.82,.58,1.1,0,'Animal_Beaver_Tail');
  add.segment(dog,animalY-.4,dog,animalY+.52,.48,'Animal_Dog');
  add.circle(dog,animalY+.88,.31,'Animal_Dog_Snout');
  add.segment(dog,animalY-.61,dog,animalY-.92,.11,'Animal_Dog_Tail');
  add.segment(dog,animalY-.92,dog-.23,animalY-.8,.1,'Animal_Dog_Tail');

  // Display vehicles share the model placements, including the trailer's
  // off-centre origin at the fifth wheel.
  if(layout.buildings_minxy_maxxy?.garage){
    for(const {id,x,y,yaw,length,width,offset} of showroom(layout)){
      add.box(x+offset*Math.cos(yaw),y+offset*Math.sin(yaw),length,width,yaw,'Showroom_'+id,id);
      // These gates lower before the pedestrian reaches the display.
      const gate=gates[id];
      if(gate){
        const mid=gate.x-gate.length/2;
        add.box(x+mid*Math.cos(yaw),y+mid*Math.sin(yaw),gate.length,2*gate.width,yaw,'ShowroomGate_'+id,id);
      }
    }
  }
}
