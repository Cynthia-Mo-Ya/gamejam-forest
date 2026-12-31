import {readListing,type Admission,type RoomInfo} from '../../packages/protocol/rooms.ts';
import {onSessionEnd} from '../runtime/session.ts';
import {touchScreen} from '../runtime/viewport.ts';
import { keycap } from '../ui/combat-icons.ts';
import { coinSign } from '../ui/ink-digits.ts';
import { roomInk } from '../ui/cover-ink.ts';

type Panels=typeof import('../../packages/ui/browser.tsx');
interface Network {
  connect(attempt:Admission,progress?:(message:string)=>void):Promise<void>;
  disconnect():void;
}

// A loopback address cannot be shared. Keep the current LAN or proxy origin.
export function invitationBase(page:Pick<Location,'hostname'|'origin'|'protocol'>, {lanUrls = []}:{lanUrls?:string[]}) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(page.hostname)) return page.origin;
  return lanUrls.find(url => url.startsWith(page.protocol + '//')) || page.origin;
}

export function roomInvitation(base:string,{room,instance,invite}:Pick<RoomInfo,'room'|'instance'|'invite'>){
  return base+'/?room='+encodeURIComponent(room)+(instance?'&join='+encodeURIComponent(instance):'')+
    (invite?'#invite='+encodeURIComponent(invite):'');
}

// The lobby exists only on the cover. The room drawer stays available in-game.
export function createLanUi({mountLobby,mountRoomPanel}:Panels,net:Network) {
  let resume!:()=>void, onEnter:()=>void, activate:(()=>void)|undefined;
  const gameReady = new Promise<void>(resolve => { resume = resolve; });
  const hud = document.querySelector<HTMLElement>('.rg-hud')!;
  const load = hud.querySelector<HTMLElement>('.rg-load')!;
  const top = hud.querySelector<HTMLElement>('.rg-top')!;
  const url=new URL(location.href);
  const invitation=url.searchParams.get('room');
  const instance=url.searchParams.get('join');
  // Consume a deep link once. Returning to the menu must not reopen a room.
  if(instance||url.hash.startsWith('#invite=')){
    url.searchParams.delete('join');
    url.hash='';
    history.replaceState(history.state,'',url);
  }
  let base = location.origin, generation=0;
  const shareUrl = (info:RoomInfo) => roomInvitation(base,info);

  const panel=mountRoomPanel(hud,top,{keycap,coinSign,shareUrl,leave:net.disconnect});
  onSessionEnd(panel.dispose);

  function openLobby(creating = !invitation,automatic=false) {
    if (load.querySelector('.rg-lan[open]')) return;
    let nickname='';
    try{nickname=localStorage.getItem('tv_lan_name')||''}catch{}
    const owner=++generation;
    const dialog=mountLobby(load,{
      creating,invitation,nickname,automatic,touch:touchScreen(),title:roomInk,
      async list(signal){
        const response=await fetch('/api/rooms',{cache:'no-store',signal});
        if(!response.ok)throw Error('房间列表不可用');
        const data=readListing(await response.json());
        if(!data||owner!==generation)throw Error('房间列表不可用');
        base=invitationBase(location,data);
        return {base,rooms:data.rooms};
      },
      async join(attempt,progress){
        activate?.();
        await gameReady;
        if(!dialog.open||owner!==generation)return;
        if(instance&&attempt.mode==='join'&&attempt.room===invitation)attempt.instance=instance;
        await net.connect(attempt,progress);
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
      if(instance&&invitation&&!load.querySelector('dialog[open]'))openLobby(false,true);
    },
    update(info:RoomInfo) { panel.update(info); },
  };
}
