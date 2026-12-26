import test from 'node:test';
import assert from 'node:assert/strict';
import {encodePose,decodePose} from '../packages/protocol/pose-wire.ts';
import {packSelfState} from '../packages/network/player-sync.js';
import {createSim} from '../packages/simulation/sim.ts';
import layout from '../design/layout.json' with {type:'json'};

function roundTrip(message,downstream=false){
  const frame=encodePose(message);
  assert.ok(Array.isArray(frame));
  const data=JSON.stringify(frame),text=JSON.stringify(message);
  assert.ok(data.length<text.length);
  assert.deepEqual(decodePose(JSON.parse(data),downstream),JSON.parse(text));
}

test('紧凑全姿态覆盖所有字段，双向往返不改变精度和服务端座位',()=>{
  const s=createSim(layout).state;
  s.characterFace={eyes:2,upper:[1,0,1]};
  s.truck={ride:5,x:41.144,y:82.534,yaw:1.7,speed:.31};
  const state=packSelfState(s,.222222225,false);
  for(const key in state)state[key]??=null;
  const at=234567.123456789;
  roundTrip({type:'state',state,at});
  roundTrip({type:'player_state',id:'p22',state:{...state,passenger:'p1'},at},true);
});

test('静止采样、动作、宠物、缆车和解绑保持稀疏，显式空值与省略分开',()=>{
  const at=3245.992;
  const patches=[{}, {x:1.234,y:45.789,yaw:-1.22,riderYaw:-2.15,speed:.9},
    {petPose:{x:1,y:2,yaw:.4,speed:5},petWork:{index:3,id:5,elapsed:1.22}},
    {petWork:null,petPose:null,face:null,reaction:null},
    {rideHome:{progress:.29133,elapsed:3.123},truck:{ride:6,x:43,y:18,yaw:.5,speed:4,tailgate:0,bend:0,lean:-.2}},
    {face:{eyes:2,upper:[0,0,1]},strap:[1,2,3],trick:{id:'backflip'}}];
  for(const state of patches){
    roundTrip({type:'state_delta',at,state});
    roundTrip({type:'player_state_delta',id:'p3',at,state},true);
  }
  roundTrip({type:'player_state_delta',id:'p3',at,state:{passenger:null}},true);
});

test('旧版和扩展字段走具名消息，拒绝未知、重复、错向和残缺编码',()=>{
  for(const [type,state] of [['state',{x:4}],['state_delta',{newField:true}],
    ['state_delta',{truck:{x:0}}],['state_delta',{passenger:'p3'}]]){
    const packet={type,state,at:5};
    assert.equal(encodePose(packet),packet);
  }
  for(const bad of [[1,8,'p2'],[2,0,0],[1,0,0,1],[0,8,0],[1,8,0,0,1,0,2],
    [1,0,0,-1,1],[1,0,0,1.5,0],[1,0,0,'__proto__',0],[1,0,0,99,1],[1,NaN,0]]){
    assert.equal(decodePose(bad,false),undefined);
  }
  const f=encodePose({type:'state_delta',at:6,state:{petPose:null}});
  f[4]=[1,2];
  assert.equal(decodePose(f,false),undefined);
  assert.equal(decodePose([1,0,0],true),undefined);
});
