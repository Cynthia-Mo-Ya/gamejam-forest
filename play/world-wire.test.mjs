import test from 'node:test';
import assert from 'node:assert/strict';
import {packLog,packBear,maxLogBatch} from '../packages/protocol/world-sync.ts';
import {encodeWorld,decodeWorld,worldVersion,ownerPose,decodeBatch} from '../packages/protocol/world-wire.ts';

const wire=data=>JSON.parse(JSON.stringify(data));
const wood=packLog({netId:'wood_1',kind:'birch',radius:.2713,basePrice:10,multiplier:3,
  x:26.5421,y:92.7523,height:1.31543,rotation:[.123456,0,0,.912345],carrierId:'p1'});

test('公共世界每个包独立还原，保留追逐、击飞、树桥、轮盘和原木归属及精度',()=>{
  const bears=[
    packBear({}),
    packBear({x:12.4111,chasing:true,walking:true,followUp:{attack:'next'},gait:2.63157}),
    packBear({chasing:true,cargoChase:true,denimHit:'log',denimTime:.2,logHitBy:'p1',
      flight:{x:1,y:2},heartStage:1,heartDamage:25},'p2'),
    packBear({visible:true,legs:.5,yaw:-.12,attack:'rush',tool:'axe',stride:15}),
  ];
  for(const type of ['world_delta','world_tick']){
    const msg={type,bears,logs:[wood,{...wood,netId:'wood_2',extra:'new field'}],
      bridge:{phase:'open'},wheel:{clock:31,elapsed:2},forest:{trips:4}};
    const encoded=wire(encodeWorld(msg));
    assert.ok(Array.isArray(encoded.logs[0]));
    assert.equal(encoded.logs[1].extra,'new field');
    assert.deepEqual(decodeWorld(encoded),wire(msg));
    assert.ok(JSON.stringify(encoded).length<JSON.stringify(msg).length*.6);
    assert.equal(wood.carrierId,'p1');
    const quiet={type,bears:[packBear({})],logs:[]};
    assert.deepEqual(decodeWorld(wire(encodeWorld(quiet))),wire(quiet));
  }
});

test('车主姿态不改变装卸事件，丢弃未协商的格式、损坏元组和超长批次',()=>{
  const pose={...wood,load:'cargo',loose:false};
  const row=ownerPose(pose);
  assert.equal(row.logId,wood.netId);
  const msg={type:'log_batch',logs:[row],wire:worldVersion};
  const {netId:logId,x,y,height,rotation,load,loose}=pose;
  assert.deepEqual(decodeBatch(wire(msg)),{type:msg.type,logs:[{logId,x,y,height,rotation,load,loose}]});
  assert.equal(decodeBatch({...msg,wire:worldVersion+1}),undefined);
  assert.equal(decodeBatch({...msg,logs:[row,null]}),undefined);
  assert.equal(decodeBatch({...msg,logs:[{...row,pose:[...row.pose,'extra']}]}),undefined);
  assert.equal(decodeBatch({...msg,logs:Array(maxLogBatch+1).fill(row)}),undefined);
  assert.equal(decodeBatch({...msg,logs:Array(maxLogBatch).fill(row)}).logs.length,maxLogBatch);
  assert.equal(decodeWorld({...msg,bears:[]}),undefined);
  assert.equal(decodeWorld({...msg,type:'world_delta',bears:[]}),undefined);
  assert.equal(decodeWorld({...msg,type:'world_delta',logs:[],bears:[[]]}),undefined);
  assert.equal(decodeBatch({...msg,type:'world_tick'}),undefined);
});
