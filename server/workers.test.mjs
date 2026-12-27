import {inputVersion} from '../packages/protocol/input.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {fork} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {createRooms} from './rooms.ts';
import {startGameServer,startLanServer} from './lan-server.ts';
import {workerCount,createPool} from './workers/pool.ts';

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
    ws.send(JSON.stringify({type:'join',inputVersion,room,name,mode}));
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
    ws.send(JSON.stringify({type:'join',inputVersion,room:'河岸',name:'伐木'+i,mode:i?'join':'create'}));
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
  ws.send(JSON.stringify({type:'join',inputVersion,mode:'join',name:'林',room:'已关闭'}));
  ws.send(JSON.stringify({type:'join',inputVersion,mode:'create',name:'林',room:'重试'}));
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

// Stop only the first child created by this test's isolated pool. A failed
// room is temporary. Its neighbours must keep playing, and the replacement
// worker accepts a new room of the same name without inheriting inventory.
test('房间进程退出时只结束所属房间，补位进程可用同名房间重新开局',{timeout:20000},async t=>{
  const children=[];
  const started=Promise.withResolvers();
  const registry=await createPool(2,true,(...args)=>{
    const child=fork(...args);
    children.push(child);
    if(children.length===3)child.on('message',msg=>{
      if(msg.type==='ready')started.resolve();
    });
    return child;
  });
  const sockets=[];
  let game;
  t.after(async()=>{
    for(const socket of sockets)socket.close();
    if(game)await game.close();
    else await registry.close();
  });
  game=await startLanServer({host:'127.0.0.1',port:0,quiet:true,development:true,registry});
  async function open(room){
    const socket=new WebSocket('ws://127.0.0.1:'+game.port+'/ws');
    sockets.push(socket);
    await once(socket,'open');
    const events=[];
    socket.addEventListener('message',event=>events.push(JSON.parse(event.data)));
    const send=packet=>socket.send(JSON.stringify(packet));
    const expect=async type=>{
      const limit=performance.now()+3000;
      for(;;){
        const packet=events.find(m=>m.type===type);
        if(packet)return packet;
        if(performance.now()>=limit)throw Error('未收到 '+room+' 的 '+type);
        await wait(10);
      }
    };
    send({type:'join',inputVersion,room,name:'伐木工',mode:'create'});
    await expect('world_snapshot');
    return {socket,send,expect};
  }

  const north=await open('北坡'),south=await open('南坡');
  north.send({type:'dev_change',action:'coins',value:300});
  south.send({type:'dev_change',action:'coins',value:16});
  assert.equal((await north.expect('team_coins')).coins,300);
  assert.equal((await south.expect('team_coins')).coins,16);
  const disconnected=once(north.socket,'close');
  children[0].kill('SIGTERM');
  const [result]=await disconnected;
  assert.equal(result.code,1011);
  assert.deepEqual(registry.listRooms().map(r=>[r.code,r.coins]),[['南坡',16]]);
  south.send({type:'clock',sent:42});
  assert.equal((await south.expect('clock')).sent,42);
  await started.promise;
  const fresh=await open('北坡');
  assert.equal((await fresh.expect('welcome')).coins,0);
  assert.equal(children.length,3);
  assert.deepEqual(registry.listRooms().map(r=>[r.code,r.coins]).sort(),[['北坡',0],['南坡',16]]);
});
