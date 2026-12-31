import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {createServer} from 'node:http';
import {acceptWebSocket} from './websocket.ts';
import {broadcast,flushMovement} from './room-broadcast.ts';
import {decodePose} from '../packages/protocol/pose-wire.ts';

function receiver(id,{blocked=true,delta=true,compact=true}={}){
  const socket=new EventEmitter(),frames=[],packets=[];
  socket.writableNeedDrain=blocked;
  return {id,socket,frames,packets,compactPose:compact&&delta,poseDelta:delta,
    send(packet,frame=Buffer.from(JSON.stringify(packet))){
      const copy=JSON.parse(frame);
      if(Array.isArray(copy)&&Array.isArray(copy[0]))packets.push(...copy.map(row=>decodePose(row,true)));
      else packets.push(Array.isArray(copy)?decodePose(copy,true):copy);
      frames.push(frame);
      return frame;
    }
  };
}
function write(room,id,at,state){
  const sample={type:'player_state',id,at,state:{hp:5,...state}};
  const patch={type:'player_state_delta',id,at,state};
  broadcast(room,sample,id,patch);
}

test('真实 WebSocket 写队列解除积压后按顺序接收世界帧、七名队友最终坐标和下一个动作',
  {timeout:10000},async t=>{
    const server=createServer();
    let peer,client;
    t.after(()=>{
      peer?.socket.destroy();
      client?.close();
      server.close();
    });
    server.on('upgrade',(req,socket,head)=>{
      acceptWebSocket(req,socket,head,client=>{
        peer=Object.assign(client,{id:'slow',poseDelta:true,compactPose:true});
      });
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    client=new WebSocket('ws://127.0.0.1:'+server.address().port+'/ws');
    await once(client,'open');
    const socket=peer.socket,room={players:new Set([peer])};
    const packets=[];
    const received=new Promise(resolve=>{
      client.onmessage=e=>{
        const raw=JSON.parse(e.data);
        const msg=Array.isArray(raw)?decodePose(raw,true):raw;
        packets.push(msg);
        if(msg.state?.swingId)resolve();
      };
    });
    // Cork a real TCP socket to trigger backpressure independently of
    // the operating system's loopback buffer and scheduling.
    socket.cork();
    const world={type:'world_delta',payload:'x'.repeat(socket.writableHighWaterMark)};
    broadcast(room,world);
    assert.ok(socket.writableNeedDrain);
    for(let n=0;n<30;n++)for(let i=0;i<7;i++){
      write(room,'p'+i,50*n,n%2?{x:n+i}:{y:n});
    }
    assert.equal(peer.pendingMoves.size,7);
    const drained=once(socket,'drain');
    socket.uncork();
    await drained;
    assert.equal(peer.pendingMoves,null);
    write(room,'p0',1500,{swingId:9});
    await received;
    assert.equal(packets.length,9);
    assert.deepEqual(packets[0],world);
    for(let i=0;i<7;i++)assert.deepEqual(packets[i+1],{
      type:'player_state_delta',id:'p'+i,at:1450,state:{x:29+i,y:28}
    });
    assert.equal(packets.at(-1).state.swingId,9);
  });

test('慢端七路移动积压只保留每人一包，空补丁不丢坐标，释放时显式清空宠物位置',()=>{
  const slow=receiver('slow'),legacy=receiver('legacy',{compact:false});
  const fast=receiver('fast',{blocked:false}),second=receiver('second',{blocked:false});
  const room={players:new Set([slow,legacy,fast,second])};
  for(let n=0;n<30;n++)for(let i=0;i<7;i++){
    const state=n===0?{x:0,y:i,petPose:{x:i,y:20,yaw:1,speed:0}}:
      n===28?{petPose:null}:n===29?{}:{x:n+i};
    write(room,'p'+i,50*n,state);
  }
  assert.equal(fast.packets.length,210);
  for(const [i,frame] of fast.frames.entries())assert.equal(frame,second.frames[i]);
  assert.equal(fast.packets[0].state.petPose.y,20);
  assert.equal(fast.socket.listenerCount('drain'),0);
  for(const peer of [slow,legacy]){
    assert.equal(peer.pendingMoves.size,7);
    assert.equal(peer.packets.length,0);
    assert.equal(peer.socket.listenerCount('drain'),1);
    peer.socket.writableNeedDrain=false;
    peer.socket.emit('drain');
    assert.equal(peer.packets.length,7);
    for(const [i,packet] of peer.packets.entries()){
      assert.deepEqual(packet,{type:'player_state_delta',id:'p'+i,at:1450,state:{x:27+i,y:i,petPose:null}});
    }
    assert.equal(peer.pendingMoves,null);
    assert.equal(peer.socket.listenerCount('drain'),0);
  }
});

test('房间事件、出招、离场和全量帧前先排出积压位移，独立的世界更新始终送达',()=>{
  const peer=receiver('slow'),full=receiver('full',{delta:false});
  const room={players:new Set([peer,full])};
  const move=at=>write(room,'a',at,{x:at});
  move(0);move(1);
  const world={type:'world_delta',logs:[{netId:'wood',x:4}]};
  broadcast(room,world);
  assert.deepEqual(peer.packets,[world]);
  assert.deepEqual(full.packets.map(m=>m.type),['player_state','player_state','world_delta']);
  write(room,'a',2,{swingId:3});
  assert.deepEqual(peer.packets.slice(1).map(m=>m.state),[{x:1},{swingId:3}]);
  move(3);
  broadcast(room,{type:'player_state',id:'a',at:4,state:{x:4}});
  move(5);
  broadcast(room,{type:'passenger_change',driverId:'c',id:'a'});
  move(6);
  flushMovement(peer);
  move(7);
  broadcast(room,{type:'player_leave',playerId:'a'});
  assert.deepEqual(peer.packets.slice(3).map(m=>m.at??m.type),[3,4,5,'passenger_change',6,7,'player_leave']);
  assert.equal(peer.socket.listenerCount('drain'),1);
  peer.socket.emit('drain');
  assert.equal(peer.packets.at(-1).type,'player_leave');
  assert.equal(peer.socket.listenerCount('drain'),0);
  assert.equal(full.socket.listenerCount('drain'),0);
});

test('大房间只给协商端合发，逐样本保留顺序，弱网折叠和出招不能越过已排队的位置',async()=>{
  const peers=Array.from({length:32},(_,i)=>receiver('p'+i,{blocked:false}));
  const room={players:new Set(peers)};
  const [fast,old,slow]=peers;
  fast.poseBatch=slow.poseBatch=true;
  write(room,'p3',1,{x:1});
  write(room,'p4',2,{y:2});
  write(room,'p3',3,{x:3});
  assert.equal(old.frames.length,3);
  assert.equal(fast.frames.length,0);
  slow.socket.writableNeedDrain=true;
  write(room,'p3',4,{x:4});
  write(room,'p3',5,{y:5});
  assert.equal(slow.pendingMoves.size,1);
  write(room,'p3',6,{swingId:9});
  assert.deepEqual(fast.packets,old.packets);
  assert.equal(fast.frames.length,2);
  assert.deepEqual(slow.packets.map(p=>p.at),[1,2,3,5,6]);
  assert.deepEqual(slow.packets[3].state,{x:4,y:5});
  slow.socket.writableNeedDrain=false;
  slow.socket.emit('drain');
  write(room,'p0',7,{x:7});
  write(room,'p4',8,{x:8});
  write(room,'p3',9,{x:9});
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(fast.frames.length,3);
  assert.deepEqual(fast.packets.slice(6).map(p=>p.at),[8,9]);
  assert.deepEqual(slow.packets.slice(5).map(p=>p.at),[7,8,9]);
  assert.equal(room.poseTimer,null);
});

test('慢连接合并移动时，服务端依然逐次收到完整姿态且不受 drain 回放影响',()=>{
  const peer=receiver('slow');
  const received=[];
  peer.controller={receive:msg=>received.push(msg)};
  const room={players:new Set([peer])};
  for(let tick=0;tick<20;tick++)write(room,'other',tick*50,{x:tick});
  assert.equal(peer.packets.length,0);
  assert.equal(received.length,20);
  for(const [tick,msg] of received.entries()){
    assert.equal(msg.type,'player_state');
    assert.deepEqual(msg.state,{x:tick,hp:5});
  }
  peer.socket.emit('drain');
  assert.equal(peer.packets.length,1);
  assert.equal(peer.packets[0].state.x,19);
  assert.equal(received.length,20);
});

test('移动包丢失由下一包补齐，动作与定期校正保持可靠，乱序和越过动作的包丢弃',async()=>{
  const {motionReader}=await import('../packages/protocol/motion.ts');
  const recv=motionReader();
  const fast=Object.assign(receiver('fast',{blocked:false}),{fastPose:true});
  const legacy=receiver('legacy',{blocked:false});
  const room={players:new Map([['sender',{id:'sender'}],['fast',fast],['legacy',legacy]])};
  broadcast(room,{type:'player_state',id:'sender',at:10,state:{x:0,y:0,hp:5}},'sender');
  recv.observe(fast.packets.shift());
  const sample=(at,state)=>{write(room,'sender',at,state);return fast.packets.shift()};
  const lost=sample(60,{x:1});
  const arrived=sample(110,{y:2});
  assert.equal(arrived.type,'motion');
  assert.deepEqual(recv.decode(arrived).state,{x:1,y:2});
  assert.equal(recv.decode(lost),undefined);
  assert.equal(recv.decode(arrived),undefined);
  const action=sample(160,{hp:4});
  assert.deepEqual(action.state,{hp:4,x:1,y:2});
  const ahead=sample(210,{x:3});
  assert.equal(recv.decode(ahead),undefined);
  recv.observe(action);
  assert.deepEqual(recv.decode(ahead).state,{x:3});
  assert.equal(recv.decode({...ahead,pose:[1,250,'sender',7,100]}),undefined);
  const check=sample(660,{});
  assert.equal(check.type,'player_state_delta');
  assert.deepEqual(check.state,{x:3});
  recv.observe(check);
  assert.equal(recv.decode(ahead),undefined);
  assert.ok(legacy.packets.every(packet=>packet.type!=='motion'));
});
