import type {Simulation} from '../../packages/simulation/sim.ts';
import type {TreeHit} from '../../packages/network/lan-world.ts';
import {createLanUi} from './lan-ui.ts';
import {deferredRoom} from './deferred-room.ts';

export function openLobby(panels:typeof import('../../packages/ui/browser.tsx'),sim:Simulation,peerTreeHit:TreeHit) {
  const room=deferredRoom(({createLanNet})=>{
    const status=document.querySelector<HTMLElement>('.rg-manual header small')!;
    return createLanNet(sim,info=>{
      ui.update(info);
      status.textContent=info.connected?'联机中':'已暂停';
    },peerTreeHit);
  });
  const ui=createLanUi(panels,room.net);
  return {...room,ui:{...ui,preload:room.preload}};
}
