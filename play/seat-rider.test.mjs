import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {vehicleFiles} from './data/vehicle-assets.mjs';
import {vehicleModel} from './render/vehicle-models.js';
import {logger} from './render/actors/logger.js';
import {createArms,seatRider} from './render/actors/arms.js';
import {scooterRack} from '../packages/gameplay/tailgate.ts';

function load(file){
  const glb=readFileSync(new URL('../assets/'+file+'.glb',import.meta.url));
  return new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
}

test('电动车后座双脚落在内侧脚踏上，左右满载粗木时不穿进木头',async()=>{
  const rig=logger(await load('characters/doudou')),root=rig.root;
  const arms=createArms(rig,(await load('tools/forestry')).scene);
  const cart=vehicleModel({3:(await load('vehicles/'+vehicleFiles[3])).scene},3);
  arms(.016,{truck:{ride:5},passengerTruck:{ride:3},passenger:'p1',hp:3,thirdPerson:true},0,0,0,1);
  seatRider(root,cart,true);
  root.updateMatrixWorld(true);
  const body=root.getObjectByName('DoudouBody'),p=new Vector3(),radius=.32;
  const sole=[Infinity,Infinity];
  for(let i=0;i<body.geometry.attributes.position.count;i++){
    body.localToWorld(body.getVertexPosition(i,p));
    const side=p.z>0?1:0;
    sole[side]=Math.min(sole[side],p.y);
    assert.ok(Math.hypot(Math.abs(p.z)-scooterRack.side,p.y-scooterRack.top-radius)>radius);
  }
  for(const y of sole)assert.ok(Math.abs(y-scooterRack.stepTop)<.01);
});

test('座位随车身倾斜，司机双手扣住车把或方向盘，乘客放松，下车恢复身高和工具',async()=>{
  const rig=logger(await load('characters/doudou')),root=rig.root;
  const arms=createArms(rig,(await load('tools/forestry')).scene);
  const tools=root.getObjectByName('HandPoses');
  const standing={axe:2,jeans:3,hp:3,thirdPerson:true};
  for(const [ride,x,y,radius] of [[3,.343,1.102,.269],[4,.645,1.102,.269],[5,1.6,1.365,.146],[6,3.48,2.26,.205]]){
    const cart=vehicleModel({[ride]:(await load('vehicles/'+vehicleFiles[ride])).scene},ride);
    cart.position.set(-31,7,13);
    cart.rotation.set(.14,-1.73,-.16,'YXZ');
    const point=name=>cart.worldToLocal(root.getObjectByName(name).getWorldPosition(new Vector3()));
    for(const passenger of ride===4?[false]:[false,true]){
      const seat=passenger?cart.userData.passengerSeat:cart.userData.seat;
      arms(.016,{...standing,truck:{ride},driving:!passenger,passenger:passenger?'p1':null},1,0,0,1);
      seatRider(root,cart,passenger);
      assert.ok(!tools.children[0].visible);
      const hip=point('Hips');
      assert.ok(Math.hypot(hip.x-seat[0],hip.z-seat[2])<.001&&Math.abs(hip.y-seat[1])<.07);
      for(const [side,sign] of [['Left',-1],['Right',1]]){
        assert.ok(point(side+'LowerLeg').x>hip.x+.13);
        const grip=point(side+'Grip');
        if(passenger)assert.ok(grip.y<hip.y+.15);
        else assert.ok(grip.distanceTo(new Vector3(x,y,seat[2]+sign*radius))<.001);
      }
    }
    arms(.016,standing,0,0,0,1);
    assert.ok(tools.children[0].visible);
    assert.equal(root.scale.x,1);
    assert.ok(Math.abs(root.getObjectByName('LeftLowerLeg').scale.y-1)<1e-6);
  }
});
