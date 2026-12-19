import {stumpHeight} from './harvest.js';
import {gates} from './tailgate.js';
import {freight,railLayout} from './routes.js';
import {slope} from './mountain.js';
// Horizontal footprints in map metres. Only hard, body-height surfaces go
// into the grid. A clear lane, bridge deck or cave floor has no solid volume.
import {surface,entrances,riverX} from './travel.js';
import {rockObstacles} from './rock-collision.js';
import {roadsideObstacles} from './roadside-collision.js';
import {townObstacles} from './town-collision.js';
import {denObstacles} from './den.js';

const {abs,cos,sin,min,max,sqrt,ceil,hypot,floor}=Math;
const step=.17,foot=.34;
// A jump is deliberately useful in the woods.  Values are the actual top
// height above the walking surface in metres.  The movement solver keeps low
// rails solid while grounded, then lets the player clear them when their feet
// are over the top.  Cars, bears and all high walls continue to use the full
// horizontal footprint.
const hopHeights={
  River_Cobbles:.30,Road_Reflector:.18,Road_Flag:.18,
  Home_Bucket:.26,Home_Clothesline:.12,Cargo_Rack_log:.48,
  // Wood fence posts are 1.57 m tall and their upper rail is 1.12 m. The
  // margin keeps an ordinary jump from snagging on an invisible cap.
  Home_Fences:1.10,Home_FencePost:1.58,
  // Mountain rails have a 1.72 m post top. A small ground/foot clearance
  // makes the 1.72 m carried-log jump reliably clear the rail at its apex.
  // Road traffic collision stays unchanged.
  Guardrail:1.62,
  // Bridge contact shapes correspond to the actual rail timber, rods and
  // anchoring hardware. Tall supports still have to be walked around.
  Bridge_Foot_Rail:1.12,Bridge_Foot_Anchor:.48,
  Bridge_Freight_Rail:1.06,
  // The unloading rack is intentionally a small physical hurdle, so it can
  // be crossed only while jumping and still protects the parked timber.
  Cargo_Yard_RackRail:.34,Cargo_Yard_RackPost:.82
};
// Half-width and endpoints of each vehicle's rounded longitudinal spine.
const vehicles=[null,[.16,-.30,.30],[.27,-.58,.63],[.295,-.66,.61],[.704,-1,.56],
  [.93,-1.45,1.25],[1.30,-6.69,2.93]];
const probeRadius=max(...vehicles.slice(1).map(v=>v[0]));
const semi=6;

function segment(ax,ay,bx,by,r,label){
  const dx=bx-ax,dy=by-ay;
  return {ax,ay,dx,dy,inv:1/(dx*dx+dy*dy||1),r,label};
}
function along(x,y,line){
  return max(0,min(1,((x-line.ax)*line.dx+(y-line.ay)*line.dy)*line.inv));
}
function lineContact(hit,x,y,r,line){
  const {ax,ay,dx,dy}=line;
  const radius=r+line.r;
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
    add.box((x0+x1)*.5,(y0+y1)*.5,x1-x0,y1-y0,0,'NoParking');
  }
}

export function collisionMap(layout,standing,state){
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
    polygon(points,label){
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      let area=0;
      for(let i=0,j=xs.length-1;i<xs.length;j=i++)area+=xs[j]*ys[i]-ys[j]*xs[i];
      if(area<0)points=points.slice().reverse();
      const edges=points.map((a,i)=>segment(...a,...points[(i+1)%points.length],0,label));
      insert({edges,label,hop:hopHeights[label]??Infinity},min(...xs),min(...ys),max(...xs),max(...ys));
    },
    box(x,y,w,d,yaw=0,label){
      const c=cos(yaw)*.5,s=sin(yaw)*.5;
      this.polygon([[w,d],[-w,d],[-w,-d],[w,-d]].map(([u,v])=>[x+u*c-v*s,y+v*c+u*s]),label);
    }
  };
  buildings(layout,add);
  if(layout.edges){
    roadsideObstacles(layout,add);
    townObstacles(layout,add);
    denObstacles(layout,add);
    rockObstacles(layout,add,(x,y)=>surface(layout,x,y));
    // Guardrails use the exact same segmented path as the rendered beams.
    // Gaps remain at all pull-outs, so a truck can enter each shop safely.
    for(const [[x,y],[u,v]] of railLayout(layout).rails)
      add.segment(x,y,u,v,.13,'Guardrail');
  }
  for(const b of layout.stones??[]){
    const {x,y,rx,rz,angle}=b;
    const reach=(rx-rz)*.91,c=cos(angle)*reach,s=sin(angle)*reach;
    add.segment(x-c,y-s,x+c,y+s,.91*rz,'River_Cobbles');
  }
  for(const tree of standing){
    const r=max(.35,(tree.scale??1)*(tree.kind==='birch'?.32:.43));
    add.circle(tree.x,tree.y,r,'Tree').tree=tree;
  }
  const width=layout.width??192,height=layout.height??128;
  const hit={depth:0,nx:0,ny:0,label:''};
  const car=segment(0,0,0,0,0,'Truck'),trailer=segment(0,0,0,0,0,'Trailer');
  const panel=segment(0,0,0,0,0,'Tailgate');
  const animal=segment(0,0,0,0,.58,'Bear');

  function placeSpine(line,yaw,lo,hi,r){
    const c=cos(yaw),v=sin(yaw);
    line.ax=state.truck.x+c*lo;line.ay=state.truck.y+v*lo;
    line.dx=(hi-lo)*c;line.dy=(hi-lo)*v;line.inv=1/(hi-lo)**2;line.r=r;
  }
  function parkedSpines(){
    const {ride,truck}=state,[r,lo,hi]=vehicles[ride];
    placeSpine(car,truck.yaw,ride===semi?0:lo,hi,r);
    if(ride===semi)placeSpine(trailer,truck.yaw-(truck.bend||0),lo,0,r);
  }

  function contact(x,y,r,driver,player,query){
    hit.depth=0;hit.label='';
    const bucket=cells.get(floor(x/4)+floor(y/4)*128);
    if(bucket)for(const s of bucket){
      if(x+r<s.x0||x-r>s.x1||y+r<s.y0||y-r>s.y1||(!driver&&s.label==='NoParking'))continue;
      if(s.tree&&(query?.ignoreTrees||s.tree===query?.target))continue;
      // Flexible marker posts give way under the tires. Solid bridge posts,
      // bridge rails and mountain guardrails still stop all traffic.
      if(driver&&(s.label==='Road_Reflector'||s.label==='Road_Flag'))continue;
      if(query?.overStumps&&s.tree?.cut)continue;
      if(player&&(query?.height??state.air??0)>=(s.tree?.cut?stumpHeight(s.tree):s.hop))continue;
      if(s.edges)polygonContact(hit,x,y,r,s);
      else lineContact(hit,x,y,r,s);
    }
    if(player){
      parkedSpines();
      lineContact(hit,x,y,r,car);
      if(state.ride===semi)lineContact(hit,x,y,r,trailer);
      // Reserve the swing path as soon as the gate starts to lower. A
      // moving obstruction would otherwise shove a walking player sideways.
      const gate=gates[state.ride],progress=state.truck.tailgate;
      if(gate&&progress>0){
        const angle=state.truck.yaw-(state.ride===semi?state.truck.bend||0:0);
        const half=gate.length/2;
        const c=cos(angle),v=sin(angle),edge=gate.width-half;
        panel.ax=state.truck.x+(gate.x-half)*c+edge*v;
        panel.ay=state.truck.y+(gate.x-half)*v-edge*c;
        panel.dx=-2*edge*v;panel.dy=2*edge*c;panel.inv=1/(4*edge*edge);panel.r=half;
        lineContact(hit,x,y,r,panel);
      }
      for(const bear of state.bears){
        if(bear.visible===false)continue;
        animal.ax=bear.x;animal.ay=bear.y;
        lineContact(hit,x,y,r,animal);
      }
    }
    return hit.depth>1e-5?hit:null;
  }
  function bearBlocked(x,y,ignoreTrees=false){
    if(x<1||x>width-1||y<1||y>height-1)return true;
    if(abs(x-riverX(layout,y))<6.8&&!roads.crossing(y,false))return true;
    return !!contact(x,y,.49,false,false,ignoreTrees?{ignoreTrees}:undefined);
  }
  function canStand(x,y){
    return x>=1&&x<=width-1&&y>=1&&y<=height-1&&!contact(x,y,foot,false,true);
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
  // A valid endpoint alone could teleport someone through a fence. Sweep
  // against scenery, ignoring the occupants and the vehicle itself.
  function clearPath(a,b,r,query){
    const dx=b.x-a.x,dy=b.y-a.y,n=ceil(hypot(dx,dy)/step);
    for(let i=1;i<n;i++){
      if(contact(a.x+dx*i/n,a.y+dy*i/n,r,false,false,query))return false;
    }
    return true;
  }
  function accessPoint(x,y){
    if(state.ride!==semi)return state.truck;
    parkedSpines();
    const a=along(x,y,car),b=along(x,y,trailer);
    const cx=car.ax+a*car.dx,cy=car.ay+a*car.dy;
    const tx=trailer.ax+b*trailer.dx,ty=trailer.ay+b*trailer.dy;
    return (cx-x)**2+(cy-y)**2<(tx-x)**2+(ty-y)**2?{x:cx,y:cy}:{x:tx,y:ty};
  }
  const truckAccess=(x,y)=>clearPath(accessPoint(x,y),{x,y},foot);
  function nearTruck(r){
    const p=accessPoint(state.x,state.y);
    const extra=state.ride===5&&state.truck.tailgate>0?.45:0;
    return hypot(p.x-state.x,p.y-state.y)<=r+extra&&clearPath(p,state,foot);
  }
  // A standing player can reach over the low cut surface.
  const obstructed=(a,b)=>!clearPath(a,b,.24,{overStumps:true});
  let lastSafe={x:state.x,y:state.y};
  function safeLanding(x,y){
    const wasAir=state.air;
    state.air=0;
    const blocked=x<1||y<1||x>width-1||y>height-1||!!contact(x,y,foot,false,true);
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
    // player in a stump or cobble.
    for(let radius=.24;radius<=2.2;radius+=.24){
      for(let k=0;k<16;k++){
        const a=k*Math.PI/8,x=state.x+Math.cos(a)*radius,y=state.y+Math.sin(a)*radius;
        if(safeLanding(x,y)){state.x=x;state.y=y;lastSafe={x,y};return true;}
      }
    }
    state.x=lastSafe.x;state.y=lastSafe.y;return true;
  }
  function walk(actor,amount,yaw){
    const player=actor===state,r=player?foot:.49;
    if(player&&(state.air??0)<.04)recoverPlayer();
    const n=max(1,ceil(abs(amount)/step)),dx=amount*cos(yaw)/n,dy=amount*sin(yaw)/n;
    for(let j=0;j<n;j++){
      let x=max(1,min(width-1,actor.x+dx)),y=max(1,min(height-1,actor.y+dy));
      for(let i=0;i<4;i++){
        const h=contact(x,y,r,false,player);
        if(!h)break;
        x+=h.nx*(h.depth+.0001);y+=h.ny*(h.depth+.0001);
      }
      if(contact(x,y,r,false,player)||x<1||x>width-1||y<1||y>height-1){
        // Resolve a diagonal into the longer free axis.  It gives the player
        // a predictable wall slide at bridge mouths and shop corners instead
        // of stopping them on an almost invisible contact.
        const tryAxis=(ax,ay)=>{
          const qx=max(1,min(width-1,actor.x+ax)),qy=max(1,min(height-1,actor.y+ay));
          return !contact(qx,qy,r,false,player)&&{x:qx,y:qy};
        };
        const first=abs(dx)>=abs(dy)?tryAxis(dx,0):tryAxis(0,dy);
        const second=first||(abs(dx)>=abs(dy)?tryAxis(0,dy):tryAxis(dx,0));
        if(!second)break;
        x=second.x;y=second.y;
      }
      actor.x=x;actor.y=y;
      if(player&&(state.air??0)<.04)lastSafe={x,y};
    }
  }
  function clearSpine(x,y,yaw,r,lo,hi){
    const c=cos(yaw),v=sin(yaw);
    const intervals=ceil((hi-lo)/r);
    for(let i=0;i<=intervals;i++){
      const d=lo+(hi-lo)*i/intervals,px=x+c*d,py=y+v*d;
      if(px<1||px>width-1||py<1||py>height-1)return false;
      if(px>220&&slope(px,py)>.64)return false;
      if(abs(px-riverX(layout,py))<6.8&&!roads.crossing(py,true))return false;
      if(contact(px,py,r,true,false))return false;
    }
    return true;
  }
  function canDrive(x,y,yaw,bend=state.truck.bend||0){
    const [r,lo,hi]=vehicles[state.ride];
    if(state.ride!==semi)return clearSpine(x,y,yaw,r,lo,hi);
    return clearSpine(x,y,yaw,r,0,hi)&&clearSpine(x,y,yaw-bend,r,lo,0);
  }
  function drive(amount,turn){
    const car=state.truck,articulated=state.ride===semi;
    const [,lo,hi]=vehicles[state.ride];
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
        const u=layout.nodes?.U;
        if(!u||abs(car.x-u.x)>15||abs(car.y-u.y)>7||abs(sin(car.yaw))>.48)return false;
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
  return {obstacles,walk,drive,canStand,canStrikeTree,canDrive,truckAccess,nearTruck,obstructed,bearBlocked,recoverPlayer};
}
