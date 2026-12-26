import {readListing,type Admission,type RoomInfo} from '../../packages/protocol/rooms.ts';
import {onSessionEnd} from '../runtime/session.ts';
import {touchScreen} from '../runtime/viewport.ts';
import { keycap } from '../ui/combat-icons.ts';
import { coinSign } from '../ui/ink-digits.ts';
import { roomInk } from '../ui/cover-ink.js';

type Panels=typeof import('../../packages/ui/browser.tsx');
interface Network {
  connect(attempt:Admission):Promise<void>;
  disconnect():void;
}

// A loopback address cannot be shared. Keep the current LAN or proxy origin.
export function invitationBase(page:Pick<Location,'hostname'|'origin'|'protocol'>, {lanUrls = []}:{lanUrls?:string[]}) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(page.hostname)) return page.origin;
  return lanUrls.find(url => url.startsWith(page.protocol + '//')) || page.origin;
}

// The lobby exists only on the cover. The room drawer stays available in-game.
export function createLanUi({mountLobby,mountRoomPanel}:Panels,net:Network) {
  let resume!:()=>void, onEnter:()=>void, activate:(()=>void)|undefined;
  const gameReady = new Promise<void>(resolve => { resume = resolve; });
  const hud = document.querySelector<HTMLElement>('.rg-hud')!;
  const load = hud.querySelector<HTMLElement>('.rg-load')!;
  const top = hud.querySelector<HTMLElement>('.rg-top')!;
  const invitation = new URLSearchParams(location.search).get('room');
  let base = location.origin, generation=0;
  const shareUrl = (room:string) => `${base}/?room=${encodeURIComponent(room)}`;

  const panel=mountRoomPanel(hud,top,{keycap,coinSign,shareUrl,leave:net.disconnect});
  onSessionEnd(panel.dispose);

  function openLobby(creating = !invitation) {
    if (load.querySelector('.rg-lan[open]')) return;
    let nickname='';
    try{nickname=localStorage.getItem('tv_lan_name')||''}catch{}
    const owner=++generation;
    const dialog=mountLobby(load,{
      creating,invitation,nickname,touch:touchScreen(),title:roomInk,
      async list(signal){
        const response=await fetch('/api/rooms',{cache:'no-store',signal});
        if(!response.ok)throw Error('房间列表不可用');
        const data=readListing(await response.json());
        if(!data||owner!==generation)throw Error('房间列表不可用');
        base=invitationBase(location,data);
        return {base,rooms:data.rooms};
      },
      async join(attempt){
        activate?.();
        await gameReady;
        if(!dialog.open||owner!==generation)return;
        await net.connect(attempt);
      },
      cancel(){
        // Closing can race both loading and the completion of join().
        // Only the current dialog may retire a connection, and only once.
        if(owner!==generation)return;
        generation++;
        net.disconnect();
      },
      enter(name){
        try{localStorage.setItem('tv_lan_name',name)}catch{}
        onEnter();
      }
    });
  }

  return {
    open: openLobby,
    ready(enter:()=>void, unlock:()=>void) {
      activate = unlock;
      onEnter = enter;
      resume();
    },
    update(info:RoomInfo) { panel.update(info); },
  };
}
