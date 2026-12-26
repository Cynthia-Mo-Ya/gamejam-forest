import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.js';
import {collisionMap} from '../packages/physics/collision.ts';
import {showroom} from '../packages/gameplay/fleet.ts';
import {riverX} from '../packages/gameplay/travel.ts';
import {elevation} from '../packages/gameplay/mountain.ts';
import {railLayout} from '../packages/gameplay/routes.ts';
import {millSite} from '../packages/world/town-collision.ts';

const layout=await loadValleyLayout();

function setup(options){
  const map={...layout,...options};
  const sim=createSim(map),s=sim.state;
  return {s,sim,field:collisionMap(map,s.trees,s)};
}

test('木屋路边停放滑板，步行能靠近，按键前不会自动上板',()=>{
  const {s,sim,field}=setup();
  assert.equal(s.truck,null);
  assert.deepEqual([s.skateboard.x,s.skateboard.y,s.skateboard.yaw],[35,96,.35]);
  assert.ok(field.canStand(35,96));
  assert.equal(field.bedHeight(35,96),0);
  Object.assign(s,{x:32.5,y:96,yaw:0});
  sim.step(.05);
  assert.ok(!s.boardAction&&!s.skating);
  sim.step(.05,{forward:1});
  assert.ok(s.boardAction&&!s.skating);
  sim.step(.05,{board:true});
  assert.ok(!s.driving&&s.skating);
  assert.equal(s.truck,null);
});

test('滑板近在两米内，隔着木屋栅栏仍不能上板',()=>{
  const {s,sim,field}=setup();
  Object.assign(s.skateboard,{x:20,y:82});
  Object.assign(s,{x:20,y:80});
  assert.ok(field.canStand(20,80)&&field.canStand(20,82));
  sim.step(.05,{board:true});
  assert.ok(!s.skating&&!s.boardAction);
  assert.deepEqual([s.x,s.y],[20,80]);
});

test('硬物挡路，留下的低树桩可跳过，门洞保持开放',()=>{
  const {s,field}=setup({loanTruck:true});
  const objects=[[10,95],[46,42],[67,92],[28,104.5],[39,84],[70,11.1]];
  for(const p of objects)assert.ok(!field.canStand(...p),String(p));
  const [[a,b]]=railLayout(layout).rails;
  assert.ok(!field.canStand((a[0]+b[0])*.5,(a[1]+b[1])*.5),'guardrail');
  const tree=s.trees.find(t=>t.grove);
  assert.ok(!field.canStand(tree.x,tree.y));
  tree.cut=true;
  assert.ok(!field.canStand(tree.x,tree.y));
  s.air=.5;assert.ok(field.canStand(tree.x,tree.y));s.air=0;
  for(const id of ['H','L','V','Y','Z','I','D']){
    const {x,y}=layout.nodes[id];
    assert.ok(field.canStand(x,y),id);
  }
});

test('展车在车行棚内的平地上有碰撞，入口和双向盘山路保持畅通',()=>{
  const {s,field}=setup({loanTruck:true});
  const displays=showroom(layout),door=layout.nodes.V,road=layout.nodes['2'];
  const buildings={...layout.buildings_minxy_maxxy};
  delete buildings.garage;
  const empty=collisionMap({...layout,buildings_minxy_maxxy:buildings},s.trees,s);
  assert.equal(displays.length,4);
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy.garage;
  assert.ok(field.canStand(door.x-2.25,door.y-2.08),'原滑板展台位置可以通行');
  const edge=road.x+layout.edges['23'].width/2;
  for(const {id,x,y,yaw,offset,length,width} of displays){
    const c=Math.cos(yaw),v=Math.sin(yaw),cx=x+offset*c,cy=y+offset*v;
    assert.equal(field.canStand(cx,cy),false,'展车 '+id);
    assert.ok(empty.canStand(cx,cy),'无车行时不生成展车 '+id);
    for(const a of [-length/2,length/2])for(const b of [-width/2,width/2]){
      const px=cx+a*c-b*v,py=cy+a*v+b*c;
      assert.ok(px>x0+.8&&px<x1-.2&&py>y0+.2&&py<y1-.2,'展车不越棚边 '+id);
      assert.ok(px>edge,'展车不占车道 '+id);
      assert.equal(elevation(px,py),elevation(door.x,door.y),'展车四角同高 '+id);
      assert.ok(empty.canStand(px,py),'展车四角在空地 '+id);
      assert.equal(field.canStand(px,py),false,'展车车尾和前端碰撞 '+id);
    }
  }
  // Door and the first 3 m of the showroom stay clear for entry / turning.
  for(const y of [door.y-1,door.y,door.y+1])for(let dx=0;dx<=3;dx+=.25){
    assert.ok(field.canStand(x0+dx,y),'车行西侧入口 '+[dx,y]);
  }
  Object.assign(s,{x:road.x,y:road.y});
  field.walk(s,door.x-road.x+2,0);
  assert.ok(s.x>door.x+1.99);
  s.truck.ride=6;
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
  const {s,field}=setup({loanTruck:true});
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
  const {s,sim,field}=setup({loanTruck:true});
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

test('河中主石挡路，北石桥和倒树桥可以往返',()=>{
  const {s,field}=setup({loanTruck:true});
  assert.ok(layout.stones.length>20,'桥区清石后仍保留河中主石');
  for(const b of layout.stones)assert.ok(!field.canStand(b.x,b.y));
  s.treeBridge.phase='open';
  for(const {y} of [layout.nodes.U,layout.nodes.M]){
    const x=riverX(layout,y)-9;
    Object.assign(s,{x,y});
    field.walk(s,18,0);
    assert.ok(s.x>x+17.99);
    field.walk(s,18,Math.PI);
    assert.ok(Math.abs(s.x-x)<.01);
  }
  for(const {y} of [layout.nodes.U,layout.nodes.M]){
    const x=riverX(layout,y)-10;
    Object.assign(s.truck,{x,y,yaw:0});
    assert.ok(field.drive(25,0));
    assert.ok(field.drive(-25,0));
  }
});

test('北货桥入口允许载货车带一点转向通过，桥栏仍封住边缘',()=>{
  const {s,field}=setup({loanTruck:true});
  const {x,y}=layout.nodes.U;
  Object.assign(s.truck,{x:x-28,y:y+4.8,yaw:-.15});
  assert.ok(field.drive(31,.12),'bridge mouth has a steering funnel');
  assert.ok(s.truck.x>x+2&&s.truck.y>y&&s.truck.y<y+4);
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

test('跳跃能越过树桩，落地会回到安全站位',()=>{
  const {s,field}=setup();
  const stump=s.trees[0];
  stump.cut=true;
  // This tree has clear ground on its east and west sides.  Start on the
  // west and cross the stump with a jump-height clearance.
  Object.assign(s,{x:stump.x-1.2,y:stump.y,air:.55});
  field.walk(s,2.4,0);
  assert.ok(s.x>stump.x+.7,'jump clears gap');
  s.air=0;
  field.walk(s,0,0);
  assert.ok(field.canStand(s.x,s.y),'landing is resolved onto legal ground');

});

function crossLowBarrier(field,s,{x,y,nx,ny,air=1.85,span=2.7,label}){
  const side=field.canStand(x+nx*1.25,y+ny*1.25)?1:-1;
  Object.assign(s,{x:x+side*nx*1.25,y:y+side*ny*1.25,air});
  field.walk(s,span,Math.atan2(-side*ny,-side*nx));
  assert.ok(((s.x-x)*nx+(s.y-y)*ny)*side<-.42,label+' can be cleared in the air');
  s.air=0;field.walk(s,0,0);
  assert.ok(field.canStand(s.x,s.y),label+' landing recovers to clear ground');
}

test('真实木屋栅栏、盘山护栏与北石桥栏可以跳越，车辆仍被护栏拦住',()=>{
  const {s,field}=setup({loanTruck:true});
  // Wood fence, map coordinate (20,81). This midpoint is deliberately away
  // from the actual 1.57m fence posts.
  crossLowBarrier(field,s,{x:20,y:81,nx:0,ny:1,air:1.22,label:'木屋栅栏'});

  // The mountain road uses the rendered railLayout segments directly.
  const [[a,b]]=railLayout(layout).rails;
  const mx=(a[0]+b[0])*.5,my=(a[1]+b[1])*.5;
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  // 1.68m mirrors the carried-log jump apex after the new movement tuning.
  crossLowBarrier(field,s,{x:mx,y:my,nx:-(b[1]-a[1])/length,ny:(b[0]-a[0])/length,air:1.68,label:'盘山护栏'});
  Object.assign(s.truck,{x:mx,y:my,yaw:Math.atan2(b[1]-a[1],b[0]-a[0])});
  assert.equal(field.canDrive(mx,my,s.truck.yaw),false,'护栏继续阻挡车辆');

  // The three vehicle decks share their actual bridge edge positions.
  crossLowBarrier(field,s,{x:layout.nodes.U.x,y:layout.nodes.U.y+7+.39,nx:0,ny:1,air:1.18,span:3.2,label:'北货桥栏'});
});

test('高墙仍不能跳过，桥端落点不会把玩家卡住',()=>{
  const {s,field}=setup();
  // Cabin west wall at x=13 has no door opening. Even a peak-height jump
  // must slide along it instead of entering the room through the wall.
  Object.assign(s,{x:11.45,y:92,air:2.2});
  field.walk(s,3.4,0);
  assert.ok(s.x<12.52,'木屋高墙仍阻挡跳跃');
  s.air=0;field.walk(s,0,0);
  assert.ok(field.canStand(s.x,s.y),'高墙前落地不被卡住');

  // Bridge mouths now use low, steerable anchors rather than the old tall
  // suspension post. A jump may cross it, but its landing remains legal.
  Object.assign(s,{x:layout.nodes.U.x-11.25,y:layout.nodes.U.y+7.39,air:2.2});
  field.walk(s,2.4,0);
  s.air=0;field.walk(s,0,0);
  assert.ok(field.canStand(s.x,s.y),'桥端落地不被卡住');
});

test('同图两局共用固定墙体，树桩、车斗和倒树桥各自独立',async()=>{
  const {gameLayout}=await import('../packages/world/game-layout.ts');
  const {startState}=await import('../packages/simulation/start-state.ts');
  const source=gameLayout(layout);
  function fresh(){
    const {layout:map,state}=startState(source);
    return {state,field:collisionMap(map,state.trees,state,source)};
  }
  const a=fresh(),b=fresh();
  const wall=({field})=>field.obstacles(10,81).find(s=>s.label==='Home_Fences');
  assert.ok(wall(a));
  assert.equal(wall(a),wall(b));
  const tree=({field,state})=>{
    const target=state.trees[0];
    return field.obstacles(target.x,target.y).find(s=>s.tree===target).tree;
  };
  tree(a).cut=true;
  assert.equal(tree(b).cut,false);
  const stand=({field,state})=>{
    const semi=state.displayBeds[6];
    return field.obstacles(semi.x,semi.y).find(s=>s.displayId===6).stand;
  };
  assert.equal(stand(a),a.state.displayBeds[6]);
  stand(a).tailgate=1;
  assert.equal(stand(b).tailgate,0);
  a.state.treeBridge.phase='open';
  assert.equal(b.state.treeBridge.phase,'standing');
  const {x,y}=source.nodes.M;
  assert.equal(a.field.bearBlocked(x,y),false);
  assert.equal(b.field.bearBlocked(x,y),true);
  const c=fresh();
  assert.equal(wall(c),wall(a));
  assert.equal(tree(c).cut,false);
  assert.equal(stand(c).tailgate,0);
  const t=c.state.trees[0];
  assert.equal(c.field.obstacles(t.x,t.y).filter(s=>s.tree?.index===0).length,1);
});
