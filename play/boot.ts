declare const __EMBEDDED__:boolean;
declare const __DEV_TOOLS__:boolean;
declare const __PAPER_URL__:string;

import {yieldForLoading} from './runtime/loading-steps.ts';
import {installHudInk} from './ui/hud-ink.ts';
import {mobileScreen} from './runtime/mobile-screen.ts';
import {launchMode} from './runtime/launch.ts';

// The renderer module may itself fail to load. Wire the retry before it.
const warning = document.querySelector<HTMLDialogElement>('.rg-error')!;
warning.oncancel = event => event.preventDefault();
warning.onkeydown = event => event.stopPropagation();
warning.querySelector('button')!.addEventListener('click', () => {
  const url = new URL(location.href);
  url.searchParams.set('renderer', 'webgl');
  url.searchParams.delete('physics');
  location.replace(url.href);
});

async function boot() {
  const root = document.documentElement;
  const mode = launchMode(location, {
    embedded:typeof __EMBEDDED__ !== 'undefined' && __EMBEDDED__,
    devServer:root.hasAttribute('data-dev-tools'),
  });
  // This is the only edition boundary. The file build can discard whole
  // import graphs without substitute implementations of the online APIs.
  const assets = import('./assets.ts');
  mobileScreen();
  installHudInk(root);
  const paperUrl =
    typeof __PAPER_URL__ === 'undefined' ? './assets/paper-map.png' : __PAPER_URL__;

  const [{launch}, {loadAssets}, multiplayer, tools, {webPlatform}] = await Promise.all([
    import('./main.ts'), assets,
    typeof __EMBEDDED__ === 'undefined' && mode.multiplayer
      ? import('./lan/multiplayer.ts') : null,
    (typeof __DEV_TOOLS__ === 'undefined' || __DEV_TOOLS__) && mode.devServer
      ? import('./dev-tools.ts') : null,
    import('./runtime/web-platform.ts'),
  ]);
  const loadPanels = typeof __EMBEDDED__==='undefined' ? () => import('../packages/ui/browser.tsx') : undefined;
  const opening = () => import('../tools/cg/live.js');
  // Inline modules share the parsing task with the embedded assets.
  // Give the paper animation a paint before starting the renderer.
  if(location.protocol==='file:')await yieldForLoading();
  await launch(mode, {platform:webPlatform(mode.devServer),loadAssets, openLobby:multiplayer?.openLobby, loadPanels, paperUrl,
    installDevTools:tools?.installDevTools, opening});
  if(typeof __EMBEDDED__==='undefined'&&root.dataset.offlineBuild){
    void import('./runtime/offline.ts').then(m=>m.installOffline(root))
      .catch(error=>console.warn('离线缓存未启用',error));
  }
}

boot().catch(error => {
  console.error(error);
  document.querySelector<HTMLDialogElement>('.rg-lan[open],.rg-offline[open]')?.close();
  warning.hidden = false;
  const text = warning.querySelector('p')!;
  const retry = warning.querySelector('button');
  if (retry) retry.hidden = false;
  text.textContent = typeof WebAssembly==='undefined' ? '游戏需要 WebAssembly，请使用支持该功能的浏览器。' : '林场载入失败，请重新打开，或换用支持三维图形的浏览器。';
  if (!warning.open) warning.showModal();
});
