import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameLoop} from './runtime/game-loop.ts';

function game(){
  const frames=[],steps=[],draws=[],updates=[],inputs=[];
  let time=0,resume;
  const state={x:0,y:0};
  const noop=()=>{};
  const draw=Object.assign((dt,c)=>draws.push({...c,dt}),{
    motion:{capture:noop,reset:noop},aim:()=>null,
  });
  const hud={read:()=>inputs.shift()??{},start:noop,suspend:noop,update:noop};
  const net={connected:true,tick(...args){updates.push(args)}};
  const loop=createGameLoop({
    sim:{state,step(dt,c){steps.push({...c});if(c.mirror)state.openMirror=true}},
    draw,hud,graphics:{renderer:{}},audio:{manual:noop,pause:noop,update:noop},
    net,warning:{hidden:true},
    display:{reset:noop,frame:noop},enterStudio(done){resume=done},
  },{schedule:fn=>frames.push(fn),now:()=>time,page:{hidden:false}});
  loop.start();
  return {loop,hud,net,steps,draws,updates,inputs,frames,resume:()=>resume(),
    advance(ms){assert.equal(frames.length,1);frames.shift()(time+=ms)}};
}

test('高刷空帧仍插值，追帧累计滚轮且一次性重置镜头',()=>{
  const g=game();
  g.loop.start();
  g.inputs.push({zoom:1,reset:true},{zoom:2});
  g.advance(8);
  assert.equal(g.steps.length,0);
  assert.deepEqual(g.updates[0],[0,false,.008]);
  g.advance(26);
  assert.equal(g.steps.length,2);
  assert.equal(g.draws[1].zoom,3);
  assert.equal(g.draws[1].reset,true);
  g.advance(8);
  assert.equal(g.draws[2].zoom,0);
  assert.equal(g.draws[2].reset,false);
});

test('暂停继续同步房间，恢复时不补跑后台时间，结束后丢弃已排队的帧',()=>{
  const g=game();
  g.hud.paused=true;
  g.advance(50);
  g.advance(70);
  assert.deepEqual(g.updates.at(-1),[.07,true]);
  assert.equal(g.draws.length,0);
  g.hud.paused=false;
  g.advance(1000);
  assert.equal(g.steps.length,0);
  g.loop.stop();
  g.advance(50);
  assert.equal(g.steps.length,0);
  assert.equal(g.frames.length,0);
});

test('换装交接中断本帧，上一局的回调无法唤醒已结束的游戏',()=>{
  const g=game();
  g.inputs.push({mirror:true});
  g.advance(90);
  assert.equal(g.steps.length,1);
  assert.equal(g.draws.length,0);
  assert.equal(g.frames.length,0);
  g.loop.stop();
  g.resume();
  assert.equal(g.frames.length,0);
});

test('重连期间停止模拟，恢复后不补算断线时长或重放一次性操作',()=>{
  const g=game();
  g.net.recovering=true;
  g.inputs.push({trade:true},{wood:true});
  g.advance(50);
  g.advance(1000);
  assert.equal(g.steps.length,0);
  g.net.recovering=false;
  g.advance(1000);
  g.advance(17);
  assert.equal(g.steps.length,1);
  assert.ok(!g.steps[0].trade&&!g.steps[0].wood);
});
