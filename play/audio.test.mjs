import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from '../packages/simulation/sim.ts';
import {createAudio} from './audio/audio.ts';
import {createScore} from './audio/music.ts';
import {turnCues} from './render/map/paper.ts';
import {clips,sampleRate} from './sound-bank.js';
import {gates} from '../packages/gameplay/tailgate.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
function probe(options){
  const events=[],ones=[],loops=[],music=[];
  const mixer={
    play(...a){assert.ok(typeof a[0]==='function'||clips[a[0]],a[0]);ones.push(a)},
    loop(...a){assert.ok(clips[a[0]],a[0]);if(a[1]>.001)loops.push(a)},
    music(...a){music.push(a)},
    finish(){}, clears:0, clear(){this.clears++}, volume(){}
  };
  const audio=createAudio(layout,mixer);
  const sim=createSim({...layout,...options},(name,v)=>{events.push(name);audio.cue(name,v)});
  const frame=(travel,forward=0)=>audio.update(sim.state,{forward},.05,travel);
  return {events,ones,loops,music,frame,sim,s:sim.state,audio,mixer};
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

test('只有自己被追才变调，熊吼时压低配乐，倒地或暂停时留出提示声',()=>{
  const {s,audio,frame,music}=probe();
  frame(0);
  const [chase,normal]=music.at(-1);
  assert.ok(!chase&&normal>0&&normal<=.10);
  Object.assign(s.bears[0],{chasing:true,targetId:'teammate'});
  audio.cue('alert',{kind:s.bears[0].kind,id:0,distance:8,pan:0});
  frame(0);
  assert.equal(music.at(-1)[0],false);
  assert.ok(music.at(-1)[1]<normal);
  s.chase=true;
  for(let i=0;i<24;i++)frame(0);
  assert.equal(music.at(-1)[0],true);
  assert.ok(music.at(-1)[1]>0&&music.at(-1)[1]<normal);
  s.defeat={};frame(0);
  assert.deepEqual(music.at(-1),[false,0]);
  s.defeat=null;s.chase=false;frame(0);
  assert.deepEqual(music.at(-1),[false,normal]);
  music.length=0;
  s.mapPaused=true;frame(0);
  s.mapPaused=false;audio.manual(true);frame(0);
  assert.equal(music.length,0);
});

test('同一乐句转调并从 104 加速到 150 BPM，脱险后渐缓，切后台不补奏',()=>{
  const notes=[];
  const update=createScore((name,gain,rate,pan,at)=>{
    assert.ok(clips[name]&&Number.isFinite(rate)&&rate>0&&gain>0,name);
    notes.push({name,rate,at});
  });
  const bass=()=>notes.filter(n=>n.name==='pizz');
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);
  // Change just before the second bar. The bass should move from G to
  // the dominant E of A minor, without restarting on the new tonic A.
  for(let i=0;i<42;i++)update(i*.05,false);
  const [first,second]=bass();
  close(second.at-first.at,2*60/104);
  assert.ok(!notes.some(n=>n.name==='tom'));
  for(let i=42;i<136;i++)update(i*.05,true);
  const running=bass();
  close(running[2].rate,2**(-3/12));
  close(running.at(-1).at-running.at(-2).at,60/150);
  assert.ok(notes.some(n=>n.name==='tom'));
  notes.length=0;
  for(let i=136;i<260;i++)update(i*.05,false);
  const walking=bass();
  assert.ok(walking[1].at-walking[0].at<2*60/104);
  close(walking.at(-1).at-walking.at(-2).at,2*60/104);
  assert.ok(!notes.some(n=>n.name==='tom'));
  notes.length=0;update(100,false);
  assert.ok(notes.length<8&&notes.every(n=>n.at>=100));
});

test('普通攻击打到熊时先响撞击声，再听到熊的叫声，工具声更沉',()=>{
  const {audio,ones}=probe();
  for(const melee of ['punch','tool'])audio.cue('bearHit',{kind:'ranger',id:1,distance:2,pan:.5,melee});
  const [fist,grunt,tool]=ones;
  assert.equal(ones.length,4);
  assert.deepEqual(fist.slice(3),[.5,0,'sfx','contact:1']);
  assert.ok(grunt[4]>0&&grunt[0]==='bearHit_ranger');
  assert.ok(tool[2]<fist[2]);
  const samples=fist[0](sampleRate);
  assert.ok(samples.every(x=>Math.abs(x)<=1)&&samples.some(x=>x>.4));
  assert.ok(Math.abs(samples[0])+Math.abs(samples.at(-1))<.001);
});

test('熊掌实际扣血时只有一声受击，预警和无敌期间不误响',()=>{
  for(const invulnerable of [0,2]){
    const {s,sim,ones,frame}=probe({trees:[]});
    const before=s.hp;
    Object.assign(s,{x:144,y:72,yaw:0,chase:true,invulnerable});
    Object.assign(s.bears[0],{x:145.93,y:72,yaw:Math.PI,visible:true,chasing:true,cooldown:0});
    const hits=()=>ones.filter(shot=>shot[6]==='player:hurt');
    for(let i=0;i<20;i++){
      sim.step(.05);frame(0);
      assert.equal(hits().length,Number(s.hp<before));
    }
    assert.equal(hits().length,invulnerable?0:1);
  }
});

test('掉血轻响一声，起音平缓，重击更低沉且峰值受限',()=>{
  const {audio,ones}=probe();
  for(const damage of [0,10,undefined,60])audio.cue('hurt',damage);
  assert.equal(ones.length,3);
  const [[generate,gain,rate,pan,delay,bus],normal,heavy]=ones;
  assert.deepEqual([pan,delay,bus],[0,0,'sfx']);
  assert.ok(gain<normal[1]&&normal[1]<heavy[1]&&rate>normal[2]&&normal[2]>heavy[2]);
  const samples=generate(sampleRate);
  assert.ok(samples.length/(sampleRate*heavy[2])<.20);
  assert.ok(samples.every(x=>Math.abs(x)<=1));
  assert.ok(Math.abs(samples[0])+Math.abs(samples.at(-1))<.001);
  const peak=part=>Math.max(...part.map(Math.abs));
  assert.ok(peak(samples.subarray(0,sampleRate*.002))*heavy[1]<.14);
  assert.ok(peak(samples)*heavy[1]<.50);
  const rms=part=>Math.sqrt(part.reduce((sum,x)=>sum+x*x,0)/part.length);
  const body=rms(samples.subarray(sampleRate*.008,sampleRate*.066));
  assert.ok(body*gain>.085&&body*heavy[1]<.15);
  assert.ok(rms(samples.subarray(sampleRate*.135))<body*.1);
});

test('扣血短暂压低追逐音乐，音量自动恢复，空击不压低也不打断更长的熊吼',()=>{
  const {s,audio,frame,music}=probe();
  s.chase=true;
  const level=()=>{frame(0);return music.at(-1)[1]};
  const normal=level();
  audio.cue('hurt',0);
  assert.equal(level(),normal);
  audio.cue('hurt',26);
  const quiet=level();
  assert.ok(quiet>0&&quiet<normal*.6);
  for(let i=0;i<3;i++)assert.equal(level(),quiet);
  assert.equal(level(),normal);
  audio.cue('alert',{kind:s.bears[0].kind,id:0,distance:8,pan:0});
  audio.cue('hurt',32);
  for(let i=0;i<12;i++)assert.equal(level(),quiet);
});

test('坐下救援只响一声，弹性冲击后哨音上扬，复活提示前淡出',()=>{
  const shots=[];
  const audio=createAudio(layout,{play(...args){shots.push(args)}});
  audio.cue('compress');
  assert.equal(shots.length,1);
  const [[generate,gain,rate=1,,delay=0,bus='sfx']]=shots;
  assert.deepEqual([rate,delay,bus],[1,0,'sfx']);
  const samples=generate(sampleRate);
  assert.ok(samples instanceof Float32Array&&samples.length<=sampleRate*.8);
  assert.ok(samples.every(x=>Math.abs(x)<=1));
  assert.ok(Math.abs(samples[0])+Math.abs(samples.at(-1))<.001);
  const part=(from,to)=>samples.subarray(from*sampleRate,to*sampleRate);
  const peak=section=>gain*Math.max(...section.map(Math.abs));
  assert.ok(peak(part(0,.04))>.35);
  assert.ok(peak(part(.4,.8))<.1&&peak(part(.56,.62))>.01);
  // Count upward zero crossings on equal-length sections of the whistle.
  const cycles=section=>section.reduce((n,x,i)=>n+(x>=0&&section[i-1]<0),0);
  assert.ok(cycles(part(.58,.66))>cycles(part(.4,.48))*1.25);
  audio.cue('revive');
  assert.deepEqual(shots.slice(1).map(x=>[x[0],x[5]]),Array(3).fill(['note','ui']));
});

test('切视角、快门与纸图的按键提示只随操作响起，地图暂停不会吞掉按键声',()=>{
  const {audio,ones,sim,s}=probe();
  function press(c){
    ones.length=0;
    sim.step(.05,c);
    audio.update(s,c,.05,0);
    return ones.filter(a=>a[5]==='ui');
  }
  const first=press({camera:true}),second=press({camera:true});
  assert.deepEqual([...first,...second].map(a=>a[0]),['tick','tick']);
  assert.notEqual(first[0][2],second[0][2]);
  assert.deepEqual(press({photo:true}),[]);
  assert.deepEqual(press({photo:true,shutter:true}).map(a=>a[0]),['tick']);
  assert.deepEqual(press({}),[]);
  const open=press({map:true});
  assert.ok(s.mapPaused);
  assert.deepEqual(press({camera:true,shutter:true}),[]);
  const close=press({map:true});
  assert.ok(!s.mapPaused);
  assert.deepEqual([...open,...close].map(a=>a[0]),['tick','tick']);
  assert.notEqual(open[0][2],close[0][2]);
});

test('操作指南暂停场景，五个分页、继续游戏和紧急回家通过 UI 声道分别反馈',()=>{
  const {audio,ones,loops,frame,mixer}=probe();
  audio.manual(true);
  assert.equal(mixer.clears,1);
  assert.deepEqual(ones.map(a=>a[0]),['tick','note']);
  ones.length=0;
  frame(1);
  audio.cue('pickup');
  assert.equal(loops.length+ones.length,0);
  for(let i=0;i<5;i++)audio.page(i);
  assert.equal(ones.length,5);
  assert.equal(new Set(ones.map(a=>a[2])).size,5);
  assert.ok(ones.every(a=>a[5]==='ui'&&a[6]==='menu:tab'));
  audio.manual(false);
  assert.deepEqual(ones.slice(5).map(a=>a[0]),['tick','note']);
  frame(0);
  assert.ok(loops.length);
  audio.manual(true);
  ones.length=0;
  audio.manual(false,true);
  audio.cue('home');
  assert.deepEqual(ones.map(a=>a[0]),['tick','note','note']);
  assert.equal(ones[0][4],0);
});

test('驾驶位读图时场景音淡出，抽图、左右翻页、合折和收图随动作播放',()=>{
  const {audio,mixer,ones,loops,frame,s,sim}=probe({loanTruck:true});
  s.driving=true;
  for(const fps of [20,60,120]){
    ones.length=0;
    frame(0);
    assert.ok(loops.length);
    loops.length=0;
    const clears=mixer.clears;
    sim.step(.05,{map:true});frame(0);
    for(let i=0;i<fps;i++)turnCues(i/fps,(i+1)/fps,audio.cue);
    turnCues(1,1,audio.cue);
    frame(.5,1);
    assert.equal(loops.length,0);
    sim.step(.05,{map:true});
    frame(0);
    for(let i=fps;i>0;i--)turnCues(i/fps,(i-1)/fps,audio.cue);
    assert.equal(mixer.clears,clears+1);
    assert.ok(loops.length);
    assert.deepEqual(ones.map(a=>a[0]),['paperDraw','paperTurn','paperTurn','paperTurn','paperFold','paperDraw']);
    assert.ok(ones.every(([,gain,rate,,delay,bus])=>gain>0&&gain<=.25&&rate>0&&delay===0&&bus==='ui'));
    const [draw,left,right,,,stow]=ones;
    assert.ok(left[3]<0&&right[3]>0&&left[2]!==right[2]&&left[6]!==right[6]);
    assert.ok(stow[1]<draw[1]&&stow[2]<draw[2]);
  }
});

test('边走边看图仍有脚步，上板读图保留轮声',()=>{
  const {s,sim,frame,mixer,loops,ones}=probe();
  sim.step(.05,{map:true,forward:1});
  frame(.25,1);
  assert.ok(ones.some(([id])=>id.startsWith('wood')));
  s.skating=true;
  frame(.25,1);
  assert.ok(loops.some(([id])=>id==='roll'));
  assert.equal(mixer.clears,0);
});

test('缆车进站时电机声渐弱，到站后停止且不触发重生音效',()=>{
  const {sim,s,frame,loops,events}=probe();
  Object.assign(s,{x:layout.nodes.O.x,y:layout.nodes.O.y});
  sim.step(.05,{cable:true});
  function motor(){
    loops.length=0;
    frame(0);
    return loops.find(([name])=>name==='engine')?.[1]??0;
  }
  const cruise=motor();
  for(let i=0;i<94;i++)sim.step(.1);
  const docking=motor();
  assert.ok(cruise>docking&&docking>0);
  for(let i=0;i<6;i++)sim.step(.1);
  assert.equal(motor(),0);
  assert.deepEqual(events,['cable']);
});

test('脚步按实际移动距离触发，停下或顶着墙没有脚步，桥面不溅水',()=>{
  for(const [x,y,wading,prefix] of [[22,95,0,'wood'],[188,72,0,'wood'],[70,15,0,'stone'],[185,92,.86,'wet'],[62,100,0,'dirt'],[70,38,0,'grass']]){
    const {s,ones,frame}=probe();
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
  // Keep the pickup and loading path clear of random bear patrols.
  const {sim,s,events,ones}=probe({loanTruck:true,bears:[]});
  Object.assign(s,{x:38.8,y:75.46,yaw:0});
  const wait=n=>{for(let i=0;i<n;i++)sim.step(.05)};
  function press(key="strike"){sim.step(.1,{[key]:true});wait(4)}
  for(let i=0;i<25;i++)press();
  wait(40); // Let the chopping noise subside before the second half.
  for(let i=0;i<25;i++)press();
  assert.equal(events.filter(e=>e==='chop').length,50);
  assert.equal(ones.filter(([name])=>name==='snip').length,0);
  assert.equal(ones.filter(([name])=>name.startsWith('wood')).length,50);
  assert.equal(ones.filter(e=>e[0]==='fell').length,1);
  assert.equal(ones.filter(e=>e[0]==='lift').length,0);
  wait(25);
  const log=s.drops[0];
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  function approach(x,y){
    // Third-person WASD follows the camera.  Turn the character toward the
    // world-space destination first so this route remains valid after a
    // free-look change, rather than treating forward/right as map axes.
    for(let i=0;i<180;i++){
      const dx=x-s.x,dy=y-s.y,d=Math.hypot(dx,dy);
      // Character/vehicle capsules stop just short of contact; a tailgate
      // waypoint is deliberately an arrival region, not an exact centre.
      if(d<.3)return;
      sim.step(.05,{turn:wrap(Math.atan2(dy,dx)-s.yaw),forward:1});
    }
    assert.fail(`走不到 ${x}, ${y}`);
  }
  approach(38.8,74);approach(log.x,74);press("wood");
  assert.equal(ones.filter(e=>e[0]==='lift').length,1);
  wait(16);
  // Walk to the tailgate, then land on the floor with the log still held.
  const truck=s.truck,gate=gates[truck.ride],c=Math.cos(truck.yaw),v=Math.sin(truck.yaw);
  // The cable terminal owns the loan-truck parking spot.  Derive both
  // waypoints from the live vehicle so a terminal relocation cannot make us
  // walk to an obsolete road coordinate.
  approach(truck.x+(gate.x-1.45)*c,truck.y+(gate.x-1.45)*v);
  wait(10);
  assert.equal(s.truck.tailgate,1);
  sim.step(.05,{jump:true,forward:1});approach(truck.x-.35*c,truck.y-.35*v);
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

test('响指按键在冷却期间不重复发声，也不会触发普通拳',()=>{
  const {sim,s,ones,events}=probe();
  Object.assign(s,{axe:6,x:45,y:74});
  sim.step(.1,{snap:true});
  assert.ok(!ones.some(([name])=>name==='snap'));
  for(let index=0;index<12;index++)sim.step(.1,{snap:true});
  assert.equal(ones.filter(([name])=>name==='snap').length,1);
  assert.ok(ones.some(([name])=>name==='fell'));
  assert.ok(!events.includes('chop'));
  assert.equal(events.filter(e=>e==='snap').length,1);
});

test('上岸甩水声左右交替并渐弱，动作打断不会补播',()=>{
  const {s,frame,ones}=probe();
  for(let i=0;i<=75;i++){s.shakeTime=1.25-i/60;frame(0)}
  const drops=()=>ones.filter(([name])=>/^wet/.test(name));
  assert.deepEqual(drops().map(a=>Math.sign(a[3])),[-1,1,-1,1,-1,1]);
  assert.ok(drops()[0][1]>drops().at(-1)[1]);
  s.shakeTime=1.25;frame(0);
  s.shakeTime=1.0;frame(0);
  s.shakeTime=0;frame(0);
  assert.equal(drops().length,7);
});

test('四款商店载具有对应的行驶声，卡车加速提升转速，离开驾驶位后停止',()=>{
  for(const [ride,key] of [[3,'electric'],[4,'chain'],[5,'engine'],[6,'diesel']]){
    const {s,loops,frame}=probe({loanTruck:true});
    Object.assign(s,{driving:true,x:layout.nodes.U.x,y:layout.nodes.U.y});
    s.truck.ride=ride;
    for(let k=0;k<15;k++)frame(0);
    const idle=loops.find(a=>a[0]===key);
    loops.length=0;
    s.truck.speed=5;frame(.25,1);
    const run=loops.find(a=>a[0]===key);
    assert.ok(run,key);
    if(ride>=5)assert.ok(run[2]>idle[2]);
    assert.ok(!loops.some(a=>a[0]==='swash'),'the stone deck stays dry');
    s.driving=false;s.wading=.8;frame(.25);
    assert.ok(loops.some(a=>a[0]==='swash'),'wading in the river');
    loops.length=0;s.driving=false;frame(0);
    assert.ok(!loops.some(a=>a[0]===key));
  }
});

test('四只熊按各自方位出声，预警只响一次，防身招式打断同一只的低吼',()=>{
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
  const b=s.bears.find(actor=>actor.chasing);
  assert.ok(b);
  assert.deepEqual(ones.filter(a=>a[0].startsWith('bearRoar_')).map(a=>a[0]),['bearRoar_'+b.kind]);
});

test('空手和扛木都能试招，原皮和三款裤子各自出声',()=>{
  const samples=new Set();
  for(const carrying of [null,{basePrice:10}])for(const [jeans,skill] of [[0,1],[2,2],[3,3],[4,4]]){
    const {sim,s,ones}=probe();
    Object.assign(s,{jeans,carrying});
    sim.step(.04,{attack:true});
    for(let i=0;i<5;i++)sim.step(.04);
    assert.ok(s.repelTime>0&&ones.some(([key])=>key==='repel'+skill));
    samples.add(clips['repel'+skill]);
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

test('七招滑板花式的起跳、掠风与落地声各有区别，停帧和帧率变化不重复发声',()=>{
  const sounds=new Set();
  for(const [id,passes] of Object.entries({kick:1,heel:2,shove:2,tre:2,dolphin:1,casper:2,backflip:1})){
    let previous;
    for(const fps of [20,60,120]){
      const {audio,s,ones}=probe();
      const rider={...s,skating:true,air:1,trick:{id}};
      audio.cue('pop',id);
      for(let i=0;i<fps*.8;i++){
        rider.flip=i/(fps*.8);
        audio.update(rider,{},1/fps,0);
        audio.update(rider,{},0,0);
        if(rider.flip<.18)assert.equal(ones.length,1);
      }
      audio.cue('land',id);
      assert.deepEqual(ones.slice(0,-1).map(a=>a[0]),['skatePop',...Array(passes).fill('swipe')],id);
      assert.match(ones.at(-1)[0],/^skateLand[123]$/);
      assert.ok(ones.every(([,gain,rate,,delay=0])=>gain>0&&gain<=.42&&rate>0&&delay===0));
      const signature=JSON.stringify(ones.map(([name,...mix])=>[name.replace(/skateLand\d/,'skateLand'),...mix]));
      if(previous)assert.equal(signature,previous);
      previous=signature;
    }
    sounds.add(previous);
  }
  assert.equal(sounds.size,7);
});

test('半途回家或提前落地会取消剩余的掠风声',()=>{
  for(const end of ['home','caught','land']){
    const {audio,s,ones}=probe();
    const rider={...s,skating:true,air:1,trick:{id:'heel'},flip:.26};
    audio.cue('pop','heel');
    audio.update(rider,{},.05,0);
    audio.cue(end,'heel');
    rider.flip=.65;
    audio.update(rider,{},.05,0);
    assert.equal(ones.filter(a=>a[0]==='swipe').length,1);
  }
});

for(const carrying of [null,{basePrice:10}]){
  test((carrying?'扛木':'空手')+'上板按滚动距离发声，跳起时只听掠风，落地恢复轮声，下板恢复脚步',()=>{
    const {sim,s,frame,loops,events,ones}=probe();
    Object.assign(s,{x:s.skateboard.x,y:s.skateboard.y,yaw:0,carrying});
    assert.ok(!s.skating);
    sim.step(.05,{board:true});
    assert.ok(s.skating&&!s.driving);
    frame(0,1);
    assert.ok(!loops.some(a=>a[0]==='roll'));
    for(let i=0;i<18;i++){sim.step(.05,{forward:1});frame(s.skateSpeed*.05,1)}
    assert.ok(loops.some(a=>a[0]==='roll'));
    assert.ok(!ones.some(([name])=>/^(wood|grass|dirt|stone)\d/.test(name)));
    loops.length=0;
    sim.step(.05,{forward:1,jump:true});
    while(s.air){frame(.32,1);sim.step(.05,{forward:1,jump:s.flip>.3})}
    assert.deepEqual(events.filter(k=>k==='pop'||k==='land'),['pop','land']);
    assert.ok(ones.some(a=>a[0]==='swipe'));
    assert.ok(!loops.some(a=>a[0]==='roll'));
    frame(.32,1);
    assert.ok(loops.some(a=>a[0]==='roll'));
    for(let i=0;i<10;i++)sim.step(.05);
    sim.step(.05,{board:true});
    assert.ok(!s.skating&&s.carrying===carrying);
    assert.ok(!ones.some(([name])=>name==='tick'||name==='rattle'));
    loops.length=ones.length=0;
    for(let i=0;i<10;i++){
      const {x,y}=s;
      sim.step(.05,{forward:1});
      frame(Math.hypot(s.x-x,s.y-y),1);
    }
    assert.ok(!loops.some(a=>a[0]==='roll'));
    assert.ok(ones.some(([name])=>/^(grass|dirt)\d/.test(name)));
  });
}

test('刨地、掏木和搬动路障分别按距离与方向播放，声音不会盖掉熊吼',()=>{
  const {ones,audio}=probe();
  const play=(name,extra={})=>{
    ones.length=0;
    audio.cue(name,{distance:5,pan:-.78,progress:.5,...extra});
    assert.ok(ones.length>=2&&ones.every(a=>a[3]===-.78&&!a[6]));
    return ones[0];
  };
  const dirt=play('scrape');
  assert.match(dirt[0],/^dirt/);
  assert.ok(play('scrape',{distance:28})[1]<dirt[1]);
  assert.equal(play('scrape',{driving:true})[0],'rattle');
  assert.equal(play('dragTimber')[0],'rustle');
  assert.match(play('rollStone',{progress:1})[0],/^stone/);
  assert.ok(ones.some(a=>a[0]==='crash'));
});

test('护林熊左右前爪轮流落地时各响一次，巡林能听见，停步和击飞安静',()=>{
  const {s,ones,frame}=probe();
  const b=s.bears[0];
  Object.assign(s,{x:80,y:70});
  Object.assign(b,{x:84,y:70,walking:true,chasing:false});
  const steps=()=>ones.filter(([name])=>name.startsWith('dirt')).length;
  for(const gait of [.12,.49,.5,.6,.99,1]){b.gait=gait;frame(0)}
  assert.equal(steps(),2);
  Object.assign(b,{chasing:true,walking:false,x:87});frame(0);
  Object.assign(b,{stun:1,x:82,gait:1.51});frame(0);
  assert.equal(steps(),2);
  Object.assign(b,{walking:true,stun:0,gait:2});frame(0);frame(0);
  assert.equal(steps(),3);
});

test('多人滑板、锯和车声独立定位，镜头转向、离开、暂停或断帧会更新声场',()=>{
  const {s,loops,frame,ones}=probe({bears:[]});
  s.yaw=0;
  s.skating=true;
  const peer=(id,dy)=>({id,lastSeen:performance.now(),current:{
    x:s.x,y:s.y+dy,skating:true,skateSpeed:9,air:0
  }});
  const a=peer('a',2),b=peer('b',-12),far=peer('c',32);
  s.remotePeers=new Map([a,b,far].map(p=>[p.id,p]));
  const sample=()=>{
    loops.length=0;
    frame(.4);
    return new Map(loops.filter(([clip])=>clip==='roll').map(v=>[v[5],v]));
  };
  const rolls=sample();
  assert.equal(rolls.size,3);
  assert.ok(rolls.has(undefined),'保留自己的轮声');
  const right=rolls.get('a:roll'),left=rolls.get('b:roll');
  assert.ok(right[1]>left[1]&&right[3]>0&&left[3]<0);
  assert.deepEqual(ones,[],'首次收到正在滑行的姿态不能重放上板声');
  s.viewYaw=Math.PI;
  assert.ok(sample().get('a:roll')[3]<0);
  a.current={...a.current,air:1,trick:{id:'kick'}};
  assert.ok(!sample().has('a:roll'));
  sample();
  assert.equal(ones.filter(([name])=>name==='skatePop').length,1);
  a.current={...a.current,air:0,trick:null};
  sample();sample();
  assert.equal(ones.filter(([name])=>name.startsWith('skateLand')).length,1);
  a.current={...a.current,skating:false,stroke:{saw:true,tool:3,landed:true}};
  b.current={...b.current,skating:false,driving:true,truck:{ride:5,speed:7}};
  sample();
  assert.ok(loops.some(v=>v[5]==='a:saw'));
  assert.ok(loops.some(v=>v[5]==='b:engine'));
  b.current.paused=true;
  a.lastSeen-=1000;
  sample();
  assert.ok(!loops.some(v=>v[5]));
  s.remotePeers.clear();
  assert.equal(sample().size,1);
});

test('队友砍树从树干位置发声，宠物单独敲击，响指同一批只响一次',()=>{
  const {audio,s,ones}=probe();
  s.yaw=0;
  const peer={target:{axe:1,x:s.x,y:s.y-4}};
  const tree={kind:'birch',x:s.x,y:s.y+3,cut:false};
  audio.peerTreeHit(s,tree,peer,false);
  assert.ok(ones.some(([name])=>name==='snip'));
  assert.equal(ones.filter(([name])=>name.startsWith('chop')).length,1);
  assert.ok(ones.every(v=>v[3]>0));
  ones.length=0;
  audio.peerTreeHit(s,{...tree,cut:true},peer,true);
  assert.ok(ones.some(([name])=>name.startsWith('wood')));
  assert.equal(ones.filter(([name])=>name==='fell').length,1);
  ones.length=0;
  Object.assign(peer.target,{axe:6,snapTime:.4,swingId:42});
  for(let i=0;i<6;i++)audio.peerTreeHit(s,{...tree,cut:true},peer,false);
  assert.deepEqual(ones.map(v=>v[0]),['snap','fell','rustle']);
  ones.length=0;
  audio.peerTreeHit(s,{...tree,x:s.x+40},peer,false);
  s.mapPaused=true;
  audio.peerTreeHit(s,tree,peer,false);
  s.mapPaused=false;
  audio.manual(true,true);
  audio.peerTreeHit(s,tree,peer,false);
  assert.equal(ones.length,0);
});
