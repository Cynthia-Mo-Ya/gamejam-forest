import type {Geography} from '../core/geography.ts';
import vehicles from '../../content/vehicles.json' with {type:'json'};
import {check,series,positive,label} from './content-check.ts';
import {surface} from './travel.ts';

// The starter board uses the same model IDs but has no showroom slot.
export const board={id:1,name:'滑板',note:'肩扛原木',speed:9,launch:16,scale:1.24};
// Height of the Stand socket in board.glb, shared by the grip and the camera.
export const deckHeight=.1379*board.scale;
// The three short vehicles face the street. The semi spans the rear bay
// with room behind its lowered gate for a running jump.
// Length and width cover the mesh up to head height.
// Offset is the footprint centre along the asset's local X axis.
const displays=[
  {id:3,tagSide:-1.42,dx:2.8,dy:3.15,degrees:-125,length:2.64,width:1.89,offset:-.42},
  {id:4,tagSide:-1.45,dx:3.7,dy:7.75,degrees:-125,length:4.1,width:1.53,offset:-.86},
  {id:5,tagSide:-1.62,dx:4,dy:-6.8,degrees:154,length:4.11,width:2.13,offset:-.13},
  {id:6,tagSide:1.78,dx:10.65,dy:5.8,degrees:90,length:12.18,width:2.63,offset:-1.88},
];
export function readVehicles(items:typeof vehicles){
  const checked=series('vehicles',items,(row,field)=>{
    check(displays.some(d=>d.id===row.id)&&label(row.note),field+'.id/note');
    check(positive(row.speed)&&positive(row.turn)&&positive(row.launch)&&positive(row.inertia),field+'.speed/turn/launch/inertia');
  });
  check(checked.length===displays.length,'vehicles.displays');
  return checked;
}
export const vehicleCatalog=readVehicles(vehicles);
// A spawned ride has handling and model data only. The shop owns pricing.
export const fleet=vehicleCatalog.map(({price,...spec})=>spec);
export const rides=Object.fromEntries([board,...fleet].map(v=>[v.id,v]));


export function showroom(layout:Geography){
  const door=layout.nodes?.V;
  if(!door)return [];
  // Keep a walkable approach point on the open side of each bay.
  return displays.map(({tagSide,...d})=>{
    const x=door.x+d.dx,y=door.y+d.dy,yaw=d.degrees*Math.PI/180;
    return {...d,x,y,yaw,base:surface(layout,x,y),
      tagX:x-tagSide*Math.sin(yaw),tagY:y+tagSide*Math.cos(yaw)};
  });
}
