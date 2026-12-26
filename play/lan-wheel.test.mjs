import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import layout from '../design/layout.json' with {type:'json'};
import {testRoom} from './test-room.mjs';
import {createSim} from '../packages/simulation/sim.js';
import {createLanNet} from './net.js';
import {rugDepth,rugU,spinSeconds} from '../packages/gameplay/casino.js';

const {Z,T}=layout.nodes,x=Z.x+rugDepth,y=Z.y+rugU;
async function until(check,label){
  for(let i=0;i<250;i++){if(check())return;await wait(10)}
  assert.fail(label);
}

async function fixture(t,count=1){
  const field={...layout,tutorial:false,bears:[],trees:[]};
  // Only the room draws a green pocket. Every player's local draw would lose.
  const room=await testRoom(t,field,()=>.5/37);
  const logs=Array.from({length:count},(_,i)=>room.physics.spawnRemoteLog({
    netId:'stake_'+i,kind:'birch',basePrice:10,x,y:y+i*1.6,height:room.ground(x,y)+.35,kinematic:true
  }));
  let serial=0;
  async function join(){
    const sounds=[];
    const sim=createSim(field,event=>sounds.push(event),()=>1.5/37);
    const net=createLanNet(sim);
    t.after(()=>{net.disconnect();sim.physics.reset()});
    const {playerId:id}=await net.connect({wsUrl:room.wsUrl,room:'wood',mode:serial?'join':'create',name:'木工'+(++serial)});
    const s=sim.state;
    await until(()=>s.roulette.mine!=null,'收到开局世界');
    Object.assign(s,{x:x-1,y,yaw:0});
    const step=(c={})=>{sim.step(.05,c);net.tick(.05)};
    step();
    return {id,s,net,step,table:s.roulette,sim,sounds};
  }
  async function deposit(p,i=0){
    const log=logs[i];
    Object.assign(p.s,{x:x-1,y:log.y,yaw:0});
    p.step({wood:true});
    await until(()=>log.carrierId===p.id,'房间确认抬起');
    p.sim.physics.moveGrip({x,y:room.ground(x,y)+.55,z:y+i*1.6});
    p.step({wood:true});
    await until(()=>!log.carrierId,'房间接手掉落');
    // Advancing a client before the room cannot grant a local wager.
    for(let k=0;k<25;k++)p.step();
    assert.equal(p.table.mine.length,0);
    room.advance(130);room.publish();
    await until(()=>p.table.mine.some(l=>l.netId===log.netId),'房间判定地毯停稳');
  }
  return {join,room,logs,deposit};
}

test('抽奖屋按房间时钟开转，旁观、暂停、晚加入、中奖取回和交货趟次同步',async t=>{
  const {join,room,deposit}=await fixture(t);
  const a=await join(),b=await join();
  await deposit(a);
  a.step({bet:'green'});
  await until(()=>b.table.bet==='green','队友看见选色');
  assert.equal(b.table.mine.length,0);
  assert.equal(b.table.settling,false);
  b.step({trade:true});
  a.step({trade:true});
  await until(()=>a.table.round?.rolling&&b.table.round?.rolling,'两端开转');
  assert.equal(b.table.round.by,a.id);
  room.advance(180);room.publish();
  const c=await join();
  await until(()=>b.table.round.elapsed>=2.9,'旁观进度');
  for(const p of [a,b,c]){
    assert.equal(p.table.round.id,1);
    assert.equal(p.table.round.index,0);
    assert.ok(Math.abs(p.table.round.elapsed-3)<.1);
    assert.equal(p.table.round.logs[0],p.s.drops[0]);
    assert.equal(p.sim.physics.pick(p.s.drops[0]),false);
  }
  room.advance(340);
  await until(()=>[a,b,c].every(p=>!p.table.round.rolling&&p.s.drops[0]?.multiplier===35),'统一结算');
  assert.equal(c.table.round.elapsed,spinSeconds);
  a.step({wood:true});
  await until(()=>room.state.drops[0]?.carrierId===a.id,'中奖取回');
  Object.assign(a.s,{x:T.x,y:T.y,deliveryChase:true});
  a.step();
  await until(()=>[a,b,c].every(p=>p.sounds.includes('millBell')),'进站驱熊钟');
  a.step({trade:true});
  await until(()=>[a,b,c].every(p=>p.s.coins===350&&p.s.trips===1&&!p.s.drops.length),'只按房间确认的倍率及趟次交货');
  assert.equal(room.state.trips,1);
  const late=await join();
  assert.equal(late.s.trips,1);
  assert.ok(late.s.bellTime>0);
  assert.ok(!late.sounds.includes('millBell'));
  for(let i=0;i<60;i++)late.net.tick(.05,true);
  assert.equal(late.s.bellTime,0,'打开菜单仍按联机时间结束敲钟动画');
  for(const p of [a,b,c])assert.equal(p.sounds.filter(s=>s==='millBell').length,1);
});

test('同桌并发只开一轮，押注人离场后仍由房间结算，不动队友的原木',async t=>{
  const {join,room,deposit}=await fixture(t,2);
  const a=await join(),b=await join();
  await deposit(a);await deposit(b,1);
  await until(()=>a.table.logs.length===2&&b.table.logs.length===2,'看见两根原木');
  for(const p of [a,b]){
    assert.equal(p.table.mine.length,1);
    p.step({bet:'red'});p.step({trade:true});
  }
  await until(()=>a.table.round?.rolling&&b.table.round?.rolling,'房间锁定一轮');
  const [owner,other]=a.table.round.by===a.id?[a,b]:[b,a];
  const keep=other.table.mine[0].netId;
  assert.equal(other.table.round.logs.length,1);
  assert.notEqual(other.table.round.logs[0].netId,keep);
  owner.net.disconnect();
  await until(()=>other.net.peers.size===0,'押注人退出');
  room.advance(530);room.publish();
  await until(()=>!other.table.round.rolling&&other.s.drops.length===1,'仅移除押错的原木');
  assert.equal(other.s.drops[0].netId,keep);
  assert.equal(other.s.coins,0);
  const c=await join();
  assert.deepEqual(c.s.drops.map(l=>l.netId),[keep]);
  assert.equal(c.table.round.id,1);
});
