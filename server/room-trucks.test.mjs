import test from 'node:test';
import assert from 'node:assert/strict';
import {requestTruck} from './room-trucks.mjs';

test('原点附近上车必须有完整、有限的玩家坐标',()=>{
  const sent=[];
  const client={id:'a',truckSlot:'a',truckRevision:0,room:{players:new Map()},
    lastUpdate:Date.now(),send:packet=>sent.push(packet)};
  client.room.players.set(client.id,client);
  const msg={slot:'a',ride:5};
  const state={x:0,y:0,hp:3,truck:{x:0,y:0,yaw:0,ride:5,speed:0}};
  for(const axis of ['x','y']){
    for(const value of [undefined,null,NaN,Infinity,-Infinity,'0']){
      const pose=client.lastState={...state,[axis]:value};
      if(value===undefined)delete pose[axis];
      assert.equal(requestTruck(client,msg),false,axis+'='+value);
      assert.equal(pose.driving,undefined);
    }
  }
  assert.equal(client.truckRevision,0);
  assert.equal(sent.length,0);
  client.lastState=state;
  assert.equal(requestTruck(client,msg),true);
  assert.equal(state.driving,true);
  assert.equal(sent.length,1);
});
