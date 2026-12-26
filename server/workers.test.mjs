import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {createRooms} from './rooms.ts';
import {startGameServer} from './lan-server.mjs';
import {workerCount} from './workers/pool.ts';

test('同房只允许 32 人，空出的名额可复用，最后离开后销毁世界',()=>{
  let disposed=0;
  const service=createRooms(()=>({snapshot(){},advance(){},leave(){},dispose(){disposed++}}));
  try {
    const players=Array.from({length:33},(_,i)=>({id:'p'+i,send(p){this.latest=p}}));
    const admit=(i,mode='join')=>service.handleMessage(players[i],JSON.stringify({
      type:'join',room:i%2?'tree':'TREE',mode,name:players[i].id
    }));
    admit(0,'create');
    for(let i=1;i<33;i++)admit(i);
    assert.equal(players[32].latest.type,'room_error');
    assert.match(players[32].latest.message,/32/);
    assert.equal(service.listRooms()[0].count,32);
    service.leaveRoom(players[15]);
    admit(32);
    assert.equal(players[32].boardSlot,15);
    assert.equal(service.listRooms()[0].count,32);
    for(const player of players)service.leaveRoom(player);
    assert.deepEqual(service.listRooms(),[]);
    assert.equal(disposed,1);
  }finally{service.close()}
});

test('工作进程参数拒绝小数、负数和非法值',()=>{
  for(const value of ['a',-1,1.5,1000])assert.throws(()=>workerCount(value));
  assert.equal(workerCount(undefined),0);
  assert.equal(workerCount('2'),2);
});

test('双进程真实 WebSocket 同名抢建只成功一次，跨进程房间隔离、房主迁移及空房重建',{timeout:20000},async t=>{
  const game=await startGameServer({host:'127.0.0.1',port:0,quiet:true,workers:2,development:true});
  const clients=[];
  t.after(async()=>{for(const c of clients)c.ws.close();await game.close()});
  const list=async()=> (await (await fetch('http://127.0.0.1:'+game.port+'/api/rooms')).json()).rooms;
  const until=async check=>{
    for(let i=0;i<300;i++){
      const result=await check();
      if(result)return result;
      await wait(10);
    }
    throw Error('等待房间状态超时');
  };
  async function connect(room,name,mode='create'){
    const ws=new WebSocket('ws://127.0.0.1:'+game.port+'/ws');
    const packets=[];
    const client={ws,packets,find:type=>packets.find(p=>p.type===type)};
    clients.push(client);
    ws.onmessage=e=>packets.push(JSON.parse(e.data));
    await once(ws,'open');
    ws.send(JSON.stringify({type:'join',room,name,mode}));
    await until(()=>client.find('room_error')||client.find('world_snapshot'));
    return client;
  }
  const pair=await Promise.all([connect('Oak','林'),connect('oak','森')]);
  const hosts=pair.filter(c=>c.find('welcome'));
  assert.equal(hosts.length,1);
  assert.ok(pair.some(c=>c.find('room_error')));
  const host=hosts[0],guest=await connect('OAK','叶','join'),other=await connect('Pine','枝');
  assert.equal(guest.find('welcome').players.length,2);
  assert.equal(other.find('welcome').players.length,1);
  host.ws.send(JSON.stringify({type:'dev_change',action:'coins',value:71}));
  await until(()=>guest.find('team_coins'));
  assert.equal(guest.find('team_coins').coins,71);
  assert.equal(other.find('team_coins'),undefined);
  host.ws.close();
  await until(()=>guest.find('host_change'));
  assert.equal(guest.find('host_change').hostId,guest.find('welcome').playerId);
  guest.ws.close();
  await until(async()=> (await list()).length===1);
  const fresh=await connect('Oak','林');
  assert.equal(fresh.find('welcome').coins,0);
  assert.equal((await list()).length,2);
});

test('真实跨进程房间第 33 人被拒，释放一个席位后可以重新加入',{timeout:20000},async t=>{
  const game=await startGameServer({host:'127.0.0.1',port:0,quiet:true,workers:2});
  const sockets=[];
  t.after(async()=>{for(const ws of sockets)ws.close();await game.close()});
  async function join(i){
    const ws=new WebSocket('ws://127.0.0.1:'+game.port+'/ws');
    sockets.push(ws);
    await once(ws,'open');
    const answer=once(ws,'message');
    ws.send(JSON.stringify({type:'join',room:'河岸',name:'伐木'+i,mode:i?'join':'create'}));
    return JSON.parse((await answer)[0].data);
  }
  assert.equal((await join(0)).type,'welcome');
  const others=await Promise.all(Array.from({length:31},(_,i)=>join(i+1)));
  assert.equal(new Set([...others.map(p=>p.boardSlot),0]).size,32);
  const noSeat=await join(32);
  assert.equal(noSeat.type,'room_error');
  assert.match(noSeat.message,/32/);
  const list=async()=>(await (await fetch('http://127.0.0.1:'+game.port+'/api/rooms')).json()).rooms;
  assert.equal((await list())[0].count,32);
  sockets[0].close();
  for(let n=0;n<100&&(await list())[0].count===32;n++)await wait(10);
  const next=await join(33);
  assert.equal(next.type,'welcome');
  assert.equal(next.boardSlot,0);
  assert.equal(next.players.length,32);
});

test('进房失败后紧接着重试可正确路由，关闭连接不残留房间',{timeout:15000},async t=>{
  const game=await startGameServer({host:'127.0.0.1',port:0,quiet:true,workers:2});
  const ws=new WebSocket('ws://127.0.0.1:'+game.port+'/ws');
  t.after(async()=>{ws.close();await game.close()});
  const list=async()=>(await (await fetch('http://127.0.0.1:'+game.port+'/api/rooms')).json()).rooms;
  const replies=[];
  ws.onmessage=e=>replies.push(JSON.parse(e.data));
  await once(ws,'open');
  ws.send(JSON.stringify({type:'join',mode:'join',name:'林',room:'已关闭'}));
  ws.send(JSON.stringify({type:'join',mode:'create',name:'林',room:'重试'}));
  ws.send(JSON.stringify({type:'inputs',first:1,frames:[{forward:1}]}));
  for(let n=0;n<300&&!replies.some(p=>p.type==='correction');n++)await wait(10);
  assert.equal(replies[0]?.type,'room_error');
  assert.equal(replies[1]?.room,'重试');
  assert.equal(replies.find(p=>p.type==='correction')?.seq,1);
  assert.deepEqual((await list()).map(r=>r.code),['重试']);
  ws.close();
  for(let n=0;n<200&&(await list()).length;n++)await wait(10);
  assert.deepEqual(await list(),[]);
});
