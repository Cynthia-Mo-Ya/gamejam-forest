import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {testRoom} from './test-room.mjs';
import {createSim} from '../packages/simulation/sim.ts';
import {createLanNet} from './net.ts';

const layout=JSON.parse(await fs.readFile(new URL('../design/layout.json',import.meta.url),'utf8'));
const waitFor=(check,label,limit=2500)=>new Promise((resolve,reject)=>{
  const start=Date.now(),tick=()=>{
    if(check())return resolve();
    if(Date.now()-start>limit)return reject(new Error(label+' 同步超时'));
    setTimeout(tick,15);
  };tick();
});

test('联机同步牛仔招式距离、白烟余时和熊受击反应字段',async t=>{
  const world=await testRoom(t,layout);
  const url=world.wsUrl;
  const host=createSim(structuredClone(layout)),client=createSim(structuredClone(layout));
  const a=createLanNet(host),b=createLanNet(client);
  try{
    const ai=await a.connect({mode:'create',room:'DENIM',name:'房主',wsUrl:url});
    const bi=await b.connect({room:'DENIM',name:'队友',wsUrl:url});
    Object.assign(client.state,{x:43,y:79,jeans:2,repelSkill:4,repelTime:.63,repelYaw:.9,
      clampReach:2.04,springReach:1.72,gasLeft:2.68});
    await waitFor(()=>{
      b.tick(.06);
      const remote=a.peers.get(bi.playerId)?.target;
      return remote?.gasLeft>2.6;
    },'玩家状态');
    const remote=a.peers.get(bi.playerId).target;
    a.tick(.06);
    const current=a.peers.get(bi.playerId).current;
    assert.deepEqual([current.jeans,current.repelSkill],[2,4]);
    assert.deepEqual([remote.clampReach,remote.springReach,remote.gasLeft],[2.04,1.72,2.68]);

    const bear=world.state.bears[0];
    Object.assign(bear,{visible:true,denimHit:'spin',denimTime:.56,denimDuration:.8,
      denimYaw:1.14,launchHeight:.73,gasFlee:2.1,resist:1.8,hitFlee:2.7});
    await waitFor(()=>{
      world.publish();b.tick(.07);client.step(.05,{});
      const synced=client.state.bears[0];
      return synced.denimHit==='spin'&&Math.abs(synced.denimYaw-1.14)<.01;
    },'熊状态');
    const synced=client.state.bears[0];
    assert.deepEqual([synced.denimDuration,synced.gasFlee,synced.resist,synced.hitFlee],[.8,2.1,1.8,2.7]);
    assert.ok(synced.launchHeight>.1);
    assert.equal(ai.isHost,true);
  }finally{
    a.disconnect();b.disconnect();
  }
});

test('碎心进度随快照和世界帧同步，断帧或重复旧包不会常亮，换房主和重连保留累计伤害',async t=>{
  const world=await testRoom(t,layout);
  const room={room:'HEART',wsUrl:world.wsUrl};
  const host=createSim(structuredClone(layout)),client=createSim(structuredClone(layout));
  const a=createLanNet(host),b=createLanNet(client);
  const first=world.state.bears[0],other=client.state.bears[0];
  const heart=bear=>[bear.heartDamage,bear.heartStage,bear.heartTime];
  try{
    Object.assign(first,{heartDamage:1,heartStage:1,heartTime:.4});
    await a.connect({...room,mode:'create',name:'房主'});
    await b.connect({...room,name:'队友'});
    await waitFor(()=>other.heartDamage===1,'加入时的受击快照');
    assert.deepEqual(heart(other),[1,1,.4]);
    for(let i=0;i<5;i++)client.step(.1);
    assert.deepEqual(heart(other),[1,1,0]);
    assert.equal(first.heartTime,.4);

    // 重复发送相同世界帧，不应重播已经结束的动画。
    first.resist=.37;
    world.publish();
    await waitFor(()=>{client.step(.01);return other.resist===.37},'重复的世界帧');
    assert.deepEqual(heart(other),[1,1,0]);
    Object.assign(first,{heartDamage:2,heartStage:1,heartTime:1.1});
    world.publish();
    await waitFor(()=>{client.step(.05);return other.heartDamage===2},'同级裂纹的第二次受击');
    assert.deepEqual(heart(other),[2,1,1.05]);

    // 最后一个包抵达成员之后，来不及走下一个模拟帧就发生房主迁移。
    Object.assign(first,{heartDamage:4,heartStage:2,heartTime:.72,resist:1.8,launchHeight:.3,flight:null});
    world.publish();
    a.disconnect();
    await waitFor(()=>b.isHost,'房主接管');
    client.step(.1);
    assert.deepEqual(heart(other),[4,2,.62]);
    assert.equal(other.resist,1.8);
    assert.equal(other.launchHeight,.3,'换房主不改变服务器发来的高度');
    await a.connect({...room,name:'房主'});
    const rejoined=host.state.bears[0];
    await waitFor(()=>rejoined.heartTime===.72,'重连快照');
    assert.deepEqual(heart(rejoined),[4,2,.72]);
    Object.assign(first,{heartDamage:5,heartStage:3,heartTime:1.1,hitFlee:3.2,retreat:true,safeFlee:1.25});
    world.publish();
    await waitFor(()=>{host.step(.05);return rejoined.heartStage===3},'心碎撤退');
    assert.deepEqual(heart(rejoined),[5,3,1.05]);
    assert.equal(rejoined.hitFlee,3.2);
    for(let i=0;i<12;i++)host.step(.1);
    b.disconnect();
    await waitFor(()=>a.isHost,'消退后再次接管');
    assert.deepEqual(heart(rejoined),[5,3,0]);
    assert.deepEqual([rejoined.retreat,rejoined.safeFlee],[true,1.25]);
  }finally{
    a.disconnect();b.disconnect();
  }
});

test('成员在两次发包之间换工具实击只眩晕，屁股顶中才由服务器结算并同步裂心',async t=>{
  const world=await testRoom(t,layout);
  const room={room:'HIT',wsUrl:world.wsUrl};
  const host=createSim({...structuredClone(layout),trees:[]}),client=createSim({...structuredClone(layout),trees:[]});
  const a=createLanNet(host),b=createLanNet(client);
  const bear=world.state.bears[0],remote=client.state.bears[0];
  try{
    Object.assign(bear,{x:145.93,y:72,yaw:Math.PI,visible:true,chasing:true,rest:4,cooldown:.9});
    await a.connect({...room,mode:'create',name:'房主'});
    const {playerId}=await b.connect({...room,name:'队友'});
    await waitFor(()=>remote.x===145.93,'熊的位置');

    // 故意不走周期发包。必须由工具命中事件先补发装备、位置和朝向。
    Object.assign(client.state,{x:144,y:72,yaw:0,axe:2,chase:true});
    client.step(.05,{strike:true,bearIndex:0});
    for(let i=0;i<10;i++)client.step(.05);
    await waitFor(()=>bear.stun>0,'服务器确认工具命中');
    // The server can finish the hit before the other socket dispatches its
    // first player sample. Observe the receiver without sending a new pose.
    await waitFor(()=>a.peers.get(playerId)?.target?.swing>0,'房主收到这一击的姿态');
    const source=a.peers.get(playerId).target;
    assert.deepEqual([source.axe,source.x,source.y,source.yaw],[2,144,72,0]);
    assert.ok(source.swing>0&&source.swingTool===source.axe);
    assert.deepEqual([bear.heartDamage,bear.heartStage,bear.heartTime,bear.hitFlee],[0,0,0,0]);
    world.publish();
    await waitFor(()=>{client.step(.05);return remote.stun>0},'成员看到眩晕');
    assert.deepEqual([remote.heartDamage,remote.heartTime],[0,0]);

    Object.assign(bear,{stun:0,resist:0});
    world.publish();
    await waitFor(()=>{client.step(.05);return !remote.stun},'眩晕恢复');
    client.step(.05,{attack:1});
    for(let i=0;i<5;i++)client.step(.05);
    await waitFor(()=>bear.heartDamage===1,'服务器确认屁股命中');
    assert.equal(remote.heartDamage,0,'成员不自行结算爱心');
    world.publish();
    await waitFor(()=>{client.step(.05);return remote.heartDamage===1},'成员收到裂心');
    assert.equal(remote.heartStage,bear.heartStage);
    assert.ok(remote.heartTime>0&&remote.heartTime<=bear.heartTime);
    world.advance(6);
    assert.ok(bear.flight&&bear.launchHeight>0);
    world.publish();
    a.disconnect();
    await waitFor(()=>b.isHost,'弹飞途中接管');
    client.step(.01);
    assert.ok(remote.flight&&remote.launchHeight>0);
    world.advance(30);world.publish();
    await waitFor(()=>{client.step(.06);return !remote.flight&&remote.launchHeight<.001},'服务器弹飞落地');
    assert.equal(remote.flight,null);
    client.step(.1);
    assert.equal(remote.launchHeight,0);
    assert.equal(remote.heartDamage,1);
  }finally{
    a.disconnect();b.disconnect();
  }
});

test('同房共用的巡林熊更新可以只读，两个玩家的追击动画和结束计时互不干扰',async t=>{
  const {syncBears}=await import('../packages/network/bear-sync.ts');
  const {packBear}=await import('../packages/protocol/world-sync.ts');
  const make=()=>{
    const sim=createSim({...layout,bears:[layout.bears[0]]});
    t.after(()=>sim.physics.reset());
    return {replica:syncBears(sim),bear:sim.state.bears[0]};
  };
  const first=make(),second=make();
  const followUp=Object.freeze({denimHit:'log',denimTime:.5,denimDuration:.8,denimYaw:1});
  const flight=Object.freeze({age:.2,yaw:1,duration:1});
  const packet=Object.freeze(packBear({x:60,y:62,followUp,flight,heartStage:1,heartDamage:2,heartTime:.6}));
  first.replica.receive(packet,0);
  second.replica.receive(packet,0);
  first.replica.tick(.2);
  second.replica.tick(.1);
  assert.ok(Math.abs(first.bear.heartTime-.4)<1e-6);
  assert.equal(second.bear.heartTime,.5);
  assert.equal(first.bear.followUp.denimTime,.3);
  assert.equal(second.bear.followUp.denimTime,.4);
  first.replica.leave();
  first.bear.flight.age=.8;
  assert.equal(second.bear.flight.age,.2);
  assert.equal(packet.followUp.denimTime,.5);
  assert.equal(packet.flight.age,.2);
  assert.equal(packet.heartTime,.6);
});
