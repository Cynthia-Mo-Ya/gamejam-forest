import * as T from '../../vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../../vendor/RoundedBoxGeometry.js';
import {beveledBox} from '../beveled-box.js';
import {staged} from '../../runtime/loading-steps.ts';
import {batchRigid} from '../batch.js';
import {buildTerminal} from './cable-station.js';
import {cablePoint,cableStops,cableTowers,terminal,towerFoot} from '../../../packages/gameplay/cable-plan.ts';
import {releaseClone} from '../release-view.js';
export {cablePoint} from '../../../packages/gameplay/cable-plan.ts';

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
function beam(p,c,a,b,r=.12){
  const d=b.clone().sub(a),m=a.clone().add(b).multiplyScalar(.5);
  const o=cyl(p,c,m.x,m.y,m.z,r,d.length(),8);
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
  return o;
}
function tower(parent,{anchor,base},ground,index){
  const g=new T.Group();
  g.name='Cable_Tower_'+index;g.userData.base=base;parent.add(g);
  const {leg,radius,reach,brace}=towerFoot;
  const {x,y}=base,h=ground(x,y);
  const top=W(anchor.x,anchor.y,max(ground(anchor.x,anchor.y)+24,28));
  // The two feet may land on different contours of the mountain.
  for(const side of [-1,1]){
    const u=x+side*leg,v=x+side*reach,floor=ground(u,y);
    beam(g,M.steel,W(u,y,floor-.1),W(u,y,h+12.8),radius);
    beam(g,M.steel,W(u,y,floor+.3),W(v,y,ground(v,y)),brace);
  }
  beam(g,M.steel,W(x-leg,y,h+12.8),W(x+leg,y,h+12.8),radius);
  beam(g,M.steel,W(x,y,h+12.8),top,.13);
  beam(g,M.brass,top.clone().add(new T.Vector3(0,0,-3.2)),top.clone().add(new T.Vector3(0,0,3.2)),.14);
  return top;
}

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
  const floor=add(root,beveledBox(w,.2,d,.07),M.dark,0,floorY,0);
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
// Only the cabin pivots move. Copy the already-batched parts, keeping
// the local player's current position and semi-trailer scale out of it.
function copyGondola(parent,name,source){
  const root=new T.Group();
  root.name=name;
  for(const child of source.root.children){
    const part=child.clone();
    if(part.name===source.root.name+'_Platform')part.name=name+'_Platform';
    root.add(part);
  }
  parent.add(root);
  return {root,floorY:source.floorY};
}
function rope(p,curve,name){
  const o=add(p,new T.TubeGeometry(curve,256,.044,7,false),M.rope);
  o.name=name;
}
function pose(unit,curve,t){
  const d=unit.direction??=new T.Vector3();
  curve.getPoint(t,unit.root.position);
  curve.getTangent(t,d).normalize();
  unit.root.rotation.set(0,Math.atan2(-d.z,d.x),0);
}

export const createCable=staged(function*(scene,layout,ground){
  const root=new T.Group();
  root.name='Cableway';
  scene.add(root);
  const [top,home]=cableStops(layout);
  const mountain=buildTerminal(root,top,ground,true);
  yield;
  const valley=buildTerminal(root,home,ground,false);
  yield;
  const point=q=>cablePoint(q,top,home);
  const high=cableTowers(layout).map((site,i)=>tower(root,site,ground,i+1));
  yield;
  const anchors=[W(top.x,top.y,mountain.ground+terminal.ropeHeight),...high,
    W(home.x,home.y,valley.ground+terminal.ropeHeight)];
  const curve=side=>new HaulRope(anchors.map(p=>p.clone().add(new T.Vector3(0,0,side))));
  const passengerCurve=curve(-terminal.lane),carrierCurve=curve(terminal.lane);
  rope(root,passengerCurve,'Cable_Left_Rope');
  rope(root,carrierCurve,'Cable_Right_Rope');
  const passenger=gondola(root,'Cable_Passenger_Cabin',false),carrier=gondola(root,'Cable_Vehicle_Carrier',true);
  const idlePassenger=copyGondola(root,'Cable_Idle_Cabin',passenger),idleCarrier=copyGondola(root,'Cable_Idle_Carrier',carrier);
  pose(idlePassenger,passengerCurve,.63);
  pose(idleCarrier,carrierCurve,.37);
  passenger.root.visible=carrier.root.visible=false;
  const target=new T.Vector3(),arrival=W(home.x+9,home.y+10.3,valley.ground+5.3);
  function positionRide(state,rider,hauler,playerRoot,cart){
    const t=clamp(state.rideHome.progress);
    pose(rider,passengerCurve,t);
    if(playerRoot){
      playerRoot.position.copy(rider.root.position);
      playerRoot.position.y+=rider.floorY+.1;
      playerRoot.rotation.set(0,rider.root.rotation.y,0);
    }
    if(cart){
      pose(hauler,carrierCurve,clamp(t+.015*smoothstep(t,0,.08)*smoothstep(1-t,0,.08)));
      const semi=state.truck?.ride===6;
      hauler.root.scale.set(semi?2.33:1,1,semi?1.16:1);
      cart.position.copy(hauler.root.position);
      cart.position.y+=hauler.floorY+.11;
      cart.rotation.set(0,hauler.root.rotation.y,0);
      if(semi){
        cart.translateX(1.88);
        if(cart.userData.deck)cart.userData.deck.rotation.y=0;
      }
    }
    return t;
  }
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
    const t=positionRide(s,passenger,carrier,playerRoot,cart);
    target.copy(passenger.root.position);
    if(cart)target.lerp(carrier.root.position,.5);
    target.y-=3.1;
    const d=passenger.direction,eye=camera.position;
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
    const travel=anchors[0].x-passenger.root.position.x;
    // The ride has its own sight line. Retain the whole structure as the
    // cabins pass behind the pillars instead of making columns pop out.
    mountain.view(null,target,travel);
    valley.view(null,target,travel);
  }
  // A normal world owns one local pair of cabins. Remote riders need an
  // independent pair because several players can be on the line together.
  // Build it only when a peer actually boards, and release it on disconnect.
  function createRide(){
    const view=new T.Group();
    view.name='Cable_Remote_Ride';
    scene.add(view);
    const rider=copyGondola(view,'Cable_Remote_Passenger',passenger);
    const vehicle=copyGondola(view,'Cable_Remote_Carrier',carrier);
    rider.root.visible=vehicle.root.visible=false;
    function update(state,playerRoot,cart){
      const ride=state.rideHome;
      const active=Number.isFinite(ride?.progress);
      rider.root.visible=active;
      vehicle.root.visible=active&&!!cart;
      if(!active)return;
      positionRide(state,rider,vehicle,playerRoot,cart);
    }
    function dispose(){
      releaseClone(view);
    }
    return {update,dispose,root:view};
  }
  return Object.assign(update,{cablePoint:point,root,curve:passengerCurve,passengerCurve,carrierCurve,createRide});
});
