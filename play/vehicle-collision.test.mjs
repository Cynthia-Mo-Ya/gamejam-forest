import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collisionMap} from '../packages/physics/collision.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {showroom} from '../packages/gameplay/fleet.ts';
import {vehicleFiles} from './data/vehicle-assets.mjs';
import {vehicleModel} from './render/vehicle-models.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Box3,Vector3} from './vendor/three.module.min.js';

test('展车碰撞框覆盖行人高度内的真实车身，车轮不伸进车道',async()=>{
  const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
  const roadEdge=layout.nodes['2'].x+layout.edges['23'].width/2;
  for(const {id,x,yaw,width,length,offset} of showroom(layout)){
    const file=readFileSync(new URL('../assets/vehicles/'+vehicleFiles[id]+'.glb',import.meta.url));
    const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
    const bounds=new Box3(),point=new Vector3();
    let west=Infinity;
    const model=vehicleModel({[id]:scene},id);
    model.updateMatrixWorld(true);
    model.traverse(o=>{
      if(!o.isMesh)return;
      const vertices=o.geometry.attributes.position;
      for(let i=0;i<vertices.count;i++){
        point.fromBufferAttribute(vertices,i).applyMatrix4(o.matrixWorld);
        if(point.y<=1.72)bounds.expandByPoint(point);
        west=Math.min(west,x+point.x*Math.cos(yaw)-point.z*Math.sin(yaw));
      }
    });
    assert.ok(!bounds.isEmpty()&&west>roadEdge,'车道边界 '+id);
    assert.ok(bounds.min.x>=offset-length/2-.001&&bounds.max.x<=offset+length/2+.001,'车身长度 '+id);
    assert.ok(Math.max(-bounds.min.z,bounds.max.z)<=width/2+.001,'车身宽度 '+id);
  }
});

function fixture(ride=6,trees=[]){
  const s={x:40,y:40,bears:[],truck:{ride,x:40,y:40,yaw:0,bend:0}};
  return {s,field:collisionMap({},trees,s)};
}

test('步行时按实际载具尺寸阻挡，滑板尾部没有货台',()=>{
  for(const [ride,half,rear,front] of [[1,.16,.46,.46],[3,.943,1.733,.958],
    [4,.76,2.90,1.27],[5,.93,2.38,2.18],[6,1.30,7.99,4.23]]){
    const {field}=fixture(ride);
    for(const [x,y,d] of [[0,1,half],[-1,0,rear],[1,0,front]]){
      assert.equal(field.canStand(40+x*(d+.33),40+y*(d+.33)),false);
      assert.equal(field.canStand(40+x*(d+.35),40+y*(d+.35)),true);
    }
  }
});

test('半挂的碰撞与停放角度一致，驾驶或步行都能检测到转过来的车尾',()=>{
  const a=.72,x=40-6.69*Math.cos(a),y=40+6.69*Math.sin(a);
  const {s,field}=fixture();
  s.truck.bend=a;
  assert.equal(field.canStand(x,y),false);
  assert.equal(field.canStand(33.31,40),true);
  assert.equal(field.canStand(43,40),false);
  const trees=[{x,y,kind:'birch'}];
  const collision=fixture(6,trees).field;
  assert.equal(collision.canDrive(40,40,0,0),true);
  assert.equal(collision.canDrive(40,40,0,a),false);
});

test('半挂转向时挂车滞后，停车时保持铰接角，继续行驶时逐渐回正',()=>{
  const {s,field}=fixture();
  assert.ok(field.drive(1,.52));
  assert.ok(s.truck.bend>.4&&s.truck.bend<s.truck.yaw);
  const angle=s.truck.bend;
  field.drive(0,0);
  assert.equal(s.truck.bend,angle);
  assert.ok(field.drive(20,0));
  assert.ok(s.truck.bend>0&&s.truck.bend<.03);
});

test('半挂可从车尾上车，隔树不可上车，普通车辆按车心检测',()=>{
  for(const blocked of [false,true]){
    const trees=blocked?[{x:33.5,y:41.96,kind:'birch'}]:[];
    const {s,field}=fixture(6,trees);
    Object.assign(s,{x:33.5,y:42.9});
    assert.ok(field.canStand(s.x,s.y));
    assert.equal(field.nearTruck(3.1),!blocked);
    assert.equal(field.truckAccess(s.x,s.y),!blocked);
    s.truck.ride=5;
    assert.equal(field.nearTruck(3.1),false);
  }
});

test('半挂车身能碰到相邻网格内的障碍',()=>{
  const {field}=fixture(6,[{x:40,y:41.56,kind:'birch'}]);
  assert.equal(field.canDrive(40,39.97,0),false);
  assert.equal(field.canDrive(40,39.8,0),true);
});

test('工具铺和车行对面的草坡可以下行和倒车，实体护栏仍拦车',()=>{
  const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
  for(const ride of [3,4,5,6]){
    const truck={ride,x:312,y:60,yaw:Math.PI,bend:0};
    const s={truck,driving:true,bears:[]};
    const field=collisionMap(layout,layout.trees,s);
    for(const y of [60,102]){
      truck.y=y;
      assert.ok(field.drive(10,0),'驶入坡面 '+ride);
      assert.ok(field.drive(8,0),'到达谷底 '+ride);
      assert.ok(Math.abs(truck.x-294)<.001);
      assert.ok(field.drive(-18,0),'倒车爬回路面 '+ride);
      assert.ok(Math.abs(truck.x-312)<.001);
    }
    Object.assign(truck,{x:310.1,y:80});
    assert.ok(field.canDrive(truck.x,truck.y,truck.yaw));
    assert.equal(field.drive(18,0),false,'护栏 '+ride);
    assert.ok(truck.x>305);
    assert.ok(field.drive(-.2,0),'撞栏后仍能退出 '+ride);
  }
});

test('车头停在草坡边缘也能按住前进重新起步，连续驶到坡底',()=>{
  const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
  for(const ride of [3,4,5,6]){
    const sounds=[],{state:s,step,ground}=createSim(layout,name=>sounds.push(name));
    const start={x:305,y:60,yaw:Math.PI};
    Object.assign(s,start,{driving:true,truck:{...start,ride,speed:0,bend:0,tailgate:0}});
    const top=ground(s.x,s.y);
    for(let n=0;n<80&&s.x>294;n++){
      const x=s.x,h=ground(x,s.y);
      step(.05,{forward:1});
      assert.ok(s.x<x&&s.truck.speed>0);
      const travel=Math.hypot(x-s.x,h-ground(s.x,s.y));
      assert.ok(travel<s.truck.speed*.05*1.15,'陡坡上不能突然加速 '+ride);
    }
    assert.ok(top-ground(s.x,s.y)>11&&s.x<=294);
    assert.ok(!sounds.includes('impact'));
  }
});
