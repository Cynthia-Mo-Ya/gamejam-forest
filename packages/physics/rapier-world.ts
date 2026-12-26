// Moving objects keep the shared gameplay body, shape and vector records.
// There is only one live world, solver, contact set and body registry.
import {FixedObstacle,collider, type Obstacle} from './rapier-shapes.ts';
import {AABB,Body,Vec3,Quaternion,type RaycastResult} from './bodies.ts';

import type {XYZ, Rotation} from './vectors.ts';
import type {Collider, RigidBody, Shape, World, TempContactManifold} from '@dimforge/rapier3d';

type Engine = typeof import('../../play/vendor/rapier.min.js');
export type Solid = Body | FixedObstacle;
interface Probe {
  shape: ReturnType<Shape['intoRaw']>;
  position: ReturnType<Engine['VectorOps']['intoRaw']>;
  turn?: ReturnType<Engine['RotationOps']['intoRaw']>;
}
interface Contact {bi:Solid; bj:Solid; ni:Vec3}
interface Part {c:Collider}
interface MovingPart extends Part {p:Vec3; q:Quaternion}
interface FixedEntry {
  fixed:true;
  b:Solid;
  rb?:RigidBody;
  parts:Part[];
  seen?:number;
}
interface MovingEntry {
  fixed:false;
  b:Body;
  rb:RigidBody;
  parts:MovingPart[];
  type:number;
  mask:number;
  force:boolean;
  torque:boolean;
  p:Vec3;
  q:Quaternion;
  v:Vec3;
  w:Vec3;
  preview?:Probe;
  seen?:number;
  asleep?:boolean;
  sliding?:boolean;
}
type Entry = FixedEntry | MovingEntry;
interface Contacts {
  owners:Map<number,Solid>;
  moving:Set<MovingEntry>;
  contacts:Contact[];
}

class Ray {
  origin:Vec3;
  dir:Vec3;
  constructor(origin:Vec3,dir:Vec3){this.origin=origin;this.dir=dir}
  pointAt(t:number){return this.origin.addScaledVector(t,this.dir)}
}

function rotated(a:Rotation,b:Rotation){
  return a.x!==b.x||a.y!==b.y||a.z!==b.z||a.w!==b.w;
}

// The solver owns each manifold only for the duration of its callback.
// Keep the public contact list valid for one step, reusing its normals
// and visitor functions across the 90 Hz substeps of a loaded truck.
function contactReader(raw:World,{owners,moving,contacts}:Contacts){
  const {narrowPhase,bodies}=raw;
  let first:Body|null=null,second:Solid|null=null,handle:number,count:number;
  function manifold(m:TempContactManifold,flipped:boolean){
    // A mesh contact can outlive the solver's work list.
    let touching=m.numSolverContacts()>0;
    for(let i=0;!touching&&i<m.numContacts();i++)touching=m.contactDist(i)<=.002;
    if(!touching||!first||!second)return;
    const pair=contacts[count++]??={bi:first,bj:second,ni:new Vec3()};
    pair.bi=flipped?second:first;
    pair.bj=flipped?first:second;
    m.normal(pair.ni);
  }
  function visit(other:number){
    second=owners.get(other)??null;
    if(!second || !first || (second instanceof Body && second.wood && second.id<first.id))return;
    narrowPhase.contactPair(handle,other,bodies,manifold);
  }
  return ()=>{
    count=0;
    for(const {b,parts} of moving){
      if(!b.wood)continue;
      first=b;
      handle=parts[0].c.handle;
      narrowPhase.contactPairsWith(handle,visit);
    }
    contacts.length=count;
    first=second=null;
  };
}

// A network pose or a tailgate can move between fixed steps. Transform
// the query into the collider's last integrated frame. Moving the real
// collider for a preview would disturb contacts and wake sleeping cargo.
function queryFrame(entry:Entry,i:number){
  if(entry.fixed)return;
  const {b,p,q,parts}=entry;
  const part=parts[i],offset=b.shapeOffsets[i],orientation=b.shapeOrientations[i];
  if(!rotated(q,b.quaternion)&&!rotated(part.q,orientation)&&
      !p.distanceSquared(b.position)&&!part.p.distanceSquared(offset))return;
  const oldCenter=q.vmult(part.p).vadd(p),center=b.quaternion.vmult(offset).vadd(b.position);
  const turn=q.mult(part.q).mult(b.quaternion.mult(orientation).inverse());
  return {turn,point:(v:Vec3)=>turn.vmult(v.vsub(center)).vadd(oldCenter)};
}

export function rapierWorld(R:Engine,{round=false,iterations=4,pgs=1,legacyMaterials=false}={}){
  const {ColliderDesc:Shape,RigidBodyDesc:Rigid}=R;
  const groups=(b:Solid)=>((b.collisionFilterGroup<<16)|(b.collisionFilterMask&0xffff))>>>0;
  const damping=(d:number)=>-Math.log(1-d);
  const vec=new Vec3(),identity=new Quaternion();
  const center=new Vec3(),half=new Vec3();
  function detach(entry:Entry){
    entry.b.world=null;
    const preview=!entry.fixed && entry.preview;
    if(preview){
      preview.shape.free();
      preview.position.free();
      preview.turn?.free();
    }
  }
  return class RapierWorld{
    static obstacle(options:Obstacle){return new FixedObstacle(Shape,options)}
    readonly gravity:XYZ;
    time=0;
    readonly contacts:Contact[]=[];
    readonly predictiveContacts=true;
    raw:World|null;
    readonly entries=new Map<Solid,Entry>();
    readonly moving=new Set<MovingEntry>();
    readonly newStatic=new Set<FixedEntry>();
    readonly owners=new Map<number,Solid>();
    private query=0;
    private readContacts:(()=>void)|null;

    constructor({gravity}:{gravity:XYZ;allowSleep?:boolean}){
      this.gravity=gravity;
      this.raw=new R.World(gravity);
      this.raw.numSolverIterations=iterations;
      this.raw.numInternalPgsIterations=pgs;
      this.readContacts=contactReader(this.raw,this);
    }
    private get active(){
      if(!this.raw)throw new Error('物理世界已释放。');
      return this.raw;
    }
    addBody(b:Solid){
      if(this.entries.has(b))return;
      const world=this.active;
      const {x,y,z}=b.position;
      const fixed=b.type===Body.STATIC;
      const deck=!legacyMaterials && b instanceof Body && b.type===Body.KINEMATIC && b.material;
      const mask=groups(b);
      // Fixed fixtures have no rigid body. Moving colliders keep their
      // local offset so we can compare them with the next gameplay pose.
      const create=(description:InstanceType<typeof Shape>,body?:RigidBody)=>{
        description.setCollisionGroups(mask).setFriction(deck ? .56 : .62)
          .setRestitution(legacyMaterials ? .04 : deck ? .08 : 0).setDensity(0);
        const c=world.createCollider(description,body);
        this.owners.set(c.handle,b);
        return c;
      };
      let entry:Entry;
      if(b instanceof FixedObstacle){
        const parts=b.shapes.map(shape=>({
          c:create(new Shape(shape).setTranslation(x,y,z).setRotation(b.quaternion))
        }));
        entry={fixed:true,b,parts};
      }else{
        const desc=fixed?Rigid.fixed():b.type===Body.KINEMATIC?Rigid.kinematicVelocityBased():Rigid.dynamic();
        desc.setTranslation(x,y,z).setRotation(b.quaternion);
        if(b.wood){
          desc.setAdditionalMassProperties(b.mass,vec,b.inertia,identity);
          desc.setLinearDamping(damping(b.linearDamping)).setAngularDamping(damping(b.angularDamping));
        }
        const rb=world.createRigidBody(desc);
        const attach=(i:number)=>{
          const p=b.shapeOffsets[i],q=b.shapeOrientations[i];
          const cd=collider(Shape,b.shapes[i],!!b.wood&&round);
          return create(cd.setTranslation(p.x,p.y,p.z).setRotation(q),rb);
        };
        if(fixed){
          entry={fixed:true,b,rb,parts:b.shapes.map((_,i)=>({c:attach(i)}))};
        }else{
          b.timeLastSleepy=this.time;
          // Newly created bodies start at rest. The first tick still needs
          // to submit the falling tree's initial velocity and spin.
          entry={fixed:false,b,rb,type:b.type,force:false,torque:false,mask:b.collisionFilterMask,
            p:b.position.clone(),q:b.quaternion.clone(),v:new Vec3(),w:new Vec3(),
            parts:b.shapes.map((_,i)=>({c:attach(i),p:b.shapeOffsets[i].clone(),q:b.shapeOrientations[i].clone()}))};
        }
        b.aabbNeedsUpdate=true;
      }
      if(entry.fixed)this.newStatic.add(entry);
      else this.moving.add(entry);
      this.entries.set(b,entry);
      b.world=this;
    }
    removeBody(b:Solid){
      const e=this.entries.get(b);
      if(e){
        for(const {c} of e.parts)this.owners.delete(c.handle);
        if(e.rb)this.active.removeRigidBody(e.rb);
        else for(const {c} of e.parts)this.active.removeCollider(c,true);
        if(e.fixed)this.newStatic.delete(e);
        else this.moving.delete(e);
        this.entries.delete(b);
        detach(e);
      }
    }
    // A preview can build a new terrain tile or move a gate between
    // physics ticks. Query committed fixed shapes through Rapier and
    // check only the new and moving bodies against their live bounds.
    nearby(bounds:AABB,result:Solid[]){
      const query=++this.query;
      const collect=(entry:Entry)=>{
        if(entry.seen===query)return;
        entry.seen=query;
        const {b}=entry;
        if(b instanceof Body && b.aabbNeedsUpdate)b.updateAABB();
        if(b.aabb.overlaps(bounds))result.push(b);
      };
      const {lowerBound:a,upperBound:b}=bounds;
      a.lerp(b,.5,center);
      b.vsub(center,half);
      // Expand the f32 broad-phase query slightly at exact seams. The
      // overlap check above still uses the original double-precision box.
      half.x+=.001;half.y+=.001;half.z+=.001;
      this.active.collidersWithAabbIntersectingAabb(center,half,c=>{
        const owner=this.owners.get(c?.handle);
        if(owner?.type===Body.STATIC)collect(this.entries.get(owner)!);
        return true;
      });
      for(const entry of this.newStatic)collect(entry);
      for(const entry of this.moving)collect(entry);
    }
    // Rapier advances in f32 substeps and applies damping once at the end.
    freeFlight(body:Body,step:number){
      const f=Math.fround,n=this.active.numSolverIterations,dt=f(f(step)/n);
      const gravity=f(f(this.gravity.y)*dt);
      const damping=f(-Math.log(1-body.linearDamping));
      const drag=f(1/f(1+f(damping*f(step))));
      return (p:Vec3,v:Vec3)=>{
        const x=f(v.x),z=f(v.z),dx=f(dt*x),dz=f(dt*z);
        let y=f(v.y);
        for(let i=0;i<n;i++){
          y=f(y+gravity);
          p.set(f(f(p.x)+dx),f(f(p.y)+f(dt*y)),f(f(p.z)+dz));
        }
        v.set(f(x*drag),f(y*drag),f(z*drag));
      };
    }
    flightTest(body:Body,probe:{position:Vec3}){
      // Collider.intersectsShape converts the hull to a WASM shape for
      // every candidate at every 90 Hz sample. A log's shape is immutable.
      // Keep the unregistered hull with its owner and free it in detach().
      const entry=this.entries.get(body);
      if(!entry||entry.fixed)throw new Error('无法预测未登记的原木。');
      const preview:Probe=entry.preview??={
        shape:entry.parts[0].c.shape.intoRaw(),position:R.VectorOps.intoRaw(vec)
      };
      const {shape,position}=preview;
      preview.turn?.free();
      const orientation=body.quaternion.mult(body.shapeOrientations[0]);
      const turn=preview.turn=R.RotationOps.intoRaw(orientation);
      const colliders=this.active.colliders.raw;
      return (other:Solid)=>{
        const obstacle=this.entries.get(other);
        if(!obstacle)return false;
        for(let i=0;i<obstacle.parts.length;i++){
          const frame=queryFrame(obstacle,i);
          const p=frame?frame.point(probe.position):probe.position;
          position.x=p.x;position.y=p.y;position.z=p.z;
          const rotation=frame&&R.RotationOps.intoRaw(frame.turn.mult(orientation));
          try{
            if(colliders.coIntersectsShape(obstacle.parts[i].c.handle,shape,position,rotation??turn))return true;
          }finally{rotation?.free()}
        }
        return false;
      };
    }
    raycastClosest(from:Vec3,to:Vec3,{collisionFilterMask}:{collisionFilterMask:number},hit:RaycastResult){
      hit.reset();
      const dir=to.vsub(from),length=dir.normalize();
      if(!length)return false;
      const bounds=new AABB(),ray=new Ray(from,dir),nearby:Solid[]=[];
      bounds.setFromPoints([from,to]);
      this.nearby(bounds,nearby);
      let distance=length;
      for(const body of nearby){
        if(!(body.collisionFilterGroup&collisionFilterMask)||!body.collisionResponse)continue;
        const entry=this.entries.get(body)!;
        for(let i=0;i<entry.parts.length;i++){
          const frame=queryFrame(entry,i);
          const local=frame?new Ray(frame.point(from),frame.turn.vmult(dir)):ray;
          const t=entry.parts[i].c.castRay(local,distance,false);
          if(t<0)continue;
          hit.body=body;
          distance=t;
        }
      }
      if(!hit.body)return false;
      hit.distance=distance;
      from.addScaledVector(distance,dir,hit.hitPointWorld);
      return true;
    }
    step(dt:number){
      const world=this.active;
      world.timestep=dt;
      for(const e of this.moving){
        const {b,rb,parts,p,q}=e;
        const changedType=b.type!==e.type;
        if(changedType){
          const type=b.type===Body.DYNAMIC?R.RigidBodyType.Dynamic:R.RigidBodyType.KinematicVelocityBased;
          rb.setBodyType(type,true);
          e.type=b.type;
        }
        if(b.collisionFilterMask!==e.mask){
          for(const {c} of parts)c.setCollisionGroups(groups(b));
          e.mask=b.collisionFilterMask;
        }
        if(b.position.distanceSquared(p)>0)rb.setTranslation(b.position,true);
        const r=b.quaternion;
        if(rotated(r,q))rb.setRotation(r,true);
        if(b.wood){
          if(e.asleep&&(b.sleepState!==Body.SLEEPING||!b.allowSleep))rb.wakeUp();
          // The game clears forces after one step. Rapier keeps them until
          // reset. Clear the previous contribution exactly once, including
          // the first tick after release, without two WASM calls per idle log.
          if(e.force)rb.resetForces(false);
          if(e.torque)rb.resetTorques(false);
          e.force=!b.force.isZero();
          e.torque=!b.torque.isZero();
          if(e.force)rb.addForce(b.force,true);
          if(e.torque)rb.addTorque(b.torque,true);
          // Only during tailgate push, emulate the sliding wood/deck pair.
          const sliding=!!b.material;
          if(sliding!==!!e.sliding){
            parts[0].c.setFriction(sliding?0:.62);
            parts[0].c.setFrictionCombineRule(sliding?R.CoefficientCombineRule.Min:R.CoefficientCombineRule.Average);
            e.sliding=sliding;
          }
        }else if(b.ride||parts.length>1){
          for(let i=0;i<parts.length;i++){
            const part=parts[i],pos=b.shapeOffsets[i],rot=b.shapeOrientations[i];
            if(pos.distanceSquared(part.p)>0)part.c.setTranslationWrtParent(part.p.copy(pos));
            if(rot.x!==part.q.x||rot.y!==part.q.y||rot.z!==part.q.z||rot.w!==part.q.w){
              part.c.setRotationWrtParent(part.q.copy(rot));
            }
          }
        }
        // Only cross the WASM boundary for changes made by the game
        // between steps. Changing ownership can reset the native velocity.
        if(changedType||e.v.distanceSquared(b.velocity)>0)rb.setLinvel(b.velocity,false);
        if(changedType||e.w.distanceSquared(b.angularVelocity)>0)rb.setAngvel(b.angularVelocity,false);
      }
      world.step();
      this.newStatic.clear();
      for(const e of this.moving){
        const {b,rb,p,q,v,w}=e;
        rb.translation(b.position);p.copy(b.position);
        rb.rotation(b.quaternion);q.copy(b.quaternion);
        rb.linvel(b.velocity);v.copy(b.velocity);
        rb.angvel(b.angularVelocity);w.copy(b.angularVelocity);
        b.force.setZero();b.torque.setZero();
        b.aabbNeedsUpdate=true;
        if(!b.wood)continue;
        b.updateInertiaWorld?.();
        // Apply the original 0.6 s rest threshold to the actual solver
        // body so settled logs stop drifting. Impacts and grabs wake both.
        e.asleep=rb.isSleeping();
        if(e.asleep)b.sleepState=Body.SLEEPING;
        else if(b.type===Body.DYNAMIC){
          if(b.sleepState===Body.SLEEPING)b.wakeUp();
          b.sleepTick(this.time+dt);
          if(b.sleepState===Body.SLEEPING){
            rb.sleep();
            v.setZero();w.setZero();
            e.asleep=true;
          }
        }
      }
      this.readContacts!();
      this.time+=dt;
    }
    dispose(){
      this.raw?.free();
      this.raw=null;
      this.readContacts=null;
      for(const entry of this.entries.values())detach(entry);
      this.contacts.length=0;
      this.entries.clear();
      this.moving.clear();
      this.newStatic.clear();
      this.owners.clear();
    }
  };
}
