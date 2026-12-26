import type {Platform} from './title-session.ts';
import {engineOptions,engineControls} from './engines.ts';

declare const __EMBEDDED__:boolean;
type Prepare=typeof import('./solo-client.ts').prepareSolo;

export function webPlatform(devServer=false):Platform{
  const params=new URLSearchParams(location.search);
  const exposeTest=location.hostname==='127.0.0.1'&&params.has('test');
  // The development panel and scripting harness mutate the simulation directly.
  const mode=params.get('simulation');
  const threaded=typeof __EMBEDDED__==='undefined'&&typeof Worker!=='undefined'&&
    location.protocol!=='file:'&&(mode==='worker'||(!devServer&&!exposeTest&&mode!=='inline'));
  return {
    prepareSolo:threaded?async(...args:Parameters<Prepare>)=>{
      try{
        const {prepareSolo}=await import('./solo-client.ts');
        return await prepareSolo(...args);
      }catch(error){console.warn('无法加载模拟线程，使用单线程模式',error);return null}
    }:null,
    engines:engineOptions(params),engineControls,
    showDialog:(dialog:HTMLDialogElement)=>dialog.showModal(),
    exposeTest,
    bindMenu(back:HTMLButtonElement,slot:{flush():boolean}|null,net:{connected:boolean;disconnect():void}){
      back.onclick=()=>{
        // A disconnected LAN game still belongs to the room, never the solo slot.
        if(slot&&!slot.flush()&&!confirm('本次进度未能保存，仍要返回主界面吗？'))return;
        if(net.connected)net.disconnect();
        // The original cover was disposed after the opening. Rebuild it with
        // the same launch options and no live input or world from this session.
        location.reload();
      };
    }
  };
}
