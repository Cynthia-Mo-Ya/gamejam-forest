import {useEffect,useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal,flushSync} from 'react-dom';
import type {RoomInfo} from '../protocol/rooms.ts';
import {rescueWindow} from '../gameplay/rescue.ts';
import {Cabin,Star} from './room-art.tsx';
import {Roster} from './roster.tsx';

interface PanelActions {
  shareUrl(room:string):string;
  leave():void;
  coinSign():Element;
  keycap(label:string):HTMLElement;
}

function Invite({url,leave}:{url:string;leave:()=>void}){
  const address=useRef<HTMLInputElement>(null);
  const timer=useRef<number>(undefined);
  const [feedback,setFeedback]=useState('');
  useEffect(()=>()=>window.clearTimeout(timer.current),[]);
  async function copy(){
    const field=address.current;
    if(!field)return;
    let copied=false;
    try{
      await navigator.clipboard.writeText(url);
      copied=true;
    }catch{
      if(!field.isConnected)return;
      field.select();
      try{copied=document.execCommand('copy')}catch{}
    }
    if(!field.isConnected)return;
    window.clearTimeout(timer.current);
    setFeedback(copied?'已复制链接':'请手动复制');
    timer.current=window.setTimeout(()=>setFeedback(''),1800);
  }
  return <>
    <label className="rg-lan-d-share">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 14Q6 11 11 7L15 3C20-1 26 6 21 10L17 14M14 10Q18 13 13 17L9 21C4 25-2 18 3 14L7 10"/></svg>
      <input ref={address} readOnly aria-label="邀请地址" value={url} title={url}
        onClick={event=>event.currentTarget.select()}/>
    </label>
    <footer>
      <button type="button" className="rg-lan-copy" onClick={copy}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 15 3 3 15 2 16 5M8 8 20 7 21 21 8 22Z M11 13 17 12 M12 17H16"/></svg>
        <span aria-live="polite">{feedback||'复制邀请链接'}</span>
      </button>
      <button type="button" className="rg-lan-leave" onClick={leave}>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 4 4 3 3 21 12 20M10 12 22 11 17 6M22 11 17 17"/></svg>
        退出联机
      </button>
    </footer>
  </>;
}

function keepSpace(event:KeyboardEvent){
  if(event.code==='Space')event.stopPropagation();
}

interface PanelProps {
  hud:HTMLElement;badge:HTMLButtonElement;actions:PanelActions;info:RoomInfo;
}
function RoomPanel({badge,hud,actions,info}:PanelProps){
  const drawer=useRef<HTMLElement>(null);
  const close=useRef<HTMLButtonElement>(null);
  const detail=useRef<HTMLDivElement>(null);
  const roster=useRef<HTMLUListElement>(null);
  const focus=useRef(false);
  const [open,setOpen]=useState(false);
  const label='房间 '+info.room+' · '+info.players.length+' 人'+(info.isHost?' · 房主':'');
  function show(next:boolean,keyboard=false){
    focus.current=keyboard;
    setOpen(next);
  }
  useLayoutEffect(()=>{
    badge.title=label;
    badge.setAttribute('aria-label',label);
  },[badge,label]);
  useLayoutEffect(()=>{
    const toggle=(event:MouseEvent)=>show(!open,!event.detail);
    badge.addEventListener('click',toggle);
    badge.setAttribute('aria-expanded',String(open));
    if(open){
      document.exitPointerLock?.();
      detail.current!.scrollTop=roster.current!.scrollTop=0;
    }
    if(focus.current)(open?close.current:badge)?.focus({preventScroll:true});
    focus.current=false;
    return ()=>badge.removeEventListener('click',toggle);
  },[open,badge]);
  useEffect(()=>{
    if(!open)return;
    function outside(event:PointerEvent){
      const target=event.target;
      if(target instanceof Node&&!drawer.current?.contains(target)&&!badge.contains(target))show(false);
    }
    function escape(event:globalThis.KeyboardEvent){
      if(event.code==='Escape'){
        event.preventDefault();
        show(false,true);
      }
    }
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',escape);
    };
  },[open,badge]);

  // Share the HUD's hand-drawn keys and currency symbol.
  const key=(name:string)=><span ref={node=>{if(node)node.replaceChildren(actions.keycap(name))}}/>;
  return <>
    <Cabin/><b>{info.room}</b><span>{info.players.length} 人</span>{info.isHost&&<Star/>}
    {createPortal(<aside ref={drawer} className="rg-lan-drawer" id="lan-room-sheet" hidden={!open}
      aria-labelledby="lan-room-title" onKeyDown={keepSpace} onWheel={event=>event.stopPropagation()}>
      <header>
        <Cabin/>
        <div>
          <h2 id="lan-room-title">房间 {info.room}</h2>
          <div className="rg-lan-total">团队金币
            <svg aria-hidden="true" viewBox="120 35 930 940"><use href="#coin-face"/></svg>
            <b><span ref={node=>{if(node)node.replaceChildren(actions.coinSign())}}/>{info.coins}</b>
          </div>
        </div>
        <button ref={close} type="button" className="rg-lan-d-close" aria-label="关闭房间面板" onClick={()=>show(false,true)}>×</button>
      </header>
      <div ref={detail} className="rg-lan-detail">
        <ul ref={roster} className="rg-lan-roster" aria-label="房间成员"><Roster members={info.players}/></ul>
        <div className="rg-lan-rules">
          <p><b>切磋</b><span>左键用工具打晕对方，按 {key('1')}–{key('4')} 出招。开车高速撞到队友会把对方撞飞。互击不扣血，倒地后自动起身。</span></p>
          <p><b>救援</b><span>队友被熊击倒后，有 {rescueWindow} 秒可以施救。放下原木，走到队友身旁，按 {key('E')} 或点「救援」做心肺复苏。</span></p>
        </div>
      </div>
      <Invite url={actions.shareUrl(info.room)} leave={actions.leave}/>
    </aside>,hud)}
  </>;
}

// Keep native tab order next to the balance. Mount the room and its portal
// only during a multiplayer session, releasing every listener on departure.
export function mountRoomPanel(hud:HTMLElement,top:HTMLElement,actions:PanelActions){
  const badge=document.createElement('button');
  badge.type='button';
  badge.className='rg-lan-badge';
  badge.hidden=true;
  badge.setAttribute('aria-controls','lan-room-sheet');
  badge.onkeydown=event=>{if(event.code==='Space')event.stopPropagation();};
  top.insertBefore(badge,top.querySelector('.rg-stats'));
  let root:ReturnType<typeof createRoot>|undefined;
  function reset(){
    badge.hidden=true;
    root?.unmount();
    root=undefined;
  }
  return {
    dispose(){reset();badge.remove();},
    update(info:RoomInfo){
      if(!info.connected)return reset();
      root??=createRoot(badge);
      flushSync(()=>root?.render(<RoomPanel key={info.room} {...{badge,hud,actions,info}}/>));
      badge.hidden=false;
    }
  };
}
