// Exercise exactly the raw binary and glue that the static game ships.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as R from './vendor/rapier.min.js';
import {Body} from './vendor/cannon-es.min.js';
import {rapierWorld} from './rapier-world.js';
import {logPhysics} from './log-physics.js';
import {surface} from './travel.js';
import {truckBase} from './tailgate.js';
import {loadValleyLayout} from './test-layout.mjs';

await R.init(await readFile(new URL('./vendor/rapier.wasm',import.meta.url)));
const World=rapierWorld(R);
const layout=await loadValleyLayout();

test('交付的 Rapier 接手远端原木，换主后恢复重力、碰撞、休眠和拾取，重置时释放 WASM 世界',()=>{
  assert.equal(R.version(),'0.21.0');
  const s={trees:[],drops:[],cargo:[],bears:[],x:41,y:88,yaw:0,air:0};
  const physics=logPhysics(layout,s,()=>[],()=>{},World);
  const step=n=>{while(n-->0)physics.tick(1/60,{})};
  for(let pass=0;pass<3;pass++){
    const log=physics.spawnRemoteLog({netId:'test',x:40,y:85,height:4,radius:.24,kinematic:true});
    const body=physics.getLogBody(log),world=body.world;
    assert.ok(world instanceof World);
    const parts=world.owners.size;
    step(20);
    assert.equal(log.height,4);
    physics.setLogPose(log,{x:40,y:85,height:3},false);
    step(12);
    assert.equal(body.type,Body.DYNAMIC);
    assert.ok(log.height<2.9&&log.height>2);
    step(210);
    const expected=surface(layout,40,85)+log.radius;
    assert.ok(Math.abs(log.height-expected)<.025);
    assert.equal(body.sleepState,Body.SLEEPING);
    assert.ok(physics.pick(log));
    physics.moveGrip({x:40,y:2,z:85});
    physics.release();
    step(5);
    assert.ok(log.height>1&&body.sleepState===Body.AWAKE);
    physics.removeLog(log);
    assert.equal(world.owners.size,parts-1);
    assert.ok(!world.entries.has(body));
    physics.reset();
    assert.equal(world.raw,null);
    assert.equal(world.owners.size+world.moving.size+world.entries.size,0);
  }
});

test('北线石桥出口和山路接缝没有高度台阶，车轮不会把空中木桥缓存成地面',()=>{
  for(const y of [31,39,49,72,105,129]){
    for(const seam of [216,218,220]){
      for(const h of [x=>surface(layout,x,y),x=>truckBase(layout,{x,y})]){
        assert.ok(Math.abs(h(seam+.001)-h(seam-.001))<.002);
      }
    }
  }
  const xy=layout.nodes.M;
  const map={...layout,treeBridge:{phase:'standing'}};
  const closed=truckBase(map,xy);
  map.treeBridge.phase='open';
  assert.ok(truckBase(map,xy)>closed+1);
});
