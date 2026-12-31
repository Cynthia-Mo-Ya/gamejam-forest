import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {startGameServer} from './lan-server.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {published} from './room-world.ts';
import {createLanNet} from '../play/net.ts';
import {cabinMirror,mirrorEntrance} from '../packages/gameplay/cabin-mirror.ts';
import {roomCapacity} from '../packages/protocol/rooms.ts';
import {inputVersion,InputBuffer,packInput,readInput} from '../packages/protocol/input.ts';
import {correction} from '../packages/protocol/correction.ts';
import {createPrediction} from '../packages/network/prediction.ts';

test('满房 32 个出生位分离、避开家具并保留屋内通道',t=>{
  const sim=createSim(published);
  t.after(()=>sim.physics.reset());
  const mirror=cabinMirror(published),first=mirrorEntrance(mirror);
  const placed=[];
  for(let slot=0;slot<roomCapacity;slot++){
    const {x,y}=mirrorEntrance(mirror,slot);
    assert.ok(sim.canWalk(x,y,.5),'出生位 '+slot+' 必须能站立');
    for(const other of placed)assert.ok(Math.hypot(other.x-x,other.y-y)>1);
    if(slot)assert.ok(Math.abs(x-first.x)>1);
    placed.push({x,y});
  }
});

test('手柄只传操作，编号有界，重复帧、回退、无效批次与过长队列被限制',()=>{
  assert.deepEqual(readInput({x:120,hp:100,axe:6,coins:100,forward:100,right:'hi',attack:10,
    hit:{index:9},bearIndex:-1,trade:true,woodLog:{netId:'mine'}},9,4),{trade:true,forward:1});
  assert.equal(packInput({woodLog:{netId:'log1'}}).woodId,'log1');
  const queue=new InputBuffer(9,4),input={first:1,frames:[{run:true},{forward:.5},{}]};
  assert.ok(queue.accept(input));
  assert.equal(queue.accept(input),false);
  assert.equal(queue.accept({first:4,frames:[{},null]}),false);
  assert.equal(queue.accept({first:4,frames:Array(7).fill({})}),false);
  assert.equal(queue.next().input.run,1);
  for(let i=0;i<24;i++)queue.accept({first:i+4,frames:[{}]});
  assert.equal(queue.length,18);
  assert.equal(queue.dropped,8);
  assert.equal(queue.next().seq,10);
});

test('权威校正保留更新的移动，相同偏差只校正一次，迟到确认不会回滚',()=>{
  const player={x:0,y:2,yaw:0,pitch:0,viewYaw:0,air:0,vertical:0,skateSpeed:0,skateYaw:0,
    truck:null,axe:0,jeans:0,pet:'',owned:{},coins:0,hp:100};
  const sent=[];
  const predictor=createPrediction(player,p=>sent.push(p));
  for(let i=1;i<=6;i++){player.x=i;predictor.record({forward:1})}
  assert.equal(sent.length,2);
  assert.equal(sent[1].first,4);
  predictor.apply(correction({...player,x:2,coins:70},3,true));
  assert.equal(player.x,5);
  assert.equal(player.coins,70);
  predictor.apply(correction({...player,x:0},2,false));
  predictor.apply(correction({...player,x:5},6,false));
  assert.equal(player.x,5);
});

async function until(check){
  for(let n=0;n<400;n++){
    const value=check();
    if(value)return value;
    await wait(10);
  }
  throw Error('等待服务器确认超时');
}

for(const workers of [0,2])test('玩家版只接受输入，由服务端控制移动和消费，进程数 '+workers,{timeout:20000},async t=>{
  const game=await startGameServer({host:'127.0.0.1',port:0,quiet:true,workers});
  const url='ws://127.0.0.1:'+game.port+'/ws';
  const ws=new WebSocket(url),packets=[];
  t.after(async()=>{ws.close();await game.close()});
  ws.onmessage=e=>packets.push(JSON.parse(e.data));
  const send=p=>ws.send(JSON.stringify(p));
  await once(ws,'open');
  const request={type:'join',mode:'create',name:'玩家',room:'权威模拟'};
  for(const version of [undefined,inputVersion-1]){
    send({...request,inputVersion:version});
    const reply=await until(()=>packets.shift());
    assert.equal(reply.type,'room_error');
    assert.match(reply.message,/版本/);
    const lobby=await (await fetch('http://127.0.0.1:'+game.port+'/api/rooms')).json();
    assert.deepEqual(lobby.rooms,[]);
  }
  send({...request,inputVersion});
  const welcome=await until(()=>packets.find(p=>p.type==='welcome'));
  assert.equal(welcome.inputVersion,2);
  send({type:'state',state:{x:120,y:12,hp:1,axe:6}});
  send({type:'coins_spend',cost:0,reqId:77});
  send({type:'dev_change',action:'coins',value:500});
  send({type:'inputs',first:1,frames:Array(3).fill({forward:-1,x:150,axe:6,delta:30})});
  const ack=await until(()=>packets.find(p=>p.type==='correction'&&p.seq===3));
  const at=mirrorEntrance(cabinMirror(published));
  assert.ok(Math.abs(ack.pose[0]-at.x)<.1 && ack.pose[1]>at.y && ack.pose[1]-at.y<.8,JSON.stringify(ack));
  assert.equal(ack.inventory.coins,0);
  assert.equal(ack.inventory.axe,0);
  assert.equal(packets.find(p=>p.type==='spend_result'),undefined);
  const sim=createSim(published),net=createLanNet(sim);
  t.after(()=>{net.disconnect();sim.physics.reset()});
  await net.connect({mode:'join',room:'权威模拟',name:'访客',wsUrl:url});
  Object.assign(sim.state,mirrorEntrance(cabinMirror(published),sim.state.playerSlot));
  for(let i=0;i<21;i++){
    const controls={right:-1};
    sim.step(1/60,controls);
    net.input(controls);
    net.tick(1/60);
    await wait(17);
  }
  const peer=await until(()=>packets.findLast(p=>p.type==='player_state'&&Math.abs(p.state.x-at.x)>.25&&Math.abs(p.state.x-at.x)<3));
  assert.ok(peer.state.hp>0);
  assert.equal(net.connected,true);
  net.disconnect();
});

test('开发指令按输入顺序传送和换装，服务端结算砍树，队友和晚加入者只看到一根新原木',{timeout:18000},async t=>{
  const game=await startGameServer({host:'127.0.0.1',port:0,quiet:true,development:true,workers:2});
  const sockets=[];
  t.after(async()=>{for(const ws of sockets)ws.close();await game.close()});
  async function join(name){
    const ws=new WebSocket('ws://127.0.0.1:'+game.port+'/ws');
    const packets=[];
    ws.onmessage=e=>packets.push(JSON.parse(e.data));
    sockets.push(ws);
    await once(ws,'open');
    const send=packet=>ws.send(JSON.stringify(packet));
    send({type:'join',inputVersion,mode:sockets.length===1?'create':'join',room:'林场联调',name,
      eagerPose:true,logBatch:true,poseDelta:true});
    const snapshot=await until(()=>packets.find(p=>p.type==='world_snapshot'));
    return {send,packets,snapshot};
  }
  const first=await join('先行'),other=await join('同伴');
  const dev=(action,value,index)=>first.send({type:'dev_change',action,value,index});
  let seq=0;
  const step=async frames=>{
    first.send({type:'inputs',first:seq+1,frames});
    seq+=frames.length;
    return until(()=>first.packets.find(p=>p.type==='correction'&&p.seq===seq));
  };
  const initial=step([{}, {}, {}]);
  dev('teleport','A');
  dev('axe',1);
  dev('axe',999);
  dev('guard',true);
  const before=await initial;
  assert.equal(before.inventory.axe,0);
  const spawn=published.nodes.A;
  const {pose,inventory}=await step([{}]);
  assert.equal(inventory.axe,1);
  assert.deepEqual(inventory.owned.L,[0,1]);
  assert.ok(Math.hypot(pose[0]-spawn.x,pose[1]-spawn.y)<1);
  const distance=tree=>Math.hypot(tree.x-pose[0],tree.y-pose[1]);
  const tree=published.trees.filter(t=>t.grove==='A').sort((a,b)=>distance(a)-distance(b))[0];
  const index=published.trees.indexOf(tree);
  dev('tree',1,index);
  await until(()=>other.packets.some(p=>p.type==='tree_state'&&p.index===index&&p.clearMarks));
  first.send({type:'tree_hit',index});
  await step([{}, {}, {}]);
  const cuts=player=>player.packets.filter(p=>p.type==='tree_state'&&p.index===index&&p.cut);
  assert.equal(cuts(first).length,0);
  const hit={index,x:.22,y:1,z:0,point:{x:tree.x-96,y:1,z:tree.y-64}};
  await step([{strike:true,hit,lock:index}]);
  for(let i=0;i<24&&!cuts(first).length;i++)await step(Array(3).fill({lock:index}));
  assert.equal(cuts(first).length,1);
  await until(()=>cuts(other).length);
  const logId=cuts(first)[0].log.netId;
  assert.deepEqual(cuts(other).map(p=>p.log.netId),[logId]);
  const late=await join('后来者');
  assert.ok(late.snapshot.trees.some(t=>t.index===index&&t.cut));
  assert.deepEqual(late.snapshot.logs.map(log=>log.netId),[logId]);
  const recent=player=>player.packets.findLast(p=>p.logs?.some(log=>log.netId===logId))?.logs.find(log=>log.netId===logId);
  await until(()=>recent(other)?.falling===false);
  const picked=await step([{wood:true}]);
  assert.equal(picked.held,logId,JSON.stringify({pose:picked.pose,log:recent(other)}));
  const owner=first.packets.find(p=>p.type==='welcome').playerId;
  await until(()=>recent(other)?.carrierId===owner);
  await step(Array(6).fill({}));
  const dropped=await step([{wood:true,woodId:logId,woodRelease:.01}]);
  assert.equal(dropped.held,null);
  await until(()=>recent(other)?.carrierId===null&&recent(other).height>-10);
  assert.equal(other.packets.filter(p=>p.type==='log_claimed'&&p.logId===logId).length,1);
});

test('真实输入购买、走出展位、驾驶和停车，服务端拒绝的预测不会锁住下次交易',{timeout:20000},async t=>{
  const game=await startGameServer({host:'127.0.0.1',port:0,quiet:true,development:true});
  const wsUrl='ws://127.0.0.1:'+game.port+'/ws',room='双人试车';
  const sim=createSim(published),other=createSim(published),s=sim.state;
  const net=createLanNet(sim),guest=createLanNet(other);
  t.after(async()=>{
    net.disconnect();guest.disconnect();sim.physics.reset();other.physics.reset();
    await game.close();
  });
  const {playerId}=await net.connect({wsUrl,room,mode:'create',name:'司机'});
  await guest.connect({wsUrl,room,name:'同事'});
  Object.assign(s,mirrorEntrance(cabinMirror(published)));
  let seq=0;
  async function move(controls,n=1){
    while(n>0){
      const count=Math.min(6,n);
      for(let i=0;i<count;i++){
        sim.step(1/60,controls);
        net.input(controls);
        net.tick(1/60);
        seq++;
      }
      net.tick(0,true);
      await until(()=>net.confirmedInput===seq);
      n-=count;
    }
  }
  await move({});
  net.devChange('coins',200);
  await until(()=>s.coins===200&&other.state.coins===200);
  // Only the client thinks it reached the tool counter this tick.
  Object.assign(s,{x:334.16,y:56.04,yaw:0,viewYaw:0});
  await move({trade:true});
  assert.equal(s.axe,0);
  assert.equal(s.coins,200);
  const visit=async id=>{
    net.devChange('teleport',id);
    await move({});
    const {x,y}=published.nodes[id];
    // The delivery vehicle already occupies the parking marker.
    assert.ok(Math.hypot(s.x-x,s.y-y)<(id==='2'?2.5:1),[id,s.x,s.y,s.toast].join(' '));
  };
  await visit('L');
  await move({turn:Math.PI/2});
  await move({run:1,forward:1},54);
  await move({run:1,forward:1,right:-1},42);
  await move({trade:true});
  assert.equal(s.axe,1);
  assert.equal(s.coins,170);
  await until(()=>other.state.coins===170);
  // Already equipped. A second press cannot charge the shared wallet.
  await move({trade:true});
  assert.equal(s.coins,170);
  await visit('V');
  await move({run:1,forward:1,mouseLook:true},12);
  await move({run:1,right:1,mouseLook:true},12);
  await move({look:Math.PI/2,mouseLook:true});
  await move({trade:true});
  assert.equal(s.truck?.ride,3,s.toast);
  assert.equal(s.coins,50);
  await until(()=>other.state.coins===50);
  await visit('2');
  await move({board:true});
  assert.equal(s.driving,true,s.toast);
  assert.ok(Math.hypot(s.x-s.truck.x,s.y-s.truck.y)<.01);
  await move({forward:1},45);
  assert.ok(s.truck.y<101&&s.truck.speed>0);
  await until(()=>guest.peers.get(playerId)?.target.driving);
  await move({},70);
  await move({board:true});
  assert.equal(s.driving,false);
  await until(()=>!guest.peers.get(playerId).target.driving);
  assert.equal(guest.peers.get(playerId).target.axe,1);
});

test('倒地校正带回救援编号和本地计时，缆车与救援动画只在状态切换时对齐',t=>{
  const sim=createSim(published),s=sim.state;
  t.after(()=>sim.physics.reset());
  const predictor=createPrediction(s,()=>{});
  const fall={id:7,elapsed:2,black:0,multiplayer:true,homeAt:60,started:-1000, rescuer:{private:true}};
  predictor.record({});
  const ack=correction({...s,hp:0,defeat:fall},1,false);
  assert.equal(ack.defeat.rescuer,undefined);
  assert.equal(ack.defeat.started,undefined);
  predictor.apply(ack);
  assert.equal(s.hp,0);
  assert.equal(s.defeat.id,7);
  assert.ok(Math.abs(performance.now()-s.defeat.started-2000)<100);
  predictor.record({});
  s.defeat.elapsed+=.05;
  predictor.apply(correction({...s,defeat:fall},2,false));
  assert.equal(s.defeat.elapsed,2.05);
  predictor.record({});
  predictor.apply(correction({...s,hp:100,defeat:null},3,false));
  assert.equal(s.defeat,null);
  assert.equal(s.hp,100);
  predictor.record({});
  const rescue={targetId:'p15',defeatId:8,x:20,y:5,yaw:1,air:0,elapsed:.1};
  predictor.apply(correction({...s,rescue},4,false));
  assert.deepEqual(s.rescue,rescue);
  predictor.record({});
  predictor.apply(correction({...s,rescue:null,rideHome:{elapsed:.02,progress:.01}},5,false));
  assert.equal(s.rescue,null);
  assert.equal(s.rideHome.elapsed,.02);
  predictor.record({});
  predictor.apply(correction({...s,rideHome:null},6,false));
  assert.equal(s.rideHome,null);
});

test('原木拿起和放下顺序遵循确认帧，后续的第二次拿起不被第一次拒绝回滚',t=>{
  const sim=createSim(published),s=sim.state;
  t.after(()=>sim.physics.reset());
  const predictor=createPrediction(s,()=>{});
  const carrying={netId:'log2'};
  s.carrying=carrying;
  predictor.record({wood:true});
  s.carrying=null;
  predictor.record({wood:true});
  s.carrying=carrying;
  predictor.record({wood:true});
  assert.deepEqual(predictor.apply(correction({...s,carrying:null},1,false)),{seq:1});
  assert.deepEqual(predictor.apply(correction({...s,carrying:null},3,false)),{seq:3,held:null});
});

test('房间只读姿态可供多名玩家共用，换板、换座和救援不会修改其他人的采样',async t=>{
  const {createParticipant}=await import('../packages/network/participant.ts');
  const {serverPhysics}=await import("./server-physics.ts");
  await serverPhysics();
  const {acceptPose,setPassenger}=await import('./room-pose.ts');
  const {leaveTruck}=await import('./room-trucks.ts');
  const room={players:new Map()};
  function pilot(id){
    const sim=createSim(published);
    const user={id,socket:{},room,send(){}};
    const pilot=createParticipant(sim,receive=>{
      user.controller={receive};
      return {local:true,bufferedAmount:0,send(){}};
    });
    room.players.set(id,user);
    user.controller.receive({type:'welcome',playerId:id,serverTime:performance.now(),
      players:[{id:'p',awaitingPose:true},{id:'q',awaitingPose:true}],poseDelta:true});
    t.after(()=>{pilot.disconnect?.();sim.physics.reset()});
    return {pilot,receive:user.controller.receive,peer:()=>pilot.peers.get('p')};
  }
  const a=pilot('a'),b=pilot('b');
  const source={id:'p',room,sampleAt:0};
  const truck={x:50,y:70,yaw:0,ride:5,speed:7};
  acceptPose(source,{type:'state',state:{x:50,y:70,yaw:0,air:0,hp:100,truck}});
  const sample=a.peer().target;
  assert.equal(sample,b.peer().target);
  assert.notEqual(sample,source.lastState);
  Object.freeze(sample);
  Object.freeze(sample.truck);
  const board={x:20,y:46,yaw:0};
  a.receive({type:'board_choice',boards:[{id:'p',board}]});
  assert.equal(a.peer().current.skateboard,board);
  assert.equal(b.peer().current.skateboard,undefined);
  a.receive({type:'passenger_change',id:'p',driverId:'q'});
  assert.equal(a.peer().current.passenger,'q');
  assert.equal(b.peer().target.passenger,null);
  setPassenger(source,null);
  assert.equal(a.peer().target.passenger,null);
  source.truckSlot='other';
  leaveTruck(source);
  assert.equal(sample.truck.speed,7);
  assert.equal(source.lastState.truck.speed,0);
  const defeat=Object.freeze({id:1,elapsed:1});
  const fallen=Object.freeze({...sample,defeat,hp:0});
  const rescue=Object.freeze({targetId:'p',defeatId:1,x:49,y:70,yaw:0,air:0,elapsed:.5});
  for(const {pilot,receive} of [a,b]){
    receive({type:'player_state',id:'p',at:1e8,state:fallen});
    receive({type:'player_state',id:'q',at:1e8,state:{x:49,y:70,yaw:0,air:0,rescue}});
    pilot.tick(.05);
  }
  assert.equal(defeat.rescuer,undefined);
});

test('恢复时按权威状态重建司机、货物和扛木，不重复生成原木或恢复旧交易',async t=>{
  const {createParticipant}=await import('../packages/network/participant.ts');
  const {serverPhysics}=await import("./server-physics.ts");
  await serverPhysics();
  const sim=createSim(published);
  const s=sim.state;
  t.after(()=>sim.physics.reset());
  let receive;
  const net=createParticipant(sim,listener=>{
    receive=listener;
    return {inputsOnly:true,send(){},bufferedAmount:0};
  });
  const welcome={type:'welcome',serverWorld:true,playerId:'p1',room:'松林',instance:'one',
    name:'车主',hostId:'p1',isHost:true,color:1,boardSlot:2,sharedTrucks:true,freeBoards:true,
    coins:35,serverTime:1,players:[]};
  const snapshot={type:'world_snapshot',logs:[],trees:[],bears:[]};
  receive(welcome,snapshot);
  const log={netId:'a',kind:'birch',basePrice:10,radius:.275,x:79,y:70,height:1.8,rotation:[0,0,0,1],multiplier:1};
  const pilot=correction(s,55,true);
  Object.assign(pilot,{truck:{ride:6,x:80,y:70,yaw:0,speed:0},driving:true});
  pilot.pose[0]=80;
  pilot.pose[1]=70;
  pilot.inventory.coins=35;
  const recovery={pilot,cargo:['a'],truckSlot:'p2',passenger:null,skateboard:{x:12,y:30,yaw:0},starterBoard:'p1'};
  for(let n=0;n<2;n++){
    s.x=24;s.coins=0;
    receive({...welcome,recovery},{...snapshot,logs:[log]});
    assert.equal(s.coins,35);
    assert.equal(s.x,80);
    assert.equal(s.truck.speed,0);
    assert.equal(s.driving,true);
    assert.deepEqual(s.cargo.map(l=>l.netId),['a']);
    assert.equal(s.drops.length,0);
    assert.equal(s.skateboard.x,12);
  }
  Object.assign(pilot,{held:'a',driving:false});
  receive({...welcome,recovery:{...recovery,cargo:[]}},{...snapshot,logs:[{...log,carrierId:'p1'}]});
  assert.equal(s.carrying?.netId,'a');
  assert.equal(s.cargo.length,0);
  assert.equal(net.getInfo().playerId,'p1');
});
