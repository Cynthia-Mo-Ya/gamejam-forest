import './compat.ts';
import type {Platform} from '../../play/runtime/title-session.ts';
declare const __PAPER_URL__:string;
import {showDialog} from '../../play/runtime/dialog.ts';
import {startSession,onSessionEnd} from '../../play/runtime/session.ts';
import {installHudInk} from '../../play/ui/hud-ink.ts';
import {engineOptions} from '../../play/runtime/engines.ts';
import {launch} from '../../play/main.ts';
import {yieldForLoading} from '../../play/runtime/loading-steps.ts';
import {loadAssets} from '../../play/data/offline-assets.ts';

const warning=document.querySelector<HTMLDialogElement>('.rg-error')!;
const retry=warning.querySelector('button')!;
const question=document.querySelector<HTMLDialogElement>('.rg-question')!;
const [cancel,accept]=question.querySelectorAll('button');
const originalHud=document.querySelector('.rg-hud')!.cloneNode(true);
const originalView=document.querySelector('#view')!.cloneNode(false);
const defaults=engineOptions(new URLSearchParams(),null);
let release:ReturnType<typeof startSession>|undefined,starting=false,engines=defaults;
installHudInk(document.documentElement);
question.onkeydown=event=>event.stopPropagation();
cancel.onclick=()=>question.close();
function ask(title:string,copy:string,label:string,proceed:()=>void){
  question.querySelector('h2')!.textContent=title;
  question.querySelector('p')!.textContent=copy;
  accept.textContent=label;
  accept.onclick=()=>{
    question.close();
    proceed();
  };
  question.addEventListener('close',()=>{accept.onclick=null},{once:true});
  showDialog(question);
}
function confirmNew(begin:()=>void){
  ask('重新开始？','将覆盖当前存档，保留角色造型。','重新开始',begin);
}
const bindMenu:Platform['bindMenu']=(back,slot)=>{
  back.onclick=()=>{
    if(!slot||slot.flush())start();
    else ask('还没保存成功','现在返回会丢失未保存的进度。','仍然返回',()=>start());
  };
  document.querySelector<HTMLButtonElement>('.rg-restart')!.onclick=()=>confirmNew(()=>start(true));
};

warning.oncancel=event=>event.preventDefault();
warning.onkeydown=event=>event.stopPropagation();
retry.onclick=()=>{
  engines={renderer:'webgl',physics:'rapier'};
  start();
};
async function start(restart=false){
  if(starting)return;
  starting=true;
  try{
    if(release){
      release();
      for(const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]'))dialog.close();
      warning.hidden=true;
      document.querySelectorAll('.rg-wagers,.rg-opening,.face-studio,.rg-wood-wipe,#view').forEach(node=>node.remove());
      document.body.prepend(originalView.cloneNode(false));
      document.querySelector('.rg-hud')!.replaceWith(originalHud.cloneNode(true));
    }
    release=startSession();
    await yieldForLoading();
    await launch({profile:'',devServer:false},{
      platform:{bindMenu,confirmNew,engines,restart,showDialog,onEnd:onSessionEnd},
      loadAssets,paperUrl:__PAPER_URL__,opening:()=>import('../../play/opening/live.ts')
    });
  }catch(error){
    console.error(error);
    warning.hidden=false;
    retry.hidden=false;
    warning.querySelector('p')!.textContent='林场载入失败，请尝试兼容设置。若仍无法打开，请换用支持三维图形的设备。';
    if(!warning.open)showDialog(warning);
  }finally{starting=false}
}
start();
