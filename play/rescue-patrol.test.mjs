import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from '../packages/simulation/pursuit.js';

test('联机房主倒地后熊收招巡逻，救起后空手安全，重新扛木才触发目击',()=>{
  const b={kind:'ranger',name:'巡林熊',x:77,y:70};
  const s={x:80,y:70,yaw:0,hp:1,bears:[b],drops:[],cargo:[],trees:[]};
  const pursuit=createPursuit(s,()=>false,()=>{},()=>{
    assert.ok(!s.defeat);
    s.defeat={multiplayer:true};
  },()=>false);
  const tick=()=>{pursuit.tick(.05);pursuit.status()};
  assert.ok(pursuit.alarm(false,s,{nearby:true}));
  for(let i=0;i<40&&s.hp;i++)tick();
  assert.ok(s.defeat&&b.attack==='bow'&&b.followThrough>0);
  // The knockdown advances the finishing pose until landing. A new host
  // can also inherit an outstanding hit from the last world snapshot.
  Object.assign(b,{followThrough:0,hit:.2});
  const gait=b.gait;
  for(let i=0;i<1200;i++){
    tick();
    assert.ok(!s.chase&&!b.chasing&&!b.attack&&!b.hit&&!b.windup&&!b.rush);
    assert.ok(s.x===80&&s.y===70&&!s.hp);
    if(i===10)assert.equal(pursuit.alarm(false,b,{nearby:true}),false);
  }
  assert.ok(b.gait>gait);
  Object.assign(s,{hp:100,defeat:null});
  Object.assign(b,{x:77,y:70});
  tick();
  assert.ok(!s.chase&&!b.chasing);
  s.carrying={kind:'birch'};
  tick();
  assert.ok(s.chase&&b.chasing);
});
