import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {testRoom} from './test-room.mjs';
import {createSim} from '../packages/simulation/sim.ts';
import {createLanNet} from './net.js';

const layout=JSON.parse(await readFile(new URL('../design/layout.json',import.meta.url),'utf8'));
async function until(check){
  const end=Date.now()+2500;
  while(!check()){
    if(Date.now()>end)assert.fail('联机同步超时');
    await sleep(5);
  }
}

async function room(t,bears=[]){
  const world=await testRoom(t,{...layout,trees:[],bears});
  const clients=[],{wsUrl}=world;
  world.physics.spawnRemoteLog({netId:'pine',x:81,y:70,height:world.ground(81,70)+.23,radius:.23});
  t.after(()=>{for(const client of clients)client.net.disconnect()});
  async function join(x,y){
    const sim=createSim({...layout,trees:[],bears});
    Object.assign(sim.state,{x,y,yaw:0,pitch:-.07});
    const net=createLanNet(sim);
    const {playerId}=await net.connect({mode:clients.length?'join':'create',room:'WOOD',
      wsUrl,name:'豆豆'+clients.length});
    const client={...sim,net,playerId};
    clients.push(client);
    return client;
  }
  return {join,clients,wsUrl,world};
}

async function pickUp(world,clients,sender){
  const host=clients[0];
  await until(()=>host.net.peers.size===clients.length-1&&[...host.net.peers.values()].every(p=>p.lastSeen!=null));
  const log=world.state.drops[0];
  host.net.tick(.07);
  await until(()=>clients.every(c=>c.state.drops.length===1));
  sender.step(.02,{wood:true});
  const woodLog=sender.state.carrying;
  assert.equal(woodLog?.netId,log.netId);
  for(let i=0;i<25;i++)sender.step(.04);
  sender.net.tick(.06);
  await until(()=>log.carrierId===sender.playerId);
  return {log,woodLog};
}

for(const [title,from,to] of [['房主抛向成员',0,1],['成员抛向房主',1,0],['成员抛向另一名成员',1,2]]){
  test('联机抛木 · '+title+'，命中只眩晕一次，旁观者看到同一根木头落下',async t=>{
    const {join,clients,world}=await room(t);
    for(let i=0;i<3;i++)await join(...(i===from?[80,70]:i===to?[89,70]:[84,74]));
    const host=clients[0],sender=clients[from],victim=clients[to];
    const {log,woodLog}=await pickUp(world,clients,sender);
    sender.step(.02,{woodLog,woodHold:1.05});
    assert.equal(sender.state.throwAim.target?.player,victim.playerId);
    // A world tick containing the pickup is already on its way to the sender.
    host.net.tick(.07);
    sender.step(.02,{woodLog,woodRelease:1.1});
    assert.equal(sender.state.carrying,null);
    await until(()=>log.inFlight);
    assert.equal(log.carrierId,null);
    assert.ok(woodLog.inFlight&&woodLog.height>0);
    world.advance(5);
    host.net.tick(.08);
    await until(()=>clients.every(c=>c.state.drops[0]?.inFlight));
    for(const c of clients)assert.equal(c.physics.pick(c.state.drops[0]),false);

    const initialHp=victim.state.hp;
    for(let i=0;i<30&&log.inFlight;i++){
      world.advance(3);
    }
    assert.ok(!log.inFlight&&log.x>86);
    world.publish();
    await until(()=>victim.state.reaction&&clients.every(c=>!c.state.drops[0]?.inFlight));
    assert.equal(victim.state.reaction.by,sender.playerId);
    assert.equal(victim.state.reaction.kind,'log');
    victim.net.tick(.06);
    await until(()=>clients.every(c=>c===victim||c.net.peers.get(victim.playerId)?.target.reaction?.kind==='log'));
    assert.match(sender.state.toast,/原木砸晕/);
    for(const c of clients)if(c!==victim)assert.equal(c.state.reaction,null);
    const start=victim.state.x;
    victim.step(.1,{forward:1});
    assert.equal(victim.state.x,start);
    for(let i=0;i<20;i++)victim.step(.1);
    assert.equal(victim.state.hp,initialHp);
    assert.equal(victim.state.reaction,null);
    victim.step(.1,{forward:1});
    assert.ok(victim.state.x>start);
  });
}

test('联机抛木 · 成员短按放下不触发抛掷，原木落地仍可领取',async t=>{
  const {join,clients,world}=await room(t);
  const host=await join(84,74),sender=await join(80,70);
  const {log,woodLog}=await pickUp(world,clients,sender);
  sender.step(.02,{woodLog,woodRelease:.11});
  await until(()=>!log.carrierId);
  world.advance(60);world.publish();
  host.net.tick(.07);
  await until(()=>Math.abs(woodLog.height-log.height)<.001);
  assert.ok(!log.inFlight&&!woodLog.inFlight&&Math.abs(log.x-80)<.3);
  sender.step(.02,{wood:true});
  assert.equal(sender.state.carrying,woodLog);
  await until(()=>log.carrierId===sender.playerId);
});

test('联机抛木 · 成员抛木命中护林熊，服务器结算眩晕并通知成员',async t=>{
  const {join,clients,world}=await room(t,[{...layout.bears[0],x:89,y:70}]);
  const host=await join(84,74),sender=await join(80,70);
  const {log,woodLog}=await pickUp(world,clients,sender);
  world.state.bears[0].pause=5;
  sender.step(.02,{woodLog,woodRelease:1.1});
  await until(()=>log.inFlight);
  for(let i=0;i<25&&log.inFlight;i++)world.advance(3);
  world.publish();
  assert.ok(world.state.bears[0].stun>2);
  host.net.tick(.07);
  await until(()=>{sender.step(.02);return sender.state.bears[0].stun>2});
  assert.equal(sender.state.bears[0].denimHit,'log');
  assert.match(sender.state.toast,/原木砸晕/);
});

test('联机抛木 · 飞行时房主离开，服务器继续模拟直至落地且不会重复命中',async t=>{
  const {join,clients,world}=await room(t);
  const host=await join(80,70),next=await join(89,70);
  const {woodLog}=await pickUp(world,clients,host);
  host.step(.04,{woodLog,woodRelease:1.1});
  host.net.tick(.07);
  await until(()=>world.state.drops[0]?.inFlight);
  world.advance(5);
  await until(()=>next.state.drops[0]?.inFlight);
  const log=next.state.drops[0];
  host.net.disconnect();
  await until(()=>next.net.isHost);
  assert.ok(log.inFlight);
  world.advance(120);world.publish();
  await until(()=>!log.inFlight);
  assert.ok(Math.abs(log.height-next.ground(log.x,log.y)-log.radius)<.05);
  assert.equal(next.state.reaction,null);
});

test('联机抛木 · 成员不能自行判定命中、抛出未领取的原木或提交异常抛物线',async t=>{
  const {join,wsUrl,world}=await room(t);
  const host=await join(84,74),victim=await join(89,70);
  const socket=new WebSocket(wsUrl);
  t.after(()=>socket.close());
  let id;
  const send=msg=>socket.send(JSON.stringify(msg));
  socket.onopen=()=>send({type:'join',mode:'join',room:'WOOD',name:'测试'});
  socket.onmessage=e=>{
    const msg=JSON.parse(e.data);
    if(msg.type==='welcome')id=msg.playerId;
  };
  await until(()=>id&&host.net.peers.has(id)&&victim.net.peers.has(id));
  const log=world.state.drops[0];
  host.net.tick(.07);
  const pose=x=>send({type:'state',state:{x,y:70,air:0,hp:100}});
  pose(80);
  send({type:'log_hit',targetId:victim.playerId,throwerId:id,yaw:0});
  const drop={type:'log_drop',logId:log.netId,x:80,y:70,height:host.ground(80,70)+1.25,rotation:[0,0,0,1]};
  const throwSpec={yaw:0,pitch:0,charge:1};
  send({...drop,throwSpec});
  pose(80.1);
  await until(()=>[host,victim].every(c=>c.net.peers.get(id)?.target.x===80.1));
  assert.equal(victim.state.reaction,null);
  assert.equal(log.x,81);
  send({type:'log_pick',logId:log.netId});
  await until(()=>log.carrierId===id);
  for(const bad of [{throwSpec,x:115},{throwSpec:{...throwSpec,charge:5}},{throwSpec,rotation:[0,0,0,0]}]){
    send({...drop,...bad});
    await until(()=>!log.carrierId);
    assert.ok(!log.inFlight&&Math.abs(log.x-80.1)<.01);
    send({type:'log_pick',logId:log.netId});
    await until(()=>log.carrierId===id);
  }
  send(drop);
  await until(()=>!log.carrierId);
  assert.ok(!log.inFlight);
  assert.equal(log.x,drop.x);
});
