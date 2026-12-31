import {useEffect, useLayoutEffect, useRef, useState, type FormEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {roomCapacity, type Admission, type RoomListing} from '../protocol/rooms.ts';
import {Camp, Scout} from './room-art.tsx';

interface Listing { base:string; rooms:RoomListing[] }
interface Lobby {
  creating:boolean;
  automatic?:boolean;
  invitation:string|null;
  nickname:string;
  touch:boolean;
  title(node:HTMLHeadingElement,mode:Admission['mode']):void;
  list(signal:AbortSignal):Promise<Listing>;
  join(input:Admission,progress:(message:string)=>void):Promise<void>;
  cancel():void;
  enter(name:string):void;
}

function Rooms({data,failed,choice,select}:{
  data:Listing|null; failed:boolean; choice:string; select:(code:string)=>void;
}){
  if(failed)return <>无法获取房间，请检查网络或打开房主发来的地址。</>;
  if(!data)return <>正在查找房间…</>;
  if(!data.rooms.length)return <div className="rg-lan-empty">
    <svg viewBox="0 31 192 164" aria-hidden="true"><use href="#paper-cabin"/></svg>
    <b>还没有人开房间</b><small>朋友建好房间后，这里会自动更新。</small>
  </div>;
  return data.rooms.map(({code,hostName,count})=>{
    const full=count>=roomCapacity;
    return <label key={code}>
      <input type="radio" name="room" value={code} disabled={full}
        checked={!full&&choice===code} onChange={()=>select(code)}/>
      <b>{code}</b><small>房主 · {hostName}</small><span>{full?'已满':count+' 人'}</span>
    </label>;
  });
}

function RoomForm({options,dialog}:{options:Lobby;dialog:HTMLDialogElement}){
  const {creating,nickname,invitation}=options;
  const mode=creating?'create':'join';
  const title=useRef<HTMLHeadingElement>(null);
  const nick=useRef<HTMLInputElement>(null);
  const room=useRef<HTMLInputElement>(null);
  const [data,setData]=useState<Listing|null>(null);
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState('');
  const [selected,setSelected]=useState('');
  const choice=selected||invitation||(data?.rooms.length===1?data.rooms[0].code:'');
  const available=data?.rooms.some(r=>r.code===choice&&r.count<roomCapacity);
  const disabled=pending||failed||!data||(!creating&&!available);

  useLayoutEffect(()=>{options.title(title.current!,mode);},[options,mode]);
  const request=useRef<AbortController|null>(null);
  const joining=useRef(false);
  async function refresh(){
    if(request.current||joining.current||!dialog.open)return;
    const controller=new AbortController();
    request.current=controller;
    const timeout=setTimeout(()=>controller.abort(),5000);
    setBusy(true);
    try{
      const listing=await options.list(controller.signal);
      if(!dialog.open||joining.current)return;
      setData(listing);
      setFailed(false);
    }catch{
      if(dialog.open&&!joining.current)setFailed(true);
    }finally{
      clearTimeout(timeout);
      request.current=null;
      if(dialog.open)setBusy(false);
    }
  }
  const listed=creating&&!!data;
  useEffect(()=>{
    if(listed)return;
    void refresh();
    const timer=setInterval(refresh,3500);
    return ()=>{clearInterval(timer);request.current?.abort();};
  },[listed]);
  useEffect(()=>()=>{if(joining.current)options.cancel();},[options]);

  const auto=useRef(options.automatic&&!!nickname);
  useEffect(()=>{
    if(!auto.current||!data)return;
    auto.current=false;
    if(available&&choice===invitation&&nick.current?.value===nickname)nick.current.form?.requestSubmit();
  },[data,available,choice,invitation,nickname]);

  async function submit(event:FormEvent){
    event.preventDefault();
    if(disabled||joining.current)return;
    const name=nick.current!.value.trim();
    const code=creating?room.current!.value.trim():choice;
    if(!code||!name){
      setMessage(!code?'请填写房间名。':'请填写游戏昵称。');
      (!code?room:nick).current?.focus();
      return;
    }
    joining.current=true;
    setPending(true);
    setMessage('');
    try{
      await options.join({mode,name,room:code},setMessage);
      if(!dialog.open)return options.cancel();
      joining.current=false;
      dialog.close();
      options.enter(name);
    }catch(error){
      if(dialog.open)setMessage(error instanceof Error?error.message:'连接未成功，请重试。');
    }finally{
      joining.current=false;
      if(dialog.open)setPending(false);
    }
  }
  const player=<label className="rg-lan-field">游戏昵称
    <input ref={nick} className="rg-lan-name" maxLength={16} required placeholder="你的名字" defaultValue={nickname}/>
  </label>;
  const button=<button type="submit" className="rg-lan-join" disabled={disabled}>
    <span>{pending?'正在连接…':creating?'创建并进入':'加入游戏'}</span>
    <svg aria-hidden="true" viewBox="0 0 25 20"><path d="M2 10 22 9M15 3 22 9 15 17"/></svg>
  </button>;
  return <>
    <button type="button" className="rg-lan-close" aria-label="关闭" onClick={()=>dialog.close()}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 4 19 20M19 5 5 20"/></svg>
    </button>
    <header>
      {!creating&&<Scout/>}
      <h2 id="lan-title" ref={title}>{creating?'新建房间':'加入房间'}</h2>
      {creating&&<Camp/>}
    </header>
    <form autoComplete="off" noValidate onSubmit={submit} onInput={()=>setMessage('')}>
      <fieldset disabled={pending}>
        {creating?<><label className="rg-lan-field">房间名
          <input ref={room} className="rg-lan-room" maxLength={16} required placeholder="给林场起个名字"/>
        </label>{player}</>:<>
          <div className="rg-lan-caption">在线房间
            <button type="button" className="rg-lan-refresh" aria-busy={busy||undefined} onClick={refresh}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11A8 8 0 1 0 19 17M20 4V11H13"/></svg>
              刷新
            </button>
          </div>
          <div className="rg-lan-rooms" role="radiogroup" aria-label="在线房间">
            <Rooms data={data} failed={failed} choice={choice} select={setSelected}/>
          </div>
          <footer>{player}{button}</footer>
        </>}
      </fieldset>
      <p className="rg-lan-status" role="status">{message||(!creating&&data&&(selected||invitation)&&!available?'房间已满或已关闭，请重新选择。':'')}</p>
      {creating&&button}
    </form>
    {creating&&<small className="rg-lan-share" role="status">
      {failed?'暂时连不上联机服务，正在重试…':data?'朋友可访问 '+data.base:'正在连接联机服务…'}
    </small>}
  </>;
}

export function mountLobby(parent:HTMLElement,options:Lobby){
  const dialog=document.createElement('dialog');
  dialog.className='rg-lan';
  dialog.dataset.mode=options.creating?'create':'join';
  dialog.setAttribute('aria-labelledby','lan-title');
  parent.append(dialog);
  const root=createRoot(dialog);
  dialog.addEventListener('close',()=>{root.unmount();dialog.remove();},{once:true});
  dialog.showModal();
  // Open and focus in the activation task so mobile audio can be unlocked.
  flushSync(()=>root.render(<RoomForm options={options} dialog={dialog}/>));
  if(!options.touch)dialog.querySelector<HTMLInputElement>(options.creating?'.rg-lan-room':'.rg-lan-name')?.focus();
  return dialog;
}
