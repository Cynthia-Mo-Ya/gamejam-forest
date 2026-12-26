import {createScore} from './music.ts';

export type Sample=string|((sampleRate:number)=>Float32Array);
export interface Bank {clips:Record<string,string>;sampleRate:number}
const groups=['sfx','ambience','vehicle','ui','music'] as const;
export type Group=typeof groups[number];
interface Voice {
  source:AudioBufferSourceNode;
  gain:GainNode;
  p?:StereoPannerNode;
  frame:number;
  volume?:number;
  rate?:number;
  pan:number;
  slot?:string;
}

// All nodes here belong to one context. Decode bank PCM only once per
// audible sample. The mixer handles page visibility and device admission.
export function createChannels(ctx:AudioContext,{clips,sampleRate}:Bank){
  const buffers=new Map<Sample,AudioBuffer>(),loops=new Map<string,Voice>();
  const shots=new Set<Voice>(),notes=new Set<Voice>();
  const bus={} as Record<Group,GainNode>;
  const levels:Partial<Record<Group,number>>={};
  let frame=0,echoing=false;
  function sample(name:Sample){
    if(!buffers.has(name)){
      // Procedural one-shots are cached and routed like bank samples.
      const bytes=typeof name==='function'?name(sampleRate):atob(clips[name]);
      const buffer=ctx.createBuffer(1,bytes.length,sampleRate),data=buffer.getChannelData(0);
      if(bytes instanceof Float32Array)data.set(bytes);
      else for(let i=0;i<bytes.length;i++){
        const v=(bytes.charCodeAt(i)-128)/127;
        data[i]=v*Math.abs(v);
      }
      buffers.set(name,buffer);
    }
    return buffers.get(name)!;
  }
  function gain(out:AudioNode,value:number){
    const g=ctx.createGain();g.gain.value=value;g.connect(out);return g;
  }
  const limit=ctx.createDynamicsCompressor();
  limit.threshold.value=-9;limit.knee.value=6;limit.ratio.value=10;
  limit.attack.value=.003;limit.release.value=.145;limit.connect(ctx.destination);
  const master=gain(limit,.88);
  for(const name of groups)bus[name]=gain(master,1);
  bus.music.gain.value=0;
  // A pair of short stone reflections inside the den.
  const echo=gain(master,0);
  const damp=ctx.createBiquadFilter();damp.frequency.value=3200;
  bus.sfx.connect(damp);
  for(const [time,level] of [[.078,.31],[.149,.17]]){
    const delay=ctx.createDelay(.2);delay.delayTime.value=time;
    damp.connect(delay);delay.connect(gain(echo,level));
  }

  function fade(v:Voice,instant=false){
    const t=ctx.currentTime;
    if(!instant){
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0,t,.021);
    }
    v.source.stop(t+(instant?0:.12));
  }
  function clear(instant=false){
    for(const v of shots)fade(v,instant);
    for(const v of notes)fade(v,instant);
    for(const v of loops.values())fade(v,instant);
    shots.clear();notes.clear();loops.clear();
  }
  function voice(name:Sample,volume:number,rate:number,pan:number,group:Group,loop:boolean,at:number):Voice{
    const source=ctx.createBufferSource(),g=gain(bus[group],volume);
    source.buffer=sample(name);source.loop=loop;
    source.playbackRate.value=rate;
    const p=ctx.createStereoPanner?.();
    if(p){p.pan.value=pan;source.connect(p);p.connect(g)}
    else source.connect(g);
    const v:Voice={source,gain:g,p,frame,pan};
    source.onended=()=>{shots.delete(v);notes.delete(v);source.disconnect();p?.disconnect();g.disconnect()};
    source.start(at);
    return v;
  }
  // Music never consumes one of the limited effect voices. Clear also
  // stops the upcoming notes already scheduled on the Web Audio clock.
  const score=createScore((name,level,rate,pan,at,hold)=>{
    const v=voice(name,level,rate,pan,'music',false,at);
    if(hold){
      v.gain.gain.setTargetAtTime(0,at+hold,.027);
      v.source.stop(at+hold+.16);
    }
    notes.add(v);
  });
  let musicLevel=0;
  function music(chase:boolean,level:number){
    if(level!==musicLevel){
      bus.music.gain.setTargetAtTime(level,ctx.currentTime,level<musicLevel?.055:.16);
      musicLevel=level;
    }
    if(level>0)score(ctx.currentTime,chase);
  }
  function play(name:Sample,volume:number,rate=1,pan=0,delay=0,group:Group='sfx',slot?:string){
    // A parried bear stops growling while the other voices keep playing.
    if(slot)for(const shot of shots)if(shot.slot===slot){
      fade(shot,false);shots.delete(shot);
    }
    if(shots.size>=28)return;
    const shot=voice(name,volume,rate,pan,group,false,ctx.currentTime+delay);
    shot.slot=slot;
    shots.add(shot);
  }
  // Multiple riders can use the same sample at different positions and speeds.
  function loop(name:string,volume:number,rate=1,pan=0,group:Group='ambience',key=name){
    if(volume<.001)return;
    let v=loops.get(key);
    if(!v){
      v=voice(name,0,rate,pan,group,true,ctx.currentTime);
      loops.set(key,v);
    }
    v.frame=frame;
    const t=ctx.currentTime;
    if(v.volume!==volume)v.gain.gain.setTargetAtTime(volume,t,group==='ambience'?.17:.045);
    if(v.rate!==rate)v.source.playbackRate.setTargetAtTime(rate,t,.061);
    if(v.p&&v.pan!==pan)v.p.pan.setTargetAtTime(pan,t,.058);
    v.volume=volume;v.rate=rate;v.pan=pan;
  }
  function finish(inDen:boolean){
    for(const [key,v] of loops)if(v.frame!==frame){fade(v);loops.delete(key)}
    if(echoing!==inDen){
      echo.gain.setTargetAtTime(inDen?1:0,ctx.currentTime,.11);
      echoing=inDen;
    }
    frame++;
  }
  function volume(group:Group,value:number){
    // Repeated per-frame targets grow the audio thread's automation queue.
    if(levels[group]===value)return;
    levels[group]=value;
    bus[group].gain.setTargetAtTime(value,ctx.currentTime,.077);
  }
  function mute(value:boolean){
    master.gain.setTargetAtTime(value ? 0 : .88,ctx.currentTime,.009);
  }
  return {mute,play,loop,music,finish,clear,volume};
}
