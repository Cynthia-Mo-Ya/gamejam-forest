import {listen,onSessionEnd} from '../runtime/session.ts';
import {createScore} from './music.js';

// One context per page, created on the first playable user gesture. Decode
// only the samples that are actually heard. PCM has no codec loop padding.
export function createMixer(){
  let clips,sampleRate;
  const ready=import('../sound-bank.js').then(bank=>{
    clips=bank.clips;
    sampleRate=bank.sampleRate;
  });
  const buffers=new Map(),loops=new Map(),shots=new Set(),notes=new Set(),bus={};
  let ctx,master,echo,frame=0,enabled=true,blocked=false,started=false;
  onSessionEnd(()=>{
    blocked=true;
    if(ctx)ctx.close().catch(()=>{});
  });
  function sample(name){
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
    return buffers.get(name);
  }
  function gain(out,value){
    const g=ctx.createGain();g.gain.value=value;g.connect(out);return g;
  }
  function route(){
    const limit=ctx.createDynamicsCompressor();
    limit.threshold.value=-9;limit.knee.value=6;limit.ratio.value=10;
    limit.attack.value=.003;limit.release.value=.145;limit.connect(ctx.destination);
    master=gain(limit,.88);
    for(const name of ['sfx','ambience','vehicle','ui','music'])bus[name]=gain(master,1);
    bus.music.gain.value=0;
    // A pair of short stone reflections inside the den.
    echo=gain(master,0);
    const damp=ctx.createBiquadFilter();damp.frequency.value=3200;
    bus.sfx.connect(damp);
    for(const [time,level] of [[.078,.31],[.149,.17]]){
      const delay=ctx.createDelay(.2);delay.delayTime.value=time;
      damp.connect(delay);delay.connect(gain(echo,level));
    }
  }
  function wake(){
    if(!started||blocked||document.hidden||!enabled)return;
    if(!ctx){
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)return;
      try{ctx=new Context();route()}catch{ctx=null;return}
    }
    if(ctx.state!=='running')ctx.resume().catch(()=>{});
  }
  function start(){
    if(started)return;
    started=true;wake();
    // Some mobile WebViews interrupt a context during an app switch.
    listen(window,'pointerdown',wake,true);
    listen(window,'keydown',wake,true);
    listen(document,'visibilitychange',sync);
    listen(window,'pagehide',()=>pause(true));
    listen(window,'pageshow',()=>pause(false));
  }
  function fade(v,instant){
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
  function sync(){
    if(blocked||document.hidden){
      clear(true);ctx?.suspend().catch(()=>{});
    }else wake();
  }
  function pause(flag){blocked=flag;sync()}
  function setEnabled(flag){
    enabled=flag;
    if(!enabled)clear();
    else wake();
    if(ctx)master.gain.setTargetAtTime(enabled?.88:0,ctx.currentTime,.009);
  }
  function active(){return clips&&ctx&&enabled&&!blocked&&!document.hidden}
  function voice(name,volume,rate,pan,group,loop,at){
    const source=ctx.createBufferSource(),g=gain(bus[group],volume);
    source.buffer=sample(name);source.loop=loop;
    source.playbackRate.value=rate;
    const p=ctx.createStereoPanner?.();
    if(p){p.pan.value=pan;source.connect(p);p.connect(g)}
    else source.connect(g);
    const v={source,gain:g,p,frame};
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
  function music(chase,level){
    if(!active())return;
    if(level!==musicLevel){
      bus.music.gain.setTargetAtTime(level,ctx.currentTime,level<musicLevel?.055:.16);
      musicLevel=level;
    }
    if(level>0)score(ctx.currentTime,chase);
  }
  function play(name,volume,rate=1,pan=0,delay=0,group='sfx',slot){
    if(!active())return;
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
  function loop(name,volume,rate=1,pan=0,group='ambience',key=name){
    if(!active()||volume<.001)return;
    let v=loops.get(key);
    if(!v){
      v=voice(name,0,rate,pan,group,true,ctx.currentTime);
      loops.set(key,v);
    }
    v.frame=frame;
    const t=ctx.currentTime;
    if(v.volume!==volume)v.gain.gain.setTargetAtTime(volume,t,group==='ambience'?.17:.045);
    if(v.rate!==rate)v.source.playbackRate.setTargetAtTime(rate,t,.061);
    if(v.p)v.p.pan.setTargetAtTime(pan,t,.058);
    v.volume=volume;v.rate=rate;
  }
  function finish(inDen){
    if(!active())return;
    for(const [key,v] of loops)if(v.frame!==frame){fade(v);loops.delete(key)}
    echo.gain.setTargetAtTime(inDen?1:0,ctx.currentTime,.11);
    frame++;
  }
  function volume(group,value){
    if(bus[group])bus[group].gain.setTargetAtTime(value,ctx.currentTime,.077);
  }
  return {ready,start,setEnabled,play,loop,music,finish,pause,clear,volume};
}
