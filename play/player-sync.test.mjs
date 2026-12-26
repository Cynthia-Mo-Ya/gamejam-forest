import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomClock, queuePose, samplePose, renderPeer, packSelfState, actionKey} from '../packages/network/player-sync.ts';

const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-6, actual+' vs '+expected);

test('宠物只传独立姿态和砍树进度，进店、乘车和返程立即收起，滑板上仍跟随', () => {
  const s = {x:21,y:40,yaw:0,vertical:0,skateSpeed:0,skateYaw:0,skating:true,pet:'Naiwa',
    petPose:{x:25.12345,y:40,yaw:1,speed:0},petWork:{id:'Naiwa',index:0,elapsed:.54123,damage:40}};
  s.petWork.via = s; // The local path and simulation must never be serialized.
  const before = packSelfState(s, 0, false);
  const key = actionKey(s);
  for (const flag of ['shop','passenger','driving','rideHome']) {
    const hidden = {...s,[flag]:true};
    assert.notEqual(actionKey(hidden), key);
    const packet = packSelfState(hidden, 0, false);
    assert.equal(packet.petPose, null);
    assert.equal(packet.petWork, null);
    assert.equal(packet.pet, s.pet);
  }
  s.petPose.x = 26;
  s.petWork.elapsed += .02;
  assert.equal(actionKey(s), key);
  assert.deepEqual(before.petPose, {x:25.123,y:40,yaw:1,speed:0});
  assert.deepEqual(before.petWork, {id:'Naiwa',index:0,elapsed:.541});
  s.petWork = null;
  assert.notEqual(actionKey(s), key);
  assert.equal(packSelfState(s, 0, false).petWork, null);
});

test('同一伙伴独立插值位置、短弧转身与伐木进度，换宠、召回、跳位和停帧不串动作', () => {
  const a = {pet:'Naiwa',petPose:{x:20,y:10,yaw:Math.PI-.1,speed:4},
    petWork:{id:'Naiwa',index:0,elapsed:-.02}};
  const b = {pet:'Naiwa',petPose:{x:20.2,y:10.1,yaw:-Math.PI+.1,speed:6},
    petWork:{id:'Naiwa',index:0,elapsed:.03}};
  const sample = next => samplePose([{at:100,state:a},{at:150,state:next}],125);
  const mid = sample(b);
  close(mid.petPose.x,20.1);
  close(mid.petPose.y,10.05);
  close(mid.petPose.yaw,Math.PI);
  close(mid.petPose.speed,5);
  close(mid.petWork.elapsed,.005);
  assert.deepEqual(sample({...b,pet:'Maodie'}).petPose,a.petPose);
  assert.deepEqual(sample({...b,petPose:{...b.petPose,x:50}}).petPose,a.petPose);
  assert.deepEqual(sample({...b,petWork:null}).petWork,a.petWork);
  assert.deepEqual(sample({...b,petWork:{...b.petWork,index:1}}).petWork,a.petWork);
  const stale = samplePose([{at:100,state:a}],1200);
  assert.equal(stale.petPose.speed,0);
  assert.equal(stale.petWork.elapsed,-.02);
  assert.equal(a.petPose.speed,4);
  assert.equal(a.petWork.elapsed,-.02);
});

test('增量包只移动车辆时复用绑带，变形独立插值，旧包与异常包不残留绑带', () => {
  const peer = {frames:[]};
  const strap = Object.freeze(Array.from({length:27}, (_, i) => 100*i));
  const first = {x:0,y:0,truck:{ride:5,x:0,y:0,yaw:0},strap};
  queuePose(peer, 0, first);
  const band = samplePose(peer.frames, 0).truck.strap;
  assert.deepEqual(band[4], {x:1.2,y:1.3,z:1.4});
  assert.ok(Object.isFrozen(band) && Object.isFrozen(band[4]));
  assert.equal(first.truck.strap, undefined);
  const moved = {...first,truck:{...first.truck,x:1}};
  queuePose(peer, 50, moved);
  const mid = samplePose(peer.frames, 25).truck;
  close(mid.x,.5);
  assert.equal(mid.strap,band);
  const changed = strap.slice();
  changed[12] += 200;
  queuePose(peer, 100, {...moved,strap:changed});
  close(samplePose(peer.frames, 75).truck.strap[4].x,1.3);
  close(band[4].x,1.2);
  const settled = samplePose(peer.frames, 100).truck.strap;
  close(settled[4].x,1.4);
  assert.equal(samplePose(peer.frames, 200).truck.strap,settled);
  for (const bad of [undefined,null,[1],Array(27).fill(NaN)]) {
    queuePose(peer, 250, {...moved,strap:bad});
    assert.equal(samplePose(peer.frames, 250).truck.strap,undefined);
  }
});

test('网络时钟消除不同开机时间的偏差，拥塞探测不会覆盖低延迟样本', () => {
  const a = createRoomClock(1000, 50000), b = createRoomClock(1002, 32);
  a.observe(50000, 50006, 1003);
  b.observe(32, 36, 1004);
  a.observe(50010, 50110, 1098);
  close(a.now(50100), b.now(130));
  close(a.now(50100), 1100);
});

test('按采集时间平滑移动和转身，翻板、出拳、闪避、技能和受击在帧间连续推进', () => {
  const peer = {frames:[]};
  const a = {x:30,y:12,yaw:Math.PI-.1,trick:{id:'kick'},flip:.4,swing:.2,swingId:4,
    repelTime:.5,dodge:.3,reaction:{kind:'launch',left:.9}};
  const b = {...a,x:30.4,yaw:-Math.PI+.1,flip:.5,swing:.15,repelTime:.45,dodge:.25,
    reaction:{kind:'launch',left:.85}};
  queuePose(peer, 100, a);
  queuePose(peer, 150, b);
  assert.equal(queuePose(peer, 130, a), false);
  const p = samplePose(peer.frames, 125);
  close(p.x, 30.2);
  close(p.yaw, Math.PI);
  close(p.flip, .45);
  close(p.swing, .175);
  close(p.repelTime, .475);
  close(p.dodge, .275);
  close(p.reaction.left, .875);
  const late = samplePose(peer.frames, 175);
  close(late.swing, .125);
  close(late.reaction.left, .825);
  close(late.x, 30.4);
  assert.equal(samplePose(peer.frames, 1100).reaction, null);
  assert.equal(b.reaction.left, .85);
});

test('连续攻击不提前换手，锯切保持接触，传送后丢弃旧轨迹', () => {
  const peer = {frames:[]};
  const a = {x:10,y:12,swing:.12,swingId:1,punchSide:1};
  queuePose(peer, 100, a);
  queuePose(peer, 150, {...a,swing:.3,swingId:2,punchSide:-1});
  const first = samplePose(peer.frames, 140);
  close(first.swing, .08);
  assert.equal(first.punchSide, 1);
  assert.equal(samplePose(peer.frames, 150).punchSide, -1);
  queuePose(peer, 200, {...a,stroke:{saw:true,landed:true,cutTime:.4}});
  const saw = samplePose(peer.frames, 230);
  close(saw.swing, .12);
  close(saw.stroke.cutTime, .43);
  queuePose(peer, 250, {x:70,y:81,swing:0});
  assert.equal(peer.frames.length, 1);
  assert.equal(samplePose(peer.frames, 240).x, 70);
});

test('上岸甩水倒计时在缺少下一帧时仍会自然结束', () => {
  const peer = {frames:[]};
  queuePose(peer, 100, {x:0,y:0,yaw:0,shakeTime:1.25});
  queuePose(peer, 150, {x:0,y:0,yaw:0,shakeTime:1.2});
  close(samplePose(peer.frames, 125).shakeTime, 1.225);
  close(samplePose(peer.frames, 650).shakeTime, .7);
  assert.equal(samplePose(peer.frames, 1400).shakeTime, 0);
});

test('近身接触时画面与碰撞体对齐，分开后不会退回旧位置', () => {
  const peer = {frames:[],playAt:-Infinity};
  const self = {x:0,y:0};
  let last;
  for (let time=0; time<=350; time+=10) {
    if (time%50 === 0) {
      peer.target = {x:.9+Math.abs(time-100)*.006, y:0};
      queuePose(peer, time, peer.target);
    }
    const pose = renderPeer(peer, self, time, .01);
    if (time === 100) close(pose.x, .9);
    if (time > 100) assert.ok(pose.x >= last);
    last = pose.x;
  }
  close(peer.playAt, 275);
});

test('救援跟随房间时钟，延迟补包不会倒放落座，下一次倒地从头开始', () => {
  const peer = {frames:[],playAt:-Infinity};
  const pose = (elapsed, defeatId=1) => ({x:5,y:0,rescue:{targetId:'p2',defeatId,elapsed}});
  const self = {x:0,y:0};
  queuePose(peer, 100, pose(1.2));
  queuePose(peer, 150, peer.target = pose(1.25));
  close(samplePose(peer.frames, 125).rescue.elapsed, 1.225);
  peer.current = renderPeer(peer, self, 375, .05);
  close(peer.current.rescue.elapsed, 1.35);
  queuePose(peer, 300, peer.target = pose(1.26));
  close(renderPeer(peer, self, 375, .05).rescue.elapsed, 1.35);
  close(peer.target.rescue.elapsed, 1.26);
  queuePose(peer, 350, peer.target = pose(0,2));
  close(renderPeer(peer, self, 425, .05).rescue.elapsed, 0);
});

test('乘客与司机共用平滑车身轨迹，贴近司机时不会跳到下一包', () => {
  const peer = {id:'p1',frames:[],playAt:-Infinity};
  const drive = x => ({x,y:0,driving:true,truck:{ride:3,x,y:0,yaw:0}});
  queuePose(peer, 100, drive(0));
  queuePose(peer, 150, peer.target = drive(.5));
  const view = renderPeer(peer, {x:0,y:0,passenger:'p1'}, 200, .01);
  close(view.truck.x, .25);
  close(view.x, .25);
});

test('缆车用进度同步，晚加入进入正确索段，到站不和站台旧位置插值', () => {
  const base={x:362,y:34,yaw:0,vertical:0,skateSpeed:0,skateYaw:0,
    rideHome:{elapsed:5,progress:.5}};
  const packet=packSelfState(base,0,false);
  assert.deepEqual(packet.rideHome,{elapsed:5,progress:.5});
  const peer={frames:[]};
  queuePose(peer,100,packet);
  // A paused delta retains the same immutable clock object.
  const frozen=[...peer.frames,{at:120,state:{...packet,paused:true}}];
  assert.equal(samplePose(frozen,110).rideHome,packet.rideHome);
  queuePose(peer,150,{...packet,rideHome:{elapsed:5.05,progress:.5075}});
  const halfway=samplePose(peer.frames,125);
  close(halfway.rideHome.elapsed,5.025);
  close(halfway.rideHome.progress,.50375);
  queuePose(peer,200,{...packet,x:39,y:84,rideHome:null});
  assert.equal(peer.frames.length,1);
  const arrived=samplePose(peer.frames,200);
  assert.equal(arrived.rideHome,null);
  assert.equal(arrived.x,39);
});

test('稳定房间沿用原有缓冲，单次渲染延迟不拖慢后来位置', () => {
  const peer={frames:[],playAt:-Infinity},self={x:0,y:0};
  for(let time=0;time<=2200;time+=50){
    const target=peer.target={x:20+time/500,y:0};
    queuePose(peer,time,target,time+(time===350?45:5));
    const pose=renderPeer(peer,self,time,.05);
    if(time>=150)close(pose.x,20+(time-75)/500);
    close(peer.playAt,time-75);
  }
});

test('延迟和抖动持续出现时缓冲有上限，碰撞体保持最新，恢复后追上房间时钟', () => {
  const self={x:0,y:0},peer={frames:[],playAt:-Infinity};
  let next=0,previous=-Infinity,holds=0,peak=0;
  const delay=[33,88,64,48,54,73,81,92,36,45];
  for(let now=0;now<=10000;now+=10){
    while(next+(next<5000?delay[next/50%delay.length]:3)<=now){
      peer.target={x:25+next/500,y:0};
      assert.ok(queuePose(peer,next,peer.target,now));
      next+=50;
    }
    if(!peer.frames.length)continue;
    const pose=renderPeer(peer,self,now,.01);
    assert.ok(pose.x>=previous);
    assert.ok(pose.x<=peer.target.x);
    if(now>1500&&now<5000&&pose.x===previous)holds++;
    peak=Math.max(peak,now-peer.playAt);
    previous=pose.x;
    close(peer.target.x,25+(next-50)/500);
  }
  assert.ok(peak>100&&peak<=175);
  assert.ok(holds<10);
  close(peer.playAt,9925);
});

test('持续高延迟仍会对齐近身接触，传送或落座清除旧样本', () => {
  const peer={frames:[],playAt:-Infinity};
  for(let i=0;i<16;i++){
    peer.target={x:5-i*.28,y:0};
    queuePose(peer,i*50,peer.target,i*50+170);
  }
  const near=renderPeer(peer,{x:0,y:0},925,.01);
  close(near.x,peer.target.x);
  assert.ok(peer.playback.delay<=175);
  const current=peer.playAt;
  renderPeer(peer,{x:0,y:0},current-10,.01);
  assert.ok(peer.playAt>=current);
  queuePose(peer,960,peer.target={x:57,y:6},980);
  assert.equal(peer.frames.length,1);
  assert.equal(peer.playback,null);
  close(renderPeer(peer,{x:0,y:0},1000,.05).x,57);
});

test('低频位置包跨过 200 毫秒时仍平滑走路，恢复 20 Hz 后回到正常延迟',()=>{
  const peer={frames:[],playAt:-Infinity},self={x:0,y:0};
  let next=0,last,peak=0;
  for(let now=0;now<=12000;now+=10){
    if(next+10<=now){
      peer.target={x:10+next*.005,y:0};
      queuePose(peer,next,peer.target,now);
      next+=next<4000?(next%400===0?201:199):50;
    }
    if(!peer.frames.length)continue;
    const pose=renderPeer(peer,self,now,.01);
    if(now>=1200&&now<4000){
      assert.ok(pose.x>last&&pose.x-last<.065,'位置停顿或跳跃 '+now);
      peak=Math.max(peak,now-peer.playAt);
    }
    assert.ok(pose.x<=peer.target.x);
    last=pose.x;
  }
  assert.ok(peak<=250);
  close(peer.playAt,12000-75);
});

test('近处平行走动不锁到每个网络包，实际接触仍立即对齐',()=>{
  const peer={frames:[],playAt:-Infinity},self={x:0,y:0};
  let last;
  for(let now=0;now<=300;now+=10){
    if(now%50===0)queuePose(peer,now,peer.target={x:.95,y:(now-150)/500});
    const pose=renderPeer(peer,self,now,.01);
    if(now>=100)close(pose.y-last,.02);
    last=pose.y;
  }
  queuePose(peer,350,peer.target={x:.85,y:0});
  const contact=renderPeer(peer,self,350,.01);
  close(contact.x,.85);
  close(contact.y,0);
});

test('换座后清掉插值帧仍保留时序，拒绝过期及非有限时间，允许同刻补丁', () => {
  const peer={frames:[]};
  const walking={x:31,y:45,passenger:null};
  const seated={...walking,passenger:'driver'};
  assert.equal(queuePose(peer,120,walking),true);
  peer.frames.length=0;
  for (const t of [119,NaN,Infinity,-Infinity]) assert.equal(queuePose(peer,t,walking),false);
  assert.equal(peer.frames.length,0);
  assert.equal(queuePose(peer,120,seated),true);
  assert.equal(queuePose(peer,120,{...seated,x:32}),true);
  assert.equal(peer.frames.length,1);
  assert.equal(samplePose(peer.frames,120).x,32);
  assert.equal(samplePose(peer.frames,120).passenger,'driver');
});
