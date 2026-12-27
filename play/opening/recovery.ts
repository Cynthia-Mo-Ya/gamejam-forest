import type {Turn,Lens,Phone} from './shot.ts';
import {part} from '../render/model.ts';
// Time here is in seconds since the paws hit the ground.
import * as T from '../vendor/three.module.min.js';
const {sin,cos,PI,atan2,acos,hypot}=Math;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const ease=(t:number,a:number,b:number)=>T.MathUtils.smoothstep(t,a,b);
const bump=(t:number,c:number,r:number)=>Math.max(0,1-((t-c)/r)**2)**2;
const basic=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false});
function stars(scene:T.Scene){
  const group=new T.Group();
  group.name='Ranger_SeeingStars';scene.add(group);
  const shape=new T.Shape();
  for(let i=0;i<10;i++){
    const a=i*PI/5,r=i%2?.48:1;
    shape[i?'lineTo':'moveTo'](sin(a)*r,cos(a)*r);
  }
  shape.closePath();
  const gem=new T.ExtrudeGeometry(shape,{depth:.13,bevelThickness:.07,bevelSize:.055,bevelSegments:2});
  gem.center();
  const shine=new T.OctahedronGeometry(1),cream=basic(0xfff5b4);
  const amber=new T.MeshStandardMaterial({color:0xfa8c13,emissive:0xad4800,roughness:.48});
  const bodies=Array.from({length:4},(_,i)=>{
    const star=new T.Mesh(gem,[basic(i%2?0xffde40:0xffeb64),amber]);
    group.add(star);
    const sparks=Array.from({length:6},()=>{
      const fleck=new T.Mesh(shine,cream);
      group.add(fleck);return fleck;
    });
    return {star,sparks};
  });
  function draw(t:number,head:T.Vector3,cam:T.Camera){
    if(t<.20||t>2.49)return;
    group.visible=true;
    group.position.copy(head);
    group.position.y+=1.035;
    const spin=7.2*t-1.33*t*t;
    for(const [i,{star,sparks}] of bodies.entries()){
      const a=spin+i*PI/2,release=ease(t,1.98+.047*i,2.31+.047*i);
      const radius=.80+.72*release;
      const size=ease(t,.2+.05*i,.39+.05*i)*(1-release);
      const place=(o:T.Object3D,q:number)=>{
        o.position.set(radius*cos(q),.165*sin(q-.39)+.059*cos(2*q+3*t)+release*.41,radius*sin(q));
      };
      place(star,a);star.quaternion.copy(cam.quaternion);
      star.rotateZ(.44*sin(4*t+i)+i*.42);star.rotateY(.55*cos(t*8+i));
      star.scale.setScalar(size*(.15+.021*sin(8*t+3*i)));
      for(const [j,p] of sparks.entries()){
        const q=a-.31-.11*j;
        place(p,q);
        const r=size*(1-j*.127)*.023;
        p.scale.set(r,r*(j===2?2.4:1),r);
      }
    }
  }
  return {group,draw,hide(){group.visible=false}};
}

// The game bear has painted irises. Fit the lids to the brow in Head space
// so they follow the full shake, including the frames seen from the side.
function eyelids(head:T.Object3D){
  const lids=new T.Group();head.add(lids);
  const coat=new T.MeshStandardMaterial({color:0x352c28,roughness:1});
  const crease=new T.MeshBasicMaterial({color:0x160e0a});
  for(const side of [-1,1]){
    const lid=new T.Mesh(new T.SphereGeometry(1,16,12),coat);
    lid.position.set(.151,.403,.161*side);
    lid.rotation.x=.29*side;
    lid.scale.set(.053,.026,.078);lids.add(lid);
    const line=new T.CatmullRomCurve3([V(.144,.407,side*.093),V(.13,.425,side*.152),V(.15,.404,side*.234)]);
    lids.add(new T.Mesh(new T.TubeGeometry(line,12,.006,6),crease));
  }
  return lids;
}

// Keep the wrist and ankle against the ground as the chest drops. Front
// elbows fold back, knees tuck forward, and the paws retain their angle.
function plant(bear:T.Object3D,turn:Turn,side:string,front:boolean,weight:number,floor:number,grasp:number,phone:T.Vector3|null,lift:number){
  const [hip,knee,paw]=(front?['UpperArm','Forearm','FrontPaw']:['Thigh','Shin','HindPaw']).map(k=>k+'_'+side);
  const P=(k:string)=>part(bear,k).getWorldPosition(V());
  const h=P(hip),k=P(knee),p=P(paw);
  const a=hypot(k.x-h.x,k.y-h.y),b=hypot(p.x-k.x,p.y-k.y);
  const target=V(p.x+(front?.46:-.08)*weight,floor+(front?.27:.23),p.z);
  let tilt=0;
  if(grasp&&phone){
    // The claws close over the case before either leaves the grass. The
    // wrist travels with the back of the phone as it rotates toward him.
    const arc=sin(PI*lift);
    target.lerp(phone.clone().add(V(-.19+.10*lift+.08*arc,.30-.54*lift+.105*arc,-.07+.19*lift)),grasp);
    tilt=atan2(target.z-h.z,h.y-target.y);
    target.sub(h).applyAxisAngle(V(1,0,0),tilt).add(h);
  }
  const dx=target.x-h.x,dy=target.y-h.y;
  const d=T.MathUtils.clamp(hypot(dx,dy),Math.abs(a-b)+.001,a+b-.001);
  const angle=atan2(dy,dx),sign=front?-1:1;
  const upper=angle+sign*acos((a*a+d*d-b*b)/(2*a*d))-atan2(k.y-h.y,k.x-h.x);
  const lower=angle-sign*acos((b*b+d*d-a*a)/(2*b*d))-atan2(p.y-k.y,p.x-k.x);
  turn(bear,hip,V(0,0,1),upper);
  turn(bear,knee,V(0,0,1),lower-upper);
  turn(bear,paw,V(0,0,1),-lower+grasp*(1.24*lift+.07));
  if(tilt)turn(bear,hip,V(1,0,0),-tilt);
}

export function recovery(scene:T.Scene,bear:T.Object3D,mobile:Phone){
  const orbit=stars(scene);
  const lids=eyelids(part(bear,'Head'));
  function shoot(t:number,lens:Lens,key:T.PointLight){
    const {x,y,z}=bear.position;
    const push=ease(t,.24,1.81),up=ease(t,2.48,3.08),pick=ease(t,3.4,3.84);
    key.position.set(x+2.96,y+2.17,z+.64);key.intensity=11;
    const down=ease(t,2.66,3.23);
    lens([x+4.22-.65*push+.54*up-.62*pick,y+1.72-.25*push+.04*up,z+1.97-.57*push-.26*pick],
      [x+.67+.27*push+.14*down,y+.98+.13*push-.35*down+.20*pick,z+.05+.18*down],46-3*push+3*up,-.038*bump(t,.61,.48));
    scene.add(mobile.g);mobile.g.scale.setScalar(.64);mobile.set(1,false);
    mobile.g.position.set(x+1.6+.042*pick,y+.067+.71*pick,z+1.02-.56*pick);
    mobile.g.rotation.set(PI/2-1.44*pick,-1.91,-.53,'YXZ');
  }
  function pose(t:number,turn:Turn,cam:T.Camera){
    const floor=bear.position.y;
    const reach=ease(t,3.01,3.43),lift=ease(t,3.4,3.84);
    const lean=ease(t,2.99,3.38)*(1-.7*lift);
    const slump=ease(t,0,.27)-.13*bump(t,.37,.14)-ease(t,2.48,3.05)+.35*lean;
    const sway=sin(5.7*t)*bump(t,1.04,.98),shake=sin(31*(t-1.91))*bump(t,2.16,.33);
    const look=ease(t,2.9,3.62);
    const nod=(name:string,r:number)=>turn(bear,name,V(0,0,-1),r);
    if(slump>0){
      bear.position.y-=slump*.574;
      bear.position.x+=slump*.08+.113*lean;
      for(const s of ['L','R']){
        plant(bear,turn,s,true,slump,floor,s==='R'?reach:0,mobile.g.position,lift);
        plant(bear,turn,s,false,slump,floor,0,null,0);
      }
    }
    const droop=ease(t,.09,.32)*(1-ease(t,1.37,1.99));
    lids.visible=t>.12&&t<1.76||t>1.99&&t<2.39||t>2.59&&t<2.68;
    nod('Neck',.45*droop-.21*slump+.28*look);
    nod('Head',.34*droop+.07*sway-.19*slump+.29*look);
    turn(bear,'Head',V(1,0,0),-.31*droop+.12*sway+.19*shake);
    turn(bear,'Neck',V(0,1,0),.10*sway+.20*shake-.14*look);
    turn(bear,'Head',V(0,1,0),.12*sway+.33*shake-.22*look);
    nod('Jaw',.17*droop+.16*bump(t,2.48,.22)+.3*bump(t,3.65,.13)+.25*bump(t,3.87,.11));
    orbit.draw(t,part(bear,'Head').getWorldPosition(V()),cam);
  }
  return {shoot,pose,lids,stars:orbit.group,hide(){lids.visible=false;orbit.hide()}};
}
