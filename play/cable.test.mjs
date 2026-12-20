import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {createCable,cablePoint} from './cable.js';
import {terminal,cableStops,stationPosts} from './cable-plan.js';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from './sim.js';
import {collisionMap} from './collision.js';
import {surface} from './travel.js';

const layout=await loadValleyLayout();
const stops=cableStops(layout);
const ground=(x,y)=>surface(layout,x,y);
function setup(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1.8,.06,620);
  const cable=createCable(scene,layout,ground),player=new T.Group(),truck=new T.Group();
  scene.add(player,truck);
  return {scene,camera,cable,player,truck};
}

test('双索在脱离主路的两端贴合各自的滑轮，过站台的索段水平，吊架不扫到站柱',()=>{
  const {scene,cable}=setup();
  assert.deepEqual(cable.cablePoint(0),{x:stops[0].x,y:stops[0].y});
  assert.deepEqual(cable.cablePoint(1),stops[1]);
  assert.ok(cable.passengerCurve.getPoint(.5).y>15);
  for(const name of ['Cable_Left_Rope','Cable_Right_Rope','Cable_Mountain_Sign','Cable_Valley_Sign'])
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
  for(const p of stops){
    stationPosts((x,z)=>{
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

test('两座缆车站与索塔不占主路，车辆只从路边进入站台',()=>{
  const road=(x,y)=>{
    let nearest=Infinity;
    for(const edge of Object.values(layout.edges))if(edge.use==='road')for(let i=1;i<edge.path.length;i++){
      const [ax,ay]=edge.path[i-1],[bx,by]=edge.path[i],dx=bx-ax,dy=by-ay;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
      nearest=Math.min(nearest,Math.hypot(x-ax-t*dx,y-ay-t*dy)-edge.width/2);
    }
    return nearest;
  };
  for(const stop of stops)assert.ok(road(stop.x,stop.y)>terminal.halfWidth+.9,'站台压进主路');
  const {scene}=setup();
  for(let i=1;i<=3;i++){
    const p=scene.getObjectByName('Cable_Tower_'+i).userData.base;
    assert.ok(road(p.x,p.y)>4,'索塔落到主路 '+i);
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
