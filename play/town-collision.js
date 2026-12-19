import {entrances} from './travel.js';

// These positions follow the window centres in carpentry.js. The room
// solver owns the walls and the passable threshold between the jambs.
const windows={
  tools:[172.7,181.4],pets:[153,161],denim:[68.6,75.4],
  garage:[158.4,167.6],prize:[176.1,184]
};

function storefronts(layout,add){
  for(const [kind,centres] of Object.entries(windows)){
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
    for(const u of centres){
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
  const foot=layout.nodes?.M,freight=layout.nodes?.U;
  for(const side of [-1,1]){
    if(foot){
      const x=foot.x,y=foot.y+side*1.843;
      add.box(x,y-side*.01,15.36,.28,0,'Bridge_Foot_Rail');
      for(const end of [-1,1]){
        add.box(x+end*7.68,y-side*.054,.562,.653,0,'Bridge_Foot_Post');
        add.box(x+end*8.87,y+side*.029,.287,.341,0,'Bridge_Foot_Anchor');
        // Backstay from the iron shoe up to walking head height.
        add.segment(x+end*8.956,y+side*.072,x+end*8.42,y+side*.072,.086,'Bridge_Foot_Cable');
      }
    }
    if(freight){
      const x=freight.x,y=freight.y+side*3.543;
      add.box(x,y-side*.013,17.83,.404,0,'Bridge_Freight_Rail');
      for(const end of [-1,1]){
        add.box(x+end*8.713,y-side*.028,.679,.627,0,'Bridge_Freight_Post');
        // Only the exposed side of each bearing obstructs a wading player.
        // The part under the road must never steal width from the truck.
        add.box(x+end*5.76,y+side*.307,1.301,.614,0,'Bridge_Freight_Pier');
      }
    }
  }
}

export function townObstacles(layout,add){
  storefronts(layout,add);
  bridges(layout,add);

  // Only the lower ends of the tower's four tapered legs reach the player.
  // All cross bracing and the hanging ladder clear a standing adult.
  const base=2.6/Math.SQRT2,upper=base*(1-.48*2/8.4);
  for(const a of [-1,1])for(const b of [-1,1]){
    add.segment(159+a*base,30+b*base,159+a*upper,30+b*upper,.22,'WaterTower_Leg');
  }
  for(const x of [146.4,165.6,186.2])add.circle(x,44.5,.11,'Utility_Pole');

  // build.py turns both lodge pets 180 degrees before export. Their tails
  // point north. The player's following companion has no static footprint.
  add.segment(153,62.65,153,63.14,.61,'Animal_Beaver');
  add.box(153,61.98,.58,1.1,0,'Animal_Beaver_Tail');
  add.segment(161,62.4,161,63.32,.48,'Animal_Dog');
  add.circle(161,63.68,.31,'Animal_Dog_Snout');
  add.segment(161,62.19,161,61.88,.11,'Animal_Dog_Tail');
  add.segment(161,61.88,160.77,62,.1,'Animal_Dog_Tail');

  // WestPark is the only visible parked pickup. The two logging trucks
  // and the handcart in the source GLB are hidden by makeWorld.
  add.box(150,101,5.85,2.48,0,'Vehicle_WestPark');
  for(const x of [148.02,151.78])add.box(x,101,.78,2.69,0,'Vehicle_WestPark_Wheels');
  for(const side of [-1,1])add.box(147.02,101+side*.66,.2,.44,0,'Vehicle_WestPark_Lamp');
}
