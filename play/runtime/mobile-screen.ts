import {touchScreen} from './viewport.ts';

// Request the document so the HUD, lobby and film stay with the canvas.
// Use the capability flag belonging to the actual method. Some versions
// of WebKit expose a disabled standard method alongside the legacy one.
type ScreenElement=HTMLElement & {webkitRequestFullscreen?():void|Promise<void>};
type Page=Document & {webkitFullscreenEnabled?:boolean;webkitFullscreenElement?:Element|null};
type ScreenWindow=Window & {
  document:Page;
  navigator:Navigator & {standalone?:boolean};
  screen:Screen & {orientation?:{lock?(direction:'landscape'):Promise<void>}};
};
interface Pending {timer?:number}
function fullscreenRequest(root:ScreenElement,doc:Page){
  if(typeof root.requestFullscreen==='function'&&doc.fullscreenEnabled!==false)
    return ()=>root.requestFullscreen({navigationUI:'hide'});
  if(typeof root.webkitRequestFullscreen==='function'&&doc.webkitFullscreenEnabled!==false)
    return ()=>root.webkitRequestFullscreen!();
}

export function mobileScreen(win:ScreenWindow=window){
  if(!touchScreen(win))return;
  const doc=win.document,root=doc.documentElement;
  const upright=win.matchMedia('(orientation: portrait)');
  const standalone=win.matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
  const full=()=>!!(doc.fullscreenElement||doc.webkitFullscreenElement||
    standalone.matches||win.navigator.standalone);
  const request=fullscreenRequest(root,doc);
  const gate=doc.querySelector<HTMLDialogElement>('.rg-rotate')!;
  const note=gate.querySelector('p')!,title=gate.querySelector('h2')!,action=gate.querySelector('button')!;
  const cover=doc.querySelector<HTMLButtonElement>('.rg-fullscreen')!,setting=doc.querySelector<HTMLElement>('.rg-fullscreen-option')!;
  const button=setting.querySelector('button')!;
  const rotate='请关闭手机的方向锁定，再把手机横过来。';
  const apple=/iPhone|iPad|iPod/.test(win.navigator.userAgent)||
    (win.navigator.platform==='MacIntel'&&win.navigator.maxTouchPoints>1);
  const local=win.location.protocol==='file:';
  const help=local?'当前打开的是本地 HTML 文件。请横屏游玩，全屏取决于打开文件的应用。':
    apple?'在 Safari 点「分享」→「添加到主屏幕」。如有「作为网页 App 打开」，请开启。点「添加」，再从主屏幕打开豆豆谷。':
    '可在浏览器菜单里找「全屏」，也可以直接横屏游玩。';
  let failed=false,showHelp=false,wasFull=false;
  let pending:Pending|null=null,lock:object|null=null;

  function unlock(){
    lock=null;
    try{win.screen.orientation?.unlock?.()}catch{}
  }
  async function landscape(){
    const orientation=win.screen.orientation;
    if(!orientation?.lock)return;
    const attempt=lock={};
    try{
      await orientation.lock('landscape');
      if(lock===attempt&&!full())unlock();
    }catch{
      // An orientation denial must not undo a successful fullscreen request.
      if(lock===attempt)lock=null;
    }
  }
  function update(){
    const vertical=upright.matches,active=full();
    if(active&&pending){
      win.clearTimeout(pending.timer);
      pending=null;
    }
    // An installed web app can start in fullscreen. A slow WebKit switch
    // can also complete after the guide has already been shown.
    if(active!==wasFull){
      wasFull=active;
      if(active)landscape();
      else if(lock)unlock();
    }
    cover.hidden=setting.hidden=active;
    cover.querySelector('span')!.textContent=button.textContent=request?'进入全屏':'全屏指南';
    if(active||vertical)showHelp=false;
    if(!vertical&&!showHelp){
      if(gate.open)gate.close();
      return;
    }
    title.textContent=vertical?'请把手机横过来':failed?'未能进入全屏':apple&&!local?'从主屏幕全屏游玩':'如何全屏游玩';
    action.hidden=vertical&&(active||!request||failed);
    action.textContent=vertical?'进入全屏':'继续横屏游玩';
    note.textContent=vertical?(active||failed||!request?rotate:
      '豆豆谷只支持横屏。点「进入全屏」可尝试自动旋转。'):help;
    if(!gate.open){
      gate.showModal();
      gate.dispatchEvent(new Event('suspendgame'));
    }
  }

  function denied(attempt:Pending|null){
    if(!attempt||pending!==attempt)return;
    if(full())return update();
    win.clearTimeout(attempt.timer);
    pending=null;
    failed=showHelp=true;
    update();
  }
  async function enter(){
    if(pending||full())return;
    failed=false;
    if(!request){
      showHelp=true;
      return update();
    }
    // A legacy WebKit call can return void. Wait for the actual change
    // event before locking, and ignore a late rejection after a retry.
    const attempt:Pending=pending={};
    attempt.timer=win.setTimeout(()=>denied(attempt),1500);
    try{
      await request();
      if(pending===attempt)update();
    }catch{
      denied(attempt);
    }
  }
  cover.onclick=button.onclick=enter;
  action.onclick=()=>{
    if(upright.matches)return enter();
    showHelp=false;
    update();
  };
  gate.oncancel=event=>{
    if(upright.matches)event.preventDefault();
    else showHelp=false;
  };
  upright.addEventListener('change',update);
  standalone.addEventListener('change',update);
  for(const name of ['fullscreenchange','webkitfullscreenchange'])doc.addEventListener(name,update);
  for(const name of ['fullscreenerror','webkitfullscreenerror'])doc.addEventListener(name,()=>denied(pending));
  win.addEventListener('pageshow',update);
  update();
}
