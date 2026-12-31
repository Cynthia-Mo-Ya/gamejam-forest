import test from 'node:test';
import assert from 'node:assert/strict';
import {maxTicks,tickSeconds,stepBudget} from '../packages/core/game-clock.ts';
import {PlayerInputs} from './player-inputs.ts';
import {inputClock} from './input-clock.ts';

function controls(){
  const received=[],queue=new PlayerInputs(1,1);
  let idle=0;
  const advance=inputClock(dt=>{
    assert.equal(dt,tickSeconds);
    received.push(queue.next().seq);
  },dt=>{
    assert.equal(dt,tickSeconds);
    idle++;
  });
  return {queue,received,get idle(){return idle},step:(dt=tickSeconds)=>advance(dt,queue.length)};
}

test('输入晚到两帧时追上已过的服务器时间，回执顺序不变',()=>{
  const p=controls();
  p.queue.accept({first:1,frames:[{},{},{}]});
  p.step(3*tickSeconds);
  p.step();
  p.step();
  p.queue.accept({first:4,frames:[{},{},{}]});
  p.step(0);
  assert.deepEqual(p.received,[1,2,3]);
  p.step();
  assert.deepEqual(p.received,[1,2,3,4,5,6]);
  assert.equal(p.queue.length,0);
  assert.equal(p.idle,0);
});

test('输入暂停、连发和长帧都不能突破服务端时间上限',()=>{
  const p=controls();
  for(let i=0;i<120;i++)p.step();
  assert.equal(p.idle,108);
  for(let i=0;i<3;i++)p.queue.accept({first:i*6+1,frames:Array(6).fill({forward:1})});
  p.step();
  assert.deepEqual(p.received,[1]);
  for(const dt of [0,-1,Infinity,NaN])p.step(dt);
  assert.equal(p.received.length,1);
  p.step(5);
  assert.equal(p.received.length,1+maxTicks);
  p.step();
  assert.equal(p.received.length,2+maxTicks);
});

test('乱序间隔下只消费一次，任何前缀都不超过服务端已过的模拟步数',()=>{
  const p=controls(),elapsed=stepBudget();
  let limit=0,first=1;
  for(let i=0;i<4500;i++){
    if(i%5===0||i%29===0){
      assert.equal(p.queue.accept({first,frames:[{},{},{}]}),true);
      first+=3;
    }
    const dt=i%133===0?.3:[.006,.022,.014,.005,.026][i%5];
    const before=p.received.length;
    limit+=elapsed.take(dt);
    p.step(dt);
    assert.ok(p.received.length<=limit);
    assert.ok(p.received.length-before<=maxTicks);
    assert.ok(p.received.length-before<=Math.min(maxTicks,Math.ceil(dt/tickSeconds)+2));
  }
  assert.ok(p.received.length>2000);
  for(let i=1;i<p.received.length;i++)assert.ok(p.received[i]>p.received[i-1]);
});

test('错过一整批只补最后两步，补过的时间不能再次使用',()=>{
  const p=controls();
  p.step(3*tickSeconds);
  p.queue.accept({first:1,frames:Array(6).fill({})});
  p.step();
  assert.deepEqual(p.received,[1,2,3]);
  p.step();
  assert.deepEqual(p.received,[1,2,3,4]);
});

test('三批短暂积压时分次追赶，不能把闲置时间留给后来的新输入',()=>{
  const p=controls();
  for(let i=0;i<8;i++)p.step();
  for(let first=1;first<=9;first+=3)p.queue.accept({first,frames:[{},{},{}]});
  p.step();
  p.step();
  assert.deepEqual(p.received,[1,2,3,4,5,6]);
  p.step();
  assert.equal(p.received.length,7);
});

test('积压优先保留点击及原目标，最新一批移动仍按顺序模拟',()=>{
  const q=new PlayerInputs(5,2);
  const taps=[{jump:true},{woodRelease:0,woodId:'log-2'},{strike:true,hit:{index:3}},{trade:true},{attack:1}];
  for(let first=1;first<=24;first+=3){
    const frames=Array.from({length:3},(_,i)=>taps[first+i-1]??{forward:1,holding:true,attack:0});
    assert.ok(q.accept({first,frames}));
  }
  assert.equal(q.accept({first:25,frames:[{},null]}),false);
  assert.equal(q.accept({first:24,frames:[{jump:true}]}),false);
  assert.equal(q.dropped,6);
  assert.equal(q.length,18);
  assert.equal(q.latest,24);
  const actual=Array.from({length:q.length},()=>q.next());
  assert.deepEqual(actual.slice(0,5).map(f=>f.input),taps);
  assert.deepEqual(actual.map(f=>f.seq),[1,2,3,4,5,12,13,14,15,16,17,18,19,20,21,22,23,24]);
  assert.equal(q.next(),undefined);
});

test('全是点击时队列仍有上限，超过两个窗口的点击不再优先保留',()=>{
  for(const all of [true,false]){
    const q=new PlayerInputs(1,1);
    for(let first=1;first<=39;first+=3){
      q.accept({first,frames:[{jump:all||first===1},{jump:all},{jump:all}]});
      assert.ok(q.length<=18);
    }
    assert.equal(q.dropped,21);
    assert.equal(q.next().seq,22);
  }
});
