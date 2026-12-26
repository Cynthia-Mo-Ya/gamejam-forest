import type {Point} from '../core/math.ts';

interface Observer extends Point {
  yaw: number;
  viewYaw: number;
  thirdPerson: boolean;
  driving: boolean;
  skating: boolean;
  rideHome: unknown;
  mapOpen: boolean;
  air: number;
  dodge: number;
  repelTime: number;
  chase: boolean;
}
type Mirror = Point & {width: number; depth: number};

// The north wall has a clear bay between the curtains and the boot bench.
// x/y are map metres. The frame faces the centre of the room (+y).
export function cabinMirror(layout: {buildings_minxy_maxxy?: {cabin?: number[]}}): Mirror | null {
  const cabin=layout.buildings_minxy_maxxy?.cabin;
  if(!cabin)return null;
  const [west,north,east]=cabin;
  return {x:(west+east)/2+2,y:north+.68,width:2.48,depth:.32};
}

// Stage only the opening edit here. Returning home and reopening the
// handheld during play keep their own positions and camera settings.
// Offsets on the open rug. Keep a passage behind the first player and
// leave the corners occupied by the curtains, bed and bench clear. These
// slots belong to the room, so a host transfer never moves anybody.
const aisle=[1,-1,2,-2];
const rug=[...aisle,3,-3,-4];
const arrivals=[[0,...aisle],aisle,rug,rug,rug,[1,-1,-2,-3]]
  .flatMap((row,y)=>row.map(x=>({x:x*1.25,y:y*1.25})));

export function mirrorEntrance(mirror: Point,slot=0){
  const offset=arrivals[slot]??arrivals[0];
  return {x:mirror.x+offset.x,y:mirror.y+1.2+offset.y,yaw:-Math.PI/2,pitch:0,viewYaw:0,
    thirdPerson:true,orbitTime:0,moveBasis:null};
}

export function facingMirror(s: Observer,mirror: Mirror | null){
  if(!mirror||s.driving||s.skating||s.rideHome||s.mapOpen||s.air||s.dodge||s.repelTime||s.chase)return false;
  const dx=mirror.x-s.x,z=s.y-mirror.y;
  if(z<mirror.depth/2||z>2.7||Math.abs(dx)>mirror.width/2+.55)return false;
  // Aim at the nearest part of the glass, not a tiny point at its centre.
  const side=Math.sign(dx)*Math.max(0,Math.abs(dx)-mirror.width*.36);
  const yaw=s.yaw+(s.thirdPerson?s.viewYaw||0:0);
  return side*Math.cos(yaw)-z*Math.sin(yaw)>.56*Math.hypot(side,z);
}
