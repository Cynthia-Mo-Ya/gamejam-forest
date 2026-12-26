import {northLimit} from '../gameplay/north-cave.ts';
import {stumpTop} from '../gameplay/harvest.ts';
import {logHalf} from '../gameplay/carry.ts';
import {gates,gateAngle,truckBase,truckPitch,decks} from '../gameplay/tailgate.ts';
import {freight,railLayout} from '../gameplay/routes.ts';
// Horizontal footprints in map metres. A clear lane, bridge deck or cave
// floor has no solid volume.
import {surface,entrances,riverX,crossings,trunkHeight} from '../gameplay/travel.ts';
import {rockObstacles} from '../world/rock-collision.ts';
import {cabinObstacles} from '../world/cabin-collision.ts';
import {roofSurfaces} from '../gameplay/roofs.ts';
import {roadsideObstacles} from '../world/roadside-collision.ts';
import {townObstacles} from '../world/town-collision.ts';
import {denObstacles} from '../gameplay/den-layout.ts';
import {blocksBarrier} from '../gameplay/bear-tactics.ts';
import {bearContact,torsoRadius} from '../gameplay/bear-body.ts';
import {deckHeight} from '../gameplay/fleet.ts';

const {abs,cos,sin,min,max,sqrt,ceil,hypot,floor}=Math;
const step=.17,foot=.34,soleRadius=.15,ankle=.08,toeClearance=.10;
export const playerSpacing=2*torsoRadius;
// A drive stops at the last free substep, just short of actual contact.
export const bumperReach=torsoRadius+step;
// The chassis supplies the passenger's collision. A rescue shares one spot,
// so neither seated nor downed players should split apart during the pose.
const skipPlayerBody=p=>p.passenger||p.rideHome||p.rescue||p.defeat;
// Share penetration correction when both clients move into the same space
// between updates. Pushing each back by the full overlap causes oscillation.
// Project onto the previous side so opposing dodges cannot swap places.
export function peerBody(self,previous,next){
  if(!previous||self.driving||next.driving||previous.driving||
      skipPlayerBody(self)||skipPlayerBody(next)||skipPlayerBody(previous)||
      abs(self.air-next.air)>=1.52||hypot(next.x-previous.x,next.y-previous.y)>2.5)return next;
  const dx=previous.x-self.x,dy=previous.y-self.y,d=hypot(dx,dy);
  const x=next.x-self.x,y=next.y-self.y;
  if(d<.001||hypot(x,y)>=playerSpacing)return next;
  const gap=(dx*x+dy*y)/d;
  if(gap>=d)return next;
  const correction=(playerSpacing-gap)/2;
  return {...next,x:next.x+dx/d*correction,y:next.y+dy/d*correction};
}
// Finite heights are both side clearances and landing surfaces. Individual
// fixtures can supply their own height or profile when the top isn't level.
const hopHeights={
  River_Cobbles:.30,Road_Reflector:.70,Road_Flag:3.48,
  Home_Bucket:.54,Home_Clothesline:3.065,
  Home_Fences:1.085,Home_FencePost:1.415,
  Guardrail:1.53,Guardrail_Post:1.87,
  Bridge_NorthStone_Rail:1.033,
  Cargo_Yard_RackRail:1.894,Cargo_Yard_RackPost:2.445,
  Road_SlopeSigns:3.57,Cargo_Yard_SellWoodSign:2.57,
  Shop_Planter:.615,Shop_Sill:1.278,Cabin_Sill:1.22
};
// Half-width and endpoints of each vehicle's rounded longitudinal spine.
export const bearRadius=.78,bearClearance=bearRadius+.46;
const vehicles=[null,[.16,-.30,.30],[.27,-.58,.63],[.943,-.79,.015],[.76,-2.14,.51],
  [.93,-1.45,1.25],[1.30,-6.69,2.93]];
// Signed separation from both sections of a vehicle. Use this exact shape
// for the moving truck and the moving bear so contact works in either order.
export function vehicleGap(bear,truck,x=truck.x,y=truck.y,yaw=truck.yaw,bend=truck.bend||0){
  const spine=vehicles[truck.ride];
  if(!spine)return Infinity;
  const [r,lo,hi]=spine,dx=bear.x-x,dy=bear.y-y;
  function gap(a,start,end){
    const c=cos(a),v=sin(a),t=max(start,min(end,dx*c+dy*v));
    return hypot(dx-t*c,dy-t*v)-r-bearRadius;
  }
  return truck.ride===semi?min(gap(yaw,0,hi),gap(yaw-bend,lo,0)):gap(yaw,lo,hi);
}
const probeRadius=max(...vehicles.slice(1).map(v=>v[0]));
const semi=6;

// Boarding and exiting use the nearest section of the articulated semi.
// Share the projection with the room so a player beside the rear can drive.
export function truckAccessPoint(truck,x,y){
  if(truck.ride!==semi)return truck;
  const [,lo,hi]=vehicles[semi],dx=x-truck.x,dy=y-truck.y;
  const c=cos(truck.yaw),v=sin(truck.yaw),angle=truck.yaw-(truck.bend||0);
  const u=cos(angle),w=sin(angle);
  const front=min(hi,max(0,dx*c+dy*v)),rear=max(lo,min(0,dx*u+dy*w));
  const cx=truck.x+front*c,cy=truck.y+front*v;
  const tx=truck.x+rear*u,ty=truck.y+rear*w;
  return (cx-x)**2+(cy-y)**2<(tx-x)**2+(ty-y)**2?{x:cx,y:cy}:{x:tx,y:ty};
}

function segment(ax,ay,bx,by,r,label){
  const dx=bx-ax,dy=by-ay;
  return {ax,ay,dx,dy,inv:1/(dx*dx+dy*dy||1),r,label};
}
function along(x,y,line){
  return max(0,min(1,((x-line.ax)*line.dx+(y-line.ay)*line.dy)*line.inv));
}
function lineContact(hit,x,y,r,line,width=line.r){
  const {ax,ay,dx,dy}=line;
  const radius=r+width;
  const t=along(x,y,line);
  const u=x-ax-t*dx,v=y-ay-t*dy,d=u*u+v*v;
  if(d>=radius*radius)return;
  const length=sqrt(d);
  if(radius-length>hit.depth){
    hit.depth=radius-length;hit.label=line.label;
    hit.nx=length?u/length:1;hit.ny=length?v/length:0;
  }
}
// Use closest point on an edge for rounded corners. A convex interior test
// also catches a frame starting just inside an edge after turning.
function polygonContact(hit,x,y,r,shape){
  let inside=true,dist=Infinity,nx,ny;
  for(const edge of shape.edges){
    const {ax,ay,dx,dy,inv}=edge;
    const px=x-ax,py=y-ay;
    if(dx*py<dy*px)inside=false;
    const t=min(1,max(0,(px*dx+py*dy)*inv));
    const u=px-dx*t,v=py-dy*t,d=u*u+v*v;
    if(d<dist){
      dist=d;nx=u;ny=v;
      if(!d){nx=dy*sqrt(inv);ny=-dx*sqrt(inv)}
    }
  }
  if(!inside&&dist>=r*r)return;
  const length=sqrt(dist)*(inside?-1:1);
  if(r-length>hit.depth){
    hit.depth=r-length;hit.label=shape.label;
    hit.nx=nx/(length||1);hit.ny=ny/(length||1);
  }
}

function buildings(layout,add){
  for(const [key,[x0,y0,x1,y1]] of Object.entries(layout.buildings_minxy_maxxy??{})){
    add.box((x0+x1)*.5,(y0+y1)*.5,x1-x0,y1-y0,0,'NoParking');
    // The dealership is a roof on four posts, without enclosing walls.
    if(key==='garage')continue;
    const door=layout.nodes[entrances[key]];
    for(const x of [x0,x1]){
      if(door.x===x){
        add.segment(x,y0,x,door.y-1.2,.14,'Wall');
        add.segment(x,door.y+1.2,x,y1,.14,'Wall');
      }else add.segment(x,y0,x,y1,.15,'Wall');
    }
    for(const y of [y0,y1]){
      if(door.y===y){
        add.segment(x0,y,door.x-1.2,y,.14,'Wall');
        add.segment(door.x+1.2,y,x1,y,.14,'Wall');
      }else add.segment(x0,y,x1,y,.15,'Wall');
    }
  }
}

export function collisionMap(layout,standing,state,terrain=layout){
  if(state.treeBridge&&state.treeBridge!==layout.treeBridge)layout={...layout,treeBridge:state.treeBridge};
  const cells=new Map(),roads=freight(layout);
  // Expand cell assignment once by the widest dynamic probe
  // so every query looks up just the bucket containing the probe centre.
  function insert(s,x0,y0,x1,y1){
    s.x0=x0;s.y0=y0;s.x1=x1;s.y1=y1;
    for(let x=floor((x0-probeRadius)/4);x<=floor((x1+probeRadius)/4);x++){
      for(let y=floor((y0-probeRadius)/4);y<=floor((y1+probeRadius)/4);y++){
        const key=x+y*128;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(s);
      }
    }
  }
  const add={
    segment(ax,ay,bx,by,r,label){
      const shape=segment(ax,ay,bx,by,r,label);
      shape.hop=hopHeights[label]??Infinity;
      insert(shape,min(ax,bx)-r,min(ay,by)-r,max(ax,bx)+r,max(ay,by)+r);
      return shape;
    },
    circle(x,y,r,label){return this.segment(x,y,x,y,r,label)},
    polygon(points,label,stand){
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      let area=0;
      for(let i=0,j=xs.length-1;i<xs.length;j=i++)area+=xs[j]*ys[i]-ys[j]*xs[i];
      if(area<0)points=points.slice().reverse();
      const edges=points.map((a,i)=>segment(...a,...points[(i+1)%points.length],0,label));
      const shape={edges,label,stand,hop:hopHeights[label]??Infinity};
      insert(shape,min(...xs),min(...ys),max(...xs),max(...ys));
      return shape;
    },
    box(x,y,w,d,yaw=0,label,displayId){
      const c=cos(yaw)*.5,s=sin(yaw)*.5;
      const shape=this.polygon([[w,d],[-w,d],[-w,-d],[w,-d]].map(([u,v])=>[x+u*c-v*s,y+v*c+u*s]),label,state.displayBeds?.[displayId]);
      shape.axisAligned=!yaw;
      return shape;
    }
  };
  buildings(layout,add);
  const trunk=layout.nodes?.M&&state.treeBridge&&crossings(layout).M;
  const bark=.58; // Outermost shoulder of the fallen-tree mesh.
  if(trunk)add.circle(trunk.x-trunk.halfLength-2.15,trunk.y,2.48,'Standing_Cedar');
  function besideTrunk(x){
    return trunk&&state.treeBridge.phase==='open'&&abs(x-trunk.x)<=trunk.halfLength;
  }
  function onTrunk(x,y){
    return besideTrunk(x)&&abs(y-trunk.y)<=trunk.halfWidth;
  }
  if(layout.edges){
    roadsideObstacles(layout,add);
    townObstacles(layout,add);
    denObstacles(layout,add);
    // Guardrails use the exact same segmented path as the rendered beams.
    // Gaps remain at all pull-outs, so a truck can enter each shop safely.
    const {rails,posts}=railLayout(layout);
    for(const [[x,y],[u,v]] of rails)
      add.segment(x,y,u,v,.13,'Guardrail');
    for(const [x,y] of posts)add.circle(x,y,.16,'Guardrail_Post');
  }
  const roomGround=(x,y)=>surface(layout,x,y);
  const terrainTop=rockObstacles(terrain,add,roomGround);
  const bounds=layout.buildings_minxy_maxxy?.cabin;
  const roof=roofSurfaces(layout,roomGround,soleRadius,toeClearance);
  // The feet of the paired posts project a little beyond the canopy.
  // A truck below the platform must not block a rider above it either.
  function overStation(x,y,h){
    const stop=roof.station;
    return stop&&h>=stop.bottom&&abs(x-stop.x)<stop.rx+1&&abs(y-stop.y)<stop.ry+1;
  }
  const cabinTop=cabinObstacles(layout,add,foot);
  const terrainHeight=cabinTop?(x,y)=>cabinTop(x,y)||terrainTop(x,y):terrainTop;
  for(const b of layout.stones??[]){
    const {x,y,rx,rz,angle}=b;
    const reach=(rx-rz)*.91,c=cos(angle)*reach,s=sin(angle)*reach;
    add.segment(x-c,y-s,x+c,y+s,.91*rz,'River_Cobbles');
  }
  for(const tree of standing){
    const r=max(.35,(tree.scale??1)*(tree.kind==='birch'?.32:.43));
    const trunk=add.circle(tree.x,tree.y,r,'Tree');
    trunk.tree=tree;
    if(tree.wood)trunk.topRadius=1.13*min(.32,max(.19,(tree.scale||1)*tree.wood.radius));
  }
  const width=layout.width??192,height=layout.height??128;
  const hit={depth:0,nx:0,ny:0,label:''};
  const sole={depth:0};
  function topAt(s,x,y){
    if(s.tree?.cut)return stumpTop(s.tree);
    return s.profile?s.profile(x,y):s.hop;
  }
  function overTop(s,x,y){
    const r=soleRadius;
    if(x+r<s.x0||x-r>s.x1||y+r<s.y0||y-r>s.y1)return false;
    sole.depth=0;
    if(s.edges)polygonContact(sole,x,y,r,s);
    else lineContact(sole,x,y,r,s,s.topRadius);
    return sole.depth>0;
  }
  // A shin can hit the side before a foot is planted. Only support a
  // partial foot on the actual footprint, never its expanded grid bounds.
  function supportHeight(x,y){
    let top=terrainHeight(x,y);
    if(state.air&&roof.near(x,y)){
      const ground=surface(layout,x,y);
      const panel=roof.panelAt(x,y,ground+state.air);
      if(panel)top=max(top,panel.top(x,y)-ground);
    }
    // Support a foot on the overhanging bark only if it cleared the lip.
    // A wader below it must never inherit the deck as a landing surface.
    if(besideTrunk(x)){
      const edge=abs(y-trunk.y)-trunk.halfWidth;
      if(edge>0&&edge<=bark){
        const lip=trunkHeight(trunk,x,trunk.halfWidth)-surface(layout,x,y);
        if(state.onRock||state.air+ankle>=lip)top=max(top,lip);
      }
    }
    const bucket=cells.get(floor(x/4)+floor(y/4)*128);
    if(!bucket)return top;
    for(const s of bucket){
      if((!s.tree?.cut&&!Number.isFinite(s.hop))||s.label==='River_Cobbles')continue;
      if(overTop(s,x,y))top=max(top,topAt(s,x,y));
    }
    return top;
  }
  const car=segment(0,0,0,0,0,'Truck'),trailer=segment(0,0,0,0,0,'Trailer');
  const panel=segment(0,0,0,0,0,'Tailgate');

  function placeSpine(line,yaw,lo,hi,r,truck=state.truck){
    const c=cos(yaw),v=sin(yaw);
    line.ax=truck.x+c*lo;line.ay=truck.y+v*lo;
    line.dx=(hi-lo)*c;line.dy=(hi-lo)*v;line.inv=1/(hi-lo)**2;line.r=r;
  }
  function parkedSpines(){
    const {truck}=state,{ride}=truck,[r,lo,hi]=vehicles[ride];
    placeSpine(car,truck.yaw,ride===semi?0:lo,hi,r);
    if(ride===semi)placeSpine(trailer,truck.yaw-(truck.bend||0),lo,0,r);
  }

  // Active beds follow the road. Semi cargo rides behind the articulated hitch.
  const stands=Object.values(state.displayBeds??{});
  const semiStand=state.displayBeds?.[semi];
  const rail=segment(0,0,0,0,.045,'BedRail');
  let parked;
  function bedFrame(x,y){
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
  function bedHeight(x,y){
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
  function support(f,x,y){
    const id=f.id??5,deck=decks[id],gate=gates[id];
    const side=abs((y-f.y)*f.c-(x-f.x)*f.v);
    if(side>(gate?.width??deck.width+.08))return 0;
    const a=(x-f.x)*f.c+(y-f.y)*f.v;
    const local=(a+f.rise*deck.top)/f.up;
    if(!gate){
      // Either foot can take weight on the narrow seat.
      if(local<deck.rear-.08||local>deck.seatFront)return 0;
      return f.base+(local>deck.front?deck.seatTop:deck.top)-surface(layout,x,y);
    }
    if(local>deck.front)return 0;
    const shelf=local<gate.x;
    // Vertical landing is sampled before the horizontal step. Let the front
    // half of a foot catch the lip when the player is still moving forward.
    if(shelf&&((f.tailgate??state.truck?.tailgate??0)<.99||local<gate.x-gate.length-foot/2))return 0;
    const top=shelf?deck.lip:deck.top;
    return max(0,f.base+(top+f.rise*a)/f.up-surface(layout,x,y));
  }
  function aboveChassis(x,y,r,height,stand){
    if(!height)return false;
    const f=stand??bedFrame(x,y);
    if(!f)return false;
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
    function barrier(start,end,side,width){
      const front=start*f.up-f.rise*deck.top;
      rail.ax=f.x+front*f.c-side*f.v;rail.ay=f.y+front*f.v+side*f.c;
      const length=(end-start)*f.up;
      rail.dx=length*f.c-width*f.v;rail.dy=length*f.v+width*f.c;
      rail.inv=1/(length*length+width*width);
      lineContact(hit,x,y,r,rail);
    }
    barrier(deck.front,deck.front,-gate.width,2*gate.width);
    if(z<deck.rail){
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
  function playerContacts(result,x,y,r=torsoRadius,driver=false){
    if(!state.remotePeers?.size)return;
    const now=performance.now();
    for(const peer of state.remotePeers.values()){
      const p=peer.body??peer.target;
      if(peer.lastSeen==null||now-peer.lastSeen>1000||skipPlayerBody(p))continue;
      const dx=x-p.x,dy=y-p.y;
      if(p.driving){
        const truck=p.truck;
        if(abs(dx)>10||abs(dy)>10||!Number.isInteger(truck?.ride)||!vehicles[truck.ride])continue;
        if(!driver&&state.air&&overStation(x,y,surface(layout,x,y)+state.air))continue;
        const [width,lo,hi]=vehicles[truck.ride];
        placeSpine(peerSpine,truck.yaw,truck.ride===semi?0:lo,hi,width,truck);
        lineContact(result,x,y,r,peerSpine);
        if(truck.ride===semi){
          placeSpine(peerSpine,truck.yaw-(truck.bend||0),lo,0,width,truck);
          lineContact(result,x,y,r,peerSpine);
        }
        continue;
      }
      if(driver||abs(dx)>=playerSpacing||abs(dy)>=playerSpacing)continue;
      const distance=hypot(dx,dy),depth=playerSpacing-distance;
      if(depth<=result.depth)continue;
      const feet=surface(layout,x,y)+(state.air||0)+(state.skating?deckHeight:0);
      const other=surface(layout,p.x,p.y)+(p.air||0)+(p.skating?deckHeight:0);
      if(abs(feet-other)>=1.52)continue;
      result.depth=depth;result.label='Player';
      result.nx=distance?dx/distance:state.playerSlot<peer.boardSlot?-1:1;
      result.ny=distance?dy/distance:0;
    }
  }
  function contact(x,y,r,driver,player,query,ignorePeers=false){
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
    const bucket=cells.get(floor(x/4)+floor(y/4)*128);
    if(bucket)for(const s of bucket){
      if(s.label==='Standing_Cedar'&&state.treeBridge.phase==='open')continue;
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
      if(player&&!query&&s.label==='River_Cobbles'){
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
          if(s.topRadius&&Number.isFinite(gap))width=min(width,s.topRadius+gap*.5);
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
        parkedSpines();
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
  function bearBlocked(x,y,ignoreTrees=false){
    if(x<1||x>width-1||y<northLimit(layout,x)||y>height-1)return true;
    if(abs(x-riverX(layout,y))<6.8&&!roads.crossing(y,false))return true;
    return !!contact(x,y,.49,false,false,ignoreTrees?{ignoreTrees}:undefined);
  }
  function clearsStep(x,y){
    // Test the incoming foot before surface() switches to the higher deck.
    // Moving parallel or away stays free, even if already touching the bark.
    if(besideTrunk(x)){
      const from=abs(state.y-trunk.y),to=abs(y-trunk.y);
      if(from>trunk.halfWidth&&to<from&&to<trunk.halfWidth+bark+foot&&
         surface(layout,state.x,state.y)+(state.air||0)+ankle<trunkHeight(trunk,x,trunk.halfWidth))return false;
    }
    return clearsRock(x,y);
  }
  // Route queries sample distant points on the deck. Only an actual step
  // can run into its side from the player's current position.
  function clearsRock(x,y){
    // Follow gentle rises once landed. Only probe *ahead* of the shins:
    // the higher lip behind a descending foot must never trap it.
    const dx=x-state.x,dy=y-state.y,d=hypot(dx,dy);
    const feet=state.air?state.air+.001+(state.onRock?min(.18,d*1.1):0):ankle;
    // Box sides already repel the player by a full foot radius. Only
    // irregular rock terrain needs the extra forward shin probe.
    if(terrainHeight(x,y)>feet)return false;
    return d<1e-6||terrainTop(x+.22*dx/d,y+.22*dy/d)<=feet+.26;
  }
  function canStand(x,y,radius=foot){
    return x>=1&&x<=width-1&&y>=northLimit(layout,x)&&y<=height-1&&clearsRock(x,y)&&!contact(x,y,radius,false,true);
  }
  // Static scenery only. A passing bear or a player jumping nearby must
  // never cause a resting log to move.
  function clearForLog(x,y,radius,logHeight){
    return !contact(x,y,radius,false,false,logHeight==null?null:{logHeight});
  }
  // Trace a narrow tool path to the selected spot on the bark. The target's
  // own walking collider includes its flared base and must not shield it.
  function canStrikeTree(tree,point){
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
  function clearPath(a,b,r,query){
    const dx=b.x-a.x,dy=b.y-a.y,n=ceil(hypot(dx,dy)/step);
    for(let i=1;i<n;i++){
      if(contact(a.x+dx*i/n,a.y+dy*i/n,r,false,query?.onFoot,query))return false;
    }
    return true;
  }
  const stepAccess=(x,y)=>canStand(x,y)&&clearPath(state,{x,y},foot,{onFoot:true});
  const truckAccess=(x,y)=>!!state.truck&&clearPath(truckAccessPoint(state.truck,x,y),{x,y},foot);
  function boardingDistance(truck,r){
    if(!truck)return Infinity;
    const p=truckAccessPoint(truck,state.x,state.y);
    const distance=hypot(p.x-state.x,p.y-state.y);
    return distance<=r+(truck.tailgate>0?.5:0)&&clearPath(p,state,foot)?distance:Infinity;
  }
  const nearTruck=r=>boardingDistance(state.truck,r)<Infinity;
  // A standing player can reach over the low cut surface.
  function obstructed(a,b){
    // The showroom footprint isn't a wall between a player and a log
    // resting on the very same bed. Other decks and the cab stay solid.
    const stand=state.onBed&&state.displayBeds?.[state.displayId];
    const inside=stand&&support(stand,b.x,b.y)?stand:null;
    return !clearPath(a,b,.24,{overStumps:true,inside});
  }
  let lastSafe={x:state.x,y:state.y};
  function safeLanding(x,y){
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
  function blockedAdvance(f,dx,dy,log){
    const gate=gates[semi],advance=dx*f.c+dy*f.v;
    if(advance<=0)return 0;
    const back=gate.x-gate.length-(state.x-f.x)*f.c-(state.y-f.y)*f.v;
    if(back<=0||back>3+advance)return 0;
    if(log.height-log.radius-logHalf*abs(log.axis.y)>=f.base+decks[semi].lip+.02)return 0;
    const dot=log.axis.x*f.c+log.axis.z*f.v;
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
  function walk(actor,amount,yaw){
    const player=actor===state,r=player?foot:.49;
    if(player&&!state.air)recoverPlayer();
    const n=max(1,ceil(abs(amount)/step));
    let dx=amount*cos(yaw),dy=amount*sin(yaw);
    if(player&&state.carrying?.axis&&!state.onBed){
      const active=state.truck?.ride===semi&&bedFrame(state.x,state.y);
      const f=active||semiStand;
      if(f){
        const stop=blockedAdvance(f,dx,dy,state.carrying);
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
        const tryAxis=(ax,ay)=>{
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
  function clearSpine(x,y,yaw,r,lo,hi){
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
  function canDrive(x,y,yaw,bend=state.truck?.bend||0){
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
    const [r,lo,hi]=vehicles[state.truck.ride];
    if(state.truck.ride!==semi)return clearSpine(x,y,yaw,r,lo,hi);
    return clearSpine(x,y,yaw,r,0,hi)&&clearSpine(x,y,yaw-bend,r,lo,0);
  }
  function drive(amount,turn){
    if(!state.truck)return false;
    const car=state.truck,articulated=state.truck.ride===semi;
    const [,lo,hi]=vehicles[state.truck.ride];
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
  const obstacles=(x,y)=>cells.get(floor(x/4)+floor(y/4)*128)??[];
  function roofCeiling(x,y,air){
    if(!roof.near(x,y))return Infinity;
    const ground=surface(layout,x,y);
    if(bounds){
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
