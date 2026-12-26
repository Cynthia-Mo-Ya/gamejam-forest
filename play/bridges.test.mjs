import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {crossings,distances,onBridge,surface,waterDepth} from '../packages/gameplay/travel.ts';
import {freight} from '../packages/gameplay/routes.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {collisionMap} from '../packages/physics/collision.ts';
import {preload} from './test-cargo.mjs';

const layout=await loadValleyLayout();
const {U,M}=crossings(layout);
function trip(ride=5,x=147,y=72,yaw=0){
  const events=[],sim=createSim({...layout,loanTruck:true,bears:[]},e=>events.push(e));
  const s=sim.state;
  Object.assign(s,{driving:true,x,y,yaw});
  Object.assign(s.truck,{ride,x,y,yaw,speed:0});
  const field=collisionMap(sim.layout,s.trees,s);
  return {sim,s,events,field,map:sim.layout};
}

function besideTrunk(side,offset){
  const sim=createSim({...layout,bears:[]}),s=sim.state;
  Object.assign(s.treeBridge,{phase:'open',progress:1,age:4});
  Object.assign(s,{x:M.x,y:M.y+side*(M.halfWidth+offset),yaw:-side*Math.PI/2});
  return sim;
}

test('从水中走、跑或闪避撞上树干侧面会停下，斜走仍可沿树干移动',()=>{
  for(const side of [-1,1]){
    const sim=besideTrunk(side,2),s=sim.state;
    for(let i=0;i<40;i++){
      sim.step(.05,{forward:1,run:i>=15,dodge:i===24,right:i>=32?1:0});
      assert.ok(s.wading>.8&&!s.air&&side*(s.y-M.y)>M.halfWidth,'不能从河床直接踏上桥面');
    }
    assert.ok(Math.abs(s.x-M.x)>1,'碰到桥侧还能沿岸移动');
    assert.ok(Math.abs(s.y-M.y)<M.halfWidth+1.2,'可以走近树皮');
  }
});

test('在桥面外沿的树皮上停步不会沉进树干，可以原路走回桥面',()=>{
  const sim=besideTrunk(1,-.1),s=sim.state;
  for(let i=0;i<24;i++)sim.step(.05,{forward:i<2?-1:0,mouseLook:true});
  assert.ok(s.y>M.y+M.halfWidth&&!s.wading);
  assert.ok(sim.ground(s.x,s.y)+s.air>.25);
  for(let i=0;i<10;i++)sim.step(.05,{forward:1,mouseLook:true});
  assert.ok(onBridge(s.x,s.y,sim.layout)&&!s.air&&!s.onRock);
});

test('跳上树干和从侧面走下时脚底高度连续，不会叠加桥高或瞬间沉到河床',()=>{
  for(const fps of [20,60,120]){
    const sim=besideTrunk(1,1.45),s=sim.state;
    const height=()=>sim.ground(s.x,s.y)+s.air;
    for(const direction of [1,-1]){
      for(let i=0;i<fps*1.5;i++){
        const before=height();
        sim.step(1/fps,{forward:i<fps*.8?direction:0,jump:direction===1&&i===0});
        assert.ok(Math.abs(height()-before)<11/fps,'高度突变 '+fps+' fps @ '+i);
      }
      assert.equal(s.air,0);
      assert.equal(onBridge(s.x,s.y,sim.layout),direction===1);
      assert.equal(s.wading>0,direction===-1);
    }
  }
});

test('北石桥常开且与倒树桥相距四十米以上，旧桥位恢复水面且没有隐形车道',()=>{
  const {map,field}=trip();
  assert.deepEqual(Object.keys(crossings(map)),['U','M']);
  assert.equal(U.halfWidth*2,14);
  assert.equal(M.halfWidth*2,5.6);
  assert.ok(M.y-U.y>=40);
  assert.equal(map.nodes.S,undefined);
  assert.ok(!map.edges.JS&&!map.edges.SF&&map.edges.JX&&map.edges.XM);
  assert.ok(onBridge(U.x,U.y,map)&&field.canDrive(U.x,U.y,0));
  for(const [x,y] of [[194,51],[185,101]]){
    assert.ok(!onBridge(x,y,map)&&waterDepth(map,x,y)>.8);
    assert.ok(!field.canDrive(x,y,0)&&field.bearBlocked(x,y));
  }
});

test('西岸两条斜路穿过同一片路面，步行和长车都能直穿十字路口',()=>{
  const {field,map}=trip(6);
  const {x,y}=map.nodes[0],road=distances(map);
  for(const [enter,exit] of [['N0','0X'],['Q0','0U']]){
    const a=map.edges[enter].path,b=map.edges[exit].path;
    assert.deepEqual(a.at(-1),[x,y]);
    assert.deepEqual(b[0],[x,y]);
    const yaw=Math.atan2(b[1][1]-a.at(-2)[1],b[1][0]-a.at(-2)[0]);
    for(let d=-9;d<=9;d+=.5){
      const u=x+d*Math.cos(yaw),v=y+d*Math.sin(yaw);
      assert.ok(road(u,v)[0]<-4&&field.canStand(u,v),enter+' → '+exit+' 路面断开');
      assert.ok(field.canDrive(u,v,yaw)&&field.canDrive(u,v,yaw+Math.PI),enter+' → '+exit+' 车道受阻');
    }
  }
});

test('北线两岸的弯道都算进镇方向，四款载具载木过桥汇入山路时不触发倒树',()=>{
  const {N,F}=layout.nodes,roads=freight(layout);
  for(const key of ['N0','0U','UF']){
    const {path}=layout.edges[key];
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i],[u,v]=path[i-1];
      assert.ok(roads.towardTown({x,y},x-u,y-v)>0,key+' '+x+','+y);
    }
  }
  for(const ride of [3,4,5,6]){
    const {sim,s,map,events}=trip(ride,N.x,N.y);
    const log=preload(sim,map,ride===3?{x:-.45,z:.56,radius:.24}:{x:ride===4?-1.5:-.7});
    for(let i=0;i<480&&s.x<F.x+4;i++){
      const p=roads.guide(s),angle=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
      const right=Math.max(-1,Math.min(1,Math.atan2(Math.sin(angle),Math.cos(angle))*4));
      // Carry a log on one scooter rack at cruising speed. The approach
      // should not bounce it free at the point where the rack is braced.
      sim.step(.05,{forward:ride===3?.85:1,right});
    }
    assert.ok(s.x>=F.x+4&&s.cargo.includes(log)&&!events.includes('impact'),'车型 '+ride);
    assert.equal(s.crossed,'U');
    assert.ok(s.braced);
    assert.equal(s.treeBridge.phase,'standing');
  }
});

for(const east of [false,true])test((east?'东':'西')+'岸首次靠近时巨木落稳才可通过，往返和紧急回家不重播',()=>{
  const {map,sim,s,field,events}=trip(5,east?226:150,72,east?Math.PI:0);
  const other=trip();
  const roads=freight(map);
  assert.equal(s.treeBridge.phase,'standing');
  assert.ok(!field.canStand(M.x-13.15,M.y));
  assert.ok(!roads.crossing(M.y,true));
  assert.ok(!field.canDrive(M.x,M.y,0)&&field.bearBlocked(M.x,M.y));
  assert.ok(!onBridge(M.x,M.y,map)&&surface(map,M.x,M.y)<-.7);
  sim.step(.05);
  for(let i=0;i<30;i++)sim.step(.05);
  assert.equal(s.treeBridge.phase,'falling');
  assert.ok(s.treeBridge.progress>.8&&waterDepth(map,M.x,M.y)>.8);
  assert.ok(!field.canDrive(M.x,M.y,0));
  for(let i=0;i<4;i++)sim.step(.05);
  assert.equal(s.treeBridge.phase,'open');
  assert.ok(roads.crossing(M.y,true)&&field.canDrive(M.x,M.y,0));
  assert.ok(!field.bearBlocked(M.x,M.y)&&field.canStand(M.x-13.15,M.y));
  assert.equal(waterDepth(map,M.x,M.y),0);
  assert.ok(Math.abs(surface(map,M.x,M.y)-.375)<1e-8);
  assert.ok(waterDepth(map,M.x,M.y+3.2)>.8);
  assert.ok(field.drive(58,0)&&field.drive(-58,0));
  sim.step(.05,{reset:true});
  Object.assign(s,{x:166,y:72});
  for(let i=0;i<55;i++)sim.step(.05);
  assert.equal(s.treeBridge.phase,'open');
  assert.deepEqual(events.filter(k=>k.startsWith('trunk')),['trunkSnap','trunkLand']);
  assert.equal(other.s.treeBridge.phase,'standing');
  assert.equal(other.field.canDrive(M.x,M.y,0),false);
});

for(const ride of [3,4,5,6])test('车型 '+ride+' 载木从中路起步，树倒后直接开上树干并回到对岸',()=>{
  const {sim,s,map,events}=trip(ride,136);
  const log=preload(sim,map,ride===3?{x:-.45,z:.56,radius:.24}:{x:ride===4?-1.5:-.7});
  assert.ok(s.cargo.includes(log));
  for(let i=0;i<300&&s.x<207;i++){
    // Counter the slight steering bias of a log on one scooter rack.
    const right=Math.max(-1,Math.min(1,(Math.atan2(M.y-s.y,6)-s.yaw)*4));
    sim.step(.05,{forward:.85,right});
  }
  assert.equal(s.treeBridge.phase,'open');
  assert.equal(s.crossed,'M');
  assert.ok(s.x>206,'车轮不能卡在树根或进水 '+s.x);
  assert.ok(s.cargo.includes(log),'平顺通过后原木仍在车上');
  assert.ok(!events.includes('impact'));
});

test('北石桥保留斜入和倒车，沿北线通过不触发倒树',()=>{
  for(const side of [-1,1]){
    const {field,s,sim}=trip(5,U.x-10,U.y+side*4.7,-side*.16);
    assert.ok(field.drive(22,0)&&s.truck.x>U.x+8);
    sim.step(.05);
    assert.ok(field.drive(-22,0)&&s.truck.x<U.x-8);
    assert.equal(s.treeBridge.phase,'standing');
  }
});

test('中线四款载具从 Q 满油门穿过十字路口，沿导航驶上已落稳的倒树桥',()=>{
  const {Q,0:intersection}=layout.nodes,roads=freight(layout);
  for(const ride of [3,4,5,6]){
    const {sim,s,map,events}=trip(ride,Q.x,Q.y);
    const log=preload(sim,map,ride===3?{x:-.45,z:.56,radius:.24}:{x:ride===4?-1.5:-.7});
    let near=Infinity;
    for(let i=0;i<300&&s.x<M.x+M.halfLength+5;i++){
      const p=roads.guide(s),angle=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
      const right=Math.max(-1,Math.min(1,Math.atan2(Math.sin(angle),Math.cos(angle))*4));
      near=Math.min(near,Math.hypot(s.x-intersection.x,s.y-intersection.y));
      if(s.x<M.x)assert.match(p.label,/倒树桥/,'车型 '+ride);
      sim.step(.05,{forward:1,right});
    }
    assert.ok(near<5,'车辆必须经过交叉口，车型 '+ride);
    assert.equal(s.crossed,'M');
    assert.equal(s.treeBridge.phase,'open');
    assert.ok(s.x>M.x+M.halfLength&&s.cargo.includes(log),'载木抵达对岸，车型 '+ride);
    assert.ok(!events.includes('impact'),'满油门时不应撞上正在倒下的树，车型 '+ride);
  }
});
