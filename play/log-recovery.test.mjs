import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from '../packages/simulation/sim.js';
import {riverX,surface,waterDepth} from '../packages/gameplay/travel.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
function setup(){
  const sim=createSim({...layout,trees:[{kind:'birch',scale:1,x:76,y:70}],bears:[]});
  const {state:s,physics}=sim;
  Object.assign(s,{tutorial:false,x:74,y:70,yaw:0});
  const log=physics.fell(s.trees[0],{netId:'kept'});
  log.multiplier=4;
  const body=physics.getLogBody(log),price=log.basePrice;
  function settle(){
    for(let i=0;i<80;i++)physics.tick(.05);
  }
  function check(){
    assert.deepEqual(s.drops,[log]);
    assert.equal(physics.getLogBody(log),body);
    assert.equal(log.netId,'kept');
    assert.equal(log.basePrice,price);
    assert.equal(log.multiplier,4);
    assert.ok(!log.falling&&!log.inFlight);
    assert.ok(log.x>=1&&log.x<=layout.width-1&&log.y>=1&&log.y<=layout.height-1,
      '原木越出可走范围 '+[log.x,log.y]);
    assert.equal(waterDepth(sim.layout,log.x,log.y),0);
    assert.ok(log.height>surface(sim.layout,log.x,log.y),'原木应留在地面以上');
    assert.ok(log.rotation.every(Number.isFinite));
    Object.assign(s,{x:log.x,y:log.y-1,yaw:Math.PI/2});
    assert.ok(sim.canWalk(s.x,s.y),'可以靠近落点');
    sim.step(0,{wood:true});
    assert.equal(s.carrying,log);
    assert.equal(s.drops.length,0);
  }
  settle();
  return {...sim,log,body,settle,check};
}

test('满蓄力向地图外抛木，原木在边界附近落地并能再次扛起',()=>{
  const {physics,log,settle,check}=setup();
  physics.setLogPose(log,{x:4,y:70,height:2,rotation:[0,0,0,1]},false);
  assert.ok(physics.launchLog(log,{yaw:Math.PI,pitch:.4,charge:1}));
  settle();
  assert.ok(log.x<10);
  check();
});

test('落水的原木回到附近干地，越过水面的飞行不受干扰',()=>{
  const {physics,log,settle,check}=setup();
  const y=110,x=riverX(layout,y);
  physics.setLogPose(log,{x,y,height:3,rotation:[0,0,0,1]},false);
  physics.tick(.1);
  assert.ok(Math.abs(log.x-x)<.01&&log.height>2);
  settle();
  assert.ok(Math.hypot(log.x-x,log.y-y)<14);
  check();
});

test('穿地和异常物理坐标能恢复，短暂脱离地面列表不销毁实体',()=>{
  const {state:s,physics,log,body,settle,check}=setup();
  s.drops.splice(s.drops.indexOf(log),1);
  physics.tick(.05);
  assert.equal(s.drops[0],log);
  physics.setLogPose(log,{x:78,y:70,height:-40},false);
  settle();
  assert.ok(Math.abs(log.x-78)<4&&log.height>0);
  body.position.x=NaN;
  body.velocity.z=Infinity;
  body.quaternion.w=NaN;
  settle();
  check();
});

test('静止过的原木失去支撑后下沉，仍会检查实际高度并回到地上',()=>{
  const {body,log,settle,check}=setup();
  body.sleep();
  body.position.y=surface(layout,log.x,log.y)-1;
  settle();
  check();
});

test('队友肩上的原木由房间控制，不会因为隐藏位置在地下而重复出现',()=>{
  const {physics,log,settle}=setup();
  physics.setLogPose(log,{x:76,y:70,height:-50,carrierId:'peer'},true);
  settle();
  assert.equal(log.height,-50);
  assert.equal(log.carrierId,'peer');
});
