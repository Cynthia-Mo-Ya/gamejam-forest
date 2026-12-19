import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from './sim.js';
import {createAudio} from './audio.js';
import {clips,sampleRate} from './sound-bank.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
function probe(options){
  const events=[],ones=[],loops=[];
  const mixer={
    play(...a){assert.ok(clips[a[0]],a[0]);ones.push(a)},
    loop(...a){assert.ok(clips[a[0]],a[0]);if(a[1]>.001)loops.push(a)},
    finish(){}, clear(){}, volume(){}
  };
  const audio=createAudio(layout,mixer);
  const sim=createSim({...layout,...options},(name,v)=>{events.push(name);audio.cue(name,v)});
  const frame=(travel,forward=0)=>audio.update(sim.state,{forward},.05,travel);
  return {events,ones,loops,frame,sim,s:sim.state};
}

test('离线音效包含有效采样，循环段首尾没有大跳变',()=>{
  assert.equal(sampleRate,24000);
  const seamless=['river','forest','swash','bees','chain','wheels','engine','diesel','electric','roll'];
  for(const [id,encoded] of Object.entries(clips)){
    const bytes=Buffer.from(encoded,'base64');
    assert.ok(bytes.length>sampleRate*.1&&bytes.some(v=>v>190||v<66),id);
    const amp=x=>(x-128)*Math.abs(x-128)/(127*127);
    if(seamless.includes(id))assert.ok(Math.abs(amp(bytes[0])-amp(bytes.at(-1)))<.15,id);
  }
});

test('脚步按实际移动距离触发，停下或顶着墙没有脚步，桥面不溅水',()=>{
  for(const [x,y,wading,prefix] of [[22,95,0,'wood'],[188,72,0,'wood'],[70,15,0,'stone'],[185,92,.86,'wet'],[62,100,0,'dirt'],[70,38,0,'grass']]){
    const {s,ones,frame}=probe({loanTruck:true});
    Object.assign(s,{x,y,wading});
    frame(0,1);
    assert.equal(ones.length,0);
    for(let j=0;j<8;j++)frame(.225,1);
    const feet=ones.filter(([name])=>name.startsWith(prefix));
    assert.equal(feet.length,2,JSON.stringify(ones));
    assert.notEqual(feet[0][0],feet[1][0]);
    const count=ones.length;
    frame(0);frame(0,1);
    assert.equal(ones.length,count);
  }
});

test('每击都发声，倒树不播放抬木声，抬木、落入车斗与上车各触发一次',()=>{
  const {sim,s,events,ones}=probe({loanTruck:true});
  Object.assign(s,{x:38.8,y:75.46,yaw:0,pet:'cat'});
  const wait=n=>{for(let i=0;i<n;i++)sim.step(.05)};
  function press(key="strike"){sim.step(.1,{[key]:true});wait(4)}
  for(let i=0;i<50;i++)press();
  assert.equal(events.filter(e=>e==='chop').length,50);
  assert.equal(ones.filter(([name])=>name==='snip').length,0);
  assert.equal(ones.filter(([name])=>name.startsWith('wood')).length,50);
  assert.equal(ones.filter(e=>e[0]==='fell').length,1);
  assert.equal(ones.filter(e=>e[0]==='lift').length,0);
  wait(25);
  const log=s.drops[0];
  function approach(x,y){
    const stride=(s.carrying?3.8:5)*.05;
    for(let i=0;i<90;i++){
      const dx=x-s.x,dy=y-s.y,d=Math.hypot(dx,dy);
      if(d<.01)return;
      sim.step(.05,{forward:dx/Math.max(stride,d),right:dy/Math.max(stride,d)});
    }
    assert.fail(`走不到 ${x}, ${y}`);
  }
  approach(38.8,74);approach(log.x,74);press("wood");
  assert.equal(ones.filter(e=>e[0]==='lift').length,1);
  wait(16);
  // Walk to the tailgate, then land on the floor with the log still held.
  approach(35.4,74);approach(35.4,84);
  wait(10);
  assert.equal(s.truck.tailgate,1);
  sim.step(.05,{jump:true,forward:1});approach(38.36,84);
  wait(15);
  assert.ok(s.onBed&&s.carrying===log);
  assert.equal(events.filter(e=>e==='load').length,0);
  press("wood");
  assert.equal(events.filter(e=>e==='load').length,0);
  wait(24);press("board");
  assert.ok(s.driving);
  assert.equal(events.filter(e=>e==='load').length,1);
  assert.equal(events.filter(e=>e==='board').length,1);
});

test('响指和成片倒树声只播放一次，冷却期间不会触发普通劈砍',()=>{
  const {sim,s,ones}=probe();
  Object.assign(s,{axe:6,x:45,y:74});
  sim.step(.1,{strike:true});
  assert.ok(!ones.some(([name])=>name==='snap'));
  for(let index=0;index<12;index++)sim.step(.1,{strike:true});
  assert.equal(ones.filter(([name])=>name==='snap').length,1);
  assert.ok(ones.some(([name])=>name==='fell'));
  assert.ok(!ones.some(([name])=>name.startsWith('chop')||name==='charge'));
});

test('六类载具有对应的行驶声，卡车加速提升转速，离开驾驶位后停止',()=>{
  for(const [ride,key] of ['','roll','chain','electric','chain','engine','diesel'].entries()){
    if(!ride)continue;
    const {s,loops,frame}=probe({loanTruck:true});
    Object.assign(s,{driving:true,x:185,y:101});
    s.truck.ride=ride;
    for(let k=0;k<15;k++)frame(0);
    const idle=loops.find(a=>a[0]===key);
    loops.length=0;
    s.truck.speed=5;frame(.25,1);
    const run=loops.find(a=>a[0]===key);
    assert.ok(run,key);
    if(ride>=5)assert.ok(run[2]>idle[2]);
    assert.ok(!loops.some(a=>a[0]==='swash'),'the steel deck stays dry');
    s.driving=false;s.wading=.8;frame(.25);
    assert.ok(loops.some(a=>a[0]==='swash'),'wading in the river');
    loops.length=0;s.driving=false;frame(0);
    assert.ok(!loops.some(a=>a[0]===key));
  }
});

test('四只熊按各自方位出声，预警只响一次，牛仔招式打断同一只的低吼',()=>{
  const calls=new Set();
  for(const i of [0,1,2,3]){
    const {sim,s,ones}=probe();
    Object.assign(s,{x:80,y:70,yaw:0,axe:1});
    const b=s.bears[i],sign=i%2?1:-1;
    Object.assign(b,{x:80,y:70+2.3*sign,visible:true,chasing:true});
    sim.step(.05);
    sim.step(.05);
    const warn=ones.filter(a=>a[0].startsWith('bearWarn_'));
    assert.equal(warn.length,1);
    assert.equal(warn[0][0],'bearWarn_'+b.kind);
    assert.equal(Math.sign(warn[0][3]),sign);
    sim.step(.05,{attack:true});
    assert.ok(!ones.some(a=>a[0].startsWith('bearHit_')));
    for(let i=0;i<3;i++)sim.step(.05);
    const hit=ones.filter(a=>a[0].startsWith('bearHit_'));
    assert.equal(hit.length,1);
    assert.equal(hit[0][0],'bearHit_'+b.kind);
    assert.equal(hit[0][6],'guardian:'+b.id);
    assert.equal(hit[0][6],warn[0][6]);
    for(const action of ['Roar','Warn','Hit']){
      const clip=clips['bear'+action+'_'+b.kind];
      assert.ok(clip);
      calls.add(clip);
    }
  }
  assert.equal(calls.size,12);
});

test('伐木触发远处的第一声熊吼，声源与出场的熊一致',()=>{
  const {sim,s,ones}=probe();
  Object.assign(s,{x:38.8,y:75.46,axe:7});
  for(let i=0;i<26;i++)sim.step(.05,{strike:true});
  const b=s.bears.find(actor=>actor.visible);
  assert.ok(b);
  assert.deepEqual(ones.filter(a=>a[0].startsWith('bearRoar_')).map(a=>a[0]),['bearRoar_'+b.kind]);
});

test('空手 Q 可试招，四款牛仔裤分开出声，扛木时不会误触',()=>{
  const samples=new Set();
  for(let jeans=1;jeans<=4;jeans++){
    const {sim,s,ones}=probe();
    s.jeans=jeans;
    s.carrying={integrity:100,basePrice:10};sim.step(.04,{attack:true});
    assert.ok(!s.repelTime&&!ones.some(([key])=>key.startsWith('repel')));
    sim.step(.04,{drop:true});sim.step(.04,{attack:true});
    assert.ok(s.repelTime>0&&ones.some(([key])=>key==='repel'+jeans));
    samples.add(clips['repel'+jeans]);
  }
  assert.equal(samples.size,4);
});

test('手锯和两种动力锯音随持续按压播放，松手当帧即停止续播',()=>{
  for(const axe of [3,7,4]){
    const {sim,s,loops,frame}=probe();
    Object.assign(s,{x:38.8,y:75.46,axe});
    const saw=axe===3?'saw':'chainsaw';
    for(let n=0;n<8;n++){
      sim.step(.05,{strike:true,holding:true});
      frame(0);
    }
    assert.ok(loops.filter(e=>e[0]===saw).length>1);
    loops.length=0;
    sim.step(.05,{holding:false});frame(0);
    assert.ok(!loops.some(e=>e[0]===saw));
  }
});

for(const carrying of [null,{integrity:100}]){
  test((carrying?'扛木':'空手')+'踩滑板按滚动距离发声，跳起时没有脚步或滚轮声，接地恢复',()=>{
    const {sim,s,frame,loops,events,ones}=probe();
    Object.assign(s,{x:92,y:72,yaw:0,carrying});
    assert.ok(s.skating&&!s.driving);
    frame(0,1);
    assert.ok(!loops.some(a=>a[0]==='roll'));
    for(let i=0;i<18;i++){sim.step(.05,{forward:1});frame(s.skateSpeed*.05,1)}
    assert.ok(loops.some(a=>a[0]==='roll'));
    assert.ok(!ones.some(([name])=>/^(wood|grass|dirt|stone)\d/.test(name)));
    loops.length=0;
    sim.step(.05,{forward:1,jump:true});
    while(s.air){frame(0,1);sim.step(.05,{forward:1})}
    assert.deepEqual(events.filter(k=>k==='pop'||k==='land'),['pop','land']);
    assert.ok(!loops.some(a=>a[0]==='roll'));
    frame(.32,1);
    assert.ok(loops.some(a=>a[0]==='roll'));
  });
}
