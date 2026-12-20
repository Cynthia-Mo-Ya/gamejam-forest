import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {batchRigid} from './batch.js';
import {buildTerminal} from './cable-station.js';
import {cableStops,terminal} from './cable-plan.js';

const {max,min,PI}=Math;
const clamp=v=>max(0,min(1,v));
const {smoothstep}=T.MathUtils;
const M={dark:0x233e3c,rope:0x2e3431,brass:0xf2b14c,steel:0x57666a,red:0xc64b31,cream:0xf6e1b4,glass:0x9ed7d6};
const mat=(c,e={})=>new T.MeshLambertMaterial({color:c,...e});
function add(p,g,c,x=0,y=0,z=0,r=[]){
  const o=new T.Mesh(g,c?.isMaterial?c:mat(c));
  o.position.set(x,y,z);
  if(r.length)o.rotation.set(...r);
  o.castShadow=o.receiveShadow=true;
  p.add(o);
  return o;
}
const box=(p,c,x,y,z,w,h,d)=>add(p,new T.BoxGeometry(w,h,d),c,x,y,z);
const cyl=(p,c,x,y,z,r,h,n=8,rot=[])=>add(p,new T.CylinderGeometry(r,r,h,n),c,x,y,z,rot);
const W=(x,y,h=0)=>new T.Vector3(x-96,h,y-64);
export function cablePoint(q,top={x:362,y:34},home={x:79,y:76}){
  const t=clamp(q),u=1-t,a=top,b=home,
    c={x:a.x-63,y:a.y+29},d={x:b.x+93,y:b.y+10};
  return {x:u*u*u*a.x+3*u*u*t*c.x+3*u*t*t*d.x+t*t*t*b.x,
    y:u*u*u*a.y+3*u*u*t*c.y+3*u*t*t*d.y+t*t*t*b.y};
}
function beam(p,c,a,b,r=.12){
  const d=b.clone().sub(a),m=a.clone().add(b).multiplyScalar(.5);
  const o=cyl(p,c,m.x,m.y,m.z,r,d.length(),8);
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
  return o;
}
function tower(parent,cableMap,ground,index){const shifts=[{x:-12,y:12},{x:4,y:-4},{x:-12,y:10}],s=shifts[(index-1)%3],base={x:cableMap.x+s.x,y:cableMap.y+s.y},h=ground(base.x,base.y),p=W(base.x,base.y,h),top=W(cableMap.x,cableMap.y,max(ground(cableMap.x,cableMap.y)+24,28)),g=new T.Group();g.name='Cable_Tower_'+index;g.userData.base=base;parent.add(g);for(const side of[-1,1]){beam(g,M.steel,new T.Vector3(p.x+side*.75,h,p.z),new T.Vector3(p.x+side*.75,h+12.8,p.z),.15);beam(g,M.steel,new T.Vector3(p.x+side*.75,h+.3,p.z),new T.Vector3(p.x+side*2.8,h,p.z),.09)}beam(g,M.steel,new T.Vector3(p.x,h+12.8,p.z),top,.13);beam(g,M.brass,top.clone().add(new T.Vector3(0,0,-3.2)),top.clone().add(new T.Vector3(0,0,3.2)),.14);return top}

// The last few metres run level between the rollers. Keep the original
// spline at the towers so both the rope and the moving grip share one path.
class HaulRope extends T.CatmullRomCurve3 {
  getPoint(t,p=new T.Vector3()){
    super.getPoint(t,p);
    const dock=t<.5?this.points[0]:this.points.at(-1);
    const dx=Math.abs(p.x-dock.x);
    p.z=dock.z+(p.z-dock.z)*smoothstep(dx,7,29);
    // Rise just beyond the guide rollers to clear the rocks at the valley.
    p.y=dock.y+(p.y-dock.y)*smoothstep(dx,6,16);
    return p;
  }
}

function gondola(parent,name,large){
  const root=new T.Group();
  root.name=name;
  parent.add(root);
  const floorY=.13-terminal.ropeHeight,w=large?5.6:2.1,d=large?3.35:1.72;
  const floor=add(root,new RoundedBoxGeometry(w,.2,d,1,.07),M.dark,0,floorY,0);
  floor.name=name+'_Platform';
  box(root,M.steel,0,-.095,0,.73,.145,.22);
  for(const s of [-1,1]){
    cyl(root,M.brass,s*.24,0,0,.098,.25,10,[PI/2,0,0]);
  }
  const fixed=new Set([floor]);
  if(large){
    // Outboard ties leave the cab and its load clear of the hanger.
    box(root,M.dark,0,-.29,0,.22,.17,d);
    for(const side of [-1,1]){
      const z=side*(d/2-.065);
      box(root,M.brass,0,floorY+.13,z,w,.12,.12);
      for(const sign of [-1,1]){
        beam(root,M.steel,new T.Vector3(sign*.21,-.07,0),new T.Vector3(0,-.33,z),.064);
        beam(root,M.steel,new T.Vector3(0,-.33,z),new T.Vector3(sign*2.47,floorY+.1,z),.059);
        box(root,M.red,sign*2.48,floorY+.3,z,.18,.57,.18);
      }
      for(let i=-3;i<=3;i++)box(root,M.cream,i*.59,floorY,z+side*.076,.26,.105,.028);
    }
  }else{
    const glass=mat(M.glass,{transparent:true,opacity:.22,depthWrite:false});
    for(const side of [-1,1]){
      beam(root,M.steel,new T.Vector3(side*.23,-.14,0),new T.Vector3(side*.74,floorY+2.35,0),.07);
      const z=side*.794;
      box(root,M.red,0,floorY+.34,z,1.93,.51,.12);
      box(root,M.cream,0,floorY+.64,z,1.98,.145,.13);
      box(root,M.dark,0,floorY+.73,z,2,.043,.14);
      fixed.add(box(root,glass,0,floorY+1.42,z,1.86,1.29,.022));
      for(const x of [-.922,.922])cyl(root,M.dark,x,floorY+1.36,z,.057,1.55);
      box(root,M.red,side*.919,floorY+.34,0,.12,.51,1.52);
      box(root,M.cream,side*.919,floorY+.64,0,.13,.145,1.52);
    }
    add(root,new RoundedBoxGeometry(2.19,.26,1.89,2,.116),M.red,0,floorY+2.23,0);
    box(root,M.cream,0,floorY+2.106,0,2.14,.072,1.83);
    box(root,M.dark,0,floorY+2.4,0,1.72,.16,.28);
  }
  batchRigid(root,fixed);
  return {root,floorY};
}
function rope(p,curve,name){
  const o=add(p,new T.TubeGeometry(curve,256,.044,7,false),M.rope);
  o.name=name;
}
function pose(unit,curve,t){
  const p=curve.getPoint(t),d=curve.getTangent(t).normalize();
  unit.root.position.copy(p);
  unit.root.rotation.set(0,Math.atan2(-d.z,d.x),0);
  return {p,d};
}

export function createCable(scene,layout,ground){
  const root=new T.Group();
  root.name='Cableway';
  scene.add(root);
  const [top,home]=cableStops(layout);
  const mountain=buildTerminal(root,top,ground,true),valley=buildTerminal(root,home,ground,false);
  const point=q=>cablePoint(q,top,home);
  const high=[.22,.46,.69].map(point).map((p,i)=>tower(root,p,ground,i+1));
  const anchors=[W(top.x,top.y,mountain.ground+terminal.ropeHeight),...high,
    W(home.x,home.y,valley.ground+terminal.ropeHeight)];
  const curve=side=>new HaulRope(anchors.map(p=>p.clone().add(new T.Vector3(0,0,side))));
  const passengerCurve=curve(-terminal.lane),carrierCurve=curve(terminal.lane);
  rope(root,passengerCurve,'Cable_Left_Rope');
  rope(root,carrierCurve,'Cable_Right_Rope');
  const passenger=gondola(root,'Cable_Passenger_Cabin',false),carrier=gondola(root,'Cable_Vehicle_Carrier',true);
  const idlePassenger=gondola(root,'Cable_Idle_Cabin',false),idleCarrier=gondola(root,'Cable_Idle_Carrier',true);
  pose(idlePassenger,passengerCurve,.63);
  pose(idleCarrier,carrierCurve,.37);
  passenger.root.visible=carrier.root.visible=false;
  const target=new T.Vector3(),arrival=W(home.x+9,home.y+10.3,valley.ground+5.3);
  function update(s,playerRoot,cart,camera){
    const ride=s.rideHome,active=!!ride;
    passenger.root.visible=!!active;
    carrier.root.visible=!!active&&!!cart;
    idlePassenger.root.visible=idleCarrier.root.visible=!active;
    if(!active){
      const focus=s.driving?cart:playerRoot;
      const eye=s.thirdPerson&&focus?camera.position:null;
      if(focus){target.copy(focus.position);target.y+=1.05}
      mountain.view(eye,target);
      valley.view(eye,target);
      return;
    }
    const t=clamp(ride.progress);
    const person=pose(passenger,passengerCurve,t);
    const vehicle=pose(carrier,carrierCurve,clamp(t+.015*smoothstep(t,0,.08)*smoothstep(1-t,0,.08)));
    if(playerRoot){
      playerRoot.position.copy(person.p);
      playerRoot.position.y+=passenger.floorY+.1;
      playerRoot.rotation.set(0,passenger.root.rotation.y,0);
    }
    if(cart){
      const semi=s.truck?.ride===6;
      carrier.root.scale.set(semi?2.33:1,1,semi?1.16:1);
      cart.position.copy(vehicle.p);
      cart.position.y+=carrier.floorY+.11;
      cart.rotation.set(0,carrier.root.rotation.y,0);
      // The tractor's origin is the hitch, 1.88 metres ahead of the
      // trailer midpoint. Centre the straightened rig on the long carrier.
      if(semi){
        cart.translateX(1.88);
        if(cart.userData.deck)cart.userData.deck.rotation.y=0;
      }
    }
    target.copy(person.p).lerp(vehicle.p,cart ? .5 : 0);
    target.y-=3.1;
    const {d}=person,eye=camera.position;
    eye.set(-d.z*11-d.x*8,3.55+2.25*smoothstep(t,0,.09),d.x*11-d.z*8);
    // Swing around the passenger cabin above the trees before settling on
    // the open forecourt. Keep the camera outside the span between cabins.
    const turn=smoothstep(t,.66,.92)*2.1;
    eye.applyAxisAngle(T.Object3D.DEFAULT_UP,-turn);
    eye.add(target);
    const approach=smoothstep(t,.84,.97);
    eye.lerp(arrival,approach);
    eye.y+=22*approach*(1-approach);
    target.lerp(anchors.at(-1),smoothstep(t,.90,.988)*.63);
    camera.lookAt(target);
    const travel=anchors[0].x-person.p.x;
    // The ride has its own sight line. Retain the whole structure as the
    // cabins pass behind the pillars instead of making columns pop out.
    mountain.view(null,target,travel);
    valley.view(null,target,travel);
  }
  return Object.assign(update,{cablePoint:point,root,curve:passengerCurve,passengerCurve,carrierCurve});
}
