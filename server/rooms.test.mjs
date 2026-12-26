import test from 'node:test';
import assert from 'node:assert/strict';
import {createRooms} from './rooms.ts';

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

test('房间拒绝格式错误的消费和标记，正常收据只返回给购买者',t=>{
  const service=createRooms(()=>({snapshot(){},advance(){},leave(){},dispose(){},handle(){return false;}}));
  t.after(()=>service.close());
  function enter(id,mode){
    const messages=[];
    const player={id,send(msg){messages.push(msg)}};
    const send=msg=>service.handleMessage(player,JSON.stringify(msg));
    send({type:'join',room:'松林',name:id,mode});
    return {player,messages,send};
  }
  const a=enter('一','create'),b=enter('二','join');
  a.player.room.coins=45;
  a.messages.length=b.messages.length=0;
  const buy={type:'coins_spend',cost:15,itemName:'剪刀',reqId:1};
  for(const bad of [{reqId:null},{reqId:1.5},{cost:-5},{cost:'5'},{itemName:{}}])a.send({...buy,...bad});
  a.send({type:'ping_loc',x:'3',y:4});
  assert.equal(a.player.room.coins,45);
  assert.deepEqual([a.messages,b.messages],[[],[]]);
  a.send(buy);
  assert.equal(a.player.room.coins,30);
  assert.deepEqual(a.messages.map(m=>m.type),['spend_result','team_coins']);
  assert.equal(a.messages[0].reqId,1);
  assert.deepEqual(b.messages.map(m=>m.type),['team_coins']);
  a.send({type:'ping_loc',x:3,y:4});
  assert.equal(b.messages.at(-1).type,'ping_loc');
});
