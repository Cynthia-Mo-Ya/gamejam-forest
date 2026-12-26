import {engineOptions,engineControls} from './engines.js';
import {switchMode,followEditor} from '../editor/session.js';

export function webPlatform(){
  const params=new URLSearchParams(location.search);
  return {
    engines:engineOptions(params),engineControls,followEditor,
    showDialog:dialog=>dialog.showModal(),
    exposeTest:location.hostname==='127.0.0.1'&&params.has('test'),
    openEditor:()=>switchMode('#scene-editor'),
    bindMenu(back,slot,net){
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
