import {createLanUi} from './lan-ui.js';
import {deferredRoom} from './deferred-room.ts';

export function openLobby(panels,sim,peerTreeHit) {
  const ui=createLanUi(panels);
  const room=deferredRoom(({createLanNet})=>{
    const status=document.querySelector('.rg-manual header small');
    return createLanNet(sim,info=>{
      ui.update(info);
      status.textContent=info.connected?'联机中':'已暂停';
    },peerTreeHit);
  });
  return {...room,ui:{...ui,preload:room.preload}};
}
