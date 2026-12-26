import test from 'node:test';
import assert from 'node:assert/strict';
import {createChannels} from './audio/channels.ts';
import {createMixer} from './audio/mixer.ts';
import {startSession} from './runtime/session.ts';

function soundDevice(){
  const targets=[],sources=[],buffers=[];
  const node={connect(){},disconnect(){}};
  const param=()=>({value:0,cancelScheduledValues(){},setTargetAtTime(...args){targets.push(args)}});
  return {
    currentTime:1,state:'running',destination:node,targets,sources,buffers,
    createGain:()=>({...node,gain:param()}),createDelay:()=>({...node,delayTime:param()}),
    createBiquadFilter:()=>({...node,frequency:param()}),createStereoPanner:()=>({...node,pan:param()}),
    createDynamicsCompressor:()=>({...node,threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    createBufferSource(){
      const source={...node,playbackRate:param(),stops:[],start(t){this.at=t},stop(t){this.stops.push(t)}};
      sources.push(source);
      return source;
    },
    createBuffer(_,size){const data=new Float32Array(size);buffers.push(data);return {getChannelData:()=>data}},
    async suspend(){this.state='suspended'},async resume(){this.state='running'},async close(){this.state='closed'},
  };
}
const bank={clips:{engine:'AH//'},sampleRate:24000};

test('静止的声场不重复调度，移动、进洞和离开各只触发一次，连续循环共用缓存',()=>{
  const device=soundDevice(),mix=createChannels(device,bank);
  function frame(pan=0,inDen=false,level=.6){
    mix.loop('engine',.4,.9,pan,'vehicle','a');
    mix.loop('engine',.3,.8,-.25,'vehicle','b');
    mix.volume('vehicle',level);
    mix.finish(inDen);
  }
  frame();
  const before=device.targets.length;
  for(let i=0;i<120;i++)frame();
  assert.equal(device.targets.length,before);
  assert.equal(device.buffers.length,1);
  assert.equal(device.sources.length,2);
  frame(.6,true,.7);
  assert.deepEqual(device.targets.slice(before).map(t=>t[0]),[.6,.7,1]);
  frame(.6,true,.7);
  frame(.6,false,.7);
  assert.equal(device.targets.length,before+4);
  assert.equal(device.targets.at(-1)[0],0);
  mix.finish(false);
  mix.finish(false);
  for(const source of device.sources)assert.deepEqual(source.stops,[1.12]);
});

test('替换同一声源时只淡出旧声音，单次音效有上限，结束后释放播放位置',()=>{
  const device=soundDevice(),mix=createChannels(device,bank);
  const hit=id=>mix.play('engine',.1,1,0,.03,'sfx',id);
  hit('a');hit('b');hit('a');
  assert.deepEqual(device.sources[0].stops,[1.12]);
  assert.deepEqual(device.sources[1].stops,[]);
  assert.equal(device.sources[2].at,1.03);
  for(let i=0;i<40;i++)hit(String(i));
  assert.equal(device.sources.length,29);
  device.sources[1].onended();
  hit('new');
  assert.equal(device.sources.length,30);
  mix.clear(true);
  assert.deepEqual(device.sources.at(-1).stops,[1]);
});

test('声音包迟到、后台恢复、静音与同页开新局不会唤醒上一局设备',async t=>{
  const devices=[];
  const win=Object.assign(new EventTarget(),{AudioContext:class{
    constructor(){const device=soundDevice();devices.push(device);return device}
  }});
  const doc=Object.assign(new EventTarget(),{hidden:false});
  for(const [key,value] of Object.entries({window:win,document:doc})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    globalThis[key]=value;
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key]});
  }
  const end=startSession(),first=createMixer();
  t.after(end);
  first.start();
  end();
  await first.ready;
  assert.equal(devices[0].state,'closed');
  const finish=startSession(),second=createMixer();
  t.after(finish);
  await second.ready;
  second.start();
  second.play('tick',1);
  const device=devices[1];
  assert.equal(device.sources.length,1);
  doc.hidden=true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(device.state,'suspended');
  second.play('tick',1);
  doc.hidden=false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(device.state,'running');
  second.setEnabled(false);
  second.play('tick',1);
  assert.equal(device.sources.length,1);
  second.setEnabled(true);
  second.play('tick',1);
  assert.equal(device.sources.length,2);
  finish();
  win.dispatchEvent(new Event('pointerdown'));
  assert.equal(device.state,'closed');
  assert.equal(devices.length,2);
});
