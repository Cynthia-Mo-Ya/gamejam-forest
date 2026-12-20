// Preserve the game's body handles, shape dimensions, ray tests and forces.
// The WASM world owns broad phase, contacts, integration and constraints.
import {World as CannonWorld,Body,Heightfield,Cylinder,Box,Vec3,Quaternion} from './vendor/cannon-es.min.js';

export function rapierWorld(R,{round=false,iterations=4,pgs=1,legacyMaterials=false}={}){
  const {ColliderDesc:Shape,RigidBodyDesc:Rigid}=R;
  const groups=b=>((b.collisionFilterGroup<<16)|(b.collisionFilterMask&0xffff))>>>0;
  const damping=d=>-Math.log(1-d);
  const vec=new Vec3(),identity=new Quaternion();
  function collider(shape,wood){
    if(shape instanceof Box){
      const {x,y,z}=shape.halfExtents;
      return Shape.cuboid(x,y,z);
    }
    if(shape instanceof Cylinder){
      if(wood&&round)return Shape.cylinder(shape.height/2,shape.radiusTop);
      return Shape.convexHull(Float32Array.from(shape.vertices.flatMap(v=>v.toArray())));
    }
    if(shape instanceof Heightfield){
      // Retain the exact diagonal of every Cannon tile, including the two
      // ramps. The original body rotates the local XY plane into world XZ.
      const data=shape.data,n=data[0].length,vertices=[],faces=[];
      for(let i=0;i<data.length;i++)for(let j=0;j<n;j++){
        vertices.push(i*shape.elementSize,j*shape.elementSize,data[i][j]);
        const k=i*n+j;
        if(i+1<data.length&&j+1<n)faces.push(k,k+n,k+1,k+n+1,k+1,k+n);
      }
      return Shape.trimesh(new Float32Array(vertices),new Uint32Array(faces));
    }
    throw Error('Unmapped shape '+shape.type);
  }

  return class RapierWorld extends CannonWorld{
    constructor(opts){
      super(opts);
      this.raw=new R.World(opts.gravity);
      this.raw.numSolverIterations=iterations;
      this.raw.numInternalPgsIterations=pgs;
      this.entries=new Map();
      this.moving=new Set();
      this.owners=new Map();
    }
    addBody(b){
      super.addBody(b);
      const fixed=b.type===Body.STATIC;
      const desc=fixed?Rigid.fixed():b.type===Body.KINEMATIC?Rigid.kinematicVelocityBased():Rigid.dynamic();
      const {x,y,z}=b.position;
      desc.setTranslation(x,y,z).setRotation(b.quaternion);
      if(b.wood){
        desc.setAdditionalMassProperties(b.mass,vec,b.inertia,identity);
        desc.setLinearDamping(damping(b.linearDamping)).setAngularDamping(damping(b.angularDamping));
      }
      // Bark and dirt absorb the impact. For the steel bed Rapier averages
      // the pair, giving restitution .04 and sliding friction .59.
      const deck=!legacyMaterials&&b.type===Body.KINEMATIC&&b.material;
      const rb=this.raw.createRigidBody(desc);
      const parts=b.shapes.map((shape,i)=>{
        const p=b.shapeOffsets[i],q=b.shapeOrientations[i];
        const cd=collider(shape,b.wood).setTranslation(p.x,p.y,p.z).setRotation(q)
          .setCollisionGroups(groups(b)).setFriction(deck?.56:.62)
          .setRestitution(legacyMaterials?.04:deck?.08:0).setDensity(0);
        const c=this.raw.createCollider(cd,rb);
        this.owners.set(c.handle,b);
        return {c,p:p.clone(),q:q.clone()};
      });
      const entry={b,rb,parts,type:b.type,mask:b.collisionFilterMask,p:b.position.clone(),q:b.quaternion.clone()};
      this.entries.set(b,entry);
      if(!fixed)this.moving.add(entry);
    }
    removeBody(b){
      const e=this.entries.get(b);
      if(e){
        for(const {c} of e.parts)this.owners.delete(c.handle);
        this.raw.removeRigidBody(e.rb);
        this.moving.delete(e);
        this.entries.delete(b);
      }
      super.removeBody(b);
    }
    step(dt){
      const world=this.raw;
      world.timestep=dt;
      for(const e of this.moving){
        const {b,rb,parts,p,q}=e;
        if(b.type!==e.type){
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
        if(r.x!==q.x||r.y!==q.y||r.z!==q.z||r.w!==q.w)rb.setRotation(r,true);
        if(b.wood){
          if(b.sleepState!==Body.SLEEPING||!b.allowSleep){
            if(rb.isSleeping())rb.wakeUp();
          }
          rb.resetForces(false);
          rb.resetTorques(false);
          if(!b.force.isZero())rb.addForce(b.force,true);
          if(!b.torque.isZero())rb.addTorque(b.torque,true);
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
        rb.setLinvel(b.velocity,false);
        rb.setAngvel(b.angularVelocity,false);
      }
      world.step();
      this.contacts.length=0;
      for(const {b,rb,parts,p,q} of this.moving){
        rb.translation(b.position);p.copy(b.position);
        rb.rotation(b.quaternion);q.copy(b.quaternion);
        rb.linvel(b.velocity);
        rb.angvel(b.angularVelocity);
        b.force.setZero();b.torque.setZero();
        b.aabbNeedsUpdate=true;
        if(!b.wood)continue;
        b.updateInertiaWorld();
        // Apply the original 0.6 s rest threshold to the actual solver
        // body so settled logs stop drifting. Impacts and grabs wake both.
        if(rb.isSleeping())b.sleepState=Body.SLEEPING;
        else if(b.type===Body.DYNAMIC){
          if(b.sleepState===Body.SLEEPING)b.wakeUp();
          b.sleepTick(this.time+dt);
          if(b.sleepState===Body.SLEEPING)rb.sleep();
        }
        const own=parts[0].c;
        world.contactPairsWith(own,other=>{
          const second=this.owners.get(other.handle);
          if(second.wood&&second.id<b.id)return;
          world.contactPair(own,other,(m,flipped)=>{
            // A mesh contact can be present after the solver has cleared
            // its work list. Reject distant speculative contacts.
            let touching=m.numSolverContacts()>0;
            for(let i=0;!touching&&i<m.numContacts();i++){
              if(m.contactDist(i)<=.002){touching=true;break}
            }
            if(!touching)return;
            this.contacts.push({bi:flipped?second:b,bj:flipped?b:second,ni:m.normal()});
          });
        });
      }
      this.broadphase.dirty=true;
      this.time+=dt;
    }
    dispose(){
      this.raw?.free();
      this.raw=null;
      this.entries.clear();
      this.moving.clear();
      this.owners.clear();
    }
  };
}
