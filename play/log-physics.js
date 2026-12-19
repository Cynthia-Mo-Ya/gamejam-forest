import {Body,Box,Cylinder,Heightfield,Quaternion,SAPBroadphase,Vec3,World} from './vendor/cannon-es.min.js';
import {stumpHeight} from './harvest.js';
import {surface,onBridge} from './travel.js';
import {atRear,gates,gateAngle,gateStep} from './tailgate.js';

const {sin,cos,PI,abs,hypot}=Math;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const X=new Vec3(1,0,0),Y=new Vec3(0,1,0),Z=new Vec3(0,0,1);
const sideways=new Quaternion().setFromAxisAngle(Z,-PI/2);
const step=1/90,half=1.2,playerGroup=2;
export const fadeSeconds=1.65;

// Same local axes and dimensions as the loan truck in tools/vehicles/truck.py.
// +X is the front of the truck. The deck, tailgate and rails have open air above them.
function truckBody(){
  const body=new Body({type:Body.KINEMATIC,allowSleep:false});
  function box(x,y,z,w,h,d){
    body.addShape(new Box(new Vec3(w/2,h/2,d/2)),new Vec3(x,y,z));
  }
  box(-.62,.49,0,2.97,.63,1.81);
  for(const side of [-1,1])box(-.62,1.32,side*.87,2.97,1.04,.09);
  box(.84,1.32,0,.09,1.04,1.68);
  box(1.39,1.07,0,1.08,1.86,1.8);
  // Last shape pivots around the GLB hinge. Its inside face forms the
  // loading shelf when open, and retains loose cargo when shut.
  box(-2.07,1.32,0,.08,1.04,1.68);
  return body;
}

function pivotGate(truck,progress){
  const i=truck.shapes.length-1,a=gateAngle(progress),c=cos(a),v=sin(a);
  truck.shapeOrientations[i].setFromAxisAngle(Z,a);
  truck.shapeOffsets[i].set(gates[5].x+.047*c-.517*v,.803+.047*v+.517*c,0);
  truck.updateBoundingRadius();
  truck.aabbNeedsUpdate=true;
}

export function logPhysics(layout,s,obstacles,cue){
  const ground=(x,y)=>surface(layout,x,y);
  const bodies=new Map(),tiles=new Set(),solids=new Map();
  let world,truck,player,accumulator=0,grip;
  function truckPose(){
    const {x,y,yaw}=s.truck,c=cos(yaw),v=sin(yaw);
    const pitch=Math.atan2(ground(x+c,y+v)-ground(x-c,y-v),2);
    return {p:new Vec3(x,ground(x,y)-(x>=220||onBridge(x,y,layout)?0:.035),y),
      q:new Quaternion().setFromEuler(0,-yaw,pitch,'YXZ')};
  }
  function init(){
    world=new World({gravity:new Vec3(0,-9.81,0),allowSleep:true});
    world.solver.iterations=16;
    world.broadphase=new SAPBroadphase(world);
    Object.assign(world.defaultContactMaterial,{friction:.62,restitution:.04,contactEquationStiffness:1e7});
    truck=truckBody();
    pivotGate(truck,s.truck.tailgate||0);
    const {p,q}=truckPose();
    truck.position.copy(p);truck.quaternion.copy(q);
    world.addBody(truck);
    player=new Body({type:Body.KINEMATIC,allowSleep:false,collisionFilterGroup:playerGroup,shape:new Cylinder(.28,.28,1.58,12)});
    player.position.set(s.x,ground(s.x,s.y)+s.air+.81,s.y);
    world.addBody(player);
  }

  // Only build terrain and obstacles in the neighbourhood of moving wood.
  function tile(x,z){
    const id=x+','+z;
    if(tiles.has(id))return;
    tiles.add(id);
    const data=Array.from({length:17},(_,i)=>Array.from({length:17},(_,j)=>ground(x+i,z+16-j)));
    const shape=new Heightfield(data,{elementSize:1});
    const floor=new Body({shape,position:new Vec3(x,0,z+16),quaternion:new Quaternion().setFromAxisAngle(X,-PI/2)});
    world.addBody(floor);
    for(let a=x;a<x+16;a+=4)for(let b=z;b<z+16;b+=4){
      for(const item of obstacles(a,b)){
        if(solids.has(item)||item.tree?.cut||item.label==='NoParking')continue;
        const parts=[];
        for(const line of item.edges||[item]){
          const {ax,ay,dx,dy,r}=line;
          const cx=ax+dx/2,cz=ay+dy/2,len=hypot(dx,dy);
          const radius=item.tree?r*.83:Math.max(.07,r);
          const height=item.tree?6:Number.isFinite(item.hop)?item.hop:item.edges?3:1.1;
          const shape=len?new Box(new Vec3(len/2+radius,height/2+.15,radius)):new Cylinder(radius,radius,height+.3,10);
          const body=new Body({shape,position:new Vec3(cx,ground(cx,cz)+height/2-.15,cz),
            quaternion:new Quaternion().setFromAxisAngle(Y,-Math.atan2(dy,dx))});
          parts.push(body);world.addBody(body);
        }
        solids.set(item,parts);
      }
    }
  }
  function terrain(p){
    for(const x of [p.x-2,p.x+2])for(const z of [p.z-2,p.z+2])tile(16*Math.floor(x/16),16*Math.floor(z/16));
  }
  function fell(tree){
    if(!world)init();
    tree.cut=true;tree.hits=tree.wood.hp;
    for(const item of obstacles(tree.x,tree.y))if(item.tree===tree){
      for(const body of solids.get(item)||[])world.removeBody(body);
      solids.delete(item);
    }
    const radius=clamp((tree.scale||1)*tree.wood.radius,.19,.32);
    const log={integrity:100,kind:tree.kind,basePrice:tree.wood.value,radius,falling:true};
    const yaw=Math.atan2(tree.y-s.y,tree.x-s.x),axis=new Vec3(sin(yaw),0,-cos(yaw));
    const body=new Body({mass:14*(radius/.25)**2,linearDamping:.14,angularDamping:.55,
      sleepSpeedLimit:.14,sleepTimeLimit:.6});
    body.addShape(new Cylinder(radius,radius,2*half,14),new Vec3(),sideways);
    // The log starts above the cut. The stump stays put even after delivery.
    const height=stumpHeight(tree),soil=ground(tree.x,tree.y);
    world.addBody(new Body({shape:new Cylinder(radius*1.13,radius*1.35,height,14),
      position:new Vec3(tree.x,soil+height/2,tree.y)}));
    body.position.set(tree.x,soil+height+half+.018,tree.y);
    body.quaternion.setFromAxisAngle(Z,PI/2);
    axis.scale(1.6,body.angularVelocity);
    body.angularVelocity.cross(new Vec3(0,half,0),body.velocity);
    // Slide the cut end over the lip as the trunk tips away.
    body.velocity.x+=.62*cos(yaw);body.velocity.z+=.62*sin(yaw);
    terrain(body.position);
    world.addBody(body);
    const fall={log,age:0,fade:0};
    tree.fall=fall;
    bodies.set(log,{body,tree,fall});
    s.drops.push(log);
    sync(log,body);
  }
  function sync(log,b){
    log.x=b.position.x;log.y=b.position.z;log.height=b.position.y;
    log.rotation=b.quaternion.toArray();
    log.axis=b.quaternion.vmult(X);
  }
  function pick(log){
    const entry=bodies.get(log);
    if(!entry||log.falling)return false;
    const {body}=entry;
    // Ignore only the holder while pulling a log around their torso.
    // Other wood, terrain, obstacles and truck contacts stay dynamic.
    body.collisionFilterMask&=~playerGroup;
    body.wakeUp();
    const list=s.cargo.includes(log)?s.cargo:s.drops;
    list.splice(list.indexOf(log),1);
    s.carrying=log;
    // Pick up onto the right shoulder, even when looking down at the ground.
    const lookUp=s.pitch>.36&&!atRear(s,s.truck,s.ride);
    // A player already aiming up is placing wood. Preserve its existing
    // alignment (especially when lifting a stacked log from the truck).
    const angle=lookUp?Math.atan2(log.axis.z,log.axis.x)-s.yaw:0;
    // Lift a ground log past the stump before drawing it back to the shoulder.
    // This changes only the force target. The cylinder still collides throughout.
    grip={origin:lookUp?null:body.position.clone(),age:0,angle,reach:lookUp?1.95:0,lift:0,basePitch:0,lookUp,auto:lookUp,previous:null,elapsed:0};
    return true;
  }
  function release(){
    s.loading=false;
    if(!s.carrying)return;
    const entry=bodies.get(s.carrying);
    if(entry)entry.body.collisionFilterMask|=playerGroup;
    s.drops.push(s.carrying);
    s.carrying=null;grip=null;
  }

  function canLoad(){
    return !!grip&&s.ride===5&&!s.air&&s.cargo.length<s.capacity&&atRear(s,s.truck,5,true);
  }
  function load(){
    if(!canLoad())return false;
    const radius=s.carrying.radius,edge=.79-radius;
    // Try the low corners first, then the middle. For thicker trunks
    // support the next layer on the actual cylinders already in the bed.
    let side,level=Infinity;
    for(const z of [edge,-edge,0]){
      let h=1.035+radius;
      for(const log of s.cargo){
        const other=bodies.get(log);
        if(!other)continue;
        const p=truck.pointToLocalFrame(other.body.position);
        const rise=(radius+log.radius)**2-(p.z-z)**2;
        if(rise>0)h=Math.max(h,p.y+Math.sqrt(rise)+.06);
      }
      if(h<level){side=z;level=h}
    }
    s.loading=true;
    const body=bodies.get(s.carrying).body;
    const p=truck.pointToLocalFrame(body.position);
    const turn=abs(truck.vectorToLocalFrame(body.quaternion.vmult(X)).z);
    const align=clamp(.14+abs(p.z-side)*.28+turn*.42,.18,.65);
    grip.feed={age:0,side,level,align};
    return true;
  }

  function feedTarget(feed,body,dt){
    feed.start??=truck.pointToLocalFrame(body.position);
    feed.age+=dt;
    const a=clamp(feed.age/feed.align,0,1),line=a*a*(3-2*a);
    const t=clamp((feed.age-feed.align)/.84,0,1),push=t*t*(3-2*t);
    const {start,side,level}=feed;
    // Ease off the shoulder, push lengthwise over the lip and let gravity
    // settle the wood. Only the spring target moves, never the body itself.
    const x=start.x+(Math.min(start.x,-3.54)-start.x)*line;
    return truck.pointToWorldFrame(new Vec3(
      x+(-.62-x)*push,start.y+(level-start.y)*line,start.z+(side-start.z)*line));
  }

  function holdTarget(log){
    const c=cos(s.yaw),v=sin(s.yaw);
    const right=grip.reach?0:.34+.8*log.radius;
    const forward=grip.reach||.04;
    const pitch=grip.reach?clamp(s.pitch-grip.basePitch,-.55,.75):0;
    const h=ground(s.x,s.y)+s.air+clamp(1.01+log.radius+2.2*Math.tan(pitch)+grip.lift,.28,3.05);
    const target=new Vec3(s.x+c*forward-v*right,h,s.y+v*forward+c*right);
    if(grip.origin&&grip.age<.26&&!grip.reach){
      const t=clamp((grip.age-.10)/.16,0,1),pull=t*t*(3-2*t);
      target.x=grip.origin.x+(target.x-grip.origin.x)*pull;
      target.z=grip.origin.z+(target.z-grip.origin.z)*pull;
    }
    return target;
  }
  // Match the moving target's velocity as well as its position. Apply
  // bounded forces. The solver still resolves contacts with the world.
  function pull(b,target,velocity){
    const f=target.vsub(b.position).scale(300);
    f.addScaledVector(31,velocity.vsub(b.velocity),f);
    f.y+=9.81;
    f.scale(b.mass*Math.min(1,95/Math.max(1,f.length())),f);
    b.applyForce(f);
    const angle=s.yaw+grip.angle;
    const axis=b.quaternion.vmult(X),desired=s.loading?truck.quaternion.vmult(X):new Vec3(cos(angle),0,sin(angle));
    // The cylinder has two equivalent ends. Turn via the nearer end even
    // if the original trunk fell directly away from the facing direction.
    const error=axis.cross(desired);
    const torque=error.scale(axis.dot(desired)<0?-185:185);
    torque.addScaledVector(-23,b.angularVelocity,torque);
    // Suppress axial spin without amplifying it through the small axial inertia.
    torque.addScaledVector(-.91*torque.dot(axis),axis,torque);
    torque.scale(.5*b.mass,b.torque);
  }
  function moveTruck(to,n){
    to.p.vsub(truck.position,truck.velocity);
    truck.velocity.scale(1/(n*step),truck.velocity);
    const rotation=to.q.mult(truck.quaternion.conjugate());
    const scale=(rotation.w<0?-2:2)/(n*step);
    truck.angularVelocity.set(rotation.x*scale,rotation.y*scale,rotation.z*scale);
    if(truck.velocity.length()>32){
      truck.position.copy(to.p);truck.quaternion.copy(to.q);
      truck.velocity.setZero();truck.angularVelocity.setZero();
    }
    truck.aabbNeedsUpdate=true;
  }
  function movePlayer(n){
    player.collisionFilterMask=s.driving?0:-1;
    if(s.driving)return;
    const target=new Vec3(s.x,ground(s.x,s.y)+s.air+.81,s.y);
    target.vsub(player.position,player.velocity);
    player.velocity.scale(1/(step*n),player.velocity);
    if(player.velocity.length()>12){
      player.position.copy(target);player.velocity.setZero();player.aabbNeedsUpdate=true;
    }
  }
  function tick(dt,c){
    const before=s.truck.tailgate||0;
    const open=atRear(s,s.truck,s.ride);
    s.truck.tailgate=gateStep(before,open,dt);
    if(!world)return;
    if(!bodies.size){
      if(before!==s.truck.tailgate)pivotGate(truck,s.truck.tailgate);
      return;
    }
    const picked=bodies.get(s.carrying);
    if(picked&&grip){
      grip.elapsed+=dt;grip.age+=dt;
      if(s.loading&&!canLoad()){
        s.loading=false;
        grip.feed=null;
      }
      // Looking down or leveling the camera after pickup leaves the log
      // on the shoulder. A deliberate look up extends it, even on touch.
      const lookUp=s.pitch>.36&&!open,manual=c.rotate||c.twist||c.lift||c.reach;
      if(!grip.reach&&(c.rotate||c.twist||c.lift||c.reach>0||lookUp&&!grip.lookUp)){
        grip.reach=1.95;
        grip.basePitch=Math.min(0,s.pitch);
        grip.auto=!manual;
      }
      grip.lookUp=lookUp;
      if(manual)grip.auto=false;
      grip.basePitch=clamp(grip.basePitch,Math.min(0,s.pitch),0);
      grip.angle+=(c.twist||0)*dt*1.65+(c.rotate?PI/4:0);
      grip.lift=clamp(grip.lift+(c.lift||0)*dt*1.9,-1.25,1.8);
      grip.reach=Math.min(3.15,grip.reach+(c.reach||0));
      // Pulling past the nearest placement distance stows the log.
      if(grip.reach<1.35||grip.auto&&(s.pitch<.2||open)){
        grip.reach=grip.angle=grip.lift=0;
        grip.auto=false;
      }
    }
    for(const [log,{body}] of bodies){
      if(log!==s.carrying&&!s.drops.includes(log)&&!s.cargo.includes(log)){
        world.removeBody(body);bodies.delete(log);
      }else if(body.sleepState!==Body.SLEEPING)terrain(body.position);
    }
    accumulator+=dt;
    const count=Math.floor(accumulator/step);
    if(!count){
      if(before!==s.truck.tailgate)pivotGate(truck,s.truck.tailgate);
      return;
    }
    accumulator-=count*step;
    const to=truckPose();
    let target,velocity,point;
    if(picked&&grip){
      target=s.loading&&s.truck.tailgate===1?feedTarget(grip.feed,picked.body,grip.elapsed):holdTarget(s.carrying);
      velocity=target.vsub(grip.previous||target).scale(1/grip.elapsed);
      grip.previous=target;
      grip.elapsed=0;
      const speed=velocity.length();
      if(speed>9)velocity.scale(9/speed,velocity);
      point=new Vec3();
    }
    for(let i=0;i<count;i++){
      moveTruck(to,count-i);
      if(before!==s.truck.tailgate)pivotGate(truck,before+(s.truck.tailgate-before)*(i+1)/count);
      movePlayer(count-i);
      if(picked&&grip){
        // The player has already stepped to the end of this render frame.
        target.addScaledVector(-((count-i-.5)*step+accumulator),velocity,point);
        pull(picked.body,point,velocity);
      }
      world.step(step);
      // Rolling resistance from rough bark acts only at a supporting contact.
      for(const {body} of bodies.values()){
        if(body===picked?.body||body.sleepState===Body.SLEEPING)continue;
        if(!world.contacts.some(pair=>(pair.bi===body||pair.bj===body)&&abs(pair.ni.y)>.5))continue;
        const axis=body.quaternion.vmult(X),spin=axis.dot(body.angularVelocity);
        body.angularVelocity.addScaledVector(-clamp(spin,-step*14,step*14),axis,body.angularVelocity);
      }
    }
    // As the cut end leaves the palm, momentum carries the rest of the log
    // over the sill. A jammed log also comes free instead of pulling forever.
    if(s.loading&&(grip.feed.age>=grip.feed.align+1||
      grip.feed.age>grip.feed.align&&truck.pointToLocalFrame(picked.body.position).x>-1.44))release();
    for(const [log,entry] of bodies){
      const {body,fall,tree}=entry;
      sync(log,body);
      if(fall){
        fall.age+=count*step;
        if(log.falling&&fall.age>.28){
          // Test the actual contacts so an uphill trunk can land at an angle.
          const touching=world.contacts.some(pair=>(pair.bi===body||pair.bj===body)&&abs(pair.ni.y)>.4);
          if((touching&&(abs(log.axis.y)<.16||body.angularVelocity.length()<.9))||fall.age>2.4)log.falling=false;
        }
        if(!log.falling){
          fall.pose??={...log};
          fall.fade=clamp(fall.fade+count*step/fadeSeconds,0,1);
        }
        if(fall.fade===1){tree.fall=null;entry.fall=null}
      }
      if(log===s.carrying||log.falling)continue;
      const local=truck.pointToLocalFrame(body.position),loaded=s.cargo.includes(log);
      const inside=abs(local.x+.62)<1.42&&abs(local.z)<.83&&local.y>.78&&local.y<1.84+log.radius;
      if(!loaded&&inside&&local.y<1.84&&abs(log.axis.y)<.47&&abs(body.velocity.y-truck.velocity.y)<.55&&
        world.contacts.some(pair=>{
          const other=pair.bi===body?pair.bj:pair.bj===body?pair.bi:null;
          // A third log can be supported between two nearly vertical flanks.
          return other===truck?abs(pair.ni.y)>.5:
            abs(pair.ni.y)>.08&&s.cargo.some(d=>bodies.get(d)?.body===other);
        })){
        s.drops.splice(s.drops.indexOf(log),1);
        s.cargo.push(log);cue('load');
      }else if(loaded&&!inside){
        s.cargo.splice(s.cargo.indexOf(log),1);
        s.drops.push(log);cue('drop');
      }
    }
  }
  function reset(){
    bodies.clear();tiles.clear();solids.clear();world=truck=player=grip=null;accumulator=0;
    s.loading=false;s.truck.tailgate=0;
    s.drops.length=s.cargo.length=0;s.carrying=null;
    for(const tree of s.trees)Object.assign(tree,{cut:false,hits:0,marks:[],fall:null});
  }
  return {fell,tick,pick,release,canLoad,load,reset};
}
