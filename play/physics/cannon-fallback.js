// Compatibility for browsers that cannot instantiate the WASM solver and
// for existing preferences. Only this adapter creates a Cannon world.
import {World as CannonWorld,SAPBroadphase,Narrowphase,Body,Box,Cylinder} from '../vendor/cannon-es.min.js';

export class World extends CannonWorld{
  static obstacle({position,quaternion,box,radius,height,sides}){
    const shape=box?new Box(box):new Cylinder(radius,radius,height,sides);
    return new Body({position,quaternion,shape});
  }
  constructor(options){
    super(options);
    this.solver.iterations=16;
    this.broadphase=new SAPBroadphase(this);
    Object.assign(this.defaultContactMaterial,{friction:.62,restitution:.04,contactEquationStiffness:1e7});
    this.predictiveContacts=false;
  }
  nearby(bounds,result){
    this.broadphase.aabbQuery(this,bounds,result);
  }
  freeFlight(body,step){
    const drag=(1-body.linearDamping)**step;
    return (p,v)=>{
      v.scale(drag,v);
      v.y+=this.gravity.y*step;
      p.addScaledVector(step,v,p);
    };
  }
  flightTest(body,probe){
    if(!this.preview){
      const cast=new Narrowphase(this);
      const pair=[probe],other=[null],contacts=[],friction=[],oldContacts=[],oldFriction=[];
      this.preview=(current,obstacle)=>{
        pair[0]=current;
        other[0]=obstacle;
        cast.getContacts(pair,other,this,contacts,oldContacts,friction,oldFriction);
        if(!contacts.length)return false;
        oldContacts.push(...contacts);
        oldFriction.push(...friction);
        contacts.length=friction.length=0;
        return true;
      };
    }
    return obstacle=>this.preview(probe,obstacle);
  }
}
