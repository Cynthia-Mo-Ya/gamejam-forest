import type {PoseState,TruckInfo} from '../core/state.js';
import type {Point} from '../core/math.ts';

type Cab=Pick<TruckInfo,'x'|'y'|'yaw'|'ride'>;
type Visitor=Pick<PoseState,'x'|'y'|'hp'|'defeat'|'driving'|'passenger'|'skating'|'carryingKind'|
  'reaction'|'rescue'|'rideHome'|'mapOpen'|'dodge'|'repelTime'|'snapTime'|'vertical'> & {carrying?:unknown};
type Peer = {id: string; target: PoseState; lastSeen?: number|null};
type Obstructed = (a: Point, b: Point) => boolean;

// Metres along the vehicle's +X axis. A semi's origin is the fifth wheel,
// well behind its doors. Use the same boarding reach on client and server.
function passengerCab(truck: Pick<TruckInfo,'ride'>){
  switch(truck?.ride){
    case 3:return -.65;
    case 5:return 1.26;
    case 6:return 2.98;
    default:return 0;
  }
}
export const passengerStopped=(truck: Pick<TruckInfo,'speed'> | null | undefined)=>Math.abs(truck?.speed??0)<.4;

function besideCab(t:Cab,forward=0,right=0){
  const c=Math.cos(t.yaw),v=Math.sin(t.yaw);
  return {x:t.x+forward*c-right*v,y:t.y+forward*v+right*c};
}

function doorDistance(s:Point,t:TruckInfo){
  const dx=s.x-t.x,dy=s.y-t.y,c=Math.cos(t.yaw),v=Math.sin(t.yaw);
  const cab=passengerCab(t),along=dx*c+dy*v;
  return Math.hypot(dy*c-dx*v,Math.max(0,Math.min(0,cab)-along,along-Math.max(0,cab)));
}

export function canBoardPassenger(s:Visitor | null,driver:PoseState | null){
  const t=driver?.truck;
  if(!s || !t || s.x==null || s.y==null)return false;
  return !!((s.hp??0)>0&&!s.defeat&&!s.driving&&!s.passenger&&!s.skating&&!s.carrying&&!s.carryingKind&&
    !s.reaction&&!s.rescue&&!s.rideHome&&!s.mapOpen&&!s.dodge&&!s.repelTime&&!s.snapTime&&!s.vertical&&
    driver?.driving&&(driver.hp??0)>0&&!driver.passenger&&!driver.defeat&&!driver.rideHome&&
    passengerCab(t)&&passengerStopped(t)&&doorDistance({x:s.x,y:s.y},t)<=3);
}

export function hasPassenger(peers:ReadonlyMap<string, Peer> | undefined,ownerId:string|null){
  if(!peers||!ownerId)return false;
  for(const peer of peers.values())if(peer.target.passenger===ownerId)return true;
  return false;
}

// A parked personal vehicle stays where it was. Only the driver owns the
// moving chassis, its load and engine. The guest follows the same render pose.
export function findPassengerSeat<P extends Peer>(s: Point & Visitor, peers: ReadonlyMap<string, P> | null | undefined, obstructed: Obstructed): P | undefined {
  if(!peers?.size||s.driving||s.skating||s.passenger)return;
  let best,distance=Infinity;
  for(const peer of peers.values()){
    const t=peer.target.truck;
    if(!t||!canBoardPassenger(s,peer.target)||peer.lastSeen==null||performance.now()-peer.lastSeen>1000)continue;
    const d=doorDistance(s,t);
    if(d>=distance||obstructed(s,besideCab(t,passengerCab(t))))continue;
    if(!hasPassenger(peers,peer.id)){best=peer;distance=d}
  }
  return best;
}

export function passengerExit(t: Cab, canStand: (x:number,y:number)=>boolean, obstructed: Obstructed){
  const cab=passengerCab(t),door=besideCab(t,cab);
  for(const offset of [0,-.9,.9,-1.8,1.8]){
    // The driver steps out on the positive side first.
    for(const side of [-1,1]){
      const point=besideCab(t,cab+offset,side*(t.ride===6?2.15:1.85));
      if(canStand(point.x,point.y)&&!obstructed(door,point))return point;
    }
  }
  // Both doors can be against railings on a narrow bridge.
  const front=besideCab(t,cab+2.45);
  if(canStand(front.x,front.y)&&!obstructed(door,front))return front;
}
