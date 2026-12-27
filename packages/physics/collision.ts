import type {Point} from '../core/math.ts';
import type {BridgeState} from '../core/geography.ts';
import type {Terrain} from '../world/layout.ts';
import type {DisplayBed} from '../gameplay/tailgate.ts';
import type {BearBody} from '../gameplay/bear-body.ts';
import type {Barrier} from '../gameplay/forest-sync.ts';
import type {XYZ} from './vectors.ts';
import {obstacleGrid} from './obstacle-grid.ts';
import {segment,along,lineContact,polygonContact,type Trunk,type Shape,type Contact,type Line} from './contact-shapes.ts';
import {northLimit} from '../gameplay/north-cave.ts';
import {stumpTop} from '../gameplay/harvest.ts';
import {logHalf} from '../gameplay/carry.ts';
import {gates,gateAngle,truckBase,truckPitch,decks} from '../gameplay/tailgate.ts';
import {freight} from '../gameplay/routes.ts';
// Horizontal footprints in map metres. A clear lane, bridge deck or cave
// floor has no solid volume.
import {surface,riverX,crossings,trunkHeight} from '../gameplay/travel.ts';
import {roofSurfaces} from '../gameplay/roofs.ts';
import {blocksBarrier} from '../gameplay/bear-tactics.ts';
import {bearContact,torsoRadius} from '../gameplay/bear-body.ts';
import {deckHeight} from '../gameplay/fleet.ts';

export interface Vehicle extends Point {
  ride:number;yaw:number;bend?:number;tailgate:number;speed?:number;
}
interface Frame extends Point {
  id:number;yaw:number;base:number;c:number;v:number;rise:number;up:number;
  tailgate?:number;bend?:number;
}
interface ShoulderLog extends Point {height:number;radius:number;axis?:XYZ}
interface PlayerBody extends Point {
  passenger?:string|null;rideHome?:unknown;rescue?:unknown;defeat?:unknown;air?:number;
  truck?:Vehicle|null;driving?:boolean;skating?:boolean;
}
interface CollisionState extends PlayerBody {
  truck:Vehicle|null;onBed:boolean;air:number;vertical:number;onRock:boolean;
  bears:BearBody[];bearBarriers?:Barrier[];treeBridge:BridgeState;
  carrying:ShoulderLog|null;displayId?:number;displayBeds?:Record<number,DisplayBed>;
  playerSlot:number;remotePeers?:ReadonlyMap<string,{body?:PlayerBody;target:PlayerBody;lastSeen:number|null;boardSlot:number}>|null;
}
interface Query {
  height?:number;target?:Point;logHeight?:number;inside?:DisplayBed|null;
  onFoot?:boolean;ignoreTrees?:boolean;overStumps?:boolean;
}

const {abs,cos,sin,min,max,sqrt,ceil,hypot}=Math;
const step=.17,foot=.34,soleRadius=.15,ankle=.08,toeClearance=.10;
export const playerSpacing=2*torsoRadius;
// A drive stops at the last free substep, just short of actual contact.
export const bumperReach=torsoRadius+step;
// The chassis supplies the passenger's collision. A rescue shares one spot,
// so neither seated nor downed players should split apart during the pose.
const skipPlayerBody=(p:PlayerBody)=>p.passenger||p.rideHome||p.rescue||p.defeat;
// Share penetration correction when both clients move into the same space
// between updates. Pushing each back by the full overlap causes oscillation.
// Project onto the previous side so opposing dodges cannot swap places.
export function peerBody<P extends PlayerBody>(self:PlayerBody,previous:PlayerBody|null|undefined,next:P):P{
  if(!previous)return next;
  // All players receive every peer pose. Reject distant samples before
  // testing the prior motion, which only matters during an overlap.
  const x=next.x-self.x,y=next.y-self.y;
  if(abs(x)>=playerSpacing||abs(y)>=playerSpacing||self.driving||next.driving||previous.driving||
      skipPlayerBody(self)||skipPlayerBody(next)||skipPlayerBody(previous)||
      abs((self.air??0)-(next.air??0))>=1.52||hypot(next.x-previous.x,next.y-previous.y)>2.5)return next;
  const dx=previous.x-self.x,dy=previous.y-self.y,d=hypot(dx,dy);
  if(d<.001||hypot(x,y)>=playerSpacing)return next;
  const gap=(dx*x+dy*y)/d;
  if(gap>=d)return next;
  const correction=(playerSpacing-gap)/2;
  return {...next,x:next.x+dx/d*correction,y:next.y+dy/d*correction};
}
// Half-width and endpoints of each vehicle's rounded longitudinal spine.
export const bearRadius=.78,bearClearance=bearRadius+.46;
const vehicles:([number,number,number]|null)[]=[null,[.16,-.30,.30],[.27,-.58,.63],[.943,-.79,.015],[.76,-2.14,.51],
  [.93,-1.45,1.25],[1.30,-6.69,2.93]];
// Signed separation from both sections of a vehicle. Use this exact shape
// for the moving truck and the moving bear so contact works in either order.
export function vehicleGap(bear:Point,truck:Vehicle,x=truck.x,y=truck.y,yaw=truck.yaw,bend=truck.bend||0){
  const spine=vehicles[truck.ride];
  if(!spine)return Infinity;
  const [r,lo,hi]=spine,dx=bear.x-x,dy=bear.y-y;
  function gap(a:number,start:number,end:number){
    const c=cos(a),v=sin(a),t=max(start,min(end,dx*c+dy*v));
    return hypot(dx-t*c,dy-t*v)-r-bearRadius;
  }
  return truck.ride===semi?min(gap(yaw,0,hi),gap(yaw-bend,lo,0)):gap(yaw,lo,hi);
}
const probeRadius=max(...vehicles.map(v=>v?.[0]??0));
const semi=6;

// Boarding and exiting use the nearest section of the articulated semi.
// Share the projection with the room so a player beside the rear can drive.
export function truckAccessPoint(truck:Vehicle,x:number,y:number){
  if(truck.ride!==semi)return truck;
  const [,lo,hi]=vehicles[semi]!,dx=x-truck.x,dy=y-truck.y;
  const c=cos(truck.yaw),v=sin(truck.yaw),angle=truck.yaw-(truck.bend||0);
  const u=cos(angle),w=sin(angle);
  const front=min(hi,max(0,dx*c+dy*v)),rear=max(lo,min(0,dx*u+dy*w));
  const cx=truck.x+front*c,cy=truck.y+front*v;
  const tx=truck.x+rear*u,ty=truck.y+rear*w;
  return (cx-x)**2+(cy-y)**2<(tx-x)**2+(ty-y)**2?{x:cx,y:cy}:{x:tx,y:ty};
}

export function collisionMap(layout:Terrain,standing:Iterable<Trunk>,state:CollisionState,terrain:Terrain=layout){
  if(state.treeBridge&&state.treeBridge!==layout.treeBridge)layout={...layout,treeBridge:state.treeBridge};
  const roads=freight(layout);
  const trunk=layout.nodes?.M&&state.treeBridge&&crossings(layout).M;
  const bark=.58; // Outermost shoulder of the fallen-tree mesh.
  function besideTrunk(x:number){
    return !!trunk&&state.treeBridge?.phase==='open'&&abs(x-trunk.x)<=trunk.halfLength;
  }
  function onTrunk(x:number,y:number){
    return !!trunk&&besideTrunk(x)&&abs(y-trunk.y)<=trunk.halfWidth;
  }
  const roomGround=(x:number,y:number)=>surface(layout,x,y);
  const {at,terrainTop,terrainHeight}=obstacleGrid(terrain,standing,state.displayBeds,trunk,roomGround,probeRadius,foot);
  const bounds=layout.buildings_minxy_maxxy?.cabin;
  const roof=roofSurfaces(layout,roomGround,soleRadius,toeClearance);
  // The feet of the paired posts project a little beyond the canopy.
  // A truck below the platform must not block a rider above it either.
  function overStation(x:number,y:number,h:number){
    const stop=roof.station;
    return !!stop&&h>=stop.bottom&&abs(x-stop.x)<stop.rx+1&&abs(y-stop.y)<stop.ry+1;
  }
  const width=layout.width??192,height=layout.height??128;
  const hit={depth:0,nx:0,ny:0,label:''};
  const sole={depth:0,label:'',nx:0,ny:0};
  function topAt(s:Shape,x:number,y:number){
    if(s.tree?.cut)return stumpTop(s.tree);
    return s.profile?s.profile(x,y):s.hop;
  }
  function overTop(s:Shape,x:number,y:number){
    const r=soleRadius;
    if(x+r<s.x0||x-r>s.x1||y+r<s.y0||y-r>s.y1)return false;
    sole.depth=0;
    if(s.edges)polygonContact(sole,x,y,r,s);
    else lineContact(sole,x,y,r,s,s.topRadius);
    return sole.depth>0;
  }
  // A shin can hit the side before a foot is planted. Only support a
  // partial foot on the actual footprint, never its expanded grid bounds.
  function supportHeight(x:number,y:number){
    let top=terrainHeight(x,y);
    if(state.air&&roof.near(x,y)){
      const ground=surface(layout,x,y);
      const panel=roof.panelAt(x,y,ground+state.air);
      if(panel)top=max(top,panel.top(x,y)-ground);
    }
    // Support a foot on the overhanging bark only if it cleared the lip.
    // A wader below it must never inherit the deck as a landing surface.
    if(trunk&&besideTrunk(x)){
      const edge=abs(y-trunk.y)-trunk.halfWidth;
      if(edge>0&&edge<=bark){
        const lip=trunkHeight(trunk,x,trunk.halfWidth)-surface(layout,x,y);
        if(state.onRock||state.air+ankle>=lip)top=max(top,lip);
      }
    }
    const bucket=at(x,y);
    if(!bucket)return top;
    for(const s of bucket){
      if((!s.tree?.cut&&!Number.isFinite(s.hop))||s.label==='River_Cobbles')continue;
      if(overTop(s,x,y))top=max(top,topAt(s,x,y));
    }
    return top;
  }
  const car=segment(0,0,0,0,0,'Truck'),trailer=segment(0,0,0,0,0,'Trailer');
  const panel=segment(0,0,0,0,0,'Tailgate');

  function placeSpine(line:Line,yaw:number,lo:number,hi:number,r:number,truck:Vehicle){
    const c=cos(yaw),v=sin(yaw);
    line.ax=truck.x+c*lo;line.ay=truck.y+v*lo;
    line.dx=(hi-lo)*c;line.dy=(hi-lo)*v;line.inv=1/(hi-lo)**2;line.r=r;
  }
  function parkedSpines(truck:Vehicle){
    const {ride}=truck,[r,lo,hi]=vehicles[ride]!;
    placeSpine(car,truck.yaw,ride===semi?0:lo,hi,r,truck);
    if(ride===semi)placeSpine(trailer,truck.yaw-(truck.bend||0),lo,0,r,truck);
  }

  // Active beds follow the road. Semi cargo rides behind the articulated hitch.
  const stands=Object.values(state.displayBeds??{});
  const semiStand=state.displayBeds?.[semi];
  const rail=segment(0,0,0,0,.045,'BedRail');
  let parked:Frame|undefined;
  function bedFrame(x:number,y:number){
    const t=state.truck;
    if(!t||!decks[t.ride]||state.driving||abs(x-t.x)>13||abs(y-t.y)>13)return;
    const yaw=t.yaw-(t.ride===semi?t.bend||0:0);
    if(!parked||parked.x!==t.x||parked.y!==t.y||parked.yaw!==yaw||parked.id!==t.ride||parked.bend!==t.bend){
      const pitch=truckPitch(layout,t);
      parked={id:t.ride,x:t.x,y:t.y,yaw,bend:t.bend,c:cos(yaw),v:sin(yaw),
        base:truckBase(layout,t),up:cos(pitch),rise:sin(pitch)};
    }
    return parked;
  }
  function bedHeight(x:number,y:number){
    const truck=bedFrame(x,y);
    if(truck){
      const h=support(truck,x,y);
      if(h)return h;
    }
    for(const stand of stands){
      if(abs(x-stand.x)>11||abs(y-stand.y)>11)continue;
      const h=support(stand,x,y);
      if(h)return h;
    }
    return 0;
  }
  function support(f:Frame,x:number,y:number){
    const id=f.id??5,deck=decks[id],gate=gates[id];
    const side=abs((y-f.y)*f.c-(x-f.x)*f.v);
    if(side>(gate?.width??decks[3].width+.08))return 0;
    const a=(x-f.x)*f.c+(y-f.y)*f.v;
    const local=(a+f.rise*deck.top)/f.up;
    if(!gate){
      // Either foot can take weight on the narrow seat.
      if(local<decks[3].rear-.08||local>decks[3].seatFront)return 0;
      return f.base+(local>deck.front?decks[3].seatTop:deck.top)-surface(layout,x,y);
    }
    if(local>deck.front)return 0;
    const shelf=local<gate.x;
    // Vertical landing is sampled before the horizontal step. Let the front
    // half of a foot catch the lip when the player is still moving forward.
    if(shelf&&((f.tailgate??state.truck?.tailgate??0)<.99||local<gate.x-gate.length-foot/2))return 0;
    const top=shelf?deck.lip!:deck.top;
    return max(0,f.base+(top+f.rise*a)/f.up-surface(layout,x,y));
  }
  function aboveChassis(x:number,y:number,r:number,height:number,stand?:Frame){
    if(!height)return false;
    const frame=stand??bedFrame(x,y);
    if(!frame)return false;
    const f=frame;
    const id=f.id??5,deck=decks[id],gate=gates[id];
    const a=(x-f.x)*f.c+(y-f.y)*f.v;
    const z=f.up*(surface(layout,x,y)+height-f.base)-a*f.rise;
    // Allow a small step between the two cushions or across the gate hinge.
    if(z<(deck.seatTop??deck.top)-.10)return false;
    const local=(a+f.rise*deck.top)/f.up;
    if(!gate){
      if(z<1.24){
        if(local>=.27)return false;
        barrier(.27,.27,-.21,.42);
      }
      return true;
    }
    // Never enter the cab on foot, even at the apex of a jump.
    if(local>=deck.front){
      return false;
    }
    function barrier(start:number,end:number,side:number,width:number){
      const front=start*f.up-f.rise*deck.top;
      rail.ax=f.x+front*f.c-side*f.v;rail.ay=f.y+front*f.v+side*f.c;
      const length=(end-start)*f.up;
      rail.dx=length*f.c-width*f.v;rail.dy=length*f.v+width*f.c;
      rail.inv=1/(length*length+width*width);
      lineContact(hit,x,y,r,rail);
    }
    barrier(deck.front,deck.front,-gate.width,2*gate.width);
    if(z<deck.rail!){
      for(const side of [-gate.width,gate.width])barrier(gate.x,deck.front,side,0);
    }
    const progress=f.tailgate??state.truck?.tailgate??0;
    if(progress<.99&&z<deck.top+gate.length*cos(gateAngle(progress)))
      barrier(gate.x,gate.x,-gate.width,2*gate.width);
    return true;
  }

  // Resolve movement against the latest packet, never the trailing visual
  // interpolation. A peer isn't part of the scenery used for attack rays.
  const peerSpine=segment(0,0,0,0,0,'Player');
  function playerContacts(result:Contact,x:number,y:number,r=torsoRadius,driver=false){
    if(!state.remotePeers?.size)return;
    const now=performance.now();
    let feet:number|undefined;
    for(const peer of state.remotePeers.values()){
      if(peer.lastSeen==null||now-peer.lastSeen>1000)continue;
      const p=peer.body??peer.target,dx=x-p.x,dy=y-p.y;
      if(p.driving){
        if(abs(dx)>10||abs(dy)>10||skipPlayerBody(p))continue;
        const truck=p.truck;
        if(!truck||!Number.isInteger(truck.ride)||!vehicles[truck.ride])continue;
        if(!driver&&state.air&&overStation(x,y,surface(layout,x,y)+state.air))continue;
        const [width,lo,hi]=vehicles[truck.ride]!;
        placeSpine(peerSpine,truck.yaw,truck.ride===semi?0:lo,hi,width,truck);
        lineContact(result,x,y,r,peerSpine);
        if(truck.ride===semi){
          placeSpine(peerSpine,truck.yaw-(truck.bend||0),lo,0,width,truck);
          lineContact(result,x,y,r,peerSpine);
        }
        continue;
      }
      if(driver||abs(dx)>=playerSpacing||abs(dy)>=playerSpacing||skipPlayerBody(p))continue;
      const distance=hypot(dx,dy),depth=playerSpacing-distance;
      if(depth<=result.depth)continue;
      feet??=surface(layout,x,y)+(state.air||0)+(state.skating?deckHeight:0);
      const other=surface(layout,p.x,p.y)+(p.air||0)+(p.skating?deckHeight:0);
      if(abs(feet-other)>=1.52)continue;
      result.depth=depth;result.label='Player';
      result.nx=distance?dx/distance:state.playerSlot<peer.boardSlot?-1:1;
      result.ny=distance?dy/distance:0;
    }
  }
  function contact(x:number,y:number,r:number,driver:boolean,player:boolean,query?:Query|null,ignorePeers=false){
    hit.depth=0;hit.label='';
    let aboveCabin=false,aboveStation=false;
    if(player&&roof.near(x,y)){
      const feet=query?.height!=null?surface(layout,x,y)+query.height:
        surface(layout,state.x,state.y)+(state.air||0);
      const head=feet+(query?.height!=null?r:1.48+(state.skating?deckHeight:0));
      roof.contact(hit,x,y,r,feet,head);
      // A high indoor jump can also clear the eave height. Only ignore
      // the room below a panel once the feet have reached its local top.
      const panel=roof.panelAt(x,y,feet);
      aboveStation=overStation(x,y,feet);
      aboveCabin=!!panel&&!aboveStation;
    }
    if((driver||player&&(query?.height??state.air??0)<.62)&&blocksBarrier(state,x,y,r)){
      // A stopped driver may back out. Walkers can also jump the timber.
      hit.label='BearBarrier';hit.depth=.001;hit.nx=hit.ny=0;
    }
    const bucket=at(x,y);
    if(bucket)for(const s of bucket){
      if(s.label==='Standing_Cedar'&&state.treeBridge?.phase==='open')continue;
      if(x+r<s.x0||x-r>s.x1||y+r<s.y0||y-r>s.y1||(!driver&&s.label==='NoParking'))continue;
      if(aboveStation&&s.label==='Cable_Post')continue;
      if(aboveCabin&&(s.label==='Wall'||s.label.startsWith('Cabin_')))continue;
      if(s.tree&&(query?.ignoreTrees||s.tree===query?.target))continue;
      // Flexible marker posts give way under the tires. Solid bridge posts,
      // bridge rails and mountain guardrails still stop all traffic.
      if(driver&&(s.label==='Road_Reflector'||s.label==='Road_Flag'))continue;
      if(s.stand&&s.stand===query?.inside)continue;
      if(query?.overStumps&&s.tree?.cut)continue;
      // A log can rest on a table, rock or showroom deck. Only test the
      // ground footprint when looking for a new, empty recovery spot.
      if(query?.logHeight!=null&&(s.stand||topAt(s,x,y)<=query.logHeight))continue;
      // Keep the rounded contacts for wading around submerged boulders.
      // Vehicles, bears, access checks and tools still use solid contours.
      if(player&&!query&&s.label==='rock')continue;
      if(player&&!query&&!s.edges&&s.label==='River_Cobbles'){
        if(state.air>0)continue;
        // A foot can land inside the rounded skirt when stepping into
        // the water. Leave it freely instead of snapping to its perimeter.
        const t=along(state.x,state.y,s);
        if((state.x-s.ax-s.dx*t)**2+(state.y-s.ay-s.dy*t)**2<(s.r+r)**2)continue;
      }
      let radius=r,width=s.r;
      if(player){
        const height=query?.height??state.air??0;
        const gap=topAt(s,x,y)-height;
        if(gap<=0)continue;
        if(!query&&height>0){
          // Follow a crown already underfoot, including when the descending
          // foot intercepts a rising face during the horizontal step.
          if(s.profile&&!state.onBed){
            if(gap<=toeClearance&&abs(state.vertical)<3)continue;
            if(overTop(s,state.x,state.y)&&height>=topAt(s,state.x,state.y))continue;
          }
          // Ease from toe to shin clearance as the player drops off a lip.
          radius=min(r,soleRadius+gap);
          if(s.topRadius&&Number.isFinite(gap))width=min(width??0,s.topRadius+gap*.5);
        }
      }
      if(s.stand&&player&&!query&&aboveChassis(x,y,r,state.air,s.stand))continue;
      if(s.edges)polygonContact(hit,x,y,radius,s);
      else lineContact(hit,x,y,radius,s,width);
    }
    if(player){
      // Only foot movement gets a walkable deck. Tool sweeps must still
      // reject an obstructed strike through the truck.
      if(state.truck&&!aboveStation&&(query||!aboveChassis(x,y,r,state.air))){
        parkedSpines(state.truck);
        lineContact(hit,x,y,r,car);
        if(state.truck.ride===semi)lineContact(hit,x,y,r,trailer);
        // Reserve the swing path as soon as the gate starts to lower. A
        // moving obstruction would otherwise shove a walking player sideways.
        const gate=gates[state.truck.ride],progress=state.truck.tailgate;
        if(gate&&progress>0){
          const angle=state.truck.yaw-(state.truck.ride===semi?state.truck.bend||0:0);
          const half=gate.length/2;
          const c=cos(angle),v=sin(angle),edge=gate.width-half;
          panel.ax=state.truck.x+(gate.x-half)*c+edge*v;
          panel.ay=state.truck.y+(gate.x-half)*v-edge*c;
          panel.dx=-2*edge*v;panel.dy=2*edge*c;panel.inv=1/(4*edge*edge);panel.r=half;
          lineContact(hit,x,y,r,panel);
        }
      }
      if(!aboveStation&&!aboveCabin)for(const bear of state.bears){
        const touch=bearContact(bear,x,y,r===foot?torsoRadius:r);
        if(touch&&touch.depth>hit.depth)Object.assign(hit,touch,{label:'Bear'});
      }
    }
    if(!ignorePeers&&(driver||player&&(!query||query.onFoot))){
      playerContacts(hit,x,y,driver?r:torsoRadius,driver);
    }
    return hit.depth>1e-5?hit:null;
  }
  function bearBlocked(x:number,y:number,ignoreTrees=false){
    if(x<1||x>width-1||y<northLimit(layout,x)||y>height-1)return true;
    if(abs(x-riverX(layout,y))<6.8&&!roads.crossing(y,false))return true;
    return !!contact(x,y,.49,false,false,ignoreTrees?{ignoreTrees}:undefined);
  }
  function clearsStep(x:number,y:number){
    // Test the incoming foot before surface() switches to the higher deck.
    // Moving parallel or away stays free, even if already touching the bark.
    if(trunk&&besideTrunk(x)){
      const from=abs(state.y-trunk.y),to=abs(y-trunk.y);
      if(from>trunk.halfWidth&&to<from&&to<trunk.halfWidth+bark+foot&&
         surface(layout,state.x,state.y)+(state.air||0)+ankle<trunkHeight(trunk,x,trunk.halfWidth))return false;
    }
    return clearsRock(x,y);
  }
  // Route queries sample distant points on the deck. Only an actual step
  // can run into its side from the player's current position.
  function clearsRock(x:number,y:number){
    // Follow gentle rises once landed. Only probe *ahead* of the shins:
    // the higher lip behind a descending foot must never trap it.
    const dx=x-state.x,dy=y-state.y,d=hypot(dx,dy);
    const feet=state.air?state.air+.001+(state.onRock?min(.18,d*1.1):0):ankle;
    // Box sides already repel the player by a full foot radius. Only
    // irregular rock terrain needs the extra forward shin probe.
    if(terrainHeight(x,y)>feet)return false;
    return d<1e-6||terrainTop(x+.22*dx/d,y+.22*dy/d)<=feet+.26;
  }
  function canStand(x:number,y:number,radius=foot){
    return x>=1&&x<=width-1&&y>=northLimit(layout,x)&&y<=height-1&&clearsRock(x,y)&&!contact(x,y,radius,false,true);
  }
  // Static scenery only. A passing bear or a player jumping nearby must
  // never cause a resting log to move.
  function clearForLog(x:number,y:number,radius:number,logHeight?:number){
    return !contact(x,y,radius,false,false,logHeight==null?null:{logHeight});
  }
  // Trace a narrow tool path to the selected spot on the bark. The target's
  // own walking collider includes its flared base and must not shield it.
  function canStrikeTree(tree:Point,point?:XYZ|null){
    const dx=(point?point.x+96:tree.x)-state.x,dy=(point?point.z+64:tree.y)-state.y;
    const n=max(1,ceil(hypot(dx,dy)/step));
    const start=1.15+(state.air??0);
    const end=point?point.y-surface(layout,tree.x,tree.y):start;
    const query={target:tree,height:start};
    for(let i=1;i<=n;i++){
      const t=i/n;
      query.height=start+(end-start)*t;
      if(contact(state.x+dx*t,state.y+dy*t,.065,false,true,query))return false;
    }
    return true;
  }
  // Getting on or off the board crosses the intervening space on foot.
  // Other reach checks (including aiming at a bear) only need scenery.
  function clearPath(a:Point,b:Point,r:number,query?:Query){
    const dx=b.x-a.x,dy=b.y-a.y,n=ceil(hypot(dx,dy)/step);
    for(let i=1;i<n;i++){
      if(contact(a.x+dx*i/n,a.y+dy*i/n,r,false,!!query?.onFoot,query))return false;
    }
    return true;
  }
  const stepAccess=(x:number,y:number)=>canStand(x,y)&&clearPath(state,{x,y},foot,{onFoot:true});
  const truckAccess=(x:number,y:number)=>!!state.truck&&clearPath(truckAccessPoint(state.truck,x,y),{x,y},foot);
  function boardingDistance(truck:Vehicle|null,r:number){
    if(!truck)return Infinity;
    const p=truckAccessPoint(truck,state.x,state.y);
    const distance=hypot(p.x-state.x,p.y-state.y);
    return distance<=r+(truck.tailgate>0?.5:0)&&clearPath(p,state,foot)?distance:Infinity;
  }
  const nearTruck=(r:number)=>boardingDistance(state.truck,r)<Infinity;
  // A standing player can reach over the low cut surface.
  function obstructed(a:Point,b:Point){
    // The showroom footprint isn't a wall between a player and a log
    // resting on the very same bed. Other decks and the cab stay solid.
    const stand=state.onBed&&state.displayId!=null&&state.displayBeds?.[state.displayId];
    const inside=stand&&support(stand,b.x,b.y)?stand:null;
    return !clearPath(a,b,.24,{overStumps:true,inside});
  }
  let lastSafe={x:state.x,y:state.y};
  function safeLanding(x:number,y:number){
    const wasAir=state.air;
    state.air=0;
    // A new peer packet can overlap our feet. Resolve that along the contact
    // normal rather than teleporting to a previous safe terrain position.
    const blocked=x<1||y<northLimit(layout,x)||x>width-1||y>height-1||terrainHeight(x,y)>ankle||!!contact(x,y,foot,false,true,null,true);
    state.air=wasAir;
    return !blocked;
  }
  function recoverPlayer(){
    if(safeLanding(state.x,state.y)){
      lastSafe={x:state.x,y:state.y};return false;
    }
    // A low prop can be crossed during the jump arc.  If the player lands in
    // it, look for the nearest legal ground before falling back to the last
    // known safe position.  This prevents a later collision from trapping the
    // player in a stump or rail.
    for(let radius=.24;radius<=2.2;radius+=.24){
      for(let k=0;k<16;k++){
        const a=k*Math.PI/8,x=state.x+Math.cos(a)*radius,y=state.y+Math.sin(a)*radius;
        if(safeLanding(x,y)){state.x=x;state.y=y;lastSafe={x,y};return true;}
      }
    }
    state.x=lastSafe.x;state.y=lastSafe.y;return true;
  }
  // A shoulder log can slide under the semi's horizontal gate. Limit
  // only forward movement until the jump lifts the wood clear. This does
  // not push the player sideways or change contacts on the rigid body.
  function blockedAdvance(f:Frame,dx:number,dy:number,log:ShoulderLog,axis:XYZ){
    const gate=gates[semi],advance=dx*f.c+dy*f.v;
    if(advance<=0)return 0;
    const back=gate.x-gate.length-(state.x-f.x)*f.c-(state.y-f.y)*f.v;
    if(back<=0||back>3+advance)return 0;
    if(log.height-log.radius-logHalf*abs(axis.y)>=f.base+decks[semi].lip+.02)return 0;
    const dot=axis.x*f.c+axis.z*f.v;
    const tip=logHalf*abs(dot)+log.radius*sqrt(max(0,1-dot*dot));
    const ahead=(log.x-state.x)*f.c+(log.y-state.y)*f.v;
    const side=(log.y-f.y)*f.c-(log.x-f.x)*f.v;
    if(abs(side)>gate.width+log.radius)return 0;
    return max(0,advance-max(0,back-tip-max(.04,ahead)-.10));
  }
  function separatePlayers(){
    if(!state.remotePeers?.size||state.driving||skipPlayerBody(state))return;
    hit.depth=0;
    playerContacts(hit,state.x,state.y);
    if(hit.depth>1e-5)walk(state,0,0);
  }
  function walk(actor:Point,amount:number,yaw:number){
    const player=actor===state,r=player?foot:.49;
    if(player&&!state.air)recoverPlayer();
    const n=max(1,ceil(abs(amount)/step));
    let dx=amount*cos(yaw),dy=amount*sin(yaw);
    if(player&&state.carrying?.axis&&!state.onBed){
      const active=state.truck?.ride===semi&&bedFrame(state.x,state.y);
      const f=active||semiStand;
      if(f){
        const stop=blockedAdvance(f,dx,dy,state.carrying,state.carrying.axis);
        dx-=f.c*stop;dy-=f.v*stop;
      }
    }
    dx/=n;dy/=n;
    for(let j=0;j<n;j++){
      let x=max(1,min(width-1,actor.x+dx)),y=max(northLimit(layout,x),min(height-1,actor.y+dy));
      for(let i=0;i<4;i++){
        const h=contact(x,y,r,false,player);
        if(!h)break;
        x+=h.nx*(h.depth+.0001);y+=h.ny*(h.depth+.0001);
      }
      if((player&&!clearsStep(x,y))||contact(x,y,r,false,player)||x<1||x>width-1||y<northLimit(layout,x)||y>height-1){
        // Resolve a diagonal into the longer free axis.  It gives the player
        // a predictable wall slide at bridge mouths and shop corners instead
        // of stopping them on an almost invisible contact.
        const tryAxis=(ax:number,ay:number)=>{
          const qx=max(1,min(width-1,actor.x+ax)),qy=max(northLimit(layout,qx),min(height-1,actor.y+ay));
          return (!player||clearsStep(qx,qy))&&!contact(qx,qy,r,false,player)&&{x:qx,y:qy};
        };
        const first=abs(dx)>=abs(dy)?tryAxis(dx,0):tryAxis(0,dy);
        const second=first||(abs(dx)>=abs(dy)?tryAxis(0,dy):tryAxis(dx,0));
        if(!second)break;
        x=second.x;y=second.y;
      }
      if(player&&onTrunk(actor.x,actor.y)!==onTrunk(x,y)){
        // Air is relative to the sampled floor. Keep world height across the
        // edge so a jump clears the wood once and walking off starts a fall.
        const drop=surface(layout,actor.x,actor.y)-surface(layout,x,y);
        if(state.air||abs(drop)>ankle){
          state.air=max(0,(state.air||0)+drop);
          state.onRock=false;
          if(!state.air)state.vertical=0;
        }
      }
      // The .29 m indoor floor starts beneath the overhang. Changing the
      // reference floor must not lift a jump or break downhill contact.
      if(player&&state.air&&roof.cabin&&roof.near(x,y)){
        const h=surface(layout,actor.x,actor.y)+state.air;
        if(h>=roof.cabin.porch.bottom)state.air=h-surface(layout,x,y);
      }
      if(player&&state.air&&!state.onBed){
        const top=supportHeight(x,y);
        // A rounded surface can rise underfoot between vertical ticks.
        // Keep contact on small descents, fall from a real edge.
        if(top>state.air)state.air=top;
        else if(state.onRock){
          if(top>0&&state.air-top<=min(.22,.025+2.5*hypot(x-actor.x,y-actor.y)))state.air=top;
          else state.onRock=false;
        }
      }
      actor.x=x;actor.y=y;
      if(player&&!state.air)lastSafe={x,y};
    }
  }
  function clearSpine(x:number,y:number,yaw:number,r:number,lo:number,hi:number){
    const c=cos(yaw),v=sin(yaw);
    const intervals=ceil((hi-lo)/r);
    for(let i=0;i<=intervals;i++){
      const d=lo+(hi-lo)*i/intervals,px=x+c*d,py=y+v*d;
      if(px<1||px>width-1||py<northLimit(layout,px)||py>height-1)return false;
      if(abs(px-riverX(layout,py))<6.8&&!roads.crossing(py,true))return false;
      if(contact(px,py,r,true,false))return false;
    }
    return true;
  }
  function canDrive(x:number,y:number,yaw:number,bend=state.truck?.bend||0){
    if(!state.truck)return false;
    if(state.remotePeers?.size)for(const peer of state.remotePeers.values()){
      const p=peer.target;
      if(peer.lastSeen==null||performance.now()-peer.lastSeen>1000||skipPlayerBody(p)||p.driving)continue;
      if(p.air&&overStation(p.x,p.y,surface(layout,p.x,p.y)+p.air))continue;
      const next=vehicleGap(p,state.truck,x,y,yaw,bend);
      if(next+bearRadius<torsoRadius&&next<=vehicleGap(p,state.truck))return false;
    }
    for(const bear of state.bears){
      if(bear.visible===false)continue;
      const next=vehicleGap(bear,state.truck,x,y,yaw,bend);
      // Already in contact after a stop or a respawn? Allow driving away.
      if(next<0&&next<=vehicleGap(bear,state.truck))return false;
    }
    const spine=vehicles[state.truck.ride];
    if(!spine)return false;
    const [r,lo,hi]=spine;
    if(state.truck.ride!==semi)return clearSpine(x,y,yaw,r,lo,hi);
    return clearSpine(x,y,yaw,r,0,hi)&&clearSpine(x,y,yaw-bend,r,lo,0);
  }
  function drive(amount:number,turn:number){
    if(!state.truck)return false;
    const car=state.truck,articulated=state.truck.ride===semi;
    const spine=vehicles[state.truck.ride];
    if(!spine)return false;
    const [,lo,hi]=spine;
    // The tail sweeps sideways as the drawbar straightens. Subdivide its
    // motion too, so a large turn cannot skip a fence post.
    const n=max(1,ceil(((articulated?2:1)*abs(amount)+max(-lo,hi)*abs(turn))/step));
    for(let i=0;i<n;i++){
      if(turn){
        const yaw=car.yaw+turn/n;
        const bend=articulated?max(-.88,min(.88,(car.bend||0)+turn/n)):0;
        if(canDrive(car.x,car.y,yaw,bend)){
          car.yaw=yaw;
          if(articulated)car.bend=bend;
        }
      }
      if(!amount)continue;
      const x=car.x+cos(car.yaw)*amount/n,y=car.y+sin(car.yaw)*amount/n;
      // Moving either way eases the trailer back into line over the
      // distance from the hitch to the rear axles.
      const angle=car.bend||0;
      const bend=articulated?angle-sin(angle)*abs(amount/n/lo):0;
      if(!canDrive(x,y,car.yaw,bend)){
        // A shallow scrape against a bridge rail should straighten the
        // vehicle. Check both the turn and the slide, including the trailer.
        const near=Object.entries(crossings(layout)).some(([id,u])=>{
          return layout.nodes?.[id]&&abs(car.x-u.x)<u.halfLength+4&&abs(car.y-u.y)<u.halfWidth+3;
        });
        if(!near||abs(sin(car.yaw))>.48)return false;
        const straight=cos(car.yaw)<0?Math.PI:0;
        const delta=Math.atan2(sin(straight-car.yaw),cos(straight-car.yaw));
        const adjust=max(-.12,min(.12,delta)),yaw=car.yaw+adjust;
        const swivel=articulated?max(-.88,min(.88,angle+adjust)):0;
        const aligned=articulated?swivel-sin(swivel)*abs(amount/n/lo):0;
        const nx=car.x+cos(yaw)*amount/n;
        if(!canDrive(car.x,car.y,yaw,swivel)||!canDrive(nx,car.y,yaw,aligned))return false;
        car.yaw=yaw;car.x=nx;
        if(articulated)car.bend=aligned;
        continue;
      }
      car.x=x;car.y=y;
      if(articulated)car.bend=bend;
    }
    return true;
  }
  const obstacles=(x:number,y:number)=>at(x,y)??[];
  function roofCeiling(x:number,y:number,air:number){
    if(!roof.near(x,y))return Infinity;
    const ground=surface(layout,x,y);
    if(bounds&&roof.cabin){
      const [west,north,east,south]=bounds;
      if(x>west&&x<east&&y>north&&y<south){
        if(ground+air>=roof.cabin.main.top(x,y)-toeClearance)return Infinity;
        return 1.38+.36*min(y-north,south-y);
      }
    }
    return roof.ceiling(x,y,ground+air)-ground-1.48;
  }
  return {obstacles,walk,drive,separatePlayers,roofCeiling,rockHeight:terrainHeight,supportHeight,bedHeight,canStand,clearForLog,canStrikeTree,canDrive,stepAccess,truckAccess,boardingDistance,nearTruck,obstructed,bearBlocked,recoverPlayer};
}
