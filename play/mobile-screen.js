// Fullscreen needs a user gesture. Request it on the document so the HUD,
// the lobby and the movie stay with the canvas. Rotation is best effort.
export function mobileScreen(win=window){
  if(!win.matchMedia('(pointer: coarse)').matches)return;
  const doc=win.document,root=doc.documentElement;
  const upright=win.matchMedia('(orientation: portrait)');
  const standalone=win.matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
  const full=()=>!!(doc.fullscreenElement||doc.webkitFullscreenElement||
    standalone.matches||win.navigator.standalone);
  const request=root.requestFullscreen??root.webkitRequestFullscreen;
  const supported=typeof request==='function'&&(doc.fullscreenEnabled??doc.webkitFullscreenEnabled)!==false;
  const gate=doc.querySelector('.rg-rotate');
  const note=gate.querySelector('p'),title=gate.querySelector('h2'),action=gate.querySelector('button');
  const cover=doc.querySelector('.rg-fullscreen'),setting=doc.querySelector('.rg-fullscreen-option');
  const button=setting.querySelector('button');
  const rotate='请关闭手机的方向锁定，再把手机横过来。';
  const apple=/iPhone|iPad|iPod/.test(win.navigator.userAgent)||
    (win.navigator.platform==='MacIntel'&&win.navigator.maxTouchPoints>1);
  const help=apple?
    '在 Safari 点「分享」→「添加到主屏幕」。如有「作为网页 App 打开」，请开启。点「添加」，再从主屏幕打开豆豆谷。':
    '可在浏览器菜单里找「全屏」，也可以直接横屏游玩。';
  let failed=false,showHelp=false,pending;

  function update(){
    const vertical=upright.matches,active=full();
    if(active)win.clearTimeout(pending);
    cover.hidden=setting.hidden=active;
    cover.querySelector('span').textContent=button.textContent=supported?'进入全屏':'全屏指南';
    if(active||vertical)showHelp=false;
    if(!vertical&&!showHelp){
      if(gate.open)gate.close();
      return;
    }
    title.textContent=vertical?'请把手机横过来':failed?'未能进入全屏':apple?'从主屏幕全屏游玩':'如何全屏游玩';
    action.hidden=vertical&&(active||!supported||failed);
    action.textContent=vertical?'进入全屏':'继续横屏游玩';
    note.textContent=vertical?(active||failed||!supported?rotate:
      '豆豆谷只支持横屏。点「进入全屏」可尝试自动旋转。'):help;
    if(!gate.open){
      gate.showModal();
      gate.dispatchEvent(new Event('suspendgame'));
    }
  }

  function denied(){
    win.clearTimeout(pending);
    if(full())return;
    failed=showHelp=true;
    update();
  }
  async function enter(){
    failed=false;
    if(supported){
      // Older WebKit requests return void and may fail without a rejection.
      win.clearTimeout(pending);
      pending=win.setTimeout(denied,1500);
      try{
        await request.call(root);
        try{await win.screen.orientation?.lock?.('landscape')}catch{}
      }catch{
        denied();
      }
      return;
    }
    showHelp=true;
    update();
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
  doc.addEventListener('fullscreenchange',update);
  doc.addEventListener('webkitfullscreenchange',update);
  doc.addEventListener('webkitfullscreenerror',denied);
  win.addEventListener('pageshow',update);
  update();
}
