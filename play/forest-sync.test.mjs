import test from 'node:test';
import assert from 'node:assert/strict';
import {createForestWorldState,createForestReceiver,packForestState,tickForestTracks} from '../packages/gameplay/forest-sync.ts';

function state(){
  return {trips:0,bellTime:0,bearTracks:[],bearBarriers:[
    {bridge:'U',type:'log',x:20,y:30,yaw:1,length:4.5,radius:.29,progress:0,roll:0,ttl:0,active:false,owner:null},
    {bridge:'U',type:'rock',x:25,y:31,yaw:1,length:0,radius:.81,progress:0,roll:0,ttl:0,active:false,owner:null},
  ]};
}

test('房间交货只累计一次，警钟、脚印和路障可由晚加入者完整恢复',()=>{
  const host=state(),world=createForestWorldState(host);
  host.bearTracks.push({id:1,x:22,y:31,yaw:.3,life:14,kind:'river'});
  Object.assign(host.bearBarriers[0],{y:24.2,progress:.76,active:true,owner:'bear-7'});
  assert.equal(world.delivery(),1);
  assert.equal(world.delivery(),2);
  world.ring();
  world.tick(.3);
  const packet={forest:world.pack(true)};
  const guest=state(),sounds=[];
  const receive=createForestReceiver(guest,sound=>sounds.push(sound));
  receive(packet,true);
  assert.equal(guest.trips,2);
  assert.equal(guest.bellTime,2.5);
  assert.deepEqual(guest.bearTracks,host.bearTracks);
  assert.equal(guest.bearBarriers[0].y,24.2);
  assert.equal(guest.bearBarriers[0].owner,'bear-7');
  assert.deepEqual(sounds,[]);
  receive(packet);
  assert.deepEqual(sounds,[]);
  for(let i=0;i<6;i++)world.tick(.5);
  receive({forest:packForestState(host)});
  assert.equal(guest.bellTime,0);
  assert.deepEqual(sounds,[]);
  world.ring();
  receive({forest:world.pack()});
  assert.deepEqual(sounds,['millBell']);
});

test('远端脚印按本地帧过期，不等待下一个服务器包',()=>{
  const s=state();
  s.bearTracks=[{id:1,x:0,y:0,yaw:0,life:.1,kind:'river'}];
  tickForestTracks(s,.06);
  assert.equal(s.bearTracks.length,1);
  tickForestTracks(s,.05);
  assert.equal(s.bearTracks.length,0);
});

test('没有脚印或路障变化时，晚加入的完整森林包仍可接收',()=>{
  const host=state(),world=createForestWorldState(host);
  host.bearTracks.length=0;
  const packet=world.pack(true);
  assert.deepEqual(packet.tracks,[]);
  assert.equal(packet.barriers.length,2);
  const guest=state();
  guest.bearTracks=[{id:9,x:0,y:0,yaw:0,life:1,kind:'river'}];
  createForestReceiver(guest)(packet,true);
  assert.deepEqual(guest.bearTracks,[]);
});

test('快照不会消耗增量基线，静止道路不重复发送，新脚印只发送一次',()=>{
  const s=state(),world=createForestWorldState(s);
  s.bearTracks.push({id:1,x:20,y:30,yaw:0,life:16,kind:'river'});
  assert.equal(world.pack(true).tracks.length,1);
  const first=world.pack();
  assert.equal(first.tracks.length,1);
  assert.equal(world.pack(),undefined);
  s.bearTracks.push({id:2,x:21,y:30,yaw:.1,life:16,kind:'river'});
  assert.deepEqual(world.pack().tracks.map(track=>track.id),[2]);
  s.bearBarriers[1].progress=.2;
  const road=world.pack();
  assert.equal(road.barriers.length,1);
  assert.equal(world.pack(),undefined);
});

test('脚印从队尾追加时跳过旧记录，移除队首或整批换新后仍按序同步',()=>{
  const s=state(),world=createForestWorldState(s);
  let reads=0;
  const track=id=>({get id(){reads++;return id},x:id,y:30,yaw:0,life:16,kind:'river'});
  s.bearTracks=Array.from({length:64},(_,i)=>track(i+1));
  assert.equal(world.pack().tracks.length,64);
  reads=0;
  assert.equal(world.pack(),undefined);
  assert.ok(reads<=1,'静止时不应遍历旧脚印');
  s.bearTracks.splice(0,2);
  s.bearTracks.push(track(65),track(66));
  assert.equal(world.pack(true).tracks.length,64);
  assert.deepEqual(world.pack().tracks.map(t=>t.id),[65,66]);
  s.bearTracks=[track(66),track(67),track(68)];
  assert.deepEqual(world.pack().tracks.map(t=>t.id),[67,68]);
  s.bearTracks.length=0;
  assert.equal(world.pack(),undefined);
  s.bearTracks.push(track(69));
  assert.deepEqual(world.pack().tracks.map(t=>t.id),[69]);
});

test('路障只倒计时时不发增量，快照包含剩余时间，释放后同步新状态',()=>{
  const s=state(),world=createForestWorldState(s),rock=s.bearBarriers[1];
  world.pack();
  Object.assign(rock,{active:true,progress:.5,owner:'bear-7'});
  assert.equal(world.pack().barriers[0].owner,'bear-7');
  Object.assign(rock,{owner:null,ttl:9});
  assert.equal(world.pack().barriers[0].ttl,9);
  rock.ttl=4;
  assert.equal(world.pack(),undefined);
  assert.equal(world.pack(true).barriers[1].ttl,4);
  rock.roll=.2;
  assert.equal(world.pack().barriers[0].roll,.2);
});

test('无效森林包不改变本机世界，未知路障不能由网络创建',()=>{
  const s=state(),before=JSON.stringify(s);
  const receive=createForestReceiver(s);
  receive({forest:{trips:-1,bell:{id:1,time:2},barriers:[],tracks:[]}});
  assert.equal(JSON.stringify(s),before);
  receive({forest:{trips:3,bell:{id:1,time:2},barriers:[{key:'X:log',x:0,y:0,yaw:0,length:4,radius:.2,progress:0,roll:0,ttl:0,active:false,owner:null}],tracks:[]}});
  assert.equal(s.trips,3);
  assert.equal(s.bearBarriers.length,2);
});

test('不完整的森林增量整包拒收，不能先改交货数、脚印或警钟',()=>{
  const s=state(),before=structuredClone(s),sounds=[];
  const receive=createForestReceiver(s,sound=>sounds.push(sound));
  const track={id:1,x:0,y:0,yaw:0,life:16,kind:'river'};
  for(const bad of [
    {trips:4,tracks:[track],bell:{id:1,time:8}},
    {trips:2,barriers:{},bell:{id:1,time:2}},
    {trips:1,tracks:{},bell:{id:1,time:2}},
    {trips:2,tracks:[track,{...track,life:Infinity}]},
    {trips:2,barriers:[{key:'U:log',active:true}]},
    {full:true,trips:5,tracks:[],barriers:[],bell:{id:-1,time:2}}
  ]){
    assert.doesNotThrow(()=>receive({forest:bad}));
    assert.deepEqual(s,before);
    assert.deepEqual(sounds,[]);
  }
});

test('迟到的旧警钟不回退房间进度，也不会让同一次警钟再次响起',()=>{
  const s=state(),sounds=[],receive=createForestReceiver(s,sound=>sounds.push(sound));
  receive({trips:3,bell:{id:2,time:1.8}});
  receive({trips:1,bell:{id:1,time:2.6}});
  assert.equal(s.bellTime,1.8);
  assert.equal(s.trips,3);
  receive({bell:{id:2,time:1.3}});
  assert.equal(s.bellTime,1.8);
  receive({bell:{id:3,time:2.8}});
  assert.deepEqual(sounds,['millBell','millBell']);
});
