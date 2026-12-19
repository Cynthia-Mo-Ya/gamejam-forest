import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import { createSim } from "./sim.js";

const layout=await loadValleyLayout();
const turnTo = (from, x, y) => {
  const wanted = Math.atan2(y - from.y, x - from.x);
  return Math.atan2(Math.sin(wanted - from.yaw), Math.cos(wanted - from.yaw));
};

function walk(sim, x, y, note) {
  let still = 0;
  for (let i = 0; i < 900; i++) {
    const before = { x: sim.state.x, y: sim.state.y };
    const distance = Math.hypot(x - before.x, y - before.y);
    if (distance < 1.65) return;
    sim.step(.1, { forward: 1, turn: turnTo(sim.state, x, y) });
    const moved = Math.hypot(sim.state.x - before.x, sim.state.y - before.y);
    still = moved < .01 ? still + 1 : 0;
    if (still > 12) {
      // A small legal sidestep simulates sliding along a trunk or bank.
      sim.step(.1, { right: i % 2 ? 1 : -1, turn: turnTo(sim.state, x, y) });
      still = 0;
    }
  }
  assert.fail(`${note} 被碰撞阻断，当前位置 ${sim.state.x.toFixed(2)},${sim.state.y.toFixed(2)}`);
}

function press(sim,key) {
  sim.step(.1, {});
  sim.step(.1, { [key]: true });
  if(key==="strike")for(let i=0;i<5;i++)sim.step(.1);
  sim.step(.1, {});
}

function drive(sim, x, y, note) {
  let still = 0;
  for (let i = 0; i < 1400; i++) {
    const vehicle = sim.state.truck;
    const distance = Math.hypot(x - vehicle.x, y - vehicle.y);
    if (distance < 2.3) return;
    const before = { x: vehicle.x, y: vehicle.y };
    // Slow down on the bumps and at the lip of the ford so unsecured logs stay in the bed.
    const forward = (x>=65&&x<120||x>=171&&x<=201) ? .38 : .90;
    sim.step(.1, { forward, turn: turnTo(vehicle, x, y)/.7 });
    const moved = Math.hypot(vehicle.x - before.x, vehicle.y - before.y);
    still = moved < .01 ? still + 1 : 0;
    if (still > 16) assert.fail(`${note} 车辆被碰撞阻断，当前位置 ${vehicle.x.toFixed(2)},${vehicle.y.toFixed(2)}`);
  }
  assert.fail(`${note} 未在限时内抵达，当前位置 ${sim.state.truck.x.toFixed(2)},${sim.state.truck.y.toFixed(2)}`);
}

test("从木屋砍白桦，经南浅滩和盘山公路送到山腰收木场", () => {
  const sim = createSim(layout);
  assert.deepEqual([sim.state.x, sim.state.y], [18, 97]);
  // 东门出院、林缘，再到指定可伐白桦的西侧。
  for (const point of [[27,95], [34,91], [38,85], [42,82], [38.8,75.46]]) walk(sim, ...point, "徒步去白桦");
  const s=sim.state,wait=n=>{for(let i=0;i<n;i++)sim.step(.05)};
  for(let i=0;i<50;i++){
    if(i===25)wait(62);
    press(sim,"strike");
  }
  assert.equal(s.carrying,null);
  wait(48);
  const log=s.drops[0];
  walk(sim,log.x,log.y,"走到地面原木旁");
  press(sim,"wood");
  assert.equal(s.carrying,log);
  // Approach from the north, lift above the rail and turn the log parallel to the bed.
  sim.step(.1,{pitch:.5});
  walk(sim,38.38,81,"带木返回小卡车");
  sim.step(.1,{turn:Math.PI/2-s.yaw});
  for(let i=0;i<35;i++){
    sim.step(.05,{right:Math.max(-1,Math.min(1,(s.x-38.38)/.19)),forward:Math.max(-1,Math.min(1,(82.05-s.y)/.19))});
  }
  wait(18);
  let delta=-Math.atan2(log.axis.z,log.axis.x);
  while(Math.abs(delta)>.001){
    const twist=Math.max(-1,Math.min(1,delta/(.05*1.65)));
    sim.step(.05,{twist});delta-=twist*.05*1.65;
  }
  wait(23);
  press(sim,"wood");wait(23);
  assert.equal(s.cargo[0],log,"木料应落到车斗底板上");
  press(sim,"board"); assert.equal(sim.state.driving, true, "按 V 应上车");
  // 严格沿南路、浅滩和车场口，避免中吊桥这个徒步通道。
  for (const point of [[50,100], ...["WJ","JS","SF","FT"].flatMap(k=>layout.edges[k].path)]) drive(sim, ...point, "南路送货");
  assert.equal(sim.state.cargo.length, 1, `运输途中掉货 ${JSON.stringify(sim.state.drops)}`);
  // 停到收木场后交整车货。先将车速磨到可下车，再用 B 结算。
  for (let i = 0; i < 50; i++) sim.step(.1, { forward: 0 });
  press(sim,"trade");
  assert.equal(sim.state.cargo.length, 0, "收木场应清空车货");
  assert.ok(sim.state.coins > 0 && sim.state.tickets === 1, `整车交货失败 ${JSON.stringify({coins:sim.state.coins,tickets:sim.state.tickets,cargo:sim.state.cargo.length,chase:sim.state.chase,truck:sim.state.truck})}`);
});

test("只追撞窝一方，攻击者离开后蜂群复位", () => {
  const sim=createSim(layout),s=sim.state;
  const nest=s.bees.find(b=>b.index===19);
  const home=s.trees[nest.index];
  assert.ok(Math.abs(Math.hypot(nest.x-home.x,nest.y-home.y)-1.5)<.01);
  s.x=nest.x; s.y=nest.y+1.8;
  sim.step(.1);
  assert.equal(nest.active,false);
  sim.step(.05,{strike:true});
  assert.equal(nest.active,true);
  assert.equal(nest.swarm.targetId,'player');
  s.x=20; s.y=95;
  sim.step(.1);
  assert.equal(nest.active,false);
  assert.deepEqual([nest.x,nest.y,0],nest.home);
  for(let i=0;i<42;i++)sim.step(.1);
  s.x=nest.x; s.y=nest.y+2;
  const bear=s.bears[0];
  Object.assign(bear,{x:nest.x,y:nest.y,visible:true,chasing:true});
  sim.step(.01);
  assert.ok(bear.stun>0);
  assert.equal(bear.chasing,false);
  assert.equal(s.hp,3);
});

test("回旋同时击退近身的两只熊，基础弹开只影响一只",()=>{
  for(const jeans of [1,3]){
    const sim=createSim(layout),s=sim.state;
    s.jeans=jeans; s.x=84; s.y=70;
    for(let i=0;i<2;i++)Object.assign(s.bears[i],{x:s.x+(i===0?2:-2.5),y:s.y,visible:true,chasing:true});
    sim.step(.01,{attack:true});
    assert.equal(s.bears.filter(b=>b.stun>0).length,jeans===1?1:2);
    if(jeans===3)assert.ok(s.bears[1].x<s.x-2.5);
  }
});

test("六栋建筑从正门步行进出，墙体阻挡，室内仍可打开对应商店",()=>{
  for(const [id,dx,dy] of [['H',-1,0],['L',1,0],['Y',0,1],['I',1,0],['V',1,0],['Z',1,0]]){
    const {x,y}=layout.nodes[id],sim=createSim(layout),s=sim.state;
    const place=offset=>Object.assign(s,{x:x-2*dx+offset*dy,y:y-2*dy-offset*dx,yaw:Math.atan2(dy,dx)});
    const advance=(count,forward=1)=>{while(count--)sim.step(.1,{forward})};
    const distance=()=>(s.x-x)*dx+(s.y-y)*dy;
    place(0);advance(20);
    assert.ok(distance()>7,id+' 进门');
    if(id!=='H'){press(sim,"trade");assert.equal(s.shop,id);s.shop=''}
    advance(20,-1);
    assert.ok(distance()<-1,id+' 出门');
    place(2.5);advance(14);
    assert.ok(distance()<0,id+' 墙体不透人');
    place(0);Object.assign(s.truck,{x:s.x,y:s.y,yaw:s.yaw});
    s.driving=s.engineAlert=true;advance(14);
    assert.ok(distance()<0,id+' 车辆禁入');
  }
});

test("实际河流沿不同河段双向涉水，携带木材不丢失",()=>{
  // Leave clearance around the river boulders at y=60 and y=83.4.
  for(const [x,y] of [[198,30],[191,62],[185,82],[185,101]]){
    const sim=createSim(layout),s=sim.state;
    const log={kind:'maple',integrity:100,basePrice:18};
    Object.assign(s,{x:x-8,y,yaw:0,carrying:log});
    for(const direction of [1,-1]){
      let wet=false;
      for(let i=0;i<90&&direction*(s.x-x)<7.7;i++){
        sim.step(.1,{forward:direction});
        if(s.wading>0)wet=true;
      }
      assert.ok(wet&&s.wading===0&&direction*(s.x-x)>7.6,`水道 ${y} / ${direction}`);
      assert.equal(s.carrying,log);
    }
  }
});
