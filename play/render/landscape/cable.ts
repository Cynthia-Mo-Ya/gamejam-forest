import type {Valley} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import type {GameState} from '../../../packages/simulation/state.ts';
import * as T from '../../vendor/three.module.min.js';
import {worldPosition,tower,rope,gondola,copyGondola,type Gondola} from './cable-model.ts';
import {staged} from '../../runtime/loading-steps.ts';
import {buildTerminal} from './cable-station.ts';
import {cablePoint,cableStops,cableTowers,terminal} from '../../../packages/gameplay/cable-plan.ts';
import {releaseClone} from '../release-view.ts';
export {cablePoint} from '../../../packages/gameplay/cable-plan.ts';

const {max,min}=Math;
const clamp=(v:number)=>max(0,min(1,v));
const {smoothstep}=T.MathUtils;

interface RideState {
  rideHome?:{progress:number}|null;
  truck?:{ride:number}|null;
}

// The last few metres run level between the rollers. Keep the original
// spline at the towers so both the rope and the moving grip share one path.
class HaulRope extends T.CatmullRomCurve3 {
  override getPoint(t:number,p=new T.Vector3()){
    super.getPoint(t,p);
    const dock=t<.5?this.points[0]:this.points.at(-1)!;
    const dx=Math.abs(p.x-dock.x);
    p.z=dock.z+(p.z-dock.z)*smoothstep(dx,7,29);
    // Rise just beyond the guide rollers to clear the rocks at the valley.
    p.y=dock.y+(p.y-dock.y)*smoothstep(dx,6,16);
    return p;
  }
}

function pose(unit:Gondola,curve:HaulRope,t:number){
  const d=unit.direction;
  curve.getPoint(t,unit.root.position);
  curve.getTangent(t,d).normalize();
  unit.root.rotation.set(0,Math.atan2(-d.z,d.x),0);
}

export const createCable=staged(function*(scene:T.Scene,layout:Valley,ground:Ground){
  const root=new T.Group();
  root.name='Cableway';
  scene.add(root);
  const [top,home]=cableStops(layout);
  const mountain=buildTerminal(root,top,ground,true);
  yield;
  const valley=buildTerminal(root,home,ground,false);
  yield;
  const point=(q:number)=>cablePoint(q,top,home);
  const high=cableTowers(layout).map((site,i)=>tower(root,site,ground,i+1));
  yield;
  const anchors=[worldPosition(top.x,top.y,mountain.ground+terminal.ropeHeight),...high,
    worldPosition(home.x,home.y,valley.ground+terminal.ropeHeight)];
  const curve=(side:number)=>new HaulRope(anchors.map(p=>p.clone().add(new T.Vector3(0,0,side))));
  const passengerCurve=curve(-terminal.lane),carrierCurve=curve(terminal.lane);
  rope(root,passengerCurve,'Cable_Left_Rope');
  rope(root,carrierCurve,'Cable_Right_Rope');
  const passenger=gondola(root,'Cable_Passenger_Cabin',false),carrier=gondola(root,'Cable_Vehicle_Carrier',true);
  const idlePassenger=copyGondola(root,'Cable_Idle_Cabin',passenger),idleCarrier=copyGondola(root,'Cable_Idle_Carrier',carrier);
  pose(idlePassenger,passengerCurve,.63);
  pose(idleCarrier,carrierCurve,.37);
  passenger.root.visible=carrier.root.visible=false;
  const target=new T.Vector3(),arrival=worldPosition(home.x+9,home.y+10.3,valley.ground+5.3);
  function positionRide(progress:number,semi:boolean,rider:Gondola,hauler:Gondola,
                        playerRoot:T.Object3D|null,cart:T.Object3D|null){
    const t=clamp(progress);
    pose(rider,passengerCurve,t);
    if(playerRoot){
      playerRoot.position.copy(rider.root.position);
      playerRoot.position.y+=rider.floorY+.1;
      playerRoot.rotation.set(0,rider.root.rotation.y,0);
    }
    if(cart){
      pose(hauler,carrierCurve,clamp(t+.015*smoothstep(t,0,.08)*smoothstep(1-t,0,.08)));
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
  function update(s:GameState,playerRoot:T.Object3D,cart:T.Object3D|null,camera:T.Camera){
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
    const t=positionRide(ride.progress,s.truck?.ride===6,passenger,carrier,playerRoot,cart);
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
    target.lerp(anchors.at(-1)!,smoothstep(t,.90,.988)*.63);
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
    function update(state:RideState,playerRoot:T.Object3D|null,cart:T.Object3D|null){
      const ride=state.rideHome;
      const active=!!ride&&Number.isFinite(ride.progress);
      rider.root.visible=active;
      vehicle.root.visible=active&&!!cart;
      if(!active)return;
      positionRide(ride.progress,state.truck?.ride===6,rider,vehicle,playerRoot,cart);
    }
    function dispose(){
      releaseClone(view);
    }
    return {update,dispose,root:view};
  }
  return Object.assign(update,{cablePoint:point,root,curve:passengerCurve,passengerCurve,carrierCurve,createRide});
});
