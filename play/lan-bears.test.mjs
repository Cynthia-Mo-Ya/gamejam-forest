import test from 'node:test';
import assert from 'node:assert/strict';
import layout from '../design/layout.json' with {type:'json'};
import {setTimeout as sleep} from 'node:timers/promises';
import {testRoom} from './test-room.mjs';
import {createSim} from '../packages/simulation/sim.ts';
import {createLanNet} from './net.js';

const bears=[{...layout.bears[0],x:82,y:70}];
async function until(check){
  const end=Date.now()+2500;
  while(!check()){
    if(Date.now()>end)assert.fail('联机同步超时');
    await sleep(10);
  }
}
async function room(t,trees=[]){
  const world=await testRoom(t,{...layout,bears,trees});
  const clients=[];
  t.after(()=>{
    for(const client of clients)client.disconnect();
  });
  async function join(x,y){
    const sim=createSim({...layout,bears,trees});
    Object.assign(sim.state,{x,y,yaw:0});
    const net=createLanNet(sim);
    clients.push(net);
    const {playerId}=await net.connect({room:'PATROL',name:'豆豆'+clients.length,
      mode:clients.length===1?'create':'join',wsUrl:world.wsUrl});
    return {...sim,net,playerId,bear:sim.state.bears[0],initialHp:sim.state.hp};
  }
  return {join,world,bear:world.state.bears[0]};
}

test('成员亲手砍树后，熊只追击并打伤该成员，不攻击近旁空手的房主',async t=>{
  const tree={kind:'birch',grove:'A',x:78,y:70};
  const {join,world,bear}=await room(t,[tree]),host=await join(82,72),member=await join(80,70);
  bear.pause=5;
  Object.assign(member.state,{yaw:Math.PI,axe:2});
  member.net.tick(.06);
  await until(()=>host.net.peers.get(member.playerId)?.target.axe===2);
  world.advance(3);
  assert.ok(!bear.chasing);
  member.step(.05,{strike:true});
  for(let i=0;i<12;i++)member.step(.05);
  assert.equal(member.state.contactId,1);
  await until(()=>world.state.trees[0].hits>0);
  assert.equal(bear.targetId,member.playerId);
  await until(()=>{
    world.advance(3);host.step(.05);host.net.tick(.05);
    member.step(.05);member.net.tick(.05);
    assert.deepEqual([host.state.hp,host.state.chase,host.state.repelPrompt],[host.initialHp,false,false]);
    return member.state.hp<member.initialHp;
  });
  assert.ok(member.state.chase);
});

test('成员空手捶熊，旁人看得到受击反应，只有出拳者被反击',async t=>{
  const {join,world,bear}=await room(t),host=await join(82,72),member=await join(80,70),observer=await join(84,70);
  await until(()=>host.net.peers.get(member.playerId)?.target.x===80);
  // Contact occurs between periodic network ticks. The hit must carry the
  // attacker's current empty-hand pose even though its tool index is zero.
  member.step(.025,{strike:true,bearIndex:0});
  for(let i=0;i<10;i++)member.step(.025);
  await until(()=>bear.denimHit==='punch');
  assert.deepEqual([bear.targetId,bear.heartDamage],[member.playerId,0]);
  world.publish();
  await until(()=>{observer.step(.05);return observer.bear.denimHit==='punch'});
  assert.equal(observer.bear.denimDuration,.38);
  await until(()=>{
    world.advance(3);host.step(.05);host.net.tick(.05);
    member.step(.05);member.net.tick(.05);
    observer.step(.05);observer.net.tick(.05);
    return member.state.hp<member.initialHp;
  });
  assert.deepEqual([host.state.hp,observer.state.hp],[host.initialHp,observer.initialHp]);
  assert.ok(!host.state.chase&&!observer.state.chase&&member.state.chase);
  assert.ok(member.state.x<80&&member.state.bearRecoil);
  assert.ok(!host.state.bearRecoil&&!observer.state.bearRecoil);
  await until(()=>observer.net.peers.get(member.playerId)?.target.bearRecoil?.left>0);
  for(let i=0;i<10;i++)member.step(.05);
  assert.ok(Math.abs(member.state.x-78.45)<1e-5);
  assert.equal(member.state.bearRecoil,null);
});

test('队友追打晕熊，其他成员能看到每一击，服务器的原木眩晕不被覆盖',async t=>{
  const {join,world,bear}=await room(t);
  await join(82,72);
  Object.assign(bear,{yaw:Math.PI,chasing:true,stun:1.8,resist:1.4,
    denimHit:'log',denimTime:1.8,denimDuration:2.5,denimYaw:1.2});
  const member=await join(80,70),observer=await join(84,70);
  await until(()=>member.bear.stun===1.8&&observer.bear.stun===1.8);
  for(const axe of [0,2]){
    const kind=axe?'tool':'punch';
    member.state.axe=axe;
    member.step(.025,{strike:true,bearIndex:0});
    for(let i=0;i<18;i++)member.step(.025);
    await until(()=>bear.followUp?.denimHit===kind);
    assert.deepEqual([bear.stun,bear.denimTime,bear.resist],[1.8,1.8,1.4]);
    world.publish();
    await until(()=>{observer.step(.025);return observer.bear.followUp?.denimHit===kind});
    assert.equal(observer.bear.followUp.denimYaw,0);
    assert.deepEqual([observer.bear.denimHit,observer.bear.denimYaw],['log',1.2]);
    for(let i=0;i<10;i++)observer.step(.05);
    assert.ok(!observer.bear.followUp&&observer.bear.denimTime>1);
  }
});

test('三人同处熊身边，只有被追的人收到预警和伤害，旧命中帧不会重复扣血',async t=>{
  const {join,world,bear}=await room(t),host=await join(84,70);
  Object.assign(bear,{chasing:true,targetId:host.playerId,attack:'bow',windup:.2,hit:.2});
  const member=await join(80,70),bystander=await join(82,72);
  await until(()=>[member,bystander].every(c=>c.bear.targetId===host.playerId));
  for(const c of [member,bystander]){
    c.step(.05);
    assert.deepEqual([c.state.hp,c.state.chase,c.state.danger,c.state.windup],[c.initialHp,false,Infinity,0]);
  }
  // The attack animation is a warning. Only the server's hit pulse deals damage.
  Object.assign(bear,{targetId:member.playerId,hit:0});
  world.publish();
  await until(()=>{
    member.step(.05);bystander.step(.05);
    return member.bear.targetId===member.playerId&&bystander.bear.targetId===member.playerId;
  });
  assert.deepEqual([member.state.hp,member.state.chase,member.state.windup],[member.initialHp,true,.2]);
  Object.assign(bear,{windup:0,hit:.2});
  world.publish();
  await until(()=>{
    member.step(.05);bystander.step(.05);
    return member.bear.hit>0&&bystander.bear.hit>0;
  });
  const afterHit=member.state.hp;
  assert.ok(afterHit<member.initialHp);
  for(let i=0;i<40;i++){member.step(.05);bystander.step(.05)}
  assert.deepEqual([member.state.hp,bystander.state.hp,bystander.state.chase],[afterHit,bystander.initialHp,false]);
  host.net.disconnect();
  await until(()=>member.net.isHost);
  assert.equal(member.bear.targetId,member.playerId);
  bystander.net.disconnect();
  bystander.step(.05);
  assert.ok(!bystander.bear.chasing&&!bystander.state.chase);
});

test('房主离开时正在蓄力的熊不会改打接管房间的玩家',async t=>{
  const {join,world,bear}=await room(t),host=await join(84,70);
  Object.assign(bear,{chasing:true,targetId:host.playerId,attack:'bow',windup:.01,yaw:Math.PI});
  const member=await join(80,70);
  await until(()=>member.bear.targetId===host.playerId);
  host.net.disconnect();
  await until(()=>member.net.isHost);
  world.advance(60);
  await until(()=>{member.step(.05);return !member.bear.chasing});
  assert.deepEqual([member.state.hp,member.state.chase,member.bear.chasing],[member.initialHp,false,false]);
});

test('成员步行放下原木后立即免受运木追击，停在旁边的车货不算随身载货',async t=>{
  const {join,world,bear}=await room(t),host=await join(84,70),member=await join(80,70);
  const s=member.state;
  bear.pause=5;
  Object.assign(s,{driving:true,truck:{ride:5,x:80,y:70,yaw:0,speed:0}});
  member.net.tick(.06);
  await until(()=>host.net.peers.get(member.playerId)?.target.driving);
  world.advance(3);
  assert.ok(!bear.chasing,'空车经过');
  s.cargo.push({});
  member.net.tick(.06);
  await until(()=>host.net.peers.get(member.playerId)?.target.loaded);
  world.advance(3);
  assert.ok(!bear.cargoChase,'客户端单独上报有货不能触发追击');
  s.truck.x=70;
  Object.assign(s,{driving:false,carrying:{kind:'birch',radius:.2}});
  member.net.tick(.06);
  await until(()=>!host.net.peers.get(member.playerId).target.loaded);
  Object.assign(bear,{visible:true,chasing:true,cargoChase:true,targetId:member.playerId,windup:.2});
  world.publish();
  await until(()=>{member.step(.05);return member.bear.cargoChase});
  assert.ok(s.chase);
  s.carrying=null;
  Object.assign(bear,{windup:0,hit:.2});
  world.publish();
  await until(()=>{member.step(.05);return member.bear.hit>0});
  assert.deepEqual([s.hp,s.chase,s.danger,s.windup],[member.initialHp,false,Infinity,0]);
});
