import {listen,onSessionEnd} from '../runtime/session.ts';
import {createChannels,type Bank,type Sample,type Group} from './channels.ts';

export type {Sample,Group} from './channels.ts';
export type Mixer=ReturnType<typeof createMixer>;
type Channels=ReturnType<typeof createChannels>;

// Unlock during the gesture even if the sample bank is still downloading.
// A late load cannot reopen a closed context in the embedded player.
export function createMixer(){
  let ctx:AudioContext|undefined,bank:Bank|undefined,channels:Channels|undefined;
  let enabled=true,blocked=false,started=false,disposed=false;
  const ready=import('../sound-bank.js').then(loaded=>{
    if(disposed)return;
    bank=loaded;
    attach();
  });
  function attach(){
    if(!ctx||!bank||channels)return;
    try{
      channels=createChannels(ctx,bank);
      if(!enabled)channels.mute(true);
    }catch{
      ctx.close().catch(()=>{});
      ctx=undefined;
    }
  }
  onSessionEnd(()=>{
    disposed=blocked=true;
    channels?.clear(true);
    ctx?.close().catch(()=>{});
    channels=ctx=bank=undefined;
  });
  function wake(){
    if(disposed||!started||blocked||document.hidden||!enabled)return;
    if(!ctx){
      const Context=window.AudioContext||(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
      if(!Context)return;
      try{ctx=new Context()}catch{return}
      attach();
    }
    if(ctx&&ctx.state!=='running')ctx.resume().catch(()=>{});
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
  function sync(){
    if(blocked||document.hidden){
      channels?.clear(true);
      ctx?.suspend().catch(()=>{});
    }else wake();
  }
  function pause(flag:boolean){blocked=flag;sync()}
  function setEnabled(flag:boolean){
    enabled=flag;
    if(!enabled)channels?.clear();
    else wake();
    channels?.mute(!enabled);
  }
  const active=()=>enabled&&!blocked&&!document.hidden?channels:undefined;
  return {
    ready,start,setEnabled,pause,
    play(name:Sample,volume:number,rate?:number,pan?:number,delay?:number,group?:Group,slot?:string){
      active()?.play(name,volume,rate,pan,delay,group,slot);
    },
    loop(name:string,volume:number,rate?:number,pan?:number,group?:Group,key?:string){
      active()?.loop(name,volume,rate,pan,group,key);
    },
    music(chase:boolean,level:number){active()?.music(chase,level)},
    finish(inDen:boolean){active()?.finish(inDen)},
    clear(instant=false){channels?.clear(instant)},
    volume(group:Group,level:number){channels?.volume(group,level)}
  };
}
