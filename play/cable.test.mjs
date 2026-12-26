import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {createCable,cablePoint} from './render/landscape/cable.js';
import {terminal,cableStops,stationPosts,towerFoot} from '../packages/gameplay/cable-plan.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.js';
import {collisionMap} from '../packages/physics/collision.ts';
import {surface} from '../packages/gameplay/travel.ts';
import {gameLayout} from '../packages/world/game-layout.ts';

const layout=await loadValleyLayout();
const stops=cableStops(layout);
const ground=(x,y)=>surface(layout,x,y);
function setup(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1.8,.06,620);
  const cable=createCable(scene,layout,ground),player=new T.Group(),truck=new T.Group();
  scene.add(player,truck);
  return {scene,camera,cable,player,truck};
}

test('双索在两端贴合各自的滑轮，过站台的索段水平，吊架不扫到站柱',()=>{
  const {scene,cable}=setup();
  assert.deepEqual(cable.cablePoint(0),{x:stops[0].x,y:stops[0].y});
  assert.deepEqual(stops[1],{x:39,y:84});
  assert.deepEqual(cablePoint(1),stops[1]);
  assert.deepEqual(cable.cablePoint(1),stops[1]);
  assert.ok(cable.passengerCurve.getPoint(.5).y>15);
  for(const name of ['Cable_Left_Rope','Cable_Right_Rope','Cable_Mountain_Sign'])
    assert.ok(scene.getObjectByName(name),name);
  for(const [end,p] of stops.entries()){
    const station=scene.getObjectByName(end?'Cable_Valley_Terminal':'Cable_Mountain_Terminal');
    const wheels=station.getObjectsByProperty('name','Cable_Sheave');
    assert.equal(wheels.length,2);
    for(const [i,curve] of [cable.passengerCurve,cable.carrierCurve].entries()){
      const dock=curve.getPoint(end),wheel=wheels[i].getWorldPosition(new T.Vector3());
      assert.ok(Math.abs(wheel.x-dock.x)<1e-6&&Math.abs(wheel.z-dock.z)<1e-6);
      assert.ok(Math.abs(wheel.y-dock.y-.77)<1e-6);
      assert.ok(Math.abs(dock.y-ground(p.x,p.y)-terminal.ropeHeight)<1e-6);
      for(let j=0;j<50;j++){
        const q=curve.getPoint(Math.abs(end-j*.001));
        if(Math.abs(q.x-dock.x)>6)break;
        assert.equal(q.z,dock.z);
        assert.equal(q.y,dock.y);
        assert.ok(Math.abs(q.z-p.y+64)+1.68<terminal.postZ-terminal.foot/2);
      }
    }
  }
});

test('木屋旁只留素木棚，山顶站保留朝外的站名匾',()=>{
  const {scene}=setup();
  const valley=scene.getObjectByName('Cable_Valley_Terminal');
  assert.ok(valley.getObjectByName('Cable_Canopy'));
  assert.equal(valley.getObjectByName('Cable_Valley_Sign'),undefined);
  assert.equal(valley.getObjectByName('Nameboard_valley'),undefined);
  const root=scene.getObjectByName('Cable_Mountain_Terminal');
  const sign=root.getObjectByName('Cable_Entrance').getObjectByName('Nameboard_summit');
  assert.equal(sign.userData.label,'山顶双缆站');
  const bounds=new T.Box3().setFromObject(sign,true);
  assert.ok(bounds.min.z>root.position.z+terminal.halfDepth);
  assert.ok(bounds.min.y>root.position.y+terminal.ropeHeight);
  assert.ok(bounds.max.z-bounds.min.z>.2);
  assert.ok(sign.geometry.attributes.uv.array.every(n=>n>=0&&n<=1));
});

test('人车在各自吊厢底部，进入木屋站后恢复静态展示',()=>{
  const {scene,camera,cable,player,truck}=setup(),s={rideHome:{progress:.48}};
  const p=scene.getObjectByName('Cable_Passenger_Cabin'),v=scene.getObjectByName('Cable_Vehicle_Carrier');
  for(const progress of [0,.48,.92,.97,1]){
    s.rideHome.progress=progress;
    cable(s,player,truck,camera);
    assert.ok(p.visible&&v.visible);
    assert.ok(player.position.y<p.position.y&&truck.position.y<v.position.y);
    assert.ok(Math.abs(player.position.z-truck.position.z)>4.5);
    assert.ok(camera.position.distanceTo(player.position)>8);
    if(progress>=.97){
      assert.ok(camera.position.z>stops[1].y-64+terminal.halfDepth);
      assert.ok(scene.getObjectByName('Cable_Valley_Terminal').getObjectByName('Cable_Entrance').visible);
    }
  }
  s.rideHome=null;
  cable(s,player,truck,camera);
  assert.equal(p.visible,false);
  assert.equal(scene.getObjectByName('Cable_Idle_Cabin').visible,true);
});

test('队友缆车各用独立吊厢，晚加入在当前索段，到站和离场清理模型',()=>{
  const {scene,cable,player,truck}=setup();
  const ride=cable.createRide();
  const s={rideHome:{elapsed:5,progress:.5},truck:{ride:5}};
  ride.update(s,player,truck);
  assert.equal(ride.root.parent,scene);
  assert.ok(ride.root.getObjectByName('Cable_Remote_Passenger').visible);
  assert.ok(ride.root.getObjectByName('Cable_Remote_Carrier').visible);
  const mid=cable.passengerCurve.getPoint(.5);
  assert.ok(Math.hypot(player.position.x-mid.x,player.position.z-mid.z)<.01);
  s.rideHome={elapsed:9.9,progress:.99};
  ride.update(s,player,truck);
  const nearHome=cable.passengerCurve.getPoint(.99);
  assert.ok(Math.hypot(player.position.x-nearHome.x,player.position.z-nearHome.z)<.01);
  s.rideHome=null;
  ride.update(s,player,truck);
  assert.equal(ride.root.getObjectByName('Cable_Remote_Passenger').visible,false);
  ride.dispose();
  assert.equal(ride.root.parent,null);
});

test('同时乘缆车的队友只共享吊厢资源，半挂车伸缩、视图和释放互不干扰',()=>{
  const {scene,camera,cable,player,truck}=setup();
  cable({rideHome:{progress:.3},truck:{ride:6}},player,truck,camera);
  const a=cable.createRide(),b=cable.createRide();
  const carrier=scene.getObjectByName('Cable_Vehicle_Carrier');
  const person=scene.getObjectByName('Cable_Passenger_Cabin');
  const resources=new Set();
  function checkParts(source,copy){
    assert.notEqual(source,copy);
    assert.equal(copy.children.length,source.children.length);
    assert.ok(copy.getObjectByName(copy.name+'_Platform'));
    for(const [i,part] of source.children.entries()){
      const clone=copy.children[i];
      assert.ok(part!==clone&&part.geometry===clone.geometry&&part.material===clone.material);
      resources.add(part.geometry);resources.add(part.material);
    }
  }
  checkParts(person,scene.getObjectByName('Cable_Idle_Cabin'));
  checkParts(carrier,scene.getObjectByName('Cable_Idle_Carrier'));
  for(const ride of [a,b]){
    checkParts(person,ride.root.getObjectByName('Cable_Remote_Passenger'));
    checkParts(carrier,ride.root.getObjectByName('Cable_Remote_Carrier'));
  }
  let released=0,nodes=0;
  for(const resource of resources)resource.addEventListener('dispose',()=>released++);
  a.root.traverse(node=>{
    nodes++;
    node.addEventListener('dispose',()=>nodes--);
  });
  const riderA=new T.Group(),riderB=new T.Group();
  a.update({rideHome:{progress:.1},truck:{ride:6}},riderA,new T.Group());
  b.update({rideHome:{progress:.7},truck:{ride:5}},riderB,new T.Group());
  assert.equal(carrier.scale.x,2.33);
  assert.equal(a.root.getObjectByName('Cable_Remote_Carrier').scale.x,2.33);
  assert.equal(b.root.getObjectByName('Cable_Remote_Carrier').scale.x,1);
  assert.ok(riderA.position.distanceTo(riderB.position)>10);
  a.dispose();
  assert.equal(nodes,0);
  b.update({rideHome:{progress:.8}},riderB,null);
  assert.ok(b.root.getObjectByName('Cable_Remote_Passenger').visible);
  assert.equal(b.root.getObjectByName('Cable_Remote_Carrier').visible,false);
  b.dispose();
  assert.equal(released,0);
});

test('站内第三人称只让遮住人物的近侧构件让开，转身或切视角后恢复',()=>{
  const {scene,camera,cable,player}=setup();
  const station=scene.getObjectByName('Cable_Valley_Terminal');
  const beams=['Passenger','Freight'].map(name=>station.getObjectByName('Cable_'+name+'_Drive'));
  const s={thirdPerson:true};
  player.position.copy(station.position);
  for(const side of [-1,1]){
    camera.position.copy(player.position);
    camera.position.z+=side*3.35;
    camera.position.y+=5.82;
    cable(s,player,null,camera);
    assert.deepEqual(beams.map(o=>o.visible),side<0?[false,true]:[true,false]);
    assert.ok(station.getObjectByName('Cable_Deck').visible);
  }
  s.thirdPerson=false;
  cable(s,player,null,camera);
  assert.ok(beams.every(o=>o.visible));
});

test('站台齐平、柱脚有碰撞，小卡车和半挂都能进站并从木屋站驶离',()=>{
  const {state:s}=createSim(layout);
  const field=collisionMap(layout,s.trees,s);
  for(const [i,p] of stops.entries()){
    stationPosts(i===0,(x,z)=>{
      assert.ok(!field.canStand(p.x+x,p.y+z));
      assert.ok(Math.abs(ground(p.x+x,p.y+z)-ground(p.x,p.y))<.01);
    });
    assert.ok(field.canStand(p.x,p.y));
  }
  for(const id of [5,6]){
    s.driving=true;
    s.truck={ride:id,x:stops[0].x,y:stops[0].y,yaw:-Math.PI/2};
    for(let i=0;i<=6.5;i+=.5){
      assert.ok(field.canDrive(stops[0].x,stops[0].y+i,-Math.PI/2));
      assert.ok(field.canDrive(stops[1].x,stops[1].y-i,-Math.PI/2));
    }
  }
});

test('木屋站跨路通行，所有站柱、灯笼和索塔地脚都在路边',()=>{
  const road=(x,y)=>{
    let nearest=Infinity;
    for(const edge of Object.values(layout.edges))if(edge.use==='road')for(let i=1;i<edge.path.length;i++){
      const [ax,ay]=edge.path[i-1],[bx,by]=edge.path[i],dx=bx-ax,dy=by-ay;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
      nearest=Math.min(nearest,Math.hypot(x-ax-t*dx,y-ay-t*dy)-edge.width/2);
    }
    return nearest;
  };
  assert.ok(road(stops[0].x,stops[0].y)>terminal.halfWidth+.9,'山顶站压进主路');
  const {scene}=setup(),{state:s}=createSim(layout),field=collisionMap(layout,s.trees,s);
  // Check the rendered structure below truck clearance, including the edges
  // of the feet and the overhanging lanterns, not just the post centrelines.
  scene.updateMatrixWorld(true);
  for(const name of ['Cable_Mountain_Terminal','Cable_Valley_Terminal']){
    const station=scene.getObjectByName(name);
    const vertex=new T.Vector3();
    for(const part of station.children.filter(g=>g.name.startsWith('Cable_Post_'))){
      part.traverse(o=>{
        if(!o.isMesh)return;
        const a=o.geometry.attributes.position;
        for(let j=0;j<a.count;j++){
          vertex.fromBufferAttribute(a,j).applyMatrix4(o.matrixWorld);
          if(vertex.y-station.position.y<4)
            assert.ok(road(vertex.x+96,vertex.z+64)>.5,name+' '+part.name);
        }
      });
    }
  }
  for(let i=1;i<=3;i++){
    const p=scene.getObjectByName('Cable_Tower_'+i).userData.base;
    assert.ok(road(p.x,p.y)>4,'索塔落到主路 '+i);
    for(const sign of [-1,1])for(const d of [towerFoot.leg,towerFoot.reach]){
      const x=p.x+sign*d;
      assert.ok(road(x,p.y)>1&&!field.canStand(x,p.y),'索塔地脚 '+i);
    }
  }
  // Begin at the fork outside the cabin, beyond its door and porch.
  s.driving=true;s.truck={ride:6,x:39,y:84,yaw:0};
  for(const key of ['HE','HW']){
    const {path}=layout.edges[key];
    for(let i=2;i<path.length;i++){
      const [x,y]=path[i-1],dx=path[i][0]-x,dy=path[i][1]-y;
      for(let j=0;j<=40;j++)
        assert.ok(field.canDrive(x+dx*j/40,y+dy*j/40,Math.atan2(dy,dx)),key+' 半挂无法通行');
    }
  }
});

test('进站时两条低空索道都留出吊厢和树冠的间距',()=>{
  const {cable}=setup();
  for(const curve of [cable.carrierCurve,cable.passengerCurve]){
    for(let i=890;i<=1000;i++){
      const p=curve.getPoint(i/1000);
      const crown=layout.trees.find(t=>Math.abs(t.x-p.x-96)<3.8&&Math.abs(t.y-p.z-64)<4.2);
      assert.ok(!crown,'吊厢经过树冠 '+crown?.x+','+crown?.y);
    }
  }
});

test('木屋屋檐助跑跳上低站棚，徒步和滑板均可翻过屋脊、越过站柱再落地',()=>{
  const published=gameLayout({...layout,bears:[]});
  const {scene}=setup();
  scene.updateMatrixWorld(true);
  const canopy=scene.getObjectByName('Cable_Valley_Terminal').getObjectByName('Cable_Canopy');
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  for(const fps of [20,60,120])for(const skating of [false,true]){
    const {state:s,step,canWalk}=createSim(published);
    Object.assign(s,{x:23.7,y:89.3,yaw:0,skating,skateYaw:0,air:4.15,vertical:-1});
    for(let i=0;i<fps*.4;i++)step(1/fps);
    assert.ok(s.onRock);
    for(let i=0;i<fps&&s.x<27.08;i++)step(1/fps,{forward:1,run:true});
    let samples=0,peak=0;
    for(let i=0;i<fps*3.3;i++){
      step(1/fps,{jump:i===0,forward:1,run:true});
      if(s.x<34.5||s.x>45.6)continue;
      assert.ok(s.onRock&&canWalk(s.x,s.y)&&!s.trick,`${fps} Hz x=${s.x}`);
      ray.ray.origin.set(s.x-96,12,s.y-64);
      const [hit]=ray.intersectObject(canopy);
      if(!hit)continue; // narrow seams between individual planks
      const h=s.air+ground(s.x,s.y);
      assert.ok(Math.abs(h-hit.point.y)<.09,`棚面高度 ${h} / ${hit.point.y}`);
      peak=Math.max(peak,h);
      samples++;
    }
    assert.ok(samples>=fps&&peak>6.6&&peak<6.8);
    assert.ok(s.x>48&&!s.onRock&&!s.air);
  }
});

test('从站旁草捆起跳，棚面保持可见，棚下车辆不阻挡屋顶移动',()=>{
  const {state:s,step}=createSim(gameLayout({...layout,bears:[]}));
  const {scene,camera,player,cable}=setup();
  const canopy=scene.getObjectByName('Cable_Valley_Terminal').getObjectByName('Cable_Canopy');
  Object.assign(s,{x:30.95,y:89.51,yaw:-.63,air:4.5,vertical:-1,
    truck:{ride:5,x:39,y:84,yaw:0,speed:0,tailgate:0}});
  for(let i=0;i<30;i++)step(1/60);
  assert.ok(s.onRock&&s.air>4);
  for(let i=0;i<120;i++){
    step(1/60,{forward:1,run:true,jump:i===0});
    if(i<50)continue;
    assert.ok(s.onRock&&s.air>5);
    player.position.set(s.x-96,s.air+ground(s.x,s.y)-.05,s.y-64);
    camera.position.copy(player.position).add(new T.Vector3(-3,1.75,0));
    cable(s,player,null,camera);
    assert.ok(canopy.visible);
  }
  assert.ok(s.x>42);
  step(1/60,{jump:true});
  assert.ok(!s.onRock&&s.vertical>0);
});
