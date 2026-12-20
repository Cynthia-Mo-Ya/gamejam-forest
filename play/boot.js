import {createLanUi} from './lan-ui.js';
import {installHudInk} from './hud-ink.js';
import {mobileScreen} from './mobile-screen.js';
import {launchMode} from './launch.js';
import {switchMode} from './editor/session.js';

let mode;

// The renderer module may itself fail to load. Wire the retry before it.
const warning = document.querySelector('.rg-error');
warning.oncancel = event => event.preventDefault();
warning.onkeydown = event => event.stopPropagation();
warning.querySelector('button').addEventListener('click', () => {
  const url = new URL(location.href);
  url.searchParams.set('renderer', 'webgl');
  url.searchParams.set('physics', 'cannon');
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
  if (!mode.editor) {
    if (mode.canEdit && !mode.playtest) {
      const edit = document.querySelector('.rg-map-editor');
      edit.onclick = () => switchMode('#scene-editor');
      edit.hidden = false;
    }
    mobileScreen();
    installHudInk(document.documentElement);
    // Preload the map the player unfolds in the forest.
    document.querySelector('.rg-map-paper').src =
      typeof __PAPER_URL__ === 'undefined' ? './assets/paper-map.png' : __PAPER_URL__;
  }
  let lanUi;
  // Keep the room browser and its HTTP requests out of the standalone bundle.
  if (typeof __DEV_EDITOR__ === 'undefined' && mode.multiplayer) {
    lanUi = createLanUi();
  }
  const {launch} = await import('./main.js');
  await launch(mode, snapshot, lanUi);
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
    text.textContent = '林场载入失败，请重新打开，或换用支持三维图形的浏览器。';
  }
  if (!warning.open) warning.showModal();
});
