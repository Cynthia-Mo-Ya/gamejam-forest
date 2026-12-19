import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {createCable,cablePoint} from './cable.js';
const layout={nodes:{O:{x:348,y:34}}},flat=()=>0;
test('双缆车有横向分离的双索、山顶牌子和高支柱',()=>{const scene=new T.Scene(),c=createCable(scene,layout,flat),a=c.passengerCurve.getPoint(.5),b=c.carrierCurve.getPoint(.5);assert.deepEqual(cablePoint(0),{x:348,y:34});assert.deepEqual(cablePoint(1),{x:39,y:84});assert.ok(Math.abs(a.z-b.z)>4.9);assert.ok(a.y>15);for(const n of['Cable_Mountain_Terminal','Cable_Valley_Terminal','Cable_Left_Rope','Cable_Right_Rope','Cable_Mountain_Sign'])assert.ok(scene.getObjectByName(n),n)});
test('人车在各自吊厢底部，抵达后恢复静态展示',()=>{const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.06,620),c=createCable(scene,layout,flat),player=new T.Group(),truck=new T.Group();scene.add(player,truck);const s={rideHome:{progress:.48}};c(s,player,truck,camera);const p=scene.getObjectByName('Cable_Passenger_Cabin'),v=scene.getObjectByName('Cable_Vehicle_Carrier');assert.equal(p.visible,true);assert.equal(v.visible,true);assert.ok(player.position.y<p.position.y&&truck.position.y<v.position.y);assert.ok(Math.abs(player.position.z-truck.position.z)>4.5);assert.ok(camera.position.distanceTo(player.position)>8);s.rideHome.arrived=true;c(s,player,truck,camera);assert.equal(p.visible,false);assert.equal(scene.getObjectByName('Cable_Idle_Cabin').visible,true)});

test('林口上板时仅隐藏遮住角色的近侧横梁，转身或切视角后恢复',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),player=new T.Group();
  const cable=createCable(scene,layout,flat);
  const station=scene.getObjectByName('Cable_Valley_Terminal');
  const beams=station.children.filter(o=>o.geometry.type==='CylinderGeometry'&&o.position.y===2.68);
  assert.equal(beams.length,2);
  const s={thirdPerson:true};
  player.position.set(39-96,.17,84-64);
  camera.position.set(player.position.x,3.22,player.position.z-3.35);
  cable(s,player,null,camera);
  assert.deepEqual(beams.map(o=>o.visible),[false,true]);
  camera.position.z=player.position.z+3.35;
  cable(s,player,null,camera);
  assert.deepEqual(beams.map(o=>o.visible),[true,false]);
  s.thirdPerson=false;
  cable(s,player,null,camera);
  assert.ok(beams.every(o=>o.visible));
});
