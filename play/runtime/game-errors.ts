import {watchRenderer,type Renderer} from './renderer.ts';

type OnEnd=(release:()=>void)=>void;
interface Platform {showDialog(dialog:HTMLDialogElement):void;onEnd?:OnEnd}
interface Active {
  audio:{pause(value:boolean):void};
  hud:{loseFocus():void;suspend():void};
  enterStudio:{abort():void};
  loop:{resetClock():void;paused:boolean};
}

// Bind the loss handler before asynchronous asset and world creation.
export function gameErrors(platform:Platform){
  const warning=document.querySelector<HTMLDialogElement>('.rg-error')!;
  const retry=warning.querySelector('button')!;
  let active:Active|undefined;
  const warn=(text:string,allowRetry=true)=>{
    // Release pointer lock before showing a terminal dialog. A queued
    // capture or an Escape-style unlock must not open the manual over it.
    if(allowRetry){
      active?.hud.suspend();
      active?.audio.pause(true);
    }
    retry.hidden=!allowRetry;
    warning.querySelector('p')!.textContent=text;
    warning.hidden=false;
    // The film, studio and pause menu can already be in the top layer.
    if(!warning.open)platform.showDialog(warning);
  };
  const failed=()=>warn('画面遇到了问题，请重新打开豆豆谷。');
  window.addEventListener('error',failed);
  platform.onEnd?.(()=>window.removeEventListener('error',failed));
  return {warning,retry,warn,attach(session:Active){active=session},get active(){return active}};
}

export function monitorGraphics(renderer:Renderer,errors:ReturnType<typeof gameErrors>,
  title:{cover:{suspend():void}|null},onEnd?:OnEnd){
  const {warning,retry,warn}=errors;
  let ended=false;
  onEnd?.(()=>{
    ended=true;
    graphics.dispose();
    renderer.dispose();
    if('forceContextLoss' in renderer)renderer.forceContextLoss();
  });
  const graphics=watchRenderer(renderer,{
    failed(){
      if(ended)return;
      warn('图形设备已断开，请重新打开豆豆谷。');
      errors.active?.enterStudio.abort();
      title.cover?.suspend();
    },
    interrupted(){
      if(ended)return;
      errors.active?.audio.pause(true);
      errors.active?.hud.loseFocus();
      if(warning.hidden)warn('画面恢复中，请稍候。',false);
    },
    restored(){
      if(ended||!retry.hidden)return;
      warning.close();
      warning.hidden=true;
      const {active}=errors;
      if(!active)return;
      active.loop.resetClock();
      active.audio.pause(active.loop.paused);
      window.dispatchEvent(new Event('resize'));
    }
  });
  return Object.assign(graphics,{attach:errors.attach});
}
