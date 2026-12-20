import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomClock, queuePose, samplePose, renderPeer} from './player-sync.js';

const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-6, actual+' vs '+expected);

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
