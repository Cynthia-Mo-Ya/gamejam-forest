import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from './sim.js';
import {collisionMap} from './collision.js';
import {showroom} from './fleet.js';
import {riverX} from './travel.js';
import {elevation} from './mountain.js';
import {railLayout} from './routes.js';
import {millSite} from './town-collision.js';

const layout=await loadValleyLayout();

function setup(){
  const sim=createSim(layout),s=sim.state;
  return {s,sim,field:collisionMap(layout,s.trees,s)};
}

test('硬物挡路，树砍倒后树桩仍有碰撞，门洞保持开放',()=>{
  const {s,field}=setup();
  const objects=[[10,95],[46,42],[67,92],[28,104.5],[39,84],[70,11.1]];
  for(const p of objects)assert.ok(!field.canStand(...p),String(p));
  const [[a,b]]=railLayout(layout).rails;
  assert.ok(!field.canStand((a[0]+b[0])*.5,(a[1]+b[1])*.5),'guardrail');
  const tree=s.trees.find(t=>t.grove);
  assert.ok(!field.canStand(tree.x,tree.y));
  tree.cut=true;
  assert.ok(!field.canStand(tree.x,tree.y));
  for(const id of ['H','L','V','Y','Z','I','D']){
    const {x,y}=layout.nodes[id];
    assert.ok(field.canStand(x,y),id);
  }
});

test('展车在车行门口的平地上有碰撞，门洞和双向盘山路保持畅通',()=>{
  const {s,field}=setup();
  const displays=showroom(layout),door=layout.nodes.V,road=layout.nodes['2'];
  const buildings={...layout.buildings_minxy_maxxy};
  delete buildings.garage;
  const empty=collisionMap({...layout,buildings_minxy_maxxy:buildings},s.trees,s);
  assert.equal(displays.length,5);
  const edge=road.x+layout.edges['23'].width/2;
  for(const {id,x,y,yaw,offset,length,width} of displays){
    const c=Math.cos(yaw),v=Math.sin(yaw),cx=x+offset*c,cy=y+offset*v;
    assert.equal(field.canStand(cx,cy),false,'展车 '+id);
    assert.ok(empty.canStand(cx,cy),'无车行时不生成展车 '+id);
    for(const a of [-length/2,length/2])for(const b of [-width/2,width/2]){
      const px=cx+a*c-b*v,py=cy+a*v+b*c;
      assert.ok(px>edge,'展车不占车道 '+id);
      assert.equal(elevation(px,py),elevation(door.x,door.y),'展车四角同高 '+id);
      assert.ok(empty.canStand(px,py),'展车四角在空地 '+id);
      assert.equal(field.canStand(px,py),false,'展车车尾和前端碰撞 '+id);
    }
  }
  Object.assign(s,{x:road.x,y:road.y});
  field.walk(s,door.x-road.x+2,0);
  assert.ok(s.x>door.x+1.99);
  s.ride=6;
  // The R18 bend begins at y=119. Include the entire trailer in the
  // straight section when starting northbound in the outer lane.
  const mid=road.y-8;
  for(const x of [road.x-4.5,road.x,road.x+4.5]){
    for(const sign of [-1,1]){
      Object.assign(s.truck,{x,y:mid-sign*18,yaw:sign*Math.PI/2,bend:0});
      assert.ok(field.drive(36,0),'长车双向通过 '+[x,sign]);
    }
  }
});

test('熊洞可以从南侧进入，后壁挡住玩家，原路能退出',()=>{
  const {s,field}=setup();
  Object.assign(s,{x:70,y:25});
  field.walk(s,20,-Math.PI/2);
  assert.ok(s.y>12.5&&s.y<13.2);
  assert.ok(field.canStand(s.x,s.y));
  field.walk(s,12,Math.PI/2);
  assert.ok(s.y>24);
});

test('斜向贴栏能滑动，长步长不会穿过栏杆和车身',()=>{
  const {s,field}=setup();
  Object.assign(s,{x:12,y:92});
  field.walk(s,8,3*Math.PI/4);
  assert.ok(s.x>10.4&&s.x<10.6&&s.y>97);
  Object.assign(s,{x:39,y:80});
  field.walk(s,12,Math.PI/2);
  assert.ok(s.y>82.6&&s.y<82.8);
  Object.assign(s.truck,{x:13,y:87,yaw:Math.PI});
  assert.ok(field.canDrive(13,87,Math.PI));
  assert.equal(field.drive(20,0),false);
  assert.ok(s.truck.x>12.3&&s.truck.x<13);
  assert.ok(field.drive(-2,0));
});

test('栅栏另一侧即便有站位，也不能隔着栅栏上下车',()=>{
  const {s,sim,field}=setup();
  Object.assign(s.truck,{x:16,y:82.4,yaw:Math.PI});
  Object.assign(s,{x:16,y:80.1});
  assert.ok(field.canStand(s.x,s.y));
  sim.step(.1,{board:true});
  assert.equal(s.driving,false);
  Object.assign(s,{driving:true,engineAlert:true});
  sim.step(.1);
  sim.step(.1,{board:true});
  assert.equal(s.driving,false);
  assert.ok(s.y>82.4&&field.canStand(s.x,s.y));
});

test('河中主石挡路，两桥、浅滩和天然水道可以往返',()=>{
  const {s,field}=setup();
  assert.equal(layout.stones.length,65);
  for(const b of layout.stones)assert.ok(!field.canStand(b.x,b.y));
  for(const y of [51,72,101]){
    const x=riverX(layout,y)-9;
    Object.assign(s,{x,y});
    field.walk(s,18,0);
    assert.ok(s.x>x+17.99);
    field.walk(s,18,Math.PI);
    assert.ok(Math.abs(s.x-x)<.01);
  }
  for(const [x,y] of [[riverX(layout,51)-10,51],[riverX(layout,101)-10,101]]){
    Object.assign(s.truck,{x,y,yaw:0});
    assert.ok(field.drive(25,0));
    assert.ok(field.drive(-25,0));
  }
});

test('北货桥入口允许载货车带一点转向通过，桥栏仍封住边缘',()=>{
  const {s,field}=setup();
  Object.assign(s.truck,{x:166,y:55.8,yaw:-.15});
  assert.ok(field.drive(31,.12),'bridge mouth has a steering funnel');
  assert.ok(s.truck.x>196&&s.truck.y>51&&s.truck.y<55);
  const {x,y}=layout.nodes.U;
  assert.equal(field.canDrive(x,y+6.8,0),false,'edge rail blocks a truck');
});

test('隔墙不能抓人，持续受阻的熊会放弃追逐',()=>{
  const {s,sim}=setup(),bear=s.bears[0];
  Object.assign(s,{x:13.55,y:95});
  Object.assign(bear,{x:12.31,y:95,visible:true,chasing:true});
  for(let i=0;i<28;i++)sim.step(.1);
  assert.equal(s.x,13.55);
  assert.equal(bear.chasing,false);
});

test('收木场棚阻挡通行，门前圆台可以停车交货',()=>{
  const {field}=setup(),site=millSite(layout),pad=layout.nodes.T;
  assert.ok(!field.canStand(site.x,site.y));
  assert.ok(field.canStand(pad.x,pad.y));
});

test('跳跃能越过树桩，落地会回到安全站位，护栏仍然阻挡',()=>{
  const {s,field}=setup();
  const stump=s.trees[0];
  stump.cut=true;
  // This tree has clear ground on its east and west sides.  Start on the
  // west and cross its low cut stump with a jump-height clearance.
  Object.assign(s,{x:stump.x-1.2,y:stump.y,air:.55});
  field.walk(s,2.4,0);
  assert.ok(s.x>stump.x+.7,'jump clears stump');
  s.air=0;
  field.walk(s,0,0);
  assert.ok(field.canStand(s.x,s.y),'landing is resolved onto legal ground');

  const [[a,b]]=railLayout(layout).rails;
  const mx=(a[0]+b[0])*.5,my=(a[1]+b[1])*.5;
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const nx=-(b[1]-a[1])/length,ny=(b[0]-a[0])/length;
  const side=field.canStand(mx+nx*1.1,my+ny*1.1)?1:-1;
  Object.assign(s,{x:mx+side*nx*1.1,y:my+side*ny*1.1,air:2});
  field.walk(s,2.2,Math.atan2(-side*ny,-side*nx));
  assert.ok(field.canStand(s.x,s.y));
  assert.ok(((s.x-mx)*nx+(s.y-my)*ny)*side>.42,'jump never clears guardrail');
});
