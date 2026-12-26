import test from 'node:test';
import assert from 'node:assert/strict';
import {createRooms} from './rooms.mjs';

test('每个服务独立管理同名房间，关服只释放一次世界，断线回调可重复',()=>{
  const disposed=[];
  const make=id=>createRooms(()=>({snapshot(){},advance(){},leave(){},dispose(){disposed.push(id)}}));
  const a=make('a'),b=make('b');
  const join=(service,id)=>{
    const player={id,send(){}};
    service.handleMessage(player,JSON.stringify({type:'join',mode:'create',room:'松林',name:id}));
    assert.ok(player.room);
    return player;
  };
  const one=join(a,'小一'),two=join(b,'小二');
  a.close();
  a.leaveRoom(one);
  a.close();
  assert.deepEqual(disposed,['a']);
  assert.equal(one.room,null);
  assert.deepEqual(a.listRooms(),[]);
  assert.equal(b.listRooms()[0].hostName,'小二');
  b.leaveRoom(two);
  b.close();
  assert.deepEqual(disposed,['a','b']);
});
