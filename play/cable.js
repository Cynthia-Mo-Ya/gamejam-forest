import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
const {max,min,PI}=Math;const clamp=(v,a=0,b=1)=>max(a,min(b,v));
const M={wood:0x714327,dark:0x26352e,roof:0xd96e3e,rope:0x2e3431,brass:0xf2c362,steel:0x57666a,red:0xc64b31,cream:0xf6e1b4,glass:0x9ed7d6};
const mat=(c,e={})=>new T.MeshLambertMaterial({color:c,...e});
const add=(p,g,c,x=0,y=0,z=0,r=[])=>{const o=new T.Mesh(g,c?.isMaterial?c:mat(c));o.position.set(x,y,z);if(r.length)o.rotation.set(...r);o.castShadow=o.receiveShadow=true;p.add(o);return o};
const box=(p,c,x,y,z,w,h,d)=>add(p,new RoundedBoxGeometry(w,h,d,2,.13*min(w,h,d)),c,x,y,z);
const cyl=(p,c,x,y,z,r,h,n=8,rot=[])=>add(p,new T.CylinderGeometry(r,r,h,n),c,x,y,z,rot);
const W=(x,y,h=0)=>new T.Vector3(x-96,h,y-64);
export function cablePoint(q){const t=clamp(q),u=1-t,a={x:348,y:34},b={x:39,y:84},c={x:285,y:63},d={x:132,y:94};return{x:u*u*u*a.x+3*u*u*t*c.x+3*u*t*t*d.x+t*t*t*b.x,y:u*u*u*a.y+3*u*u*t*c.y+3*u*t*t*d.y+t*t*t*b.y}}
function beam(p,c,a,b,r=.12){const d=b.clone().sub(a),m=a.clone().add(b).multiplyScalar(.5),o=cyl(p,c,m.x,m.y,m.z,r,d.length(),8);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o}
function label(p,text,x,y,z){const plate=box(p,M.dark,x,y,z,5.6,1.18,.13);plate.name='Cable_Mountain_Sign';plate.userData.label=text;if(typeof document==='undefined')return plate;const can=document.createElement('canvas');can.width=700;can.height=150;const c=can.getContext('2d');c.fillStyle='#17312d';c.fillRect(0,0,700,150);c.fillStyle='#f8e7bd';c.font='bold 58px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(text,350,77);const f=new T.Mesh(new T.PlaneGeometry(5.25,1.02),new T.MeshBasicMaterial({map:new T.CanvasTexture(can),transparent:true}));f.position.set(x,y,z+.071);p.add(f);return plate}
// The parked board is directly under the terminal. Keep only foreground
// obstructions out of the follow shot, leaving the far side of the station visible.
function stationView(group,floor){
  const parts=group.children.filter(o=>o.position.y>floor+1).map(mesh=>({
    mesh,bounds:new T.Box3().setFromObject(mesh).expandByScalar(.38)
  }));
  const ray=new T.Ray(),hit=new T.Vector3();
  return (eye,player)=>{
    let distance=0;
    if(eye){
      ray.origin.copy(eye);
      ray.direction.copy(player.position);
      ray.direction.y+=1;
      ray.direction.sub(eye);
      distance=ray.direction.lengthSq();
      ray.direction.normalize();
    }
    for(const {mesh,bounds} of parts){
      mesh.visible=!eye||!ray.intersectBox(bounds,hit)||eye.distanceToSquared(hit)>=distance;
    }
  };
}
function station(parent,point,ground,top){const g=new T.Group();g.name=top?'Cable_Mountain_Terminal':'Cable_Valley_Terminal';parent.add(g);const h=ground(point.x,point.y),p=W(point.x,point.y,h),roofs=[];box(g,M.wood,p.x,h-.066,p.z,15,.16,12);for(const z of[-5.05,5.05]){for(const x of[-5.7,5.7])cyl(g,M.wood,p.x+x,h+2.1,p.z+z,.16,4);const r=box(g,M.roof,p.x,h+4.18,p.z+z,15.3,.38,1.8);r.rotation.z=.025;roofs.push(r)}for(const z of[-2.5,2.5])cyl(g,M.steel,p.x,h+2.68,p.z+z,.18,13.5,10,[0,0,PI/2]);for(let i=-4;i<=4;i++)box(g,i%2?M.cream:M.red,p.x+i*1.15,h+.02,p.z+(top?4.1:-4.1),.72,.028,.26);label(g,top?'双缆站 · 回木屋':'木屋到站',p.x+(top?-1:1),h+2.15,p.z+(top?-6:6));return{ground:h,roofs,view:stationView(g,h)}}
function tower(parent,cableMap,ground,index){const shifts=[{x:0,y:10},{x:-9,y:7},{x:-12,y:10}],s=shifts[(index-1)%3],base={x:cableMap.x+s.x,y:cableMap.y+s.y},h=ground(base.x,base.y),p=W(base.x,base.y,h),top=W(cableMap.x,cableMap.y,max(ground(cableMap.x,cableMap.y)+24,28)),g=new T.Group();g.name='Cable_Tower_'+index;parent.add(g);for(const side of[-1,1]){beam(g,M.steel,new T.Vector3(p.x+side*.75,h,p.z),new T.Vector3(p.x+side*.75,h+12.8,p.z),.15);beam(g,M.steel,new T.Vector3(p.x+side*.75,h+.3,p.z),new T.Vector3(p.x+side*2.8,h,p.z),.09)}beam(g,M.steel,new T.Vector3(p.x,h+12.8,p.z),top,.13);beam(g,M.brass,top.clone().add(new T.Vector3(0,0,-3.2)),top.clone().add(new T.Vector3(0,0,3.2)),.14);return top}
function gondola(parent,name,large){const root=new T.Group();root.name=name;parent.add(root);const floorY=large?-2.48:-2.3,w=large?5.3:1.85,d=large?3.3:1.5;cyl(root,M.steel,0,-.05,0,.09,.35,8,[0,0,PI/2]);for(const side of[-1,1])beam(root,M.steel,new T.Vector3(side*.3,0,0),new T.Vector3(side*(large?1.45:.78),floorY+.12,0),.06);const floor=box(root,M.dark,0,floorY,0,w,.18,d);floor.name=name+'_Platform';if(!large){for(const x of[-.7,.7])for(const z of[-.52,.52])cyl(root,M.steel,x,floorY+.88,z,.05,1.62,7);const r=box(root,M.red,0,floorY+1.72,0,1.98,.18,1.65);r.rotation.z=.08;box(root,mat(M.glass,{transparent:true,opacity:.56}),0,floorY+.88,-.77,1.36,.9,.03)}else{for(const x of[-w/2+.22,w/2-.22])for(const z of[-d/2+.2,d/2-.2])cyl(root,M.steel,x,floorY+.55,z,.06,1.2,7)}return{root,floorY}}
function rope(p,curve,name){const o=add(p,new T.TubeGeometry(curve,160,.038,7,false),M.rope);o.name=name;return o}
export function createCable(scene,layout,ground){const root=new T.Group();root.name='Cableway';scene.add(root);const top={x:layout.nodes?.O?.x??348,y:layout.nodes?.O?.y??34},home={x:39,y:84},mountain=station(root,top,ground,true),valley=station(root,home,ground,false),high=[.22,.46,.69].map(cablePoint).map((p,i)=>tower(root,p,ground,i+1)),anchors=[W(top.x,top.y,mountain.ground+2.52),...high,W(home.x,home.y,valley.ground+2.52)],curve=side=>new T.CatmullRomCurve3(anchors.map(p=>p.clone().add(new T.Vector3(0,0,side))),false,'centripetal'),passengerCurve=curve(-2.5),carrierCurve=curve(2.5);rope(root,passengerCurve,'Cable_Left_Rope');rope(root,carrierCurve,'Cable_Right_Rope');const passenger=gondola(root,'Cable_Passenger_Cabin',false),carrier=gondola(root,'Cable_Vehicle_Carrier',true),idlePassenger=gondola(root,'Cable_Idle_Cabin',false),idleCarrier=gondola(root,'Cable_Idle_Carrier',true),pose=(unit,c,t)=>{const p=c.getPoint(clamp(t)),d=c.getTangent(clamp(t)).normalize();unit.root.position.copy(p);unit.root.rotation.set(0,Math.atan2(-d.z,d.x),0);return{p,d}};pose(idlePassenger,passengerCurve,.63);pose(idleCarrier,carrierCurve,.37);passenger.root.visible=carrier.root.visible=false;const roofs=(station,hide)=>station.roofs.forEach(o=>o.visible=!hide);return Object.assign((s,playerRoot,cart,camera)=>{const ride=s.rideHome;
  const eye=(!ride||ride.arrived)&&s.thirdPerson&&!s.driving&&playerRoot?camera.position:null;
  mountain.view(eye,playerRoot);
  valley.view(eye,playerRoot);
  if(!ride||ride.arrived){passenger.root.visible=carrier.root.visible=false;idlePassenger.root.visible=idleCarrier.root.visible=true;return}const t=clamp(ride.progress??(ride.elapsed??0)/11),person=pose(passenger,passengerCurve,t),vehicle=pose(carrier,carrierCurve,clamp(t+.015));passenger.root.visible=true;carrier.root.visible=!!cart;idlePassenger.root.visible=idleCarrier.root.visible=false;roofs(mountain,t<.12);roofs(valley,t>.88);if(playerRoot){playerRoot.position.copy(person.p).add(new T.Vector3(0,passenger.floorY+.10,0));playerRoot.rotation.set(0,passenger.root.rotation.y,0)}if(cart){cart.position.copy(vehicle.p).add(new T.Vector3(0,carrier.floorY+.14,0));cart.rotation.set(0,carrier.root.rotation.y,0)}const look=person.p.clone().lerp(vehicle.p,.5).add(new T.Vector3(0,-1.15,0)),side=new T.Vector3(-person.d.z,0,person.d.x).multiplyScalar(11),wanted=look.clone().add(side).add(new T.Vector3(-person.d.x*8,5.8,-person.d.z*8));camera.position.copy(wanted);camera.lookAt(look)},{cablePoint,root,curve:passengerCurve,passengerCurve,carrierCurve})}
