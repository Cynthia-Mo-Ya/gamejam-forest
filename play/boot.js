import {yieldForLoading} from './runtime/loading-steps.js';
import {installHudInk} from './ui/hud-ink.js';
import {mobileScreen} from './runtime/mobile-screen.js';
import {launchMode} from './runtime/launch.js';
import {readPlaytest,switchMode} from './editor/session.js';

let mode;

// The renderer module may itself fail to load. Wire the retry before it.
const warning = document.querySelector('.rg-error');
warning.oncancel = event => event.preventDefault();
warning.onkeydown = event => event.stopPropagation();
warning.querySelector('button').addEventListener('click', () => {
  const url = new URL(location.href);
  url.searchParams.set('renderer', 'webgl');
  url.searchParams.delete('physics');
  location.replace(url.href);
});

async function boot() {
  const snapshot = JSON.parse(document.querySelector('#snapshot').textContent);
  const editorBuild = typeof __DEV_EDITOR__ === 'undefined' ? undefined : __DEV_EDITOR__;
  const root = document.documentElement;
  mode = launchMode(location, {
    editorBuild, snapshot,
    localEditor:root.hasAttribute('data-development'),
    devServer:root.hasAttribute('data-dev-tools'),
  });
  // This is the only edition boundary. The file build can discard whole
  // import graphs without substitute implementations of the online APIs.
  const assets = import('./assets.js');
  if ((typeof __DEV_EDITOR__ === 'undefined' || __DEV_EDITOR__) && mode.editor) {
    const source = location.protocol === 'file:' ? '<!doctype html>\n' + document.documentElement.outerHTML : '';
    const [{openEditor}, scene] = await Promise.all([
      import('./editor/editor.js'), assets.then(m => m.loadAssets()),
    ]);
    return openEditor(scene, snapshot, source);
  }

  if (mode.canEdit && !mode.playtest) {
    const edit = document.querySelector('.rg-map-editor');
    edit.onclick = () => switchMode('#scene-editor');
    edit.hidden = false;
  }
  mobileScreen();
  installHudInk(root);
  const paperUrl =
    typeof __PAPER_URL__ === 'undefined' ? './assets/paper-map.png' : __PAPER_URL__;

  const draft = snapshot?.play ? snapshot.data : (mode.canEdit ? readPlaytest() : null);
  const [{launch}, {loadAssets}, multiplayer, tools, {webPlatform}, panels] = await Promise.all([
    import('./main.js'), assets,
    typeof __DEV_EDITOR__ === 'undefined' && mode.multiplayer
      ? import('./lan/multiplayer.js') : null,
    (typeof __DEV_TOOLS__ === 'undefined' || __DEV_TOOLS__) && mode.devServer && !draft
      ? import('./dev-tools.js') : null,
    import('./runtime/web-platform.js'),
    typeof __DEV_EDITOR__==='undefined' ? import('../packages/ui/browser.tsx') : null,
  ]);
  const opening = typeof __LIVE_OPENING__ === 'undefined' || __LIVE_OPENING__
    ? () => import('../tools/cg/live.js') : null;
  // Inline modules share the parsing task with the embedded assets.
  // Give the paper animation a paint before starting the renderer.
  if(location.protocol==='file:')await yieldForLoading();
  await launch(mode, {platform:webPlatform(mode.devServer),draft, embedded:snapshot?.play, loadAssets, lobby:multiplayer?.openLobby(panels), panels, paperUrl,
    installDevTools:tools?.installDevTools, opening});
  if(typeof __DEV_EDITOR__==='undefined'&&root.dataset.offlineBuild&&!draft){
    void import('./runtime/offline.ts').then(m=>m.installOffline(root))
      .catch(error=>console.warn('离线缓存未启用',error));
  }
}

boot().catch(error => {
  console.error(error);
  document.querySelector('.rg-lan[open],.rg-offline[open]')?.close();
  const loading = document.querySelector('#loading');
  if (loading) {
    loading.textContent = '编辑器载入失败，请重新打开或检查 WebGL 支持。';
    return;
  }
  warning.hidden = false;
  const text = warning.querySelector('p');
  if (mode?.playtest && mode.canEdit) {
    text.textContent = '试玩载入失败，请检查场景坐标和参数。';
    const back = document.createElement('button');
    back.textContent = '返回编辑器';
    back.onclick = () => switchMode('#scene-editor');
    warning.append(back);
  } else {
    const retry = warning.querySelector('button');
    if (retry) retry.hidden = false;
    text.textContent = typeof WebAssembly==='undefined' ? '游戏需要 WebAssembly，请使用支持该功能的浏览器。' : '林场载入失败，请重新打开，或换用支持三维图形的浏览器。';
  }
  if (!warning.open) warning.showModal();
});
