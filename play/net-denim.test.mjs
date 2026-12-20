import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {startLanServer} from '../server/lan-server.mjs';
import {createSim} from './sim.js';
import {createLanNet} from './net.js';

const layout=JSON.parse(await fs.readFile(new URL('../design/layout.json',import.meta.url),'utf8'));
const waitFor=(check,label,limit=2500)=>new Promise((resolve,reject)=>{
  const start=Date.now(),tick=()=>{
    if(check())return resolve();
    if(Date.now()-start>limit)return reject(new Error(label+' 同步超时'));
    setTimeout(tick,15);
  };tick();
});

test('联机同步牛仔招式距离、白烟余时和熊受击反应字段',async()=>{
  const server=await startLanServer({port:0,host:'127.0.0.1',quiet:true});
  const url=`ws://127.0.0.1:${server.port}/ws`;
  const host=createSim(structuredClone(layout)),client=createSim(structuredClone(layout));
  const a=createLanNet(host),b=createLanNet(client);
  try{
    const ai=await a.connect({mode:'create',serverWorld:false,room:'DENIM',name:'房主',wsUrl:url});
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

    const bear=host.state.bears[0];
    Object.assign(bear,{visible:true,denimHit:'spin',denimTime:.56,denimDuration:.8,
      denimYaw:1.14,launchHeight:.73,gasFlee:2.1,resist:1.8,hitFlee:2.7});
    await waitFor(()=>{
      a.tick(.07);b.tick(.07);client.step(.05,{});
      const synced=client.state.bears[0];
      return synced.denimHit==='spin'&&Math.abs(synced.denimYaw-1.14)<.01;
    },'熊状态');
    const synced=client.state.bears[0];
    assert.deepEqual([synced.denimDuration,synced.gasFlee,synced.resist,synced.hitFlee],[.8,2.1,1.8,2.7]);
    assert.ok(synced.launchHeight>.1);
    assert.equal(ai.isHost,true);
  }finally{
    a.disconnect();b.disconnect();await server.close();
  }
});

test('碎心进度随快照和世界帧同步，断帧或重复旧包不会常亮，换房主和重连保留累计伤害',async()=>{
  const server=await startLanServer({port:0,host:'127.0.0.1',quiet:true});
  const room={room:'HEART',wsUrl:`ws://127.0.0.1:${server.port}/ws`};
  const host=createSim(structuredClone(layout)),client=createSim(structuredClone(layout));
  const a=createLanNet(host),b=createLanNet(client);
  const first=host.state.bears[0],other=client.state.bears[0];
  const heart=bear=>[bear.heartDamage,bear.heartStage,bear.heartTime];
  try{
    Object.assign(first,{heartDamage:1,heartStage:1,heartTime:.4});
    await a.connect({...room,mode:'create',serverWorld:false,name:'房主'});
    await b.connect({...room,name:'队友'});
    await waitFor(()=>other.heartDamage===1,'加入时的受击快照');
    assert.deepEqual(heart(other),[1,1,.4]);
    for(let i=0;i<5;i++)client.step(.1);
    assert.deepEqual(heart(other),[1,1,0]);
    assert.equal(first.heartTime,.4);

    // 房主看地图时模拟暂停，网络仍会把同一帧发给成员。
    first.resist=.37;
    a.tick(.07);
    await waitFor(()=>{client.step(.01);return other.resist===.37},'重复的世界帧');
    assert.deepEqual(heart(other),[1,1,0]);
    Object.assign(first,{heartDamage:2,heartStage:1,heartTime:1.1});
    a.tick(.07);
    await waitFor(()=>{client.step(.05);return other.heartDamage===2},'同级裂纹的第二次受击');
    assert.deepEqual(heart(other),[2,1,1.05]);

    // 最后一个包抵达成员之后，来不及走下一个模拟帧就发生房主迁移。
    Object.assign(first,{heartDamage:4,heartStage:2,heartTime:.72,resist:1.8,launchHeight:.3,flight:null});
    a.tick(.07);
    a.disconnect();
    await waitFor(()=>b.isHost,'房主接管');
    assert.deepEqual(heart(other),[4,2,.72]);
    assert.equal(other.resist,1.8);
    assert.equal(other.launchHeight,0,'只有离地高度、没有弹道时接管即落地');
    client.step(.1);
    assert.deepEqual(heart(other),[4,2,.62]);

    await a.connect({...room,name:'房主'});
    await waitFor(()=>first.heartTime===.62,'重连快照');
    assert.deepEqual(heart(first),[4,2,.62]);
    Object.assign(other,{heartDamage:5,heartStage:3,heartTime:1.1,hitFlee:3.2,retreat:true,safeFlee:1.25});
    b.tick(.07);
    await waitFor(()=>{host.step(.05);return first.heartStage===3},'心碎撤退');
    assert.deepEqual(heart(first),[5,3,1.05]);
    assert.equal(first.hitFlee,3.2);
    for(let i=0;i<12;i++)host.step(.1);
    b.disconnect();
    await waitFor(()=>a.isHost,'消退后再次接管');
    assert.deepEqual(heart(first),[5,3,0]);
    assert.deepEqual([first.retreat,first.safeFlee],[true,1.25]);
  }finally{
    a.disconnect();b.disconnect();await server.close();
  }
});

test('成员在两次发包之间换工具实击只眩晕，屁股顶中才由房主结算并同步裂心',async()=>{
  const server=await startLanServer({port:0,host:'127.0.0.1',quiet:true});
  const room={room:'HIT',wsUrl:`ws://127.0.0.1:${server.port}/ws`};
  const host=createSim({...structuredClone(layout),trees:[]}),client=createSim({...structuredClone(layout),trees:[]});
  const a=createLanNet(host),b=createLanNet(client);
  const bear=host.state.bears[0],remote=client.state.bears[0];
  try{
    Object.assign(bear,{x:145.93,y:72,yaw:Math.PI,visible:true,chasing:true,rest:4,cooldown:.9});
    await a.connect({...room,mode:'create',serverWorld:false,name:'房主'});
    const {playerId}=await b.connect({...room,name:'队友'});
    await waitFor(()=>remote.x===145.93,'熊的位置');

    // 故意不走周期发包。必须由工具命中事件先补发装备、位置和朝向。
    Object.assign(client.state,{x:144,y:72,yaw:0,axe:2,chase:true});
    client.step(.05,{strike:true,bearIndex:0});
    for(let i=0;i<10;i++)client.step(.05);
    await waitFor(()=>bear.stun>0,'房主确认工具命中');
    const source=a.peers.get(playerId).target;
    assert.deepEqual([source.axe,source.x,source.y,source.yaw],[2,144,72,0]);
    assert.ok(source.swing>0&&source.swingTool===source.axe);
    assert.deepEqual([bear.heartDamage,bear.heartStage,bear.heartTime,bear.hitFlee],[0,0,0,0]);
    a.tick(.07);
    await waitFor(()=>{client.step(.05);return remote.stun>0},'成员看到眩晕');
    assert.deepEqual([remote.heartDamage,remote.heartTime],[0,0]);

    Object.assign(bear,{stun:0,resist:0});
    a.tick(.07);
    await waitFor(()=>{client.step(.05);return !remote.stun},'眩晕恢复');
    client.step(.05,{attack:1});
    for(let i=0;i<5;i++)client.step(.05);
    await waitFor(()=>bear.heartDamage===1,'房主确认屁股命中');
    assert.equal(remote.heartDamage,0,'成员不自行结算爱心');
    a.tick(.07);
    await waitFor(()=>{client.step(.05);return remote.heartDamage===1},'成员收到裂心');
    assert.equal(remote.heartStage,bear.heartStage);
    assert.ok(remote.heartTime>0&&remote.heartTime<=bear.heartTime);
    host.step(.1);
    assert.ok(bear.flight&&bear.launchHeight>0);
    a.tick(.07);
    a.disconnect();
    await waitFor(()=>b.isHost,'弹飞途中接管');
    assert.ok(remote.flight&&remote.launchHeight>0);
    for(let i=0;i<6;i++)client.step(.06);
    assert.equal(remote.flight,null);
    assert.equal(remote.launchHeight,0);
    assert.equal(remote.heartDamage,1);
  }finally{
    a.disconnect();b.disconnect();await server.close();
  }
});
