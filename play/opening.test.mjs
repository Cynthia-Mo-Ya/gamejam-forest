import test from 'node:test';
import assert from 'node:assert/strict';
import {activateOpening,playOpening} from './ui/opening.ts';

function film(t,muted=false){
  const events=[];
  const audio={
    currentTime:0,play(){events.push(this.muted?'muted':'play');return Promise.resolve()},
    pause(){events.push('pause')},removeAttribute(){},load(){}
  };
  const dialog={
    querySelector:sel=>sel==='audio'?audio:null,
    classList:{add(){},remove(){},toggle(){}},style:{setProperty(){}},
    showModal(){this.open=true},close(){this.open=false},remove(){events.push('removed')}
  };
  const document=Object.assign(new EventTarget(),{
    body:{append(){}},querySelector:sel=>sel==='#opening'||(muted&&sel.startsWith('.rg-menu-sound'))
  });
  const globals={document,window:new EventTarget(),matchMedia:()=>({matches:true}),
    requestAnimationFrame:()=>1,cancelAnimationFrame(){}};
  for(const [key,value] of Object.entries(globals)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key]});
    globalThis[key]=value;
  }
  const stage=()=>({frame(){events.push('frame')},dispose(){events.push('dispose')}});
  return {dialog,audio,events,stage};
}

test('手势内静音激活同一音轨并立即暂停，首帧后才正常播放',async t=>{
  const {dialog,audio,events,stage}=film(t);
  audio.currentTime=3;
  activateOpening(dialog);
  assert.deepEqual(events,['muted','pause']);
  assert.equal(audio.currentTime,0);
  const done=playOpening(()=>{},[],null,stage,dialog);
  assert.deepEqual(events,['muted','pause','frame','play']);
  audio.onended();
  await done;
});

function openingClock(t,firstDraw=0){
  const {dialog,audio,events}=film(t);
  let now=100,raf;
  const times=[];
  t.mock.method(performance,'now',()=>now);
  globalThis.requestAnimationFrame=fn=>{raf=fn;return 1};
  const done=playOpening(()=>{},[],null,()=>({
    frame(time){
      times.push(time);
      if(times.length===1)now+=firstDraw;
    },dispose(){}
  }),dialog);
  function step(elapsed=16){
    now+=elapsed;
    raf(now);
  }
  return {audio,events,dialog,times,done,step};
}

test('开场首帧编译超过 12 秒时，播放请求仍可等待音轨启动',async t=>{
  const {audio,events,times,done,step}=openingClock(t,13000);
  step();
  assert.deepEqual(events,['play']);
  audio.currentTime=.42;
  step();
  assert.equal(times.at(-1),.42);
  audio.onended();
  await done;
});

test('开场音轨持续停滞时仍在 12 秒后静音，完整播完画面并清理',async t=>{
  const {events,times,dialog,done,step}=openingClock(t);
  for(let i=0;i<119;i++)step(100);
  assert.deepEqual(events,['play']);
  assert.equal(times.at(-1),0);
  for(let i=0;i<4;i++)step(100);
  assert.deepEqual(events,['play','pause']);
  assert.ok(times.at(-1)>0);
  step(46000);
  await done;
  assert.equal(dialog.open,false);
  assert.equal(events.at(-1),'removed');
});

test('已缓冲的音轨停在第一帧时重试一次，恢复后继续跟随播放时间',async t=>{
  const {audio,events,times,done,step}=openingClock(t);
  Object.assign(audio,{HAVE_FUTURE_DATA:3,readyState:4,paused:false,currentTime:.001});
  step();
  for(let i=0;i<50;i++)step(100);
  assert.deepEqual(events,['play','pause','play']);
  audio.currentTime=1.25;
  step();
  assert.equal(times.at(-1),1.25);
  step(3500);
  assert.deepEqual(events,['play','pause','play']);
  audio.onended();
  await done;
});

test('预加载、系统暂停、定位和已开始的音轨不会被重新启动',async t=>{
  const {audio,events,done,step}=openingClock(t);
  Object.assign(audio,{HAVE_FUTURE_DATA:3,readyState:2,paused:false});
  step(2500);
  Object.assign(audio,{readyState:4,paused:true});
  step(2500);
  Object.assign(audio,{paused:false,seeking:true});
  step(2500);
  Object.assign(audio,{seeking:false,currentTime:4});
  step();
  step(2500);
  assert.deepEqual(events,['play']);
  audio.onended();
  await done;
});

test('首次缓冲后重试仍停滞时，不重复请求或延长静音超时',async t=>{
  const {audio,events,times,done,step}=openingClock(t);
  Object.assign(audio,{HAVE_FUTURE_DATA:3,readyState:4,paused:false});
  for(let i=0;i<123;i++)step(100);
  assert.deepEqual(events,['play','pause','play','pause']);
  assert.ok(times.at(-1)>0);
  step(46000);
  await done;
});

test('初始播放位置为零的音轨在手势解锁时不触发额外跳转',t=>{
  const {audio,dialog,events}=film(t);
  Object.defineProperty(audio,'currentTime',{get:()=>0,set:()=>events.push('seek')});
  activateOpening(dialog);
  assert.deepEqual(events,['muted','pause']);
});

test('关闭声音或没有音轨时不尝试解锁，开场仍遵循静音设置',async t=>{
  const {dialog,audio,events,stage}=film(t,true);
  activateOpening();
  activateOpening({querySelector:()=>null});
  activateOpening(dialog);
  assert.deepEqual(events,[]);
  const done=playOpening(()=>{},[],null,stage,dialog);
  assert.deepEqual(events,['frame','muted']);
  audio.onended();
  await done;
});

for(const mode of ['throw','reject']){
  test('预热 '+mode+' 不阻塞导演释放、木屋准备和交接',async t=>{
    const {dialog,audio,events,stage}=film(t);
    const warn=t.mock.method(console,'warn',()=>{});
    const done=playOpening(()=>events.push('next'),[()=>events.push('prepare')],null,stage,dialog,()=>{
      const error=Error(mode);
      if(mode==='throw')throw error;
      return Promise.reject(error);
    });
    audio.onended();
    await done;
    assert.equal(warn.mock.callCount(),1);
    assert.deepEqual(events.slice(-4),['dispose','prepare','next','removed']);
  });
}

test('关键准备失败向入口传播，关闭开场且不进入游戏',async t=>{
  const {dialog,audio,events,stage}=film(t);
  const fail=()=>Promise.reject(Error('preparation'));
  const next=()=>events.push('next');
  const done=playOpening(next,[fail],null,stage,dialog);
  audio.onended();
  await assert.rejects(done,/preparation/);
  assert.deepEqual(events.slice(-2),['dispose','removed']);
  assert.equal(dialog.open,false);
  await assert.rejects(playOpening(next,[fail]),/preparation/);
  assert.ok(!events.includes('next'));
});

for(const cause of ['缺模板','缺音轨','镜头启动失败']){
  test('开场'+cause+'时先释放已预热的场景，再准备游戏',async t=>{
    const {dialog,events}=film(t);
    if(cause==='缺模板')document.querySelector=()=>null;
    if(cause==='缺音轨')dialog.querySelector=()=>null;
    const error=t.mock.method(console,'error',()=>{});
    const start=Object.assign(()=>{
      events.push('start');
      throw Error('2D 画布不可用');
    },{dispose(){events.push('dispose')}});
    await playOpening(()=>events.push('next'),[()=>events.push('prepare')],null,start,dialog);
    if(cause==='镜头启动失败'){
      assert.equal(error.mock.callCount(),1);
      assert.deepEqual(events,['start','pause','dispose','prepare','next','removed']);
      assert.equal(dialog.open,false);
    }else{
      assert.equal(error.mock.callCount(),0);
      assert.deepEqual(events,['dispose','prepare','next']);
    }
  });
}
