import {entrances,crossings} from './travel.js';

// Offsets along the shop front from its door. West-facing denim uses
// the map's Y axis. All the others use X. The renderer shares this list.
export const shopWindows={
  tools:[-4.3,4.4],pets:[-4,4],denim:[-3.4,3.4],
  garage:[-4.6,4.6],prize:[-3.9,4]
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
        box(u,.0705,4.459,.786,'Garage_Shutter');
      }else{
        box(u,.529,1.354,.512,'Shop_Planter');
        box(u,.046,1.972,.716,'Shop_Sill');
        for(const s of [-1,1])box(u+s*1.08,.236,.395,.073,'Shop_Shutter');
      }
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
      add.box(x,y-side*.013,length-.17,.404,0,'Bridge_Freight_Rail');
      for(const s of [-1,1]){
        add.box(x+s*(post+.073),y-side*.028,.679,.627,0,'Bridge_Freight_Post');
        // Only the exposed side of each bearing obstructs a wading player.
        // The part under the road must never steal width from the truck.
        add.box(x+s*post*2/3,y+side*.307,1.301,.614,0,'Bridge_Freight_Pier');
      }
    }
  }
}

export function townObstacles(layout,add){
  storefronts(layout,add);
  bridges(layout,add);

  // Only the lower ends of the tower's four tapered legs reach the player.
  // All cross bracing and the hanging ladder clear a standing adult.
  const town=layout.nodes?.T?.x??154,tower=town+5;
  const base=2.6/Math.SQRT2,upper=base*(1-.48*2/8.4);
  for(const a of [-1,1])for(const b of [-1,1]){
    add.segment(tower+a*base,30+b*base,tower+a*upper,30+b*upper,.22,'WaterTower_Leg');
  }
  for(const x of [-7.6,11.6,32.2])add.circle(town+x,44.5,.11,'Utility_Pole');

  // build.py turns both lodge pets 180 degrees before export. Their tails
  // point north. The player's following companion has no static footprint.
  const lodge=layout.nodes?.Y?.x??town+3,beaver=lodge-4,dog=lodge+4;
  add.segment(beaver,62.65,beaver,63.14,.61,'Animal_Beaver');
  add.box(beaver,61.98,.58,1.1,0,'Animal_Beaver_Tail');
  add.segment(dog,62.4,dog,63.32,.48,'Animal_Dog');
  add.circle(dog,63.68,.31,'Animal_Dog_Snout');
  add.segment(dog,62.19,dog,61.88,.11,'Animal_Dog_Tail');
  add.segment(dog,61.88,dog-.23,62,.1,'Animal_Dog_Tail');

  // WestPark is the only visible parked pickup. The two logging trucks
  // and the handcart in the source GLB are hidden by makeWorld.
  const parked=town-4;
  add.box(parked,101,5.85,2.48,0,'Vehicle_WestPark');
  for(const x of [-1.98,1.78])add.box(parked+x,101,.78,2.69,0,'Vehicle_WestPark_Wheels');
  for(const side of [-1,1])add.box(parked-2.98,101+side*.66,.2,.44,0,'Vehicle_WestPark_Lamp');
}
