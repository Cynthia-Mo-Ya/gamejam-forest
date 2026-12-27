import {inputVersion} from '../packages/protocol/input.ts';
import test from 'node:test';
import {EventEmitter,once} from 'node:events';
import {PassThrough} from 'node:stream';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {leaveFrame} from '../packages/protocol/rooms.ts';
import {startGameServer,startLanServer} from './lan-server.ts';
import {GameSocket,messageLimit} from './websocket.ts';

test('分片加入支持中文，期间的心跳不丢帧，关闭连接释放房间',{timeout:10000},async t=>{
  const server=await startLanServer({host:'127.0.0.1',port:0,quiet:true});
  const socket=new WebSocket('ws://127.0.0.1:'+server.port+'/ws');
  t.after(async()=>{socket.terminate();await server.close()});
  await once(socket,'open');
  const join=Buffer.from(JSON.stringify({type:'join',mode:'create',room:'春天',name:'森林'}));
  const mid=join.indexOf('春')+1;
  const welcome=once(socket,'message'),alive=once(socket,'pong');
  socket.send(join.subarray(0,mid),{binary:false,fin:false});
  socket.ping();
  socket.send(join.subarray(mid),{binary:false,fin:true});
  const [packet,binary]=await welcome;
  assert.equal(binary,false);
  assert.equal(JSON.parse(packet).room,'春天');
  await alive;
  const closed=once(socket,'close');
  socket.close();
  await closed;
  const data=await (await fetch('http://127.0.0.1:'+server.port+'/api/rooms')).json();
  assert.deepEqual(data.rooms,[]);
});

test('按整条消息限制分片总长度，只接受文本游戏输入',{timeout:10000},async t=>{
  const server=await startLanServer({host:'127.0.0.1',port:0,quiet:true});
  t.after(()=>server.close());
  for(const code of [1009,1003]){
    const ws=new WebSocket('ws://127.0.0.1:'+server.port+'/ws');
    t.after(()=>ws.terminate());
    await once(ws,'open');
    const closed=once(ws,'close');
    if(code===1003)ws.send(Buffer.from('{}'));
    else{
      ws.send(' '.repeat(messageLimit/2),{fin:false});
      ws.send(' '.repeat(messageLimit/2+1),{fin:true});
    }
    assert.equal((await closed)[0],code);
  }
});

for (const workers of [0,2]) test('主动离房先回收房间及金币，同名重建得到全新世界，进程数 '+workers,{timeout:15000},async t=>{
  const server=await startGameServer({host:'127.0.0.1',port:0,quiet:true,development:true,workers});
  const sockets=[];
  t.after(async()=>{for(const socket of sockets)socket.terminate();await server.close()});
  const url='ws://127.0.0.1:'+server.port+'/ws';
  for(let i=0;i<8;i++){
    const ws=new WebSocket(url);
    sockets.push(ws);
    await once(ws,'open');
    const welcome=once(ws,'message');
    ws.send(JSON.stringify({type:'join',inputVersion,mode:'create',name:'砍柴',room:'新林场'}));
    const data=JSON.parse((await welcome)[0]);
    assert.equal(data.type,'welcome');
    assert.equal(data.coins,0);
    const paid=new Promise(resolve=>ws.on('message',raw=>{
      const p=JSON.parse(raw);
      if(p.type==='team_coins')resolve(p.coins);
    }));
    ws.send(JSON.stringify({type:'dev_change',action:'coins',value:357}));
    assert.equal(await paid,357);
    // Do not send a local close here. The server must honour the leave
    // message even if the browser is still alive during its page transition.
    const closed=once(ws,'close');
    ws.send(leaveFrame);
    assert.equal((await closed)[0],1000);
  }
});

test('同轮的多个房间事件共用一次写入，保持帧顺序且不释放调用方的缓冲',async()=>{
  const socket=new PassThrough(),bytes=[];
  socket.on('data',chunk=>bytes.push(chunk.toString()));
  const ws=Object.assign(new EventEmitter(),{
    readyState:WebSocket.OPEN,bufferedAmount:0,
    send(frame,options){
      assert.equal(options.binary,false);
      socket.write(frame);
    }
  });
  const player=new GameSocket(socket,ws);
  socket.cork();
  const frame=player.send({type:'first'});
  player.send({type:'second'});
  player.send({},frame);
  assert.equal(socket.writableCorked,2);
  await Promise.resolve();
  assert.equal(socket.writableCorked,1);
  assert.deepEqual(bytes,[]);
  socket.uncork();
  assert.deepEqual(bytes.map(raw=>JSON.parse(raw).type),['first','second','first']);
  player.send({type:'third'});
  await Promise.resolve();
  assert.equal(socket.writableCorked,0);
  assert.equal(JSON.parse(bytes.at(-1)).type,'third');
  socket.destroy();
});
