// HTTP only. The lobby can browse rooms while the 3D client downloads.
import {createLanUi} from './lan-ui.js';
import {installHudInk} from './hud-ink.js';

const load=document.querySelector('.rg-load');
const enter=load.querySelector('.rg-enter');
const message=load.querySelector('.rg-loadcopy');
let lobby;
if(location.hash!=='#scene-editor' && location.hash!=='#scene-play'){
  installHudInk(document.documentElement);
  enter.querySelector('span').textContent='单人游戏';
  message.textContent='正在准备林场，可以先选房间';
  lobby=createLanUi({onEnter:()=>enter.click()});
}
import('./main.js').then(game=>game.launch(lobby)).catch(error=>{
  console.error(error);
  document.querySelector('.rg-lan[open]')?.close();
  message.textContent='游戏载入失败，请检查网络后刷新页面';
});
