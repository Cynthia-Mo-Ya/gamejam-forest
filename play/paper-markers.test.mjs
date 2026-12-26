import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {board,fleet} from '../packages/gameplay/fleet.ts';
import {paperProjection} from './render/map/paper-art.ts';
import {paperMarkers,trackMarkers} from './render/map/paper-markers.ts';
import {createSim} from '../packages/simulation/sim.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const project=paperProjection(layout);
const markers=s=>paperMarkers(layout,s,project);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const exact=(pin,world)=>assert.deepEqual({x:pin.x,y:pin.y},project(world.x,world.y));

test('散落原木在纸图保留位置，扛起或装车后不重复画',()=>{
  const s=createSim(layout).state;
  const loose={x:80,y:70},thrown={x:91,y:61},held={x:62,y:88,carrierId:'队友'};
  s.drops.push(loose,thrown,held);
  const {logs}=markers(s);
  assert.deepEqual(logs.map(marker=>marker.log),[loose,thrown]);
  exact(logs[0],loose);exact(logs[1],thrown);
  loose.x+=11;loose.y-=7;
  exact(markers(s).logs[0],loose);
  loose.x=layout.width+20;loose.y=-20;
  exact(markers(s).logs[0],{x:layout.width,y:0});
});

test('纸图按人物而非环视镜头的朝向落笔，踩板时只显示人物指针',()=>{
  const {state:s}=createSim(layout);
  const start=markers(s);
  exact(start.player,s);
  assert.deepEqual(start.vehicles.map(v=>v.id),[board.id]);
  exact(start.vehicles[0],s.skateboard);
  Object.assign(s,{...layout.nodes.N,yaw:Math.PI/2,viewYaw:Math.PI});
  assert.equal(markers(s).player.heading,Math.PI/2);
  exact(markers(s).vehicles[0],s.skateboard);
  Object.assign(s,{skating:true,carve:-Math.PI/2});
  const mounted=markers(s);
  exact(mounted.player,s);
  assert.deepEqual(mounted.vehicles,[]);
  assert.equal(mounted.player.heading,0);
});

test('已解锁的展车不会多画，换车、缆车归站后按实际停车位置更新',()=>{
  const {state:s,step}=createSim({...layout,fullProgress:true});
  for(const ride of fleet){
    Object.assign(s.truck,layout.nodes.O,{ride:ride.id});
    const {vehicles}=markers(s);
    assert.deepEqual(vehicles.map(v=>v.id),[board.id,ride.id]);
    exact(vehicles[1],s.truck);
    const driving=markers({...s,driving:true});
    assert.deepEqual(driving.vehicles.map(v=>v.id),[board.id]);
    exact(driving.vehicles[0],s.skateboard);
  }
  Object.assign(s,layout.nodes.O,{driving:true});
  exact(markers(s).player,s);
  assert.deepEqual(markers(s).vehicles.map(v=>v.id),[board.id]);
  step(.05,{cable:true});
  assert.ok(s.rideHome);
  for(let i=0;i<120&&s.rideHome;i++)step(.1);
  assert.ok(!s.rideHome);
  const {player,vehicles}=markers(s);
  exact(player,s);exact(vehicles[0],s.skateboard);exact(vehicles[1],s.truck);
  assert.deepEqual(markers(createSim({...layout,loanTruck:true}).state).vehicles.map(v=>v.id),[5]);
});

test('同点停车和边角停车时错开图标，定位点保持原位',()=>{
  for(const x of [0,layout.width/2,layout.width])for(const y of [0,layout.height/2,layout.height]){
    const s={x,y,yaw:0,skateboard:{x,y},truck:{x,y,ride:5}};
    const {player,vehicles:[a,b]}=markers(s);
    for(const pin of [a,b]){
      exact(pin,s);
      assert.ok(distance(pin.badge,player)>84);
      assert.ok(pin.badge.x>=project(0,0).x&&pin.badge.x<=project(layout.width,0).x);
      assert.ok(pin.badge.y>=project(0,0).y&&pin.badge.y<=project(0,layout.height).y);
    }
    assert.ok(distance(a.badge,b.badge)>80);
  }
});

test('木屋前的滑板标记避让缆车站，连线仍指向板面',()=>{
  const s=createSim(layout).state;
  const station={...project(...layout.cable.to),rx:26,ry:25};
  const {vehicles:[pin]}=paperMarkers(layout,s,project,[station]);
  exact(pin,s.skateboard);
  assert.ok(distance(pin.badge,station)>64);
});

test('原手绘图上的木屋、缆车、两座桥和盘山店门各自对准地标',()=>{
  const {nodes,cable}=layout;
  for(const [point,u,v] of [
    [nodes.H,132,546],[{x:cable.to[0],y:cable.to[1]},179,515],
    [nodes.U,746,350],[nodes.M,686,508],[nodes.T,1050,501],
    [nodes.L,1255,398],[nodes.V,1292,478],[nodes.Y,1310,630],[nodes.I,1392,514],[nodes.Z,1437,434],
  ]){
    assert.ok(distance(project(point.x,point.y),{x:u,y:v})<1,point.name);
  }
  // The nonuniform sketch must not reverse directions between control points.
  for(let x=0;x<layout.width;x+=2)for(let y=0;y<layout.height;y+=2){
    const a=project(x,y),b=project(x+1,y),c=project(x,y+1);
    assert.ok(b.x>a.x&&(b.x-a.x)*(c.y-a.y)>(b.y-a.y)*(c.x-a.x));
  }
});

test('滑行时隐藏脚下的滑板，停在别处的车仍可见，下板按最后的落点恢复标记',()=>{
  const {state:s,step}=createSim({...layout,fullProgress:true,bears:[]});
  Object.assign(s,{x:s.skateboard.x,y:s.skateboard.y,yaw:0});
  step(.05,{board:true});
  for(let i=0;i<18;i++){
    step(.05,{map:i===0,forward:1});
    const {player,vehicles}=markers(s);
    assert.ok(s.skating&&s.mapOpen);
    exact(player,s.skateboard);
    assert.deepEqual(vehicles.map(v=>v.id),[s.truck.ride]);
    exact(vehicles[0],s.truck);
  }
  step(.05,{map:true});
  step(.05,{board:true});
  assert.ok(!s.skating);
  const parked={...s.skateboard};
  for(let i=0;i<8;i++)step(.05,{map:i===0,forward:1});
  const {vehicles}=markers(s);
  assert.deepEqual(vehicles.map(v=>v.id),[board.id,s.truck.ride]);
  exact(vehicles[0],parked);exact(vehicles[1],s.truck);
});

test('西岸两路在原画同一个路口交叉，四个方向和两座桥都对准笔迹',()=>{
  const path=id=>layout.edges[id].path.map(coords=>project(...coords));
  for(const [route,points] of [
    [path('N0').reverse(),[[520,477],[493,453],[478,444]]],
    [path('Q0').reverse(),[[519,491],[487,500],[454,507]]],
    [path('0U'),[[549,478],[576,461],[655,428],[681,424],[746,350]]],
    [[...path('0X'),...path('XM')],[[539,495],[571,507],[593,527],[686,508]]],
  ]){
    assert.ok(distance(route[0],{x:532,y:487})<.01);
    for(const [x,y] of points)assert.ok(route.some(p=>distance(p,{x,y})<6),x+','+y);
  }
});

test('原地转向只更新箭头，停车、载具更换、拿起和挪动原木都会刷新投影',()=>{
  let calls=0;
  const read=trackMarkers(layout,(x,y)=>{calls++;return project(x,y)});
  const log={x:48,y:52};
  const s={x:13,y:94,yaw:0,drops:[log],skateboard:{x:24,y:97},truck:{x:62,y:55,ride:5}};
  const first=read(s),initial=calls;
  for(let i=0;i<180;i++){
    s.yaw=i*.03;
    assert.equal(read(s).player.heading,s.yaw);
  }
  assert.equal(calls,initial);
  assert.equal(read(s).vehicles,first.vehicles);
  const changed=mutate=>{
    const before=calls;
    mutate();
    assert.deepEqual(read(s),markers(s));
    assert.ok(calls>before);
  };
  changed(()=>{s.truck.ride=6});
  changed(()=>{s.driving=true});
  changed(()=>{s.skateboard.y--});
  changed(()=>{s.skating=true});
  changed(()=>{log.x+=15});
  changed(()=>{log.carrierId='小林'});
  changed(()=>{log.carrierId=null});
  changed(()=>{s.drops[0]={...log}});
  changed(()=>{s.x-=.5});
  changed(()=>{s.drops.length=0});
});
