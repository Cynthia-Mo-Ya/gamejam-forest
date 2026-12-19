import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from './sim.js';
import {createAudio} from './audio.js';
import {clips,sampleRate} from './sound-bank.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
function probe(){
  const events=[],ones=[],loops=[];
  const mixer={
    play(...a){assert.ok(clips[a[0]],a[0]);ones.push(a)},
    loop(...a){assert.ok(clips[a[0]],a[0]);if(a[1]>.001)loops.push(a)},
    finish(){}, clear(){}, volume(){}
  };
  const audio=createAudio(layout,mixer);
  const sim=createSim(layout,(name,v)=>{events.push(name);audio.cue(name,v)});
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

test('每次砍树都发声，倒树与抬木只在最后一击触发，装车上车事件各一次',()=>{
  const {sim,s,events,ones}=probe();
  Object.assign(s,{x:38.8,y:75.46});
  function press(key="strike"){sim.step(.1,{[key]:true});sim.step(.1);sim.step(.1);sim.step(.1)}
  press();press();press();
  assert.equal(events.filter(e=>e==='chop').length,3);
  assert.equal(ones.filter(e=>e[0]==='fell').length,1);
  assert.equal(ones.filter(e=>e[0]==='lift').length,1);
  Object.assign(s,{x:39,y:82.4});press("wood");press("board");
  assert.ok(s.driving);
  assert.equal(events.filter(e=>e==='load').length,1);
  assert.equal(events.filter(e=>e==='board').length,1);
});

test('六类载具有对应的行驶声，卡车加速提升转速，离开驾驶位后停止',()=>{
  for(const [ride,key] of ['','roll','chain','electric','chain','engine','diesel'].entries()){
    if(!ride)continue;
    const {s,loops,frame}=probe();
    Object.assign(s,{driving:true,ride,x:185,y:101});
    for(let k=0;k<15;k++)frame(0);
    const idle=loops.find(a=>a[0]===key);
    loops.length=0;
    s.truck.speed=5;frame(.25,1);
    const run=loops.find(a=>a[0]===key);
    assert.ok(run,key);
    if(ride>=5)assert.ok(run[2]>idle[2]);
    assert.ok(loops.some(a=>a[0]==='swash'));
    loops.length=0;s.driving=false;frame(0);
    assert.ok(!loops.some(a=>a[0]===key));
  }
});
