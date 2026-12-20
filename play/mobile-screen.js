// Fullscreen needs a user gesture. Request it on the document so the HUD,
// the lobby and the movie stay with the canvas. Rotation is best effort.
export function mobileScreen(win=window){
  if(!win.matchMedia('(pointer: coarse)').matches)return;
  const doc=win.document,root=doc.documentElement;
  const upright=win.matchMedia('(orientation: portrait)');
  const standalone=win.matchMedia('(display-mode: standalone)');
  const full=()=>!!(doc.fullscreenElement||doc.webkitFullscreenElement||
    standalone.matches||win.navigator.standalone);
  const request=root.requestFullscreen??root.webkitRequestFullscreen;
  const supported=!!request&&(doc.fullscreenEnabled??doc.webkitFullscreenEnabled)!==false;
  const gate=doc.querySelector('.rg-rotate');
  const note=gate.querySelector('p'),title=gate.querySelector('h2'),action=gate.querySelector('button');
  const cover=doc.querySelector('.rg-fullscreen'),setting=doc.querySelector('.rg-fullscreen-option');
  const button=setting.querySelector('button');
  const rotate='请关闭手机的方向锁定，再把手机横过来。';
  const help=/iPhone|iPad|iPod/.test(win.navigator.userAgent)?
    '用 Safari 打开网页，点「分享」并选择「添加到主屏幕」，再从主屏幕打开游戏。':
    '可在浏览器菜单里找「全屏」，也可以直接横屏游玩。';
  let failed=false,showHelp=false;

  function update(){
    const vertical=upright.matches,active=full();
    cover.hidden=setting.hidden=active;
    cover.querySelector('span').textContent=button.textContent=supported?'进入全屏':'全屏指南';
    if(active||vertical)showHelp=false;
    if(!vertical&&!showHelp){
      if(gate.open)gate.close();
      return;
    }
    title.textContent=vertical?'请把手机横过来':failed?'未能进入全屏':'如何全屏游玩';
    action.hidden=vertical&&(active||!supported||failed);
    action.textContent=vertical?'进入全屏':'继续横屏游玩';
    note.textContent=vertical?(active||failed||!supported?rotate:
      '豆豆谷只支持横屏。点「进入全屏」可尝试自动旋转。'):help;
    if(!gate.open){
      gate.showModal();
      gate.dispatchEvent(new Event('suspendgame'));
    }
  }

  async function enter(){
    failed=false;
    if(supported){
      try{
        await request.call(root);
        try{await win.screen.orientation?.lock?.('landscape')}catch{}
      }catch{
        failed=true;
      }
    }
    showHelp=!supported||failed;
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
  win.addEventListener('pageshow',update);
  update();
}
