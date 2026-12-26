import type {CoverSound} from '../audio/cover-audio.ts';
import {roomInk,speechInk} from './cover-ink.ts';

import {element} from './hud-elements.ts';
import type {coverFrames} from '../render/cover/cover-frames.ts';

declare const __DOUYIN__:boolean;
type Home='help'|'solo'|'party';
type Choice='new'|'continue'|'create'|'join';
type Page='home'|'solo'|'party';
type Item<T>=[id:T,label:string];
type Frames=ReturnType<typeof coverFrames>;
interface Options {
  resume():boolean;
  begin():void;
  save?:{available:boolean}|null;
  sound:{play(name:CoverSound,index?:number):void;dispose():void};
  lanUi?:{open(host:boolean):void;preload?():void};
  preload?():void;
  openHelp():void;
  confirmNew?(begin:()=>void):void;
}

// The same accessible buttons move from the planks to the two speakers.
const pages:{home:Item<Home>[];solo:Item<Choice>[];party:Item<Choice>[]}={
  home:[['solo','孤腚伐木'],typeof __DOUYIN__!=='undefined'&&__DOUYIN__?['help','玩法帮助']:['party','群腚伐木']],
  solo:[['continue','继续伐木'],['new','新的存档']],
  party:[['create','新建房间'],['join','加入房间']]
};

export async function finishLoadingTrip(cover:{reveal():void}){
  cover.reveal();
  if(document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const load=element(document,'.rg-load');
  // Freeze the last visible pose, as soon as the first menu frame is ready.
  // Keep the sign disabled until the entire paper layer has faded away.
  load.classList.add('is-revealing');
  const fade=element(load,'.rg-loading-note').getAnimations?.()[0];
  if(fade)await fade.finished.catch(()=>{}); // Reduced motion can change mid-fade.
  load.classList.remove('is-revealing');
}

export function bindCover({resume,begin,lanUi,save,sound,preload,openHelp,confirmNew}:Options){
  const load=element(document,'.rg-load');
  const sign=element(load,'.rg-sign');
  const buttons=[...sign.querySelectorAll('button')];
  const back=element<HTMLButtonElement>(load,'.rg-back');
  const offline=load.querySelector<HTMLDialogElement>('.rg-offline');
  const gear=element<HTMLButtonElement>(load,'.rg-options');
  const hits:HTMLElement[]=[],lines:HTMLCanvasElement[]=[],planks:HTMLButtonElement[]=[],ink:string[]=[];
  let page:Page='home',choices:Item<Home|Choice>[]=pages.home,progress=0,selected=-1,moving=false,focus=-1;
  let reveal=0,frames:Frames|null=null;
  const cues=[.34,.445],duration=.60;
  function show(next:Page,keyboard=false){
    const closer=next!=='home';
    reveal=closer&&page!=='home'?Math.min(.21,progress*duration):0;
    moving=closer||next!==page;
    if(closer)selected=next==='solo'?0:1;
    focus=keyboard?(closer?0:selected):-1;
    if(next!==page)sound.play(closer?'board':'back',selected);
    if(next==='party'&&globalThis.navigator?.onLine!==false)lanUi?.preload?.();
    // Use the board transition or room handshake to load the soundtrack.
    if(preload&&closer&&(next==='solo'||lanUi)){
      preload();
      preload=undefined;
    }
    page=next;
    choices=page==='solo'&&!save?.available?[pages.solo[1]]:pages[page];
    load.classList.toggle('is-closer',closer);
    sign.setAttribute('aria-label',next==='home'?'游戏主菜单':pages.home[next==='solo'?0:1][1]);
    back.hidden=!closer;
    buttons.forEach((button,i)=>{
      planks[i].hidden=!closer;
      planks[i].setAttribute('aria-pressed',String(i===selected));
      button.hidden=!choices[i];
      button.disabled=moving||button.hidden;
      if(button.hidden){
        delete button.dataset.action;
        button.removeAttribute('aria-label');
        button.removeAttribute('aria-description');
        return;
      }
      const [id,label]=choices[i];
      button.dataset.action=id;
      button.setAttribute('aria-label',label);
      const description=typeof __DOUYIN__!=='undefined'&&__DOUYIN__?'查看操作说明':'多人游戏';
      button.setAttribute('aria-description',closer?(i?'蓝豆豆':'红豆豆'):(i?description:'单人游戏'));
      if(closer){
        if(id!=='help'&&ink[i]!==id){
          speechInk(lines[i],id,i);
          ink[i]=id;
        }
        lines[i].style.scale='0';
      }
    });
    frames?.request();
  }
  // Use the camera clock for the two pops. Reversing the camera with Escape
  // cancels the remaining cues, even if the tab was hidden mid-flight.
  function advance(dt:number,still:boolean){
    const closer=page!=='home';
    if(moving){
      const before=reveal;
      const step=still?1:dt/(closer?duration:.41);
      progress=closer?Math.min(1,progress+step):Math.max(0,progress-step);
      reveal=Math.min(duration,reveal+(still?duration:dt));
      if(closer)choices.forEach((_,i)=>{
        if(before<cues[i]&&reveal>=cues[i])sound.play('pop',i);
        const t=Math.min(1,Math.max(0,(reveal-cues[i])/.155));
        lines[i].style.scale=String(1+(t-1)**2*(2.6*t-1));
      });
      if(closer?reveal===duration:progress===0){
        progress=closer?1:0;
        moving=false;
        for(const button of buttons)button.disabled=!!button.hidden;
        if(focus>=0&&!document.querySelector('dialog[open]'))buttons[focus].focus({preventScroll:true});
        if(!closer)selected=-1;
      }
    }
    return progress*progress*(3-2*progress);
  }
  // A second tab can start a game or clear the slot while this menu is open.
  function syncSlot(){
    if(page==='solo'&&Boolean(save?.available)!==(choices.length===2)){
      show('solo',sign.contains(document.activeElement));
    }
  }
  function select(action:Home|Choice,i:number,keyboard=false){
    if(action==='help'){sound.play('gear');openHelp();return}
    if(action==='solo'||action==='party')return show(action,keyboard);
    sound.play('choose',i);
    if(action==='continue'){
      if(!resume())syncSlot();
    }else if(action==='new'){
      if(confirmNew&&save?.available)confirmNew(begin);
      else begin();
    }else if(lanUi&&globalThis.navigator?.onLine!==false){
      lanUi.open(action==='create');
    }else if(offline&&(typeof __DOUYIN__==='undefined'||!__DOUYIN__)){
      const host=action==='create';
      offline.dataset.mode=action;
      const heading=element<HTMLHeadingElement>(offline,'h2');
      heading.textContent=choices[i][1];
      roomInk(heading,action);
      element(offline,'p').textContent=lanUi?'当前没有网络连接。可以继续单人游戏，联网后再进入房间。':host?'离线版只能单人游玩。请在电脑上启动联机服务，用浏览器打开游戏地址，再新建房间。':
        '离线版无法查找在线房间。连接房主所在的 Wi-Fi，打开房主分享的邀请链接即可加入。';
      offline.showModal();
    }
  }
  function escape(e:KeyboardEvent){
    if(e.key!=='Escape'||page==='home'||document.querySelector('dialog[open]'))return;
    e.preventDefault();
    show('home',true);
  }
  back.onclick=e=>show('home',e.detail===0);
  const gearSound=()=>sound.play('gear');
  gear.addEventListener('click',gearSound);
  buttons.forEach((button,i)=>{
    const line=document.createElement('canvas'),hit=document.createElement('span');
    line.className='rg-line';hit.className='rg-bean-hit';
    button.append(line,hit);
    lines.push(line);hits.push(hit);
    button.onclick=e=>{if(choices[i])select(choices[i][0],i,e.detail===0)};
    button.onpointerenter=e=>{
      if(!moving&&e.pointerType==='mouse')sound.play('hover',i);
    };
    // Keep the original planks interactive in the closer view too.
    const plank=document.createElement('button');
    plank.type='button';
    plank.className='rg-plank';
    plank.setAttribute('aria-label',pages.home[i][1]);
    const action=pages.home[i][0];
    plank.onclick=e=>action==='help'?select(action,i):show(selected===i?'home':action,e.detail===0);
    plank.onpointerenter=button.onpointerenter;
    load.insertBefore(plank,back);
    planks.push(plank);
  });
  show('home');
  window.addEventListener('keydown',escape);
  window.addEventListener('storage',syncSlot);
  function suspend(){
    frames?.stop();
    frames=null;
    window.removeEventListener('keydown',escape);
    window.removeEventListener('storage',syncSlot);
    gear.removeEventListener('click',gearSound);
  }
  function dispose(){
    suspend();
    for(const button of buttons)button.onclick=button.onpointerenter=null;
    for(const plank of planks)plank.remove();
    // The HUD keeps the hidden load element for the entire game.
    for(const line of lines){line.width=0;line.remove()}
    for(const hit of hits)hit.remove();
    back.onclick=null;
    sound.dispose();
  }
  return {buttons,planks,advance,hits,dispose,suspend,
    attach(loop:Frames){frames=loop},reveal(){frames?.start()},
    get selected(){return selected},get moving(){return moving}};
}
