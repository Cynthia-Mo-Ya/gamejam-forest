import type {Geography,RoofPanel,Ground} from '../core/geography.ts';
import {cabinRoof} from './cabin-layout.ts';
import {cableStops,stationRoof} from './cable-plan.ts';

// Suspended surfaces have free space below them. Keep them out of the
// ground obstacle grid, where every box also makes a solid wall for logs.
export function roofSurfaces(layout:Geography,ground:Ground,sole=.15,clearance=.10){
  const bounds=layout.buildings_minxy_maxxy?.cabin;
  const cabin=bounds&&cabinRoof(bounds);
  const home=layout.cable&&cableStops(layout)[1];
  const station=home&&stationRoof(home,ground(home.x,home.y));
  const layers:RoofPanel[]=cabin?[cabin.main,cabin.porch,cabin.chimney]:[];
  if(station)layers.push(station);
  function near(x:number,y:number){
    return (cabin&&Math.abs(x-cabin.x)<cabin.w/2+3&&Math.abs(y-cabin.y)<cabin.d+1)||
      (station&&Math.abs(x-station.x)<station.rx+1&&Math.abs(y-station.y)<station.ry+1);
  }
  // One horizontal substep climbs up to .091 m at the cabin's ridge cap.
  function panelAt(x:number,y:number,feet:number){
    if(!near(x,y))return;
    let panel,high=-Infinity;
    for(const layer of layers){
      const dx=Math.max(0,Math.abs(x-layer.x)-layer.rx);
      const dy=Math.max(0,Math.abs(y-layer.y)-layer.ry);
      if(dx*dx+dy*dy>sole*sole)continue;
      const h=layer.top(x,y);
      if(feet+clearance>=h&&h>high){panel=layer;high=h}
    }
    return panel;
  }
  function contact(hit:{depth:number;label:string;nx:number;ny:number},x:number,y:number,r:number,feet:number,head:number){
    for(const layer of layers){
      if(head<=layer.bottom)continue;
      const u=x-layer.x,v=y-layer.y;
      const dx=Math.max(0,Math.abs(u)-layer.rx),dy=Math.max(0,Math.abs(v)-layer.ry);
      if(dx*dx+dy*dy>=r*r)continue;
      // The underside limits upward travel. Only resolve side impacts at
      // the rim, never push a person inside the room through a wall.
      if(!dx&&!dy)continue;
      const gap=layer.top(x,y)-feet;
      if(gap<=clearance)continue;
      const distance=Math.hypot(dx,dy),depth=Math.min(r,sole+gap)-distance;
      if(depth>hit.depth){
        hit.depth=depth;hit.label=layer===station?'Cable_Canopy':'Cabin_Roof';
        hit.nx=Math.sign(u)*dx/distance;hit.ny=Math.sign(v)*dy/distance;
      }
    }
  }
  function ceiling(x:number,y:number,feet:number){
    let limit=Infinity;
    for(const layer of layers){
      if(Math.abs(x-layer.x)>layer.rx||Math.abs(y-layer.y)>layer.ry)continue;
      if(feet<layer.top(x,y)-clearance)limit=Math.min(limit,layer.bottom);
    }
    return limit;
  }
  return {cabin,station,near,panelAt,contact,ceiling};
}
