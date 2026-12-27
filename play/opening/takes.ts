import type {GameState} from '../../packages/simulation/state.ts';
import type {Bear} from '../../packages/simulation/bear-state.ts';
import type {Controls} from '../../packages/core/controls.ts';
import type {ActorFace} from './expressions.ts';
import {stageLog,type Stage,type Shot,type Lens,type BorrowedLight,type Phone} from './shot.ts';
import {glRenderer} from '../runtime/renderer.ts';
import {part,isSurface} from '../render/model.ts';
import * as T from '../vendor/three.module.min.js';
// Map coordinates for actors, world metres for lens marks. Each take starts
// with the gameplay pose and adds only the movement needed by this camera.
import {releaseModel,meshResources} from '../render/release-view.ts';
import {phone,scenery} from './props.ts';
import {preparePrograms} from '../render/compile-programs.ts';
import {shadowPrograms} from '../render/world-loading.ts';
import {buildNow} from '../runtime/loading-steps.ts';
import {arm} from '../render/actors/arm-rig.ts';
import {maxHp} from '../../packages/gameplay/health.ts';
import {snuggle} from './snuggle.ts';
import {rangerDoor} from './ranger-door.ts';
import {recovery} from './recovery.ts';
import {chop} from './chop.ts';
import {splitTake} from './split.ts';
import {finish} from './titles.ts';
const {sin,cos,PI,min,max}=Math;
const sat=(x:number)=>min(1,max(0,x)),smooth=(x:number)=>x*x*(3-2*x);
// After the insert, keep the bear running independently of the fallen rider.
// Map metres and velocity (m/s). Pass behind the stone, then bank toward Doudou.
const pursuit=[
  [26.13,86.618,100.295,8.267,-.58],
  [27.14,94.97,98.80,8.15,0],
  [27.47,97.26,98.99,5.15,1.98],
  [27.98,98.91,100.99,2.38,3.47],
  [28.43,99.76,101.78,.54,0],
  [28.55,99.79,101.78,0,0]
];
function track(t:number){
  const i=t>=pursuit.at(-1)![0]?pursuit.length-1:pursuit.findIndex(row=>row[0]>t);
  const a=pursuit[i-1],b=pursuit[i],dt=b[0]-a[0],p=(t-a[0])/dt;
  const axis=(k:number)=>a[k]+(b[k]-a[k])*smooth(p)+dt*p*(1-p)*((1-p)*a[k+2]-p*b[k+2]);
  return {x:axis(1),y:axis(2)};
}
function pursue(b:Bear,t:number){
  // Sampling by distance keeps the feet planted during braking and makes
  // a standalone preview at any time match the full take.
  let at=pursuit[0][0],gait=at*2.46,point=track(at),stride=3.8;
  while(at<t){
    const next=min(t,at+1/48),q=track(next),d=Math.hypot(q.x-point.x,q.y-point.y);
    stride=min(3.8,2.5+.16*d/(next-at));
    gait+=d/stride;
    at=next;point=q;
  }
  const from=track(max(pursuit[0][0],t-.075)),to=track(min(pursuit.at(-1)![0],t+.16));
  Object.assign(b,point,{gait,stride,yaw:Math.atan2(to.y-from.y,to.x-from.x),walking:t<28.43});
}
// Approximate camera marks in map metres. Only a hint for the grass cache,
// never a camera path. Seeks and skips still render the actual lens directly.
const cuts=[
  [8.9,21,96],[16.42,53,77],[22.6,71,16],[25.65,65,95],[43.5,220,63],[46,22,93],
];

interface Direction {
  s:GameState;face:ActorFace;wordmark:HTMLCanvasElement[];compact?:boolean;
}

export function direct({s,face,wordmark,compact=false}:Direction){
  const props=new T.Group();
  let restoreScene:(()=>void)|undefined,far:number,borrowed:BorrowedLight|undefined;
  let shadows:ReturnType<typeof shadowPrograms>|undefined;
  const b=s.bears[1],wood=stageLog('oak',.217);
  const logging=chop({s,face});
  let t=0,shake=0,focus=0,afterImpact=0;
  let set:ReturnType<typeof scenery>,mobile:Phone,bed:ReturnType<typeof snuggle>;
  let entry:ReturnType<typeof rangerDoor>,wake:ReturnType<typeof recovery>;
  let split:ReturnType<typeof splitTake>|undefined,key:T.PointLight|undefined;
  let door:T.Object3D,cup:T.Object3D|undefined,boardMarker:T.Object3D|undefined;
  let ground:Shot['g']|undefined;
  const u=(a:number,z:number)=>sat((t-a)/(z-a)),e=(a:number,z:number)=>smooth(u(a,z)),bell=(center:number,r:number)=>max(0,1-Math.abs(t-center)/r);
  const adjust:[T.Object3D,T.Quaternion][]=[],hands:ReturnType<typeof arm>[]=[];
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  const inDen=()=>t<5.9||t>=19.6&&t<22.65;
  function before(time:number):Controls{
    split?.reset();
    bed?.restore();logging.restore();
    // Unwind the nod before the turn when both are applied to the head.
    for(const [part,q] of adjust.reverse())part.quaternion.copy(q);
    for(const joint of hands)joint?.restore();
    // The exterior precedes the original bedroom cue. Play the recovery
    // on its own clock, holding the edit at the cut just after impact.
    t=time-3-min(3,max(0,time-34.94));
    afterImpact=time-34.71;
    adjust.length=0;shake=0;focus=0;
    Object.assign(s,{x:70,y:15,yaw:PI/2,thirdPerson:true,skateboard:null,skating:false,toolIdle:5,
      running:false,driving:false,truck:null,air:0,hp:maxHp,defeat:null,repelTime:0,skateSpeed:0,carve:0,
      swing:0,swingTree:-1,axe:0,swingTool:0,carrying:null,drops:[]});
    for(const other of s.bears)other.visible=false;
    Object.assign(b,{x:70,y:15,yaw:PI/2,rise:0,howl:0,walking:false,stun:0,sprint:0,launchHeight:0});
    if(inDen()){
      b.visible=t>=0&&t<3.3||t>=19.6;
      const advance=e(19.85,21.09);
      b.y+=advance*2.2;b.walking=t>=19.87&&t<20.98;b.gait=t*1.56;b.stride=1.7;
      if(t>20.84)b.rise=1.2-.99*e(20.84,21.59);
      shake=bell(19.73,.17)+bell(20.04,.14)+.38*e(21.25,21.6)*(1-e(22.07,22.65));
    }else if(t<13.42){
      s.x=20.49+.12*e(6.55,6.87)-.22*e(6.86,7.51);
      s.y=98.51-.36*(1-e(5.91,6.41))-.74*e(6.52,7.17);
      s.yaw=PI/2-.34*e(6.64,7.24);
      if(t>=8.75){s.x=23.61;s.y=91.8;s.yaw=-PI/2+.28}
      face(1,1);
    }else if(t<15.875){
      const tree=s.trees[23];
      s.x=tree.x-1.32;s.y=tree.y+.14;s.yaw=.52-.61*e(15.39,15.87);
      face(t<14.91?1:3,t<14.91?8:3);
    }else if(t<19.6){
      logging.block(t);
      b.visible=t>=17.5;
    }
    else if(t<28.55){
      const ride=u(22.65,26.92),fall=1-(1-u(26.92,28.11))**1.76,p=u(26.92,28.02);
      // Contact is at the nose of the board, not the rider pivot.
      s.x=62.68+33.95*ride-.72*e(26.13,26.92)+7.12*fall;
      s.y=99+.22*sin(min(26.92,t)*4)+2*e(24.4,26.2)+.73*fall;
      s.skating=t<26.92;s.skateSpeed=s.skating?7.95:0;s.skateYaw=s.yaw=0;
      s.carve=.10*sin(t*5);face(4,'gasp');
      Object.assign(wood,{x:s.x+2.86*(1-(1-p)**2),y:s.y+.515+1.09*p,
        height:(ground?.(s.x,s.y)||0)+1.34-1.12*p+9.45*p*(1-p)});
      wood.rotation=[0,sin(p*PI)*.43589,sin(p*PI)*.9,cos(p*PI)];
      if(t<26.92)s.carrying=wood;
      else s.drops=[wood];
      Object.assign(b,{visible:true,x:s.x-(4.83-1.86*u(22.65,28.54)),y:s.y-.54,yaw:.06,walking:true,
        gait:t*2.46,stride:3.8,sprint:1});
      if(t>=26.13)pursue(b,t);
      shake=.14+bell(26.92,.18)+bell(27.7,.21);
      if(!s.skating){
        const skid=1-(1-u(26.92,27.46))**2;
        s.skateboard={x:95.91+.84*skid,y:101.17+.92*skid,yaw:.21+1.19*skid};
      }
    }else if(t<37.5){
      const flight=u(30.75,31.71);
      s.x=102.12-1.10*e(30.43,30.71)+.95*e(30.76,31.22);s.y=108.2;
      s.yaw=PI*(1-e(29.96,30.32))+PI*e(31.31,31.85);
      if(t>=30.475&&t<31.195){s.repelTime=31.195-t;s.repelYaw=PI;s.repelSkill=1}
      if(t<30)face(4,'gasp');
      else if(t<33)face(3,6);
      else face(t<36.58?1:4,t<36.58?1:'gasp');
      Object.assign(b,{visible:true,x:98.88+.98*e(28.61,30.7)-2.94*(1-(1-flight)**1.33),y:108.14,yaw:0,
        launchHeight:6.15*flight*(1-flight)});
      if(t<30.76)b.rise=1.2-.93*e(28.6,29.36);
      shake=bell(30.76,.17)+bell(31.72,.21);
    }else{s.x=161;s.y=68}
    return {forward:0,right:0};
  }
  // Build without posing live actors. Nothing is visible in the menu,
  // and the preview renderer can still take a single frame synchronously.
  function* dress({scene,bear,renderer,camera}:Stage){
    set=scenery(props,compact);
    mobile=phone(props,compact);
    yield;
    entry=rangerDoor(scene,props);
    yield;
    bed=snuggle({scene,bear,mobile});bed.restore();
    wake=recovery(scene,bear,mobile);wake.hide();
    yield;
    if(!renderer||!camera||!glRenderer(renderer))return;
    // Bind the bedroom close-up before the soundtrack reaches its cut.
    renderer.initTexture(mobile.prepare());
    yield;
    // Let the world's childadded hook apply height fog to the finished
    // props. The first take would otherwise invalidate their new programs.
    scene.add(props);
    props.removeFromParent();
    // The split, impact and chase all run under the normal room light.
    // Include the actual morph hand used for the axe, but no extra lights.
    const cast=new T.Group();
    cast.children.push(props,bed.room,bed.eyes,wake.stars,wake.lids);
    const hands=scene.getObjectByName('HandPoses');
    const fingers=hands?.getObjectByName('LeftHand');
    if(fingers)cast.children.push(fingers);
    const casters:T.Mesh[]=[];
    fingers?.traverse(o=>{if(o instanceof T.Mesh)casters.push(o)});
    props.getObjectByName('Ranger_Home')?.traverse(o=>{if(isSurface(o)&&o.material.alphaTest)casters.push(o)});
    for(const name of ['MountainRail_WarmRails','MountainRail_MetalCollars']){
      const mesh=scene.getObjectByName(name);
      if(mesh instanceof T.Mesh)casters.push(mesh);
    }
    shadows=shadowPrograms(renderer,scene,camera,casters);
    return Promise.all([shadows.ready,preparePrograms(renderer,cast,camera,scene)])
      .then(()=>bed.prepare({renderer,camera}));
  }
  function camera(world:Shot){
    const {camera:cam,scene,people,units,shadows,telegraphs,partner,g,cart}=world;
    ground=g;
    const bear=units[1];
    if(!split){
      if(!set)buildNow(dress({scene,bear}));
      scene.add(props);
      borrowed=world.borrowLight?.();
      if(borrowed){
        key=borrowed.lamp;
        key.color.setHex(0xffdcaa);key.distance=8;key.decay=1.8;
      }else{
        key=new T.PointLight(0xffdcaa,1,8,1.8);props.add(key);
      }
      split=splitTake(world,bed,key,compact);
      far=cam.far;
      door=part(scene,'CabinFridgeDoor');cup=scene.getObjectByName('Den_Cup');
      boardMarker=scene.getObjectByName('Skateboard_Marker');
      const objects=[bear,door,cup,boardMarker].filter(o=>o!=null);
      const saved=objects.map(o=>[o,o.position.clone(),o.rotation.clone(),o.scale.clone(),o.visible] as const);
      restoreScene=()=>{
        cam.far=far;
        for(const [o,p,r,k,visible] of saved){
          o.position.copy(p);o.rotation.copy(r);o.scale.copy(k);o.visible=visible;
        }
      };
    }
    // Only clip distant scenery when walls fill the entire frame.
    if(compact)cam.far=t>=0&&(inDen()||t<13.42)?14:far;
    wake.hide();
    if(entry)entry(null);
    if(boardMarker)boardMarker.visible=false;
    for(const o of [mobile.g,set.rock,set.hive,set.bees,...telegraphs])o.visible=false;
    if(partner)partner.visible=false;
    if(cart)cart.visible=shadows[1].visible=false;
    bear.scale.setScalar(1);bear.rotation.set(0,PI/2-b.yaw,0,'YXZ');
    let show=true;
    if(!key)throw Error('开场光源未就绪');
    key.intensity=0;
    const lens:Lens=(eye,aim,fov,roll=0)=>{
      cam.position.set(...eye);cam.lookAt(...aim);cam.fov=fov;
      cam.position.y+=.056*shake*sin(t*79);cam.position.x+=.04*shake*cos(t*62);
      cam.rotateZ(roll+.017*shake*sin(117*t));cam.updateProjectionMatrix();
    };
    const insert=(mode:number,stamp=0)=>{
      const tap=stamp?e(stamp-.32,stamp)*(1-e(stamp+.035,stamp+.27)):-1;
      cam.add(mobile.g);mobile.g.scale.setScalar(.25);
      mobile.g.position.set(.003*sin(3*t),-.002-.002*cos(t*4),-.318-.011*max(0,tap));
      mobile.g.rotation.set(-.06+.025*sin(t*2),.083*cos(t*2),-.039+.02*sin(t*1.4));
      mobile.set(mode,!!stamp&&t>=stamp,tap,true);focus=1;
    };
    const x=s.x-96,y=g(s.x,s.y),z=s.y-64;
    if(t<0){
      show=shadows[3].visible=false;
      // Warm the first page shortly before the bedroom close-up.
      if(t>=-2.55)mobile.prepare();
      entry(t+3,lens);
    }else if(inDen()){
      show=false;
      const advance=e(19.85,21.09),rise=e(20.84,21.59);
      shadows[3].visible=false;
      key.position.set(-26.85,6.65,-46.7+1.6*advance);key.intensity=9+7*rise;
      if(t<3.3)bed.shoot(t,lens,cam);
      else if(t<5.9){
        lens([-26.1,5.95,-47.5],[-25.93,4.85,-46.88],46);insert(0,4.92);
      }else{
        bear.scale.setScalar(.77+.045*advance);bear.position.set(-26,4.99-.16*advance,-49+2.2*advance);
        const bump=bell(19.73,.14)+bell(20.04,.14);
        if(cup){cup.position.y=cup.userData.floor??=cup.position.y;cup.position.y+=.073*bump;cup.rotation.z=.13*bump*sin(42*t)}
        if(t<20.18)lens([-24.48,5.966,-48.32-.095*u(19.6,20.18)],[-24.10,5.736,-49.24],30);
        else if(t<20.9)lens([-26.32,5.66,-45.09+1.03*advance],[-26,5.97,-48.12+2.15*advance],33);
        else lens([-25.76,5.85+.73*rise,-43.37-1.22*u(20.9,22.65)],[-26,5.93+1.23*rise,-46.49],44-12*e(21.58,22.65),-.062*rise);
      }
    }else if(t<13.42){
      door.rotation.y=t<8.75?-1.95*e(6.55,7.4):0;
      key.position.set(-75.82,2.37,32.12);key.intensity=4.5;
      if(t<7.7){
        const p=u(5.9,7.7);
        lens([-74.83+.32*p,1.67,32.04+.33*p],[-75.16,1.35,35.12],44);
      }else if(t<8.75){
        show=false;lens([-74.68,1.91,34.74+.14*u(7.7,8.75)],[-74.7,1.405,35.5],33);
      }else if(t<9.27){
        const p=e(8.75,9.27);
        lens([-73.65+p,1.88+.28*p,29.86-1.5*p],[-71.44,2.08+.18*p,25.48],47-7*p);
      }else if(t<10.92){
        show=false;lens([-71.18,2.31,27.83-.14*u(9.27,10.92)],[-71.25,2.266,25.425],42);
      }else{
        show=false;lens([-72,1.53,27.42],[-71.7,.37,26.15],46);insert(3,12.65);
      }
    }else if(t<15.875){
      const shift=e(13.42,14.78);
      lens([x+.64-.2*shift,y+1.28+.22*shift,z+2.01-.36*shift],[x,y+1.08+.07*shift,z],42);
      key.position.set(x+1,y+2.61,z+1.5);key.intensity=3.8;
    }else if(t<19.6){
      logging.shoot(t,lens,world);
      if(t>=17.5)split.frame(t);
    }
    else if(t<28.55){
      const p=u(22.65,26.92);
      key.intensity=5;key.position.set(x+.92,y+2.71,z+1.46);
      set.bees.visible=t>24.15&&t<27.12;set.swarm(t);
      set.bees.position.set(x-6+.3*p,y+1.42,z+1.2);
      set.hive.visible=t<24.61;set.hive.position.set(-23.9,g(72.1,101.6)+2.34,37.6);
      set.rock.visible=t>25.37;set.rock.position.set(.63,g(96.63,101)+.07,36.92);
      if(t<24.38)lens([x+2.96-p,y+4.85-3.2*p,z-3.86],[x-1.51,y+.94,z],44,-.047);
      else if(t<26.13)lens([x+4.12,y+1.24+.08*sin(t*5),z-1.81+.4*p],[x-.19,y+1.08,z-.14],35,.038*sin(t*3));
      else if(t<26.94)lens([x+2.74,y+.28,z+1.95],[x+.78,y+.43,z],33,-.11);
      else {
        const close=e(27.47,28.55);
        key.position.set(x-1.17,y+3.97,z+1.47);key.intensity=9+21*close;
        lens([x-.97+.43*close,y+4.12-2.69*close,z+7.13-2.51*close],
          [x-1.27-.27*close,y+.92+.98*bell(27.31,.43),z-.59+.57*close],45,.064*sin(u(26.94,28.55)*PI));
      }
    }else if(t<37.5){
      const bx=b.x-96,by=bear.position.y;
      key.position.set(bx+1.82,by+2.45,45.72);key.intensity=8.1;
      if(t<29.48){
        const h=e(28.6,29.36);
        lens([x-.02,y+1.32+.67*h,z+1.66],[bx,by+1.42+1.13*h,44.14],49,-.025);
      }else if(t<30.14)lens([x-1.94+.55*e(29.48,30.12),y+1.31,z+.17],[x,y+1.21,z],41);
      else if(t<30.97)lens([4.67,y+1.12,z+3.51],[4.67,y+1.32,z],51,-.106);
      else if(afterImpact<.23){
        const p=e(30.97,31.71);
        lens([4.87-2.44*p,y+1.32,z+5.51],[3.46-2.33*p,1.06+1.24*bell(31.24,.49),z],49,.056*sin(p*PI));
      }else if(t<32.61)wake.shoot(afterImpact,lens,key);
      else if(t<33.46){
        bear.visible=shadows[3].visible=false;
        lens([bx+1.44,y+1.12,z+.05],[bx+1.85,.188,z+.47],46);insert(1,33.18);
      }else if(t<35.9){
        lens([5.26,1.65,44],[4.15,.25,45.6],46);insert(2);
        const read=e(33.71,34.57);
        mobile.g.position.z+=.082*read;
        mobile.g.position.y+=.021*read;
      }else{
        scene.add(mobile.g);mobile.g.scale.setScalar(.415);mobile.set(2,false);
        const lift=1-e(36.06,36.51)+.21*bell(36.8,.14);
        mobile.g.position.set(x-.39,y+.726+.37*lift,z+.287);
        mobile.g.rotation.set(.02,1.84,-.16-.26*lift,'YXZ');
        lens([x-1.82+.39*u(35.9,37.5),y+1.43,z+.14],[x,y+1.17,z],40);
      }
    }else{
      show=false;
      const q=u(37.5,40);
      lens([124-14*q,12,-1+17*q],[92+5*q,8+q,-32+2*q],47+3*q);
    }
    if(!show)people.visible=shadows[0].visible=false;
  }
  function pose(world:Shot){
    const {people,units}=world,bear=units[1];
    function turn(root:T.Object3D,name:string,axis:T.Vector3,a:number){
      const bone=part(root,name),q=bone.parent!.getWorldQuaternion(new T.Quaternion());
      axis.applyQuaternion(q.invert());adjust.push([bone,bone.quaternion.clone()]);
      bone.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis,a));
    }
    const nod=(name:string,a:number)=>turn(bear,name,V(sin(b.yaw),0,-cos(b.yaw)),a);
    const hand=(side:-1|1)=>hands[side+1]??=arm(people,side);
    if(t>=20.85&&t<22.65||t>=28.55&&t<30.76){
      const a=t<22.65?e(20.84,21.59):e(28.6,29.36);
      nod('Head',.55*a);nod('Jaw',.48*a);
    }
    if(t>=5.9&&t<7.7){
      people.rotation.x=.106*e(5.9,6.57)-.17*e(6.59,7.11);
      const handle=door.localToWorld(V(1.028,.036,.33)),joint=hand(-1);
      const rest=joint.hand.getWorldPosition(V());
      joint.solve(rest.lerp(handle,e(6.12,6.53)*(1-e(6.82,7.17))),null,false);
    }
    if(t>=13.42&&t<15.875){
      const up=e(13.54,14)*(1-e(15.34,15.8)),check=sin(e(13.72,14.87)*PI*2);
      people.rotation.y=-.08+.21*check+(PI/2+.06)*e(15.35,15.875);
      people.rotation.x=.22*up*(1-e(14.85,15.03))-.07*bell(15.06,.18);
      for(const side of [-1,1] as const){
        const joint=hand(side),p=joint.hand.getWorldPosition(V());
        const end=people.localToWorld(V(-side*.43,1.13+.07*side*check+.12*bell(15.11,.16),.28));
        joint.solve(p.lerp(end,up),V(.33*side,.83,.30).normalize(),false);
      }
    }else if(t>=15.875&&t<19.6)logging.pose(t,world);
    if(t>=26.13&&t<28.55){
      const look=(b.yaw-Math.atan2(s.y-b.y,s.x-b.x))*e(26.13,26.6);
      turn(bear,'Neck',V(0,1,0),.31*look);
      turn(bear,'Head',V(0,1,0),.49*look);
      nod('Head',-.14*bell(27.28,.38)+.16*e(27.49,27.92)*(1-e(28.28,28.55)));
    }
    if(t>=26.92&&t<28.55){
      // The board stops but the rider's centre of mass keeps travelling.
      const p=u(26.92,27.68),bounce=u(27.68,27.97);
      people.rotation.x=PI*2.5*p;
      people.position.y+=1.12-.79*p+6.7*p*(1-p)+1.19*bounce*(1-bounce);
      people.translateY(-.94);
    }
    if(t>=30.76&&afterImpact<0){
      const p=u(30.76,31.71);
      bear.rotation.x=-2*PI*p;
      bear.rotation.z=.13*sin(10*t)*sin(PI*p);
      // Spin around the rib cage instead of the feet during the tumble.
      const centre=V(0,1.07,0);
      bear.position.add(centre).sub(centre.applyQuaternion(bear.quaternion));
    }
    if(afterImpact>=0&&t<32.61)wake.pose(afterImpact,turn,world.camera);
    if(t>=35.9&&t<37.5)hand(-1).solve(mobile.g.localToWorld(V(-.15,-.18,.12)),null,false);
  }
  function prepare(time:number,prefetch:(x:number,y:number,budget:number)=>void){
    for(const [cut,x,y] of cuts){
      if(cut<=time)continue;
      if(cut-time<=2.1)prefetch(x,y,compact?3:2);
      break;
    }
  }
  function reset(){
    // Unwind the last pose even when skipping in the middle of a split or hit.
    before(0);
    borrowed?.restore();
    restoreScene?.();
    if(key&&!borrowed){key.removeFromParent();key.dispose()}
    split?.dispose();
    borrowed=restoreScene=split=key=undefined;
    props.removeFromParent();
  }
  function dispose(){
    reset();
    shadows?.dispose();
    bed?.dispose();
    logging.dispose();
    if(mobile)props.add(mobile.g);
    if(bed)props.add(bed.room,bed.eyes);
    if(wake)props.add(wake.stars,wake.lids);
    const shared=new Set<T.Material|T.BufferGeometry>(),maps=new Set<T.Texture>();
    if(bed)shared.add(bed.plaid);
    for(const item of meshResources(props)){
      if(!shared.has(item)&&'map' in item&&item.map instanceof T.Texture)maps.add(item.map);
    }
    for(const map of maps)map.dispose();
    releaseModel(props,shared);
  }
  return {props:dress,before,camera,pose,prepare,dispose,reset,get splitScreen(){return !!split?.active},overlay(c:CanvasRenderingContext2D){
    split?.compose(c,t);
    finish(c,t,focus,wordmark);
  }};
}
